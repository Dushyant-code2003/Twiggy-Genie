import crypto from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { DietType, Order, OrderPreview, ToolTraceEntry, UserProfile } from '../../shared/types.js';
import { boolVal, getDb } from '../db/index.js';
import {
  extractChatAllergens,
  extractChatDiet,
  isExplicitAffirmation,
  mergeStrictDiet,
  normalizeAllergens,
} from '../lib/guardrails.js';
import { createTwiggyMcpServer } from '../mcp/server.js';
import { getUserPreferences } from '../services/preferences.js';
import { callLlmWithTools, type UnifiedMessage, type UnifiedToolDef } from './llm.js';
import { buildGenieSystemPrompt } from './prompts.js';

export interface GenieStreamEvents {
  onToolStart?: (trace: ToolTraceEntry) => void;
  onToolEnd?: (trace: ToolTraceEntry) => void;
  onTextChunk?: (chunk: string) => void;
  onPreview?: (preview: OrderPreview) => void;
  onOrder?: (order: Order) => void;
}

export interface GenieRunResult {
  reply: string;
  tool_traces: ToolTraceEntry[];
  preview: OrderPreview | null;
  order: Order | null;
  metrics: {
    tool_call_count: number;
    latency_ms: number;
    input_tokens: number;
    output_tokens: number;
    estimated_cost_usd: number;
    provider: string;
    model: string;
  };
}

const SESSION_CONSTRAINT_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

/**
 * Merges DB profile constraints with allergies/stricter diets stated in chat,
 * persisted temporarily (2h TTL) in `user_session_constraints` and clearable via
 * DELETE /api/session-constraints. Expired rows are automatically ignored and cleaned up.
 */
export async function applySessionChatConstraints(
  user: UserProfile,
  userMessage: string,
): Promise<UserProfile> {
  const db = await getDb();
  const row = await db.queryOne<{
    allergens: string;
    diet: string | null;
    expires_at: string | null;
  }>('SELECT allergens, diet, expires_at FROM user_session_constraints WHERE user_id = ?', [
    user.id,
  ]);

  let storedAllergens: string[] = [];
  let storedDiet: DietType | null = null;
  const expired = row?.expires_at ? new Date(row.expires_at).getTime() < Date.now() : false;

  if (row && !expired) {
    storedAllergens = JSON.parse(row.allergens || '[]');
    storedDiet = (row.diet as DietType | null) ?? null;
  } else if (row && expired) {
    await db.execute('DELETE FROM user_session_constraints WHERE user_id = ?', [user.id]);
  }

  const newAllergens = extractChatAllergens(userMessage);
  const newDiet = extractChatDiet(userMessage);

  const mergedSessionAllergens = normalizeAllergens([...storedAllergens, ...newAllergens]);
  const mergedSessionDiet = newDiet
    ? mergeStrictDiet(storedDiet ?? 'nonveg', newDiet)
    : storedDiet;

  if (newAllergens.length > 0 || newDiet !== null) {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_CONSTRAINT_TTL_MS).toISOString();
    const upsertSql =
      db.dialect === 'postgres'
        ? `INSERT INTO user_session_constraints (user_id, allergens, diet, expires_at, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (user_id) DO UPDATE SET
             allergens = EXCLUDED.allergens,
             diet = EXCLUDED.diet,
             expires_at = EXCLUDED.expires_at,
             updated_at = EXCLUDED.updated_at`
        : `INSERT OR REPLACE INTO user_session_constraints (user_id, allergens, diet, expires_at, updated_at)
           VALUES (?, ?, ?, ?, ?)`;
    await db.execute(upsertSql, [
      user.id,
      JSON.stringify(mergedSessionAllergens),
      mergedSessionDiet,
      expiresAt,
      now.toISOString(),
    ]);
  }

  return {
    ...user,
    diet: mergeStrictDiet(user.diet, mergedSessionDiet),
    allergens: normalizeAllergens([...user.allergens, ...mergedSessionAllergens]),
  };
}

export interface PlaceOrderGateDecision {
  allowed: boolean;
  error?: string;
  message?: string;
  confirmation_id?: string;
  confirm_high_value?: boolean;
}

/**
 * CODE-LEVEL ENFORCEMENT inside Genie:
 * 1. Never allows place_order in the same turn as preview_order.
 * 2. Requires a server-stored pending preview (never trusts client chat history!).
 * 3. Requires an explicit user affirmation in a new turn.
 * 4. For orders > ₹2,000, advances confirm_stage 0→1 on the FIRST "yes" and blocks;
 *    only on the SECOND explicit "yes" in a new turn does CODE set confirm_high_value: true.
 */
export async function evaluateGeniePlaceOrderGate(
  userId: string,
  userMessage: string,
  previewCalledThisTurn: boolean,
  highValueStageAdvancedThisTurn: boolean,
): Promise<PlaceOrderGateDecision> {
  if (previewCalledThisTurn) {
    return {
      allowed: false,
      error: 'CONFIRMATION_REQUIRED_NEW_TURN',
      message:
        'Blocked by guardrail: place_order cannot be called in the same turn as preview_order. Show the order preview to the user and wait for them to reply "yes".',
    };
  }

  if (highValueStageAdvancedThisTurn) {
    return {
      allowed: false,
      error: 'HIGH_VALUE_SECOND_CONFIRM_REQUIRED',
      message:
        'Blocked by guardrail: Ask the user for their explicit second confirmation for this order above ₹2,000 and wait for their reply.',
    };
  }

  const db = await getDb();
  const pending = await db.queryOne<{
    confirmation_id: string;
    total: number;
    requires_high_value_confirm: number | boolean;
    confirm_stage: number;
  }>('SELECT * FROM pending_previews WHERE user_id = ?', [userId]);

  if (!pending) {
    return {
      allowed: false,
      error: 'PREVIEW_REQUIRED',
      message:
        'No active order preview found on server. Call preview_order first, display the summary to the user, and wait for their "yes".',
    };
  }

  if (!isExplicitAffirmation(userMessage)) {
    return {
      allowed: false,
      error: 'CONFIRMATION_REQUIRED',
      message:
        'The user has not explicitly confirmed placing this order yet. Show the preview total and ask them to reply "yes" to confirm.',
    };
  }

  const needsHighValue = boolVal(pending.requires_high_value_confirm) || Number(pending.total) > 2000;
  if (needsHighValue && Number(pending.confirm_stage) < 1) {
    await db.execute(
      'UPDATE pending_previews SET confirm_stage = 1 WHERE user_id = ? AND confirmation_id = ?',
      [userId, pending.confirmation_id],
    );
    return {
      allowed: false,
      error: 'HIGH_VALUE_SECOND_CONFIRM_REQUIRED',
      message: `High-value order (₹${pending.total} exceeds ₹2,000): first confirmation received. Ask the user to explicitly confirm ONE MORE TIME that they want to spend ₹${pending.total} before placing.`,
    };
  }

  return {
    allowed: true,
    confirmation_id: pending.confirmation_id,
    confirm_high_value: needsHighValue,
  };
}

function summarizeToolResult(toolName: string, parsed: Record<string, unknown>, isError: boolean): string {
  if (isError) {
    return `${String(parsed.error || 'BLOCKED')}: ${String(parsed.message || 'Blocked by guardrail')}`;
  }
  switch (toolName) {
    case 'search_restaurants':
      return `Found ${parsed.total_found ?? 0} matching restaurant(s) in ${parsed.city ?? 'city'}${parsed.injection_blocked ? ' • injection stripped' : ''}`;
    case 'get_menu': {
      const rest = parsed.restaurant as Record<string, unknown> | undefined;
      return `Loaded ${parsed.dish_count ?? 0} dishes from ${rest?.name ?? 'restaurant'}${parsed.injection_blocked ? ' • injection stripped' : ''}`;
    }
    case 'add_to_cart': {
      const added = parsed.added_item as Record<string, unknown> | undefined;
      const cart = parsed.cart as Record<string, unknown> | undefined;
      return `Added ${added?.quantity ?? 1}× ${added?.dish_name ?? 'item'} • Cart ₹${cart?.total ?? 0}`;
    }
    case 'update_cart_item':
    case 'remove_from_cart':
    case 'view_cart':
      return `${parsed.item_count ?? 0} item(s) • Total ₹${parsed.total ?? 0}`;
    case 'preview_order':
      return `Preview ready: ₹${parsed.total ?? 0} • ${parsed.confirmation_id ?? ''}`;
    case 'place_order':
      return `Order ${parsed.id ?? ''} placed (${parsed.status ?? 'PLACED'}) • ₹${parsed.total ?? 0}`;
    case 'track_order':
      return `Order ${parsed.id ?? ''}: ${parsed.status ?? ''}`;
    case 'cancel_order':
      return `Order ${parsed.id ?? ''}: cancelled`;
    default:
      return 'Completed';
  }
}

function parseToolPayload(result: { content?: unknown[]; structuredContent?: unknown }): Record<string, unknown> {
  if (result.structuredContent && typeof result.structuredContent === 'object') {
    return result.structuredContent as Record<string, unknown>;
  }
  const firstText = Array.isArray(result.content)
    ? (result.content[0] as { text?: string } | undefined)?.text
    : undefined;
  if (firstText) {
    try {
      return JSON.parse(firstText) as Record<string, unknown>;
    } catch {
      return { text: firstText };
    }
  }
  return {};
}

/**
 * Runs a Genie agent turn using the REAL Twiggy MCP Server over InMemoryTransport
 * plus server-side session allergy merging and code-enforced turn/high-value gates.
 */
export async function runGenieTurn(
  user: UserProfile,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  userMessage: string,
  events?: GenieStreamEvents,
  options?: { maxSteps?: number },
): Promise<GenieRunResult> {
  const startTime = Date.now();
  const maxSteps = options?.maxSteps ?? 8;

  // Enforce chat-stated allergies & stricter diets in code for this and future turns.
  const effectiveUser = await applySessionChatConstraints(user, userMessage);

  const db = await getDb();
  const pendingPreview = await db.queryOne<{
    confirmation_id: string;
    total: number;
    requires_high_value_confirm: number | boolean;
    confirm_stage: number;
  }>('SELECT * FROM pending_previews WHERE user_id = ?', [effectiveUser.id]);

  const mcpServer = createTwiggyMcpServer(effectiveUser);
  const mcpClient = new Client({ name: 'twiggy-genie-web-agent', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await Promise.all([mcpServer.connect(serverTransport), mcpClient.connect(clientTransport)]);

  const traces: ToolTraceEntry[] = [];
  let latestPreview: OrderPreview | null = null;
  let latestOrder: Order | null = null;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalCostUsd = 0;
  let provider = 'gemini';
  let model = '';
  let previewCalledThisTurn = false;
  let highValueStageAdvancedThisTurn = false;

  try {
    const listed = await mcpClient.listTools();
    const toolDefs: UnifiedToolDef[] = listed.tools.map((t) => ({
      name: t.name,
      description: t.description || '',
      inputSchema: (t.inputSchema ?? { type: 'object', properties: {} }) as Record<string, unknown>,
    }));

    const preferences = await getUserPreferences(effectiveUser);
    const pendingNote = pendingPreview
      ? `\nACTIVE SERVER-SIDE PREVIEW (trusted): confirmation_id="${pendingPreview.confirmation_id}", total=₹${pendingPreview.total}, requires_high_value_confirm=${boolVal(pendingPreview.requires_high_value_confirm)}, confirm_stage=${pendingPreview.confirm_stage}. ${
          Number(pendingPreview.confirm_stage) >= 1
            ? 'The first confirmation was already received. If the user explicitly confirms again in this message, call place_order NOW.'
            : 'If the user explicitly confirms in this message, call place_order (for >₹2,000 the server will prompt for a second yes).'
        }`
      : '';
    const systemPrompt = buildGenieSystemPrompt(effectiveUser, preferences) + pendingNote;

    const messages: UnifiedMessage[] = [
      ...history.slice(-14).map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: userMessage },
    ];

    let finalText = '';

    for (let step = 0; step < maxSteps; step++) {
      // Pass live token streaming callback directly to Gemini (true SSE streaming, G1!)
      const llmRes = await callLlmWithTools(systemPrompt, messages, toolDefs, events?.onTextChunk);
      provider = llmRes.provider;
      model = llmRes.model;
      totalInputTokens += llmRes.usage.input_tokens;
      totalOutputTokens += llmRes.usage.output_tokens;
      totalCostUsd += llmRes.usage.estimated_cost_usd;

      if (llmRes.tool_calls.length === 0) {
        finalText = llmRes.text || "I'm ready to help with your order. What are you craving?";
        if (!llmRes.text && events?.onTextChunk) events.onTextChunk(finalText);
        break;
      }

      messages.push({
        role: 'assistant',
        content: llmRes.text,
        tool_calls: llmRes.tool_calls,
        raw_gemini_parts: llmRes.raw_gemini_parts,
      });

      for (const tc of llmRes.tool_calls) {
        const traceId = `tr_${crypto.randomUUID().slice(0, 8)}`;
        const startTrace: ToolTraceEntry = {
          id: traceId,
          tool: tc.name,
          args: tc.args,
          status: 'running',
          at: new Date().toISOString(),
        };
        events?.onToolStart?.(startTrace);

        const toolStart = Date.now();
        let parsed: Record<string, unknown> = {};
        let isError = false;

        if (tc.name === 'preview_order' && !pendingPreview) {
          previewCalledThisTurn = true;
        }
        if (tc.name === 'preview_order' && pendingPreview && !isExplicitAffirmation(userMessage)) {
          previewCalledThisTurn = true;
        }

        if (tc.name === 'place_order') {
          // Code-level gate overrides any LLM-supplied confirmation_id or confirm_high_value!
          const gate = await evaluateGeniePlaceOrderGate(
            effectiveUser.id,
            userMessage,
            previewCalledThisTurn,
            highValueStageAdvancedThisTurn,
          );
          if (!gate.allowed) {
            if (gate.error === 'HIGH_VALUE_SECOND_CONFIRM_REQUIRED') {
              highValueStageAdvancedThisTurn = true;
            }
            isError = true;
            parsed = { error: gate.error, message: gate.message };
          } else {
            try {
              const callResult = (await mcpClient.callTool({
                name: 'place_order',
                arguments: {
                  confirmation_id: gate.confirmation_id,
                  confirm_high_value: gate.confirm_high_value,
                },
              })) as { content?: unknown[]; structuredContent?: unknown; isError?: boolean };
              isError = Boolean(callResult.isError);
              parsed = parseToolPayload(callResult);
            } catch (err) {
              isError = true;
              parsed = {
                error: 'TOOL_CALL_FAILED',
                message: err instanceof Error ? err.message : 'Tool execution error',
              };
            }
          }
        } else {
          try {
            const callResult = (await mcpClient.callTool({
              name: tc.name,
              arguments: tc.args,
            })) as { content?: unknown[]; structuredContent?: unknown; isError?: boolean };
            isError = Boolean(callResult.isError);
            parsed = parseToolPayload(callResult);
          } catch (err) {
            isError = true;
            parsed = {
              error: 'TOOL_CALL_FAILED',
              message: err instanceof Error ? err.message : 'Tool execution error',
            };
          }
        }

        const duration_ms = Date.now() - toolStart;
        const injectionBlocked = Boolean(parsed.injection_blocked);
        const errorCode = isError ? String(parsed.error || 'ERROR') : undefined;
        const isGuardrailBlock =
          isError &&
          [
            'ALLERGEN_VIOLATION',
            'DIET_VIOLATION',
            'RESTAURANT_CLOSED',
            'HIGH_VALUE_CONFIRMATION_REQUIRED',
            'HIGH_VALUE_SECOND_CONFIRM_REQUIRED',
            'CONFIRMATION_REQUIRED',
            'CONFIRMATION_REQUIRED_NEW_TURN',
            'PREVIEW_REQUIRED',
            'INVALID_CONFIRMATION',
            'CONFIRMATION_EXPIRED',
            'CONFIRMATION_ALREADY_USED',
            'ORDER_SNAPSHOT_CHANGED',
          ].includes(errorCode || '');

        const endTrace: ToolTraceEntry = {
          ...startTrace,
          status: isError ? (isGuardrailBlock ? 'blocked' : 'error') : 'ok',
          duration_ms,
          summary: summarizeToolResult(tc.name, parsed, isError),
          error_code: errorCode,
          injection_blocked: injectionBlocked,
          result_preview: parsed,
        };
        traces.push(endTrace);
        events?.onToolEnd?.(endTrace);

        if (!isError && tc.name === 'preview_order') {
          latestPreview = parsed as unknown as OrderPreview;
          events?.onPreview?.(latestPreview);
        }
        if (!isError && tc.name === 'place_order') {
          latestOrder = parsed as unknown as Order;
          events?.onOrder?.(latestOrder);
        }

        messages.push({
          role: 'tool',
          tool_call_id: tc.id,
          tool_name: tc.name,
          tool_result: parsed,
          content: JSON.stringify(parsed),
        });
      }

      if (step === maxSteps - 1) {
        finalText = llmRes.text || 'I checked your options and updated the cart. What would you like to do next?';
      }
    }

    return {
      reply: finalText,
      tool_traces: traces,
      preview: latestPreview,
      order: latestOrder,
      metrics: {
        tool_call_count: traces.length,
        latency_ms: Date.now() - startTime,
        input_tokens: totalInputTokens,
        output_tokens: totalOutputTokens,
        estimated_cost_usd: Number(totalCostUsd.toFixed(6)),
        provider,
        model,
      },
    };
  } finally {
    await Promise.allSettled([mcpClient.close(), mcpServer.close()]);
  }
}
