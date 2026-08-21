import { config } from "../config.js";
import { log } from "../logger.js";
import { OndoClient, type Market, type Order } from "../client.js";
import { RiskManager } from "../risk.js";
import { Tracker } from "../tracker.js";
import { jitter, roundSize, roundToTick, sleep } from "../util.js";

/**
 * Post-only ping-pong maker strategy — the cheap way to print volume.
 *
 * Cycle:
 *   1. Join the best bid with a post-only limit buy.
 *   2. When filled, immediately quote a post-only limit sell at
 *      max(entry + 1 tick, best ask) to exit.
 *   3. If either resting order goes stale (top of book moved), reprice it.
 *   4. If inventory is held longer than MAX_HOLD_SEC or the stop-loss hits,
 *      exit with a taker order (reduce-only) and eat the 3.5 bps.
 *
 * Economics per completed maker round trip:
 *   volume  = 2 × clip notional
 *   fees    = 2 × 1.5 bps = 3 bps of clip notional
 *   spread  = ≥ +1 tick captured when both sides fill passively
 * On a tight market where 1 tick ≈ 1–3 bps, net cost per round trip is
 * ~0–2 bps of clip — and can be negative (profit) when the spread is wide.
 */
export async function runMakerStrategy(
  client: OndoClient,
  market: Market,
  risk: RiskManager,
  tracker: Tracker,
): Promise<void> {
  log.info("maker strategy starting", { market: market.symbol });

  while (true) {
    risk.check(0);

    // ── Phase 1: passive entry at the best bid ────────────────────────────
    const clipUsd = jitter(config.orderNotionalUsd, config.notionalJitter);
    let tob = await client.getTopOfBook(market.symbol);
    risk.observePrice(tob);

    const size = roundSize(clipUsd / tob.bid, market.sizeDecimals);
    if (size < market.minOrderSize) {
      throw new Error(
        `Clip $${clipUsd.toFixed(0)} → size ${size} below market minimum ${market.minOrderSize}. Raise ORDER_NOTIONAL_USD.`,
      );
    }

    const entry = await client.placeOrder({
      symbol: market.symbol,
      side: "buy",
      type: "limit",
      price: roundToTick(tob.bid, market.tickSize),
      size,
      postOnly: true,
    });
    log.info("entry quoted", { price: entry.price, size });

    const entryFill = await waitForFill(client, market, risk, entry, "buy");
    if (entryFill.filledSize <= 0) {
      await sleep(jitter(1000, 0.5));
      continue; // nothing filled; requote a fresh cycle
    }

    // We now hold a long of entryFill.filledSize (full or partial).
    const held = entryFill.filledSize;
    const entryPrice = entry.price;
    tracker.recordFill(entryPrice * held, true);
    log.info("entry filled", { entryPrice, held, ...tracker.summary() });

    // ── Phase 2: exit the inventory, passively when possible ──────────────
    let remaining = held;
    const holdStart = Date.now();

    while (remaining > 0) {
      tob = await client.getTopOfBook(market.symbol);
      risk.observePrice(tob);
      risk.check(remaining * tob.mid);

      const heldTooLong = Date.now() - holdStart > config.maxHoldSec * 1000;
      const stopped = risk.stopLossHit(entryPrice, tob.mid, "long");

      if (heldTooLong || stopped) {
        log.warn("taker exit", { heldTooLong, stopped, mid: tob.mid, entryPrice });
        await client.placeOrder({
          symbol: market.symbol,
          side: "sell",
          type: "market",
          size: remaining,
          reduceOnly: true,
        });
        const pnl = (tob.bid - entryPrice) * remaining;
        tracker.recordFill(tob.bid * remaining, false, pnl);
        remaining = 0;
        break;
      }

      // Quote at least 1 tick above entry so a passive round trip never loses
      // on price; join the ask when it's higher for a faster fill.
      const exitPrice = roundToTick(
        Math.max(entryPrice + market.tickSize, tob.ask),
        market.tickSize,
      );
      const exit = await client.placeOrder({
        symbol: market.symbol,
        side: "sell",
        type: "limit",
        price: exitPrice,
        size: remaining,
        postOnly: true,
        reduceOnly: true,
      });
      log.info("exit quoted", { exitPrice, remaining });

      const exitFill = await waitForFill(client, market, risk, exit, "sell");
      if (exitFill.filledSize > 0) {
        const pnl = (exit.price - entryPrice) * exitFill.filledSize;
        tracker.recordFill(exit.price * exitFill.filledSize, true, pnl);
        remaining = roundSize(remaining - exitFill.filledSize, market.sizeDecimals);
        log.info("exit fill", {
          filled: exitFill.filledSize,
          remaining,
          pnl: Number(pnl.toFixed(4)),
        });
      }
      // Loop: any remainder gets requoted (or taker-exited on timeout/stop).
    }

    tracker.logSummary();
    await sleep(jitter(2000, 0.5));
  }
}

interface FillResult {
  filledSize: number;
}

/**
 * Waits up to MAKER_REPRICE_SEC for a resting order to fill, cancelling it
 * once the top of book moves away from our price. Returns how much of the
 * order ended up filled (including fills that raced the cancel). The caller
 * owns whatever inventory results.
 */
async function waitForFill(
  client: OndoClient,
  market: Market,
  risk: RiskManager,
  order: Order,
  side: "buy" | "sell",
): Promise<FillResult> {
  const deadline = Date.now() + config.makerRepriceSec * 1000;

  while (Date.now() < deadline) {
    await sleep(1000);

    if (config.dryRun) return { filledSize: 0 }; // nothing real to fill

    const current = await client.getOrder(market.symbol, order.id);
    if (current.status === "filled") return { filledSize: current.size };
    if (current.status === "cancelled" || current.status === "rejected") {
      return { filledSize: current.filledSize };
    }

    const tob = await client.getTopOfBook(market.symbol);
    risk.observePrice(tob);
    const stale =
      side === "buy" ? order.price < tob.bid - market.tickSize : order.price > tob.ask + market.tickSize;
    if (stale) break;
  }

  await client.cancelOrder(market.symbol, order.id).catch((e) => {
    // Cancel racing a fill is fine; the final getOrder settles it.
    log.debug("cancel failed (possibly filled)", { err: String(e) });
  });
  if (config.dryRun) return { filledSize: 0 };
  const final = await client.getOrder(market.symbol, order.id);
  return { filledSize: final.status === "filled" ? final.size : final.filledSize };
}
