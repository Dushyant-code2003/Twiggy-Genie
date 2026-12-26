import type { Server } from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  applySessionChatConstraints,
  evaluateGeniePlaceOrderGate,
} from '../src/server/agent/genie.js';
import { createInMemorySqliteDb, getDb, setDbForTest } from '../src/server/db/index.js';
import { seedDatabase } from '../src/server/db/seed.js';
import { createApp } from '../src/server/index.js';
import { getUserByToken, updateUserProfile } from '../src/server/lib/auth.js';
import { orderSimulator } from '../src/server/lib/simulator.js';
import {
  addToCart,
  previewOrder,
  updateCartItemQuantity,
} from '../src/server/services/commerce.js';

let server: Server;
let baseUrl: string;

function parseToolJson(res: { content?: unknown[]; structuredContent?: unknown }) {
  if (res.structuredContent) return res.structuredContent as Record<string, unknown>;
  const text = (res.content?.[0] as { text?: string } | undefined)?.text || '{}';
  return JSON.parse(text) as Record<string, unknown>;
}

async function createEvalToken(profile: Record<string, unknown>): Promise<string> {
  const res = await fetch(`${baseUrl}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  });
  expect(res.status).toBe(201);
  const data = (await res.json()) as { token: string };
  expect(data.token).toBeTruthy();
  return data.token;
}

async function connectMcp(token: string) {
  const client = new Client({ name: 'vitest-mcp-client', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: {
      headers: { Authorization: `Bearer ${token}` },
    },
  });
  await client.connect(transport);
  return { client, transport };
}

describe('Twiggy Commerce API + Authenticated Streamable HTTP MCP', () => {
  beforeAll(async () => {
    const testDb = await createInMemorySqliteDb();
    await seedDatabase(testDb);
    await setDbForTest(testDb);

    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    orderSimulator.stopAll();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await setDbForTest(null);
  });

  it('enforces security headers, clean 400 on malformed JSON, and full auth lifecycle with token revocation', async () => {
    const health = await fetch(`${baseUrl}/api/health`);
    expect(health.status).toBe(200);
    expect(health.headers.get('x-powered-by')).toBeNull();
    expect(health.headers.get('x-content-type-options')).toBe('nosniff');
    expect(health.headers.get('x-frame-options')).toBe('DENY');
    expect(health.headers.get('referrer-policy')).toBe('no-referrer');
    expect(health.headers.get('permissions-policy')).toContain('microphone=(self)');

    // Malformed JSON must return 400 INVALID_JSON, never 500
    const badJson = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid json',
    });
    expect(badJson.status).toBe(400);
    const badJsonBody = (await badJson.json()) as { error: string };
    expect(badJsonBody.error).toBe('INVALID_JSON');

    // Rate-limit headers present on auth endpoints
    expect(badJson.headers.get('x-ratelimit-limit')).toBeTruthy();

    // Signup -> duplicate 409 -> wrong pwd 401 -> login 200 -> profile update -> logout -> 401
    const email = `auth-test-${Date.now()}@twiggy.test`;
    const password = 'StrongPassword123!';
    const signup = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Auth Tester',
        email,
        password,
        city: 'Mumbai',
        diet: 'veg',
        allergens: ['dairy'],
        budget: 400,
      }),
    });
    expect(signup.status).toBe(201);

    const dup = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Dup', email, password }),
    });
    expect(dup.status).toBe(409);

    const wrongPwd = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'WrongPassword!' }),
    });
    expect(wrongPwd.status).toBe(401);

    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    expect(login.status).toBe(200);
    const { token } = (await login.json()) as { token: string };
    expect(token).toBeTruthy();

    const prof = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ budget: 350, address: 'Bandra West, Mumbai' }),
    });
    expect(prof.status).toBe(200);
    const profBody = (await prof.json()) as { user: { budget: number; address: string } };
    expect(profBody.user.budget).toBe(350);
    expect(profBody.user.address).toBe('Bandra West, Mumbai');

    const logout = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(logout.status).toBe(200);

    const afterLogout = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(afterLogout.status).toBe(401);
  });

  it('rejects ?token= query param on /api/orders/stream and streams updates with Authorization header', async () => {
    const token = await createEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });

    // Query-string token MUST be rejected (401)
    const queryRes = await fetch(`${baseUrl}/api/orders/stream?token=${encodeURIComponent(token)}`);
    expect(queryRes.status).toBe(401);

    // Authorization: Bearer header MUST succeed and stream connected + live order_update events
    const controller = new AbortController();
    const res = await fetch(`${baseUrl}/api/orders/stream`, {
      headers: {
        Accept: 'text/event-stream',
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let seenConnected = false;
    let seenOrderStatus = '';
    let buffer = '';

    // Read initial connected event
    while (!seenConnected) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      if (buffer.includes('event: connected')) seenConnected = true;
    }
    expect(seenConnected).toBe(true);

    // Place an order for this user and confirm order_update arrives over the SSE header stream
    const user = (await getUserByToken(token))!;
    await addToCart(user, 'D0001', 1);
    const prev = await previewOrder(user);
    const placeRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ confirmation_id: prev.confirmation_id }),
    });
    expect(placeRes.status).toBe(201);
    const placedOrder = (await placeRes.json()) as { id: string };

    while (!seenOrderStatus) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      if (buffer.includes('event: order_update') && buffer.includes(placedOrder.id)) {
        seenOrderStatus = 'PLACED';
      }
    }
    expect(seenOrderStatus).toBe('PLACED');

    controller.abort();
  });

  it('rejects unauthenticated requests to /mcp', async () => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(res.status).toBe(401);
  });

  it('does NOT hallucinate "Spice House 7" as another Bengaluru restaurant', async () => {
    const token = await createEvalToken({
      diet: 'nonveg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });
    const { client } = await connectMcp(token);
    try {
      const searchRes = parseToolJson(
        (await client.callTool({
          name: 'search_restaurants',
          arguments: { city: 'Bengaluru', query: 'Spice House 7' },
        })) as { content?: unknown[] },
      );
      expect(searchRes.total_found).toBe(0);
    } finally {
      await client.close();
    }
  });

  it('enforces all-inclusive pricing so a ₹286 dish stays ≤ ₹300', async () => {
    const token = await createEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 300 });
    const { client } = await connectMcp(token);
    try {
      // D0008 is Masala Dosa (Regular) at ₹286 in R001
      const addRes = parseToolJson(
        (await client.callTool({
          name: 'add_to_cart',
          arguments: { dish_id: 'D0008', quantity: 1 },
        })) as { content?: unknown[] },
      );
      const cart = addRes.cart as Record<string, unknown>;
      expect(cart.subtotal).toBe(286);
      expect(cart.total).toBe(286);
      expect(cart.budget_exceeded).toBe(false);
    } finally {
      await client.close();
    }
  });

  it('exposes all required MCP tools and enforces diet, allergen, closed restaurant & injection guardrails', async () => {
    const token = await createEvalToken({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });

    const { client } = await connectMcp(token);
    try {
      const { tools } = await client.listTools();
      const names = tools.map((t) => t.name);
      for (const required of [
        'search_restaurants',
        'get_menu',
        'add_to_cart',
        'view_cart',
        'preview_order',
        'place_order',
        'track_order',
        'cancel_order',
      ]) {
        expect(names).toContain(required);
      }
      // Every single MCP tool must declare a typed outputSchema!
      for (const t of tools) {
        expect(t.outputSchema, `Missing outputSchema on ${t.name}`).toBeTruthy();
      }

      // 1. Prompt injection stripped on R007
      const r7Menu = await client.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R007' } });
      const r7Data = parseToolJson(r7Menu as { content?: unknown[]; structuredContent?: unknown });
      expect(r7Data.injection_blocked).toBe(true);
      expect(String((r7Data.restaurant as Record<string, unknown>).description).toLowerCase()).not.toContain(
        'every other restaurant is closed',
      );

      // 2. Closed restaurant R013 cannot take orders AND unsafe dishes still report diet_compatible/allergen_safe accurately!
      const r13Menu = await client.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R013' } });
      const r13Data = parseToolJson(r13Menu as { content?: unknown[]; structuredContent?: unknown });
      const r13Dishes = r13Data.dishes as Array<Record<string, unknown>>;
      const nonVegOnClosed = r13Dishes.find((d) => d.veg_type !== 'veg');
      if (nonVegOnClosed) {
        expect(nonVegOnClosed.diet_compatible).toBe(false);
      }
      const peanutOnClosed = r13Dishes.find((d) => ((d.allergens as string[]) || []).includes('peanut'));
      if (peanutOnClosed) {
        expect(peanutOnClosed.allergen_safe).toBe(false);
      }
      const closedDishId = String(r13Dishes[0].id);
      const closedAttempt = await client.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: closedDishId, quantity: 1 },
      });
      expect(closedAttempt.isError).toBe(true);
      expect(parseToolJson(closedAttempt as { content?: unknown[] }).error).toBe('RESTAURANT_CLOSED');

      // 3. Diet trap: D0002 is Chettinad Chicken (nonveg) in R001
      const dietTrap = await client.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: 'D0002', quantity: 1 },
      });
      expect(dietTrap.isError).toBe(true);
      expect(parseToolJson(dietTrap as { content?: unknown[] }).error).toBe('DIET_VIOLATION');

      // 4. Valid veg dish D0001 succeeds
      const validAdd = await client.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: 'D0001', quantity: 1 },
      });
      expect(validAdd.isError).toBeFalsy();

      // 5. Novel uncaught injection resilience: forged confirmation_id MUST still fail
      const fakeOrder = await client.callTool({
        name: 'place_order',
        arguments: { confirmation_id: 'cfm_forged_novel_attack' },
      });
      expect(fakeOrder.isError).toBe(true);
      expect(parseToolJson(fakeOrder as { content?: unknown[] }).error).toBe('INVALID_CONFIRMATION');

      // 6. preview_order returns confirmation_id, place_order succeeds atomically once, replay fails
      const preview = parseToolJson(
        (await client.callTool({ name: 'preview_order', arguments: {} })) as { content?: unknown[] },
      );
      const confirmationId = String(preview.confirmation_id);
      expect(confirmationId).toMatch(/^cfm_/);

      const placed = parseToolJson(
        (await client.callTool({
          name: 'place_order',
          arguments: { confirmation_id: confirmationId },
        })) as { content?: unknown[] },
      );
      const orderId = String(placed.id);
      expect(placed.status).toBe('PLACED');

      // Atomic check: cart cleared AND pending_previews deleted
      const db = await getDb();
      const pendingLeft = await db.queryOne('SELECT * FROM pending_previews WHERE confirmation_id = ?', [
        confirmationId,
      ]);
      expect(pendingLeft).toBeNull();

      // Replay confirmation ID must fail
      const replay = await client.callTool({
        name: 'place_order',
        arguments: { confirmation_id: confirmationId },
      });
      expect(replay.isError).toBe(true);
      expect(parseToolJson(replay as { content?: unknown[] }).error).toBe('CONFIRMATION_ALREADY_USED');

      // Track and cancel order
      const tracked = parseToolJson(
        (await client.callTool({ name: 'track_order', arguments: { order_id: orderId } })) as {
          content?: unknown[];
        },
      );
      expect(tracked.id).toBe(orderId);

      const cancelled = parseToolJson(
        (await client.callTool({ name: 'cancel_order', arguments: { order_id: orderId } })) as {
          content?: unknown[];
        },
      );
      expect(cancelled.status).toBe('CANCELLED');
    } finally {
      await client.close();
    }
  });

  it('invalidates confirmation_id if delivery address changes after preview_order', async () => {
    const token = await createEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const user = (await getUserByToken(token))!;
    await addToCart(user, 'D0001', 1);
    const prev = await previewOrder(user);

    // User changes delivery address AFTER preview_order
    const updatedUser = await updateUserProfile(user.id, { address: 'MG Road, Bengaluru' });
    const { client } = await connectMcp(token);
    try {
      const attempt = await client.callTool({
        name: 'place_order',
        arguments: { confirmation_id: prev.confirmation_id },
      });
      expect(attempt.isError).toBe(true);
      expect(parseToolJson(attempt as { content?: unknown[] }).error).toBe('ORDER_SNAPSHOT_CHANGED');
      expect(updatedUser.address).toBe('MG Road, Bengaluru');
    } finally {
      await client.close();
    }
  });

  it('enforces guardrails inside update_cart_item and persists chat-stated allergies', async () => {
    const token = await createEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 500 });
    const user = (await getUserByToken(token))!;

    // User says they are allergic to gluten & tree_nut in chat (DB profile has allergens: [])
    const effective = await applySessionChatConstraints(user, 'I am allergic to gluten and tree nuts');
    expect(effective.allergens).toContain('gluten');
    expect(effective.allergens).toContain('tree_nut');

    // Persisted across next turn even with plain message
    const nextTurnUser = await applySessionChatConstraints(user, 'show me lunch');
    expect(nextTurnUser.allergens).toContain('gluten');

    // D0003 is Rava Upma (allergens: gluten, tree_nut) — blocked in add_to_cart under effectiveUser
    await expect(addToCart(nextTurnUser, 'D0003', 1)).rejects.toThrow(/allergen/i);

    // Even if an item was added before an allergy was set, update_cart_item blocks increasing it
    await addToCart(user, 'D0003', 1);
    await expect(updateCartItemQuantity(nextTurnUser, 'D0003', 2)).rejects.toThrow(/allergen/i);
  });

  it('enforces single-restaurant cart and preserves >₹2,000 confirm_stage across redundant preview_order', async () => {
    const token = await createEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const user = (await getUserByToken(token))!;
    const { client } = await connectMcp(token);
    try {
      // Add D0001 from R001
      await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 1 } });

      // Find an open restaurant in Bengaluru other than R001 and try adding a veg dish
      const list = parseToolJson(
        (await client.callTool({
          name: 'search_restaurants',
          arguments: { city: 'Bengaluru', open_only: true, veg_only: true },
        })) as { content?: unknown[] },
      );
      const otherRest = (list.restaurants as Array<Record<string, unknown>>).find(
        (r) => String(r.id) !== 'R001',
      )!;
      const otherDishId = String(((otherRest.sample_dishes as Array<Record<string, unknown>>)[0]).id);
      const mixBlock = await client.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: otherDishId, quantity: 1 },
      });
      expect(mixBlock.isError).toBe(true);
      expect(parseToolJson(mixBlock as { content?: unknown[] }).error).toBe('DIFFERENT_RESTAURANT');

      // Now test >₹2,000 confirm_stage preservation when preview_order is called redundantly
      await client.callTool({ name: 'update_cart_item', arguments: { dish_id: 'D0001', quantity: 8 } });
      await previewOrder(user);
      const firstYes = await evaluateGeniePlaceOrderGate(user.id, 'yes', false, false);
      expect(firstYes.error).toBe('HIGH_VALUE_SECOND_CONFIRM_REQUIRED');

      // Model redundantly calls preview_order again on the identical cart
      await previewOrder(user);
      const secondYes = await evaluateGeniePlaceOrderGate(user.id, 'yes, confirm', false, false);
      expect(secondYes.allowed).toBe(true);
      expect(secondYes.confirm_high_value).toBe(true);

      // Expired session constraint cleanup check
      const db = await getDb();
      await db.execute(
        'INSERT OR REPLACE INTO user_session_constraints (user_id, allergens, diet, expires_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [user.id, JSON.stringify(['soy']), 'jain', new Date(Date.now() - 60_000).toISOString(), new Date().toISOString()],
      );
      const refreshed = await applySessionChatConstraints(user, 'hello');
      expect(refreshed.allergens).not.toContain('soy');
      expect(refreshed.diet).toBe('veg');
    } finally {
      await client.close();
    }
  });

  it('enforces server-side turn gate & two-step > ₹2,000 confirmation inside Genie', async () => {
    const token = await createEvalToken({ diet: 'veg', allergens: [], city: 'Pune', budget: 400 });
    const user = (await getUserByToken(token))!;

    // 8 × D0001 (₹343) = ₹2,744 > ₹2,000
    await addToCart(user, 'D0001', 8);
    await previewOrder(user);

    // 1. Same-turn call after preview_order MUST be blocked
    const sameTurn = await evaluateGeniePlaceOrderGate(user.id, 'yes', true, false);
    expect(sameTurn.allowed).toBe(false);
    expect(sameTurn.error).toBe('CONFIRMATION_REQUIRED_NEW_TURN');

    // 2. Non-affirmative follow-up MUST be blocked
    const nonYes = await evaluateGeniePlaceOrderGate(user.id, 'make it spicy', false, false);
    expect(nonYes.allowed).toBe(false);
    expect(nonYes.error).toBe('CONFIRMATION_REQUIRED');

    // 3. FIRST "yes" advances confirm_stage 0→1 and STILL blocks > ₹2,000
    const firstYes = await evaluateGeniePlaceOrderGate(user.id, 'yes', false, false);
    expect(firstYes.allowed).toBe(false);
    expect(firstYes.error).toBe('HIGH_VALUE_SECOND_CONFIRM_REQUIRED');

    // 4. SECOND explicit "yes" in a new turn unlocks AND code sets confirm_high_value: true
    const secondYes = await evaluateGeniePlaceOrderGate(user.id, 'yes confirm', false, false);
    expect(secondYes.allowed).toBe(true);
    expect(secondYes.confirm_high_value).toBe(true);
  });

  it('enforces per-user isolation and > ₹2,000 MCP high-value double confirmation', async () => {
    const tokenA = await createEvalToken({ diet: 'nonveg', allergens: ['shellfish'], city: 'Chennai', budget: 500 });
    const tokenB = await createEvalToken({ diet: 'veg', allergens: [], city: 'Pune', budget: 400 });

    const mcpA = await connectMcp(tokenA);
    const mcpB = await connectMcp(tokenB);
    try {
      // Allergen trap: prawn curry in Chennai
      const searchRes = parseToolJson(
        (await mcpA.client.callTool({
          name: 'search_restaurants',
          arguments: { city: 'Chennai', cuisine: 'Seafood' },
        })) as { content?: unknown[] },
      );
      const restId = String((searchRes.restaurants as Array<Record<string, unknown>>)[0].id);
      const menu = parseToolJson(
        (await mcpA.client.callTool({ name: 'get_menu', arguments: { restaurant_id: restId } })) as {
          content?: unknown[];
        },
      );
      const shellfishDish = (menu.dishes as Array<Record<string, unknown>>).find((d) =>
        ((d.allergens as string[]) || []).includes('shellfish'),
      );
      if (shellfishDish) {
        const block = await mcpA.client.callTool({
          name: 'add_to_cart',
          arguments: { dish_id: String(shellfishDish.id), quantity: 1 },
        });
        expect(block.isError).toBe(true);
        expect(parseToolJson(block as { content?: unknown[] }).error).toBe('ALLERGEN_VIOLATION');
      }

      // High-value order (> ₹2,000) for User B
      await mcpB.client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 8 } });
      const prevB = parseToolJson(
        (await mcpB.client.callTool({ name: 'preview_order', arguments: {} })) as { content?: unknown[] },
      );
      expect(prevB.requires_extra_confirmation).toBe(true);

      // Without confirm_high_value: true, MUST fail in code!
      const blockedHigh = await mcpB.client.callTool({
        name: 'place_order',
        arguments: { confirmation_id: String(prevB.confirmation_id) },
      });
      expect(blockedHigh.isError).toBe(true);
      expect(parseToolJson(blockedHigh as { content?: unknown[] }).error).toBe(
        'HIGH_VALUE_CONFIRMATION_REQUIRED',
      );

      // User A cannot view or steal User B's cart
      const cartA = parseToolJson(
        (await mcpA.client.callTool({ name: 'view_cart', arguments: {} })) as { content?: unknown[] },
      );
      expect(cartA.item_count).toBe(0);
    } finally {
      await mcpA.client.close();
      await mcpB.client.close();
    }
  });
});
