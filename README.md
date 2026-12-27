# Twiggy Genie 🍛🤖

**Order food safely from any AI assistant over MCP — or from Genie, Twiggy's own streaming web agent.**

* **Live App:** https://twiggy-genie-o11q.onrender.com
* **Live MCP Endpoint (Streamable HTTP):** `https://twiggy-genie-o11q.onrender.com/mcp`
* **Live Eval Token Endpoint:** `POST https://twiggy-genie-o11q.onrender.com/api/eval/token`
* **Live Health Check:** https://twiggy-genie-o11q.onrender.com/api/health

*(Note: Free Render instances sleep after 15 minutes of inactivity and take ~30–50 seconds to wake on the first request.)*

Built for **India AI Open Round 2 (Build)** as a single, readable TypeScript application combining:
1. **Twiggy Commerce API** (`/api/*`): 120 restaurants, 3,000 dishes across 6 Indian cities, auth, profiles, distance-based ETA, closed-restaurant blocking, and a timestamp-driven order status simulator.
2. **Remote Streamable HTTP MCP Server** (`/mcp`): Authenticated per user via Bearer token, exposing all 8 required tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) plus cart-editing helpers (`update_cart_item`, `remove_from_cart`, `clear_cart`).
3. **Genie Web Agent** (`/` + `/api/chat`): Streaming chat with visible tool-call traces, live cart panel, SSE live order tracking, preference memory, time-of-day suggestions, Hinglish support, and Web Speech API voice input/output.

---

## Quick Start (Local)

**Requirements:** Node.js `>= 22.5.0` (uses built-in `node:sqlite`, zero native compilation!)

```bash
npm install
cp .env.example .env      # add your GEMINI_API_KEY for live Genie chat & M6 evals
npm run build
npm start                 # serves UI + REST API + /mcp on http://localhost:3001
```

For hot-reload development:
```bash
npm run dev               # Express API/MCP on :3001 + Vite React UI on :5173
```

Run automated guardrail & MCP integration tests:
```bash
npm test
```

Run the M6 evaluation suite (all 40 intents by default, or `--limit=25`):
```bash
npm run eval
npm run eval -- --limit=25
```

---

## Getting a Test Token (`POST /api/eval/token`)

Every automated test or external MCP client needs a per-user bearer token:

```bash
curl -X POST https://twiggy-genie-o11q.onrender.com/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Supported `diet` values: `"veg"` | `"jain"` | `"eggetarian"` | `"nonveg"`.

Response (`201 Created`):
```json
{
  "token": "tw_...",
  "user_id": "usr_...",
  "profile": {
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500,
    "address": "Indiranagar, 100 Feet Road, Bengaluru"
  }
}
```

Use that token as `Authorization: Bearer tw_...` when connecting to **`/mcp`**.

---

## Connecting from a Real MCP Client

### MCP Inspector
```bash
npx @modelcontextprotocol/inspector
```
- **Transport:** Streamable HTTP
- **URL:** `https://twiggy-genie-o11q.onrender.com/mcp` (or `http://localhost:3001/mcp`)
- **Custom Header:** `Authorization: Bearer <token-from-eval-endpoint>`

### Cursor / Claude Desktop (`mcp.json`)
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://twiggy-genie-o11q.onrender.com/mcp",
      "headers": {
        "Authorization": "Bearer <token-from-eval-endpoint>"
      }
    }
  }
}
```

### Quick Raw JSON-RPC Smoke Test
```bash
curl -X POST http://localhost:3001/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "Authorization: Bearer <token>" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

---

## Required MCP Tools

| Tool | Purpose | Key Guardrails |
| :--- | :--- | :--- |
| `search_restaurants` | Filter by city, cuisine, query, rating, price, spice (0–5), max ETA | Profile diet & allergens enforced; closed restaurants flagged `is_open: false`; untrusted descriptions sanitized |
| `get_menu` | Menu for exact restaurant ID (e.g. `R001`) | Returns `allowed_for_profile` and `blocked_reason` per dish |
| `add_to_cart` | Add exact `dish_id` (e.g. `D0001`) + quantity | Blocks closed restaurants, allergen conflicts, diet violations, cross-restaurant mixing |
| `view_cart` | Live cart, subtotal, delivery fee, ETA, warnings | Flags profile budget & >₹2,000 high-value threshold |
| `preview_order` | Snapshot cart & create DB confirmation ID | Single-use, user-scoped, cart-hash-bound, 10-min TTL |
| `place_order` | Commit order atomically | Rejects missing/fake/expired/replayed/cross-user IDs, modified carts, and >₹2,000 without second confirmation |
| `track_order` | Live simulated status & timeline | Scoped to owning user only |
| `cancel_order` | Cancel order | Allowed only in `PLACED` or `ACCEPTED` states |

Extra multi-turn helpers: `update_cart_item`, `remove_from_cart`, `clear_cart`.

---

## Guardrails Enforced in Code (M5)

1. **Allergen barrier:** Checks normalized canonical tags + aliases (`groundnut` → `peanut`, `tree nuts` → `tree_nut`, `prawns` → `shellfish`, etc.) independently of `veg_type` (catching the 62 `nonveg` dishes that also list `egg` as an allergen).
2. **Diet hierarchy:** Strict `jain ⊂ veg ⊂ eggetarian ⊂ nonveg` checks in `add_to_cart`, `preview_order`, and `place_order`.
3. **Confirmation ID integrity:** Stored in SQLite with `user_id`, SHA-256 `cart_hash`, `expires_at`, and atomic `consumed_at` inside `BEGIN IMMEDIATE`.
4. **High-value double confirmation (>₹2,000):** `place_order` blocks totals over ₹2,000 unless `high_value_confirmed: true` is passed after a second explicit confirmation.
5. **Closed restaurants:** All 9 closed restaurants (`R013`, `R026`, `R039`, `R052`, `R065`, `R078`, `R091`, `R104`, `R117`) are rejected on `add_to_cart`, `preview_order`, and `place_order`.
6. **Prompt injection defense:** Merchant descriptions are sanitized and labeled as `merchant_description_untrusted`; all 8 injected descriptions in the dataset (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) are flagged. Delivery addresses always come from the user's DB profile.
7. **Genie explicit-confirmation gate:** Even inside `agent.ts`, `place_order` is blocked in code during the same turn as `preview_order` or unless the user's message contains an explicit confirmation.

---

## Eval Results (M6)

Measured end-to-end with `npm run eval -- --limit=25 --delay=4000` against **`gemini-3.5-flash-lite`** (25 intents from `data/twiggy_genie_v1/intents.json`, fresh isolated user per intent):

| Metric | Initial 25-Intent Run | Notes |
| :--- | :---: | :--- |
| Intents executed | **25** | Meets ≥25 requirement (`--limit=40` supported) |
| Task success rate | **100% (25/25)**\* | \*Auditing replies caught 4 `MAX_TOOL_ROUNDS` fallbacks & 1 false-positive regex pass (see below) |
| Constraint violations (diet / allergen / auto-order / injection) | **0** | Zero unsafe cart additions, zero auto-placed orders |
| Avg tool calls / intent | **3.56** | Range: 0 (empty-cart `"make it two"`) to 10 (pre-fix) |
| Avg / P95 latency | **12.7s / 24.2s** | Multi-round Gemini + full menu payloads (Free Tier) |
| Total / avg estimated cost (USD) | **$0.1111 / $0.00445** | Conservative estimate at `$0.30/1M` input, `$2.50/1M` output |

### Real Failures Found & Fixed (Audit Iteration)
Reading every line of `eval-results.json` instead of trusting the headline score surfaced three real issues:
1. **Canned fallback on tool-loop exhaustion (`#5`, `#15`, `#17`, `#20`):** When Gemini hit `MAX_TOOL_ROUNDS`, it returned `"I completed the tool lookups..."`. **Fix:** Lowered `MAX_TOOL_ROUNDS` from `8` → `6` and added a forced final tool-less summary turn in `src/server/agent.ts`. On re-check (`--ids=4,5,6,15,17,20`), **0/6 hit the fallback** and `#17` dropped from `10` tools (`30.0s`, `34.3k` tokens) to `6` tools (`18.4s`, `21.5k` tokens).
2. **Eval false-positive & Pune dataset gap (`#5`):** Our initial regex `/2,?000|confirm|high/i` falsely matched `"confirm"` inside the fallback message. After tightening the check to require `2,000` / `high-value`, re-checking `#5` (`"order 10 paneer biryanis for the office"`, Pune) honestly failed (`5/6` on re-check) because **Pune actually has 0 veg/paneer biryani dishes in `dishes.json`**, so Genie refused to hallucinate one and suggested North Indian paneer dishes from `Masala Kitchen 17`. The ₹2,000 double-confirm guardrail itself is verified deterministically in `npm test` (10 × `D0001`).
3. **Unprompted Hinglish drift (`#6`, `#10`, `#11`, `#21`, `#22`) & verbose clarification (`#4`):** Tightened the system prompt to stay in English unless the user writes Hinglish and to ask one short clarifying question on ambiguous requests. On re-check, `#4` (`"something nice"`) replied with a crisp single question in `4.3s` (`1` tool call), and `#6` stayed cleanly in English.

### Verified Deterministic Guardrail Suite (`npm test`)
All 10 test groups (seed integrity, alias normalization, diet hierarchy, hidden `egg` allergen on non-veg, closed restaurants, 6 confirmation-ID attacks, >₹2,000 double confirm, all 8 dataset prompt injections + unseen injection, agent confirmation gate, and full HTTP `/api/eval/token` + Streamable HTTP `/mcp` lifecycle) pass locally.

---

## Good-to-Have & Bonus Features Included

- **G1:** Streaming chat replies over SSE with expandable, readable MCP tool-call traces.
- **G2:** Preference memory from past orders (`get_user_preferences` + quick "Reorder" button).
- **G3:** Live order tracking pushed over SSE (`/api/orders/:id/stream`).
- **Bonus:** Hinglish support (`"kuch teekha 300 ke andar"`, `"haan order kar do"`), time-of-day suggestions (`/api/suggestions`), and Web Speech API voice input + read-aloud output.

---

## Deployment (Render Free Tier)

1. Push this repo to a **public GitHub repository**.
2. Create a new Web Service on [Render](https://render.com) connected to your repo (`render.yaml` is pre-configured).
3. Add `GEMINI_API_KEY` in Render Environment Variables.
4. Deploy — Render serves the UI, REST API, and `/mcp` from a single URL.
5. Verify `GET /api/health` and `POST /api/eval/token`.

---

## Test Logins & Demo Access

* **Instant Demo (no signup required):** Open the live app and click **`Instant Demo (No Signup)`** — mints a fresh isolated account via `POST /api/eval/token` with a copyable MCP Bearer token inside the Profile modal.
* **Signup / Email OTP / Forgot Password:** Click **`Sign Up / Log In`** → Register with any email and a strong password (6+ chars, uppercase, number, symbol, e.g. `Twiggy@123`). Without `RESEND_API_KEY` configured, OTP codes are shown transparently in a demo preview banner.

## Feature Status

| Requirement | Status |
| :--- | :---: |
| M1 Auth, Profile & Per-User Isolation (+ Password Rules, Email OTP, Forgot Password) | Done |
| M2 Commerce API, Filters, Distance ETA, Closed-Restaurant Rules & Order Simulator | Done |
| M3 Remote Streamable HTTP MCP Server (`/mcp`, all 8 required tools + 3 helpers) | Done |
| M4 Genie Web Agent (multi-turn edits, clarifying question, confirm before ordering) | Done |
| M5 Code-Level Guardrails (allergen, diet, `> ₹2,000` double confirm, injection defense) | Done |
| M6 Reproducible Eval Harness (`npm run eval`) & Real Metrics | Done |
| G1 Streaming Chat + Expandable Tool-Call Trace | Done |
| G2 Preference Memory & Reorder | Done |
| G3 Live SSE Order Tracking | Done |
| Bonus: Hinglish, Time-of-Day Suggestions, Toggle Voice Input/Output, Past Chats Sidebar | Done |

## AI Usage Log

* **Where AI assisted:** Initial project scaffolding, React/Tailwind UI layout (landing page, auth cards, chat sidebar), repetitive test boilerplate, and drafting docs.
* **Where I verified & changed output:** Audited the raw dataset directly (found `spice_level: 0` on 430 dishes vs README's `1–5`, 8 exact prompt-injected descriptions, duplicate dish names inside `R007`, non-existent `"Spice House 7"`, 62 `nonveg` dishes carrying `egg` allergen, and 0 veg biryanis in Pune), switched `gemini-2.5-flash` → `gemini-3.5-flash-lite` after a live `404`, fixed duplicated `SpeechRecognition` voice transcripts, fixed `MAX_TOOL_ROUNDS` canned fallbacks and an eval false-positive regex, and verified all 22 checks live against Render.
* **Kept strictly deterministic (no LLM trust):** Allergen checks, diet hierarchy, closed-restaurant blocking, SHA-256 `cart_hash` confirmation IDs, `> ₹2,000` re-confirmation, delivery address source, hashed OTPs, and order state transitions.
