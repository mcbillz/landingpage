# API notes — verify before going live

This bot was written against the publicly described shape of the Ondo Perps
API (REST + WebSocket, SIWE wallet auth → JWT, builder codes on orders). The
official docs at <https://docs.ondoperps.xyz> were not reachable from the
environment where this code was authored, so **every endpoint path and payload
field is config-driven and must be checked against the docs once** before
setting `DRY_RUN=false`.

## What is known from public sources

- Auth: sign-in with Ethereum (SIWE). The client requests a challenge for the
  wallet address, signs it, and exchanges the signature for a JWT used as a
  Bearer token on all subsequent REST calls. (`src/client.ts#login`)
- Orders are placed via REST; a `builderCode` can be included on every order
  (see the Builder Integration Guide in the official docs).
- Market data is available over REST and WebSocket; the docs publish OpenAPI
  specs and message formats for all WS channels.
- Rate limiting uses HTTP 429 (`too_many_requests`); the client backs off on
  `Retry-After`.
- Fees at time of writing: maker 1.5 bps, taker 3.5 bps.

## Checklist against docs.ondoperps.xyz

For each item, update `.env` (paths) or `src/client.ts` (field names) if the
live API differs:

1. **Base URLs** — `API_BASE_URL`, `WS_URL`.
2. **Auth** — challenge + login paths, request/response field names
   (`message`/`challenge`, `token`/`jwt`), JWT lifetime (client re-logs-in
   every 50 min and on 401).
3. **Markets endpoint** — symbol naming convention (`AAPL-PERP` is a guess),
   tick size / min size / size decimals field names.
4. **Orderbook endpoint** — query params and bid/ask array shape.
5. **Order placement** — field names (`size` vs `qty`, string vs number),
   post-only flag (`postOnly` vs `timeInForce: "ALO"` — the client currently
   sends both), reduce-only flag, order status enum values, cancel semantics.
6. **Positions endpoint** — signed size vs side+size representation.
7. **Builder code** — exact field name and whether registration is required.
8. **Rate limits** — tune loop timings (`MAKER_REPRICE_SEC`, poll intervals in
   `waitForFill`) to stay comfortably under the published quotas.

## Suggested first live test

```
DRY_RUN=false
ORDER_NOTIONAL_USD=20
NOTIONAL_JITTER=0
MAX_POSITION_NOTIONAL_USD=50
DAILY_COST_BUDGET_USD=2
STRATEGY=maker
```

Watch the platform UI while the bot completes 2–3 round trips; confirm fills,
fees, and position flatness match the bot's logs before scaling anything up.
