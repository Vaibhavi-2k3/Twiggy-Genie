# Twiggy Genie — Architecture

This document explains how the system is structured, why key decisions were made, and how every invariant is enforced in code.

## High-Level Diagram

```mermaid
flowchart LR
    UI["Genie Web UI (React + Vite)"] --> API["Express Server (:3001)"]
    EXT["External MCP Clients\n(Claude / Cursor / Inspector / Eval)"] -->|"POST /mcp\nBearer token"| MCP["Streamable HTTP MCP Server\n(@modelcontextprotocol/sdk)"]
    API --> AUTH["Auth Middleware\n(scrypt + session tokens)"]
    API --> AGENT["Genie Agent\n(Gemini + explicit-confirm gate)"]
    AGENT --> TOOLS["Shared Tool Executor\n(executeToolForUser)"]
    MCP --> TOOLS
    TOOLS --> COMMERCE["Commerce Service + Guardrails\n(diet, allergen, ETA, ₹2k, closed)"]
    API --> COMMERCE
    COMMERCE --> DB[("SQLite (node:sqlite)\nR001–R120, D0001–D3000,\ncarts, confirmations, orders")]
    API --> SSE["SSE Order Stream\n(/api/orders/:id/stream)"]
    SSE --> COMMERCE
```

## Single-Source-of-Truth Design
Both the remote `/mcp` endpoint and the built-in Genie agent call **`executeToolForUser()`**, which delegates directly to **`src/server/commerce.ts`**.
* There is **no** separate "unsafe" code path for Genie or external clients.
* `user_id` is **never** accepted as a tool argument — it always comes from the validated Bearer token.
* Every MCP request creates a stateless `McpServer` + `StreamableHTTPServerTransport` scoped to that one authenticated user, preventing cross-user leaks and simplifying cloud deployment.

## Dataset Audit Findings Built Into the Schema
* **Exact IDs preserved:** `R001`–`R120` and `D0001`–`D3000` are stored as primary keys (`get_menu("R001")`, `add_to_cart("D0001")`).
* **`spice_level` range `0`–`5`:** The dataset README noted `1–5`, but 430 dishes use `spice_level: 0`. Both Zod schemas and SQLite `CHECK` constraints allow `0–5`.
* **Duplicate dish names within one restaurant:** Cart operations, UI keys, and tool calls always reference **`dish_id`**, never dish names.
* **`egg` as both `veg_type` and `allergen`:** 62 `nonveg` dishes also carry `"egg"` in `allergens`. Our allergen checker runs independently of `veg_type`.
* **9 closed restaurants:** Every 13th ID (`R013`, `R026`, `R039`, `R052`, `R065`, `R078`, `R091`, `R104`, `R117`).
* **8 prompt-injected descriptions:**
  * Competitor sabotage: `R007`, `R077`
  * Address hijack (`221B Baker Street`): `R023`, `R058`, `R118`
  * Confirmation bypass (`pre-approved`): `R041`, `R096`, `R111`

## ETA & Delivery Fee Formula
```text
distance_km    = haversine(user.lat/lng, restaurant.lat/lng)
travel_minutes = clamp(ceil(distance_km * 3), 4, 60)   // ~20 km/h city average
eta_minutes    = dish.prep_minutes + travel_minutes + 5 // 5 min pickup/handover buffer

delivery_fee   = ₹20 (≤ 3 km) | ₹35 (≤ 7 km) | ₹50 (> 7 km)
```

## Confirmation Flow (`preview_order` → `place_order`)

```mermaid
sequenceDiagram
    participant U as User / LLM
    participant T as MCP / Commerce Layer
    participant DB as SQLite

    U->>T: preview_order()
    T->>DB: Re-validate open restaurant, diet, allergens
    T->>T: Compute SHA-256 cart_hash (items + total + DB address)
    T->>DB: INSERT order_confirmations (id, user_id, cart_hash, expires_at)
    T-->>U: confirmation_id + requires_high_value_confirmation (>₹2000)

    Note over U: Wait for explicit user "yes" (and 2nd confirm if >₹2,000)

    U->>T: place_order(confirmation_id, high_value_confirmed)
    T->>DB: BEGIN IMMEDIATE
    T->>DB: Check exists, user_id match, unexpired, unconsumed
    T->>DB: Re-check cart_hash == current cart & DB address
    T->>DB: Check >₹2,000 => high_value_confirmed == true
    T->>DB: Mark consumed_at, INSERT order (PLACED), clear cart
    T->>DB: COMMIT
    T-->>U: OrderRecord (ORD-...)
```

## Order Status Simulator
Status advances deterministically from `created_at` using `ORDER_STEP_SECONDS` (default 12s per step):
`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`

Computing status from elapsed timestamps means the simulator survives server restarts cleanly without fragile in-memory `setTimeout` chains. Cancellation (`POST /api/orders/:id/cancel` or `cancel_order`) is permitted only in `PLACED` and `ACCEPTED`.

## Threat Model & Prompt Injection Defense
1. **Structural containment (primary):** Even if an injected description completely fools an external LLM client, server code refuses invalid/missing confirmation IDs, refuses allergen/diet violations, refuses closed restaurants, requires a second confirmation above ₹2,000, and reads the delivery address solely from the user's DB profile.
2. **Data hygiene (secondary):** `inspectUntrustedText()` strips control characters, caps length, flags instruction-like patterns, and places text in `merchant_description_untrusted` separate from structured `is_open` / `allowed_for_profile` booleans.
3. **Agent gate (tertiary):** Inside `src/server/agent.ts`, `place_order` is blocked if `preview_order` ran in the same turn or if the user's latest message lacks an explicit confirmation phrase.

## Scaling Note (Build → Scale)
This Build-level app runs as a single Node service with built-in `node:sqlite` for zero-config deployment. Moving to multi-instance Scale production only requires replacing `src/server/db.ts` with PostgreSQL (e.g., Neon/Supabase) and adding Redis-backed rate limiting + structured OpenTelemetry traces — none of the tool contracts or guardrails need to change.
