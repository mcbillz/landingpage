# ondo-perps-volume-bot

A fee-aware trading bot for [Ondo Perps](https://ondo.finance/blog/introducing-ondo-perps)
(perpetual futures on tokenized U.S. equities, indices, and commodities) whose
goal is to **maximize traded volume at minimal net cost** — for fee-tier /
rewards / points farming — while staying strictly risk-limited. With a good
market and patient maker fills it can even run net profitable by capturing
spread.

## How the economics work

Ondo Perps fees (verify against the live fee page — they can change):

| Fill type | Fee |
|---|---|
| Maker | 1.5 bps (0.015%) |
| Taker | 3.5 bps (0.035%) |

Every round trip (open + close) prints **2× the clip notional in volume**. The
cost of that volume depends entirely on how you fill:

| Round trip | Fees | Spread | Net cost per $1M volume |
|---|---|---|---|
| Taker both ways | 7 bps | pay ~1–2 ticks | **~$700–900** |
| Maker both ways | 3 bps | earn ≥ 0 (≥ +1 tick when both sides fill passively) | **~$0–300, can be negative** |

So the bot is maker-first: it joins the best bid post-only, and once filled it
rests a post-only exit at `max(entry + 1 tick, best ask)`. Passive round trips
never lose on price by construction — the only structural cost is 3 bps of
maker fees, which spread capture partially or fully refunds. Taker orders are
used only as a safety valve (inventory held too long, stop-loss) or when you
explicitly choose the `taker` strategy for guaranteed fast volume.

On top of that, Ondo Perps runs weekly USDC reward pools and a points program
tied to trading activity, plus referral/cashback mechanics — those rewards are
what can flip a small net cost into overall profit. Route your own volume
through your own referral/builder code where the program allows it.

## Strategies

- **`maker`** (default) — post-only ping-pong described above. Cheapest volume;
  fill rate depends on market activity. Best on deep, tight, active markets.
- **`taker`** — market-order round trips on a timer. Guaranteed volume at a
  known cost (~7 bps + spread per round trip). Use when a rewards epoch is
  closing and you need volume *now*.

Both strategies share:

- **Risk manager** — max open position notional, per-day net-cost budget
  (fees − realized PnL), optional daily volume target, 10-second price-move
  circuit breaker, per-position stop-loss, flatten-on-exit (SIGINT/SIGTERM and
  fatal errors close any open position).
- **Cost tracker** — logs cumulative volume, fees, realized PnL, and the key
  metric: **net cost per $1M of volume**.
- **Jitter** — clip sizes and timings are randomized so the flow is not a
  metronome.

## Setup

```bash
npm install
cp .env.example .env
# edit .env: wallet key, market, clip size, budgets
npm run dev            # starts in DRY_RUN=true — intended orders are logged, not sent
```

Go live only after:

1. **Verify the API endpoints** in `.env` against <https://docs.ondoperps.xyz>
   (API reference + integration guide). Every path and the auth flow are
   config-driven; see [`docs/API_NOTES.md`](docs/API_NOTES.md) for the exact
   list of things to check.
2. Deposit collateral (USDC or tokenized equities) to your account on the
   platform, using a **dedicated hot wallet** that holds only what the bot needs.
3. Run a small live test: `DRY_RUN=false`, `ORDER_NOTIONAL_USD=20`,
   `DAILY_COST_BUDGET_USD=2`, watch a few round trips complete, and check the
   fills in the platform UI match the bot's logs.
4. Scale the clip size and budget up gradually.

## Choosing a market

Cheapest volume = deepest book + tightest spread + lowest volatility relative
to tick size. Large-cap single names (AAPL, MSFT) and index products are
usually better than high-beta names (TSLA, NVDA) for the maker strategy —
less adverse selection while holding inventory. Check where the platform's
current rewards program weights volume, though: boosted markets can be worth a
slightly wider spread.

## Risk & compliance notes — read this

- **Real positions, real risk.** Even with tight stops, a gap through your
  stop-loss while holding inventory loses money. The daily cost budget is a
  backstop, not a guarantee.
- **Platform rules.** This bot trades one account against the open market —
  it does not self-match or spoof. Still, review Ondo Perps' Terms of Service
  and rewards-program rules; some programs exclude flow they classify as
  fee-farming, and eligibility is geo-restricted (the platform is not
  available to U.S. persons).
- **Funding rates.** Positions are held for seconds-to-minutes, so funding
  almost never accrues, but a stuck position across a funding timestamp can
  pay (or receive) funding.
- **Key safety.** The wallet key in `.env` can trade and (depending on
  platform scopes) withdraw. Never commit `.env`, never reuse a main wallet.

## Layout

```
src/
  index.ts            entrypoint: auth, market load, strategy select, shutdown/flatten
  config.ts           all tunables, env-driven
  client.ts           REST client (SIWE → JWT auth, orders, book, positions)
  risk.ts             kill switches, stop-loss, budgets
  tracker.ts          volume / fee / PnL / cost-per-$1M accounting
  util.ts             jitter, tick/size rounding
  strategies/
    maker.ts          post-only ping-pong (default)
    taker.ts          market-order churn
docs/
  API_NOTES.md        what to verify against docs.ondoperps.xyz before going live
```
