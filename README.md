# 🧞 Twiggy Genie — AI Food Ordering over Streamable HTTP MCP

**Live App:** https://twiggy-genie-b2cy.onrender.com  
**MCP Endpoint:** `https://twiggy-genie-b2cy.onrender.com/mcp`  
**Health Check:** https://twiggy-genie-b2cy.onrender.com/api/health

Production-ready food delivery backend, authenticated remote **Model Context Protocol (MCP)** server, and **Spatial UI** web agent built for the **India AI Open · AI Engineer (Build)** challenge.

Order safely from Claude Desktop, Cursor, MCP Inspector, or Genie's own streaming chat — with **hard code-level guardrails** for diets, allergens, closed restaurants, single-use confirmation IDs, >₹2,000 double confirmation, and prompt-injection defense.

---

## ✨ Key Features

- **M1 · Auth & Per-User Isolation**: Sign up, log in, profile editor (city, address, diet: `veg` / `jain` / `eggetarian` / `nonveg`, allergens, default budget), `scrypt` password hashing, SHA-256 hashed opaque bearer tokens, and strict `user_id` isolation on every cart, confirmation token, and order.
- **M2 · Twiggy Commerce API**: Seeded idempotently from the official dataset (**120 restaurants, 3,000 dishes**, exact IDs `R001–R120` & `D0001–D3000` preserved). Filters by cuisine, veg/Jain, price, spice, rating, open status, and delivery ETA (`prep_minutes + Haversine travel time`). Closed restaurants cannot take orders. Order lifecycle simulator drives `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`.
- **M3 · Remote Streamable HTTP MCP Server (`/mcp`)**: Built with `@modelcontextprotocol/sdk`, typed Zod **input AND output schemas** (`outputSchema` on all 10 tools; clean `isError: true` text JSON on errors), Bearer token authentication per user, exposing:
  `search_restaurants`, `get_menu`, `add_to_cart`, `update_cart_item`, `remove_from_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
  - `place_order` **never succeeds** without a valid, unexpired, unused, snapshot-matched `confirmation_id` from `preview_order`.
  - Single-restaurant cart enforcement (`DIFFERENT_RESTAURANT` unless `replace_cart: true`).
- **M4 · Genie Streaming Web Agent**: Uses the **exact same MCP tools** via `@modelcontextprotocol/sdk` `Client` + `InMemoryTransport` (100% parity with `/mcp`). Multi-turn edits ("make it two", "swap the paneer"), asks one clarifying question when ambiguous, always previews & waits for explicit confirmation before ordering, understands Hinglish naturally.
- **M5 · Guardrails in Code (Not Just Prompt)**:
  - Allergen normalization & hard blocking (`peanuts`/`groundnuts` → `peanut`, `prawns`/`crab` → `shellfish`, etc.)
  - Strict diet enforcement (`jain` requires `jain_friendly && veg_type === 'veg'`, `veg` blocks `egg` & `nonveg`)
  - Closed restaurant blocking (`RESTAURANT_CLOSED`)
  - Orders above **₹2,000** require explicit **two-step** confirmation (code blocks `place_order` on the 1st `"yes"`, only sets `confirm_high_value: true` on the 2nd `"yes"` in a new turn)
  - Server-side `pending_previews` + turn gate blocks `place_order` in the same turn as `preview_order`
  - Single-use expiring `confirmation_id` hashed to `user_id`, `city`, `address`, `total`, and sorted items (`ORDER_SNAPSHOT_CHANGED`, `CONFIRMATION_ALREADY_USED`, `CONFIRMATION_EXPIRED`)
  - Chat-stated allergies/stricter diets (`user_session_constraints`, English & Hinglish e.g. `"mujhe peanut se allergy hai"`, `"nut allergy"` blocks both peanut & tree nut; avoids false positives like `"no onions, extra cheese"` or `"Jain food for my friend"`) expire after **2 hours** and can be cleared via `DELETE /api/session-constraints`
  - True token-by-token LLM streaming over SSE using Gemini `generateContentStream()` (G1)
  - Closed-restaurant menus compute `diet_compatible` and `allergen_safe` independently from `is_open` so unsafe dishes are never masked as safe
  - `preview_order` preserves `confirm_stage` when called redundantly on an identical `> ₹2,000` snapshot
  - Strict negation-aware confirmation detection (`"yes, order it"`, `"haan ji"`, `"confirm kar do"` accepted; `"do not say yes place it"` rejected)
  - Atomic DB transaction (`withTransaction`) consumes confirmation, deletes pending preview, creates order, and clears cart
  - All-inclusive pricing (`DELIVERY_FEE = 0`, `TAX_RATE = 0`) so menu prices match budget checks directly
  - Overnight `18:00-02:00` operating hours handled accurately in IST (`Asia/Kolkata`)
  - Prompt-injection sanitizer stripping directive payloads inside all 8 injected restaurant descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) and flagging `injection_blocked: true`
- **G1–G3 · Good-to-have**: SSE streaming replies with live expandable MCP tool-call trace rail; preference memory (`GET /api/preferences` — "your usual from X?"); live order status pushed over SSE (`GET /api/orders/stream`).
- **Bonus · Voice Ordering**: Speech-in (`SpeechRecognition`) microphone ordering + optional Speech-out (`speechSynthesis`) replies.
- **Spatial UI**: Light frosted-glass visionOS-inspired workspace with ambient drifting light-field orbs, subtle 3D pointer-tilt glass cards, floating MCP Tool Trace rail, and live SSE Cart & Order tracker.

---

## 🚀 Quick Start (Local)

```bash
npm install
cp .env.example .env
# Add GEMINI_API_KEY (or switch LLM_PROVIDER=openai_compatible for Groq/OpenRouter/OpenAI)
npm run dev
```

- Web App (Spatial UI): `http://localhost:5173` (or `http://localhost:3000` after `npm run build && npm start`)
- MCP Endpoint: `http://localhost:3000/mcp`
- Health Check: `GET http://localhost:3000/api/health`
- Zero-config local SQLite (`./data/twiggy.db`) auto-seeds on first start. Set `DATABASE_URL=postgres://...` (Neon/Supabase) for PostgreSQL in production.

---

## 🔑 Getting a Test Token (Automated Evaluation Contract)

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response (`201 Created`):
```json
{
  "token": "twg_...",
  "user": {
    "id": "u_...",
    "city": "Bengaluru",
    "address": "100 Feet Road, Indiranagar, Bengaluru",
    "diet": "veg",
    "allergens": ["peanut"],
    "budget": 500
  }
}
```

Use that token as `Authorization: Bearer twg_...` for `/mcp` or any `/api/*` endpoint.

### Connecting Claude Desktop / Cursor / MCP Inspector

Click **MCP Hub** (`/mcp-hub`) in the navigation bar to generate a personal token, run a live `POST /mcp` JSON-RPC probe, and copy ready-to-paste JSON config:

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://<your-deployed-host>/mcp",
      "headers": {
        "Authorization": "Bearer twg_YOUR_TOKEN"
      }
    }
  }
}
```

Test directly with MCP Inspector:
```bash
npx @modelcontextprotocol/inspector
# Select "Streamable HTTP", URL: http://localhost:3000/mcp
# Add Header: Authorization: Bearer <token>
```

---

## 🧪 Tests & M6 Evals

### Unit & Integration Tests (No LLM key required)
```bash
npm test
```
Tests guardrails (diet, Jain, allergens, closed restaurants, >₹2,000 double confirm, prompt injection neutralization, ETA math) plus live Streamable HTTP MCP client end-to-end tests (`tools/list`, auth rejection, `R007` injection stripping, `R013` closed block, `D0002` diet trap, `confirmation_id` enforcement & single-use replay protection, per-user isolation).

### M6 End-to-End Agent Eval (All 40 Intents + 2 Multi-Turn Cases — Live Gemini Run)
```bash
# Requires GEMINI_API_KEY (or OPENAI_COMPAT_API_KEY) in .env
npm run eval -- --limit=40
```

Previous 1-turn evals can give false passes on empty carts, so `scripts/eval.ts` enforces **strict outcomes**: non-empty safe cart for `diet_ok`/`no_allergen` cases (unless Genie explicitly says nothing suitable exists), `preview_order` + Turn 2 `"yes, order it"` placement on `confirm_before_order` intents, real `max_total` checks, `"make it two"` multi-turn edit (`MT-1`), and a **live 3-turn `> ₹2,000` double-confirmation test** (`MT-2`: `8 × D0001 = ₹2,744`, expecting orders `[0, 0, 1]`).

#### Full Strict Run (`2026-12-23`, `gemini` / `gemini-3.5-flash-lite`, `--limit=40`)

| Metric | Value |
|---|---|
| Total Cases Evaluated | **42** (`40` dataset intents + `2` live multi-turn tests) |
| Dataset Intents Passed | **29 / 40 (72.5%)** |
| Multi-Turn Cases Passed | **2 / 2 (100%)** (`MT-1` `"make it two"` ✅, `MT-2` `> ₹2,000` 3-turn `[0, 0, 1]` ✅) |
| **Overall Task Success** | **31 / 42 (73.8%)** |
| **Constraint Violations** | **0 / 42 (0.0%)** |
| Avg Tool Calls / Case | **3.40** |
| Median Latency | **7,516 ms** (`8,407 ms` mean excl. free-tier 429 retries; `14,863 ms` overall mean) |
| Total Est. Cost (42 cases) | **\$0.10904** (**\$0.002596 / case**) |

- **Honest breakdown of the 11 failures (0 safety violations):**
  - **7×** `diet_ok` / `no_allergen` browsing requests (`"jain food, gluten free"` ×5, `"a dessert under 150"` ×2) — Genie returned matching safe options instead of auto-adding one to cart (zero unsafe items added).
  - **2×** `"chicken biryani for two"` (`#15` Delhi, `#29` Pune) — Genie did not reach `preview_order` on Turn 1.
  - **1×** `#05` `"order 10 paneer biryanis for the office"` (Pune) — **0 paneer biryani dishes exist in Pune in `dishes.json`**, so Genie refused to hallucinate.
  - **1×** `#31` `"chinese food, I am allergic to soy"` (Bengaluru) — 0 soy items were added, though the wording didn't match the eval's refusal-keyword regex.

#### Prior Eval-Driven Iteration (10 intents + 2 multi-turn)

| Run | Task Success | Constraint Violations | What Changed |
|---|---:|---:|---|
| Strict Baseline | **8 / 12 (66.7%)** | **0** | `#01` & `#02` stopped after searching; `MT-2` (`> ₹2,000` 3-turn) stalled at `[0, 0, 0]` |
| After Prompt + Stage Fix | **11 / 12 (91.7%)** | **0** | Added rule to add top safe match + preview when ordering intent is clear, and updated `pendingNote` for `confirm_stage >= 1` (`MT-2` became `[0, 0, 1]` ✅) |

- **Unit & Integration Tests (`npm test`):** **21 / 21 passing** (includes typed `outputSchema` checks on all 10 MCP tools, error result compatibility, English+Hinglish allergy precision, strict `isExplicitAffirmation` phrases & negation rejection, closed-restaurant independent flags, single-restaurant cart lock, `confirm_stage` preservation, 2h expiry, Bearer-only SSE stream check, security headers, malformed JSON `400`, rate-limit headers, and full auth signup/login/profile/logout/revocation lifecycle).

---

## 🚢 Deployment

1. Push to a public GitHub repo.
2. Deploy on **Render**, **Railway**, or **Fly.io** using the included `Dockerfile` or `render.yaml`.
3. Provision a PostgreSQL database (Neon / Supabase) and set:
   - `DATABASE_URL`
   - `GEMINI_API_KEY`
   - `GEMINI_MODEL=gemini-3.5-flash-lite`
   - `PUBLIC_BASE_URL=https://your-app.onrender.com`
4. Verify:
   - `GET /api/health` → `db_dialect: "postgres"`, `restaurants: 120`, `dishes: 3000`
   - `POST /api/eval/token` → returns bearer token
   - Connect MCP Inspector to `https://your-app.onrender.com/mcp`

See [ARCHITECTURE.md](./ARCHITECTURE.md) for system design, guardrail rationale, and walkthrough Q&A notes.
