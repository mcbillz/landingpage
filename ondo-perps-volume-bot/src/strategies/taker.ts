import { config } from "../config.js";
import { log } from "../logger.js";
import { OndoClient, type Market } from "../client.js";
import { RiskManager } from "../risk.js";
import { Tracker } from "../tracker.js";
import { jitter, roundSize, sleep } from "../util.js";

/**
 * Taker churn strategy — guaranteed, fast volume at a known cost.
 *
 * Each cycle: market buy, brief pause, market sell (reduce-only).
 *
 * Economics per round trip:
 *   volume = 2 × clip notional
 *   cost   = 2 × 3.5 bps fees + crossed spread (typically 1–2 ticks)
 * ≈ $700–900 per $1M of volume on a tight market. Use only when maker fills
 * are too slow for your volume target, or when a rewards epoch is closing.
 */
export async function runTakerStrategy(
  client: OndoClient,
  market: Market,
  risk: RiskManager,
  tracker: Tracker,
): Promise<void> {
  log.info("taker strategy starting", { market: market.symbol });

  while (true) {
    risk.check(0);

    const clipUsd = jitter(config.orderNotionalUsd, config.notionalJitter);
    const tob = await client.getTopOfBook(market.symbol);
    risk.observePrice(tob);

    const size = roundSize(clipUsd / tob.ask, market.sizeDecimals);
    if (size < market.minOrderSize) {
      throw new Error(
        `Clip $${clipUsd.toFixed(0)} → size ${size} below market minimum ${market.minOrderSize}. Raise ORDER_NOTIONAL_USD.`,
      );
    }

    await client.placeOrder({ symbol: market.symbol, side: "buy", type: "market", size });
    tracker.recordFill(tob.ask * size, false);

    // Short hold so open/close land as two independent prints.
    await sleep(jitter(1500, 0.5));

    const exitTob = await client.getTopOfBook(market.symbol);
    risk.observePrice(exitTob);
    await client.placeOrder({
      symbol: market.symbol,
      side: "sell",
      type: "market",
      size,
      reduceOnly: true,
    });
    const pnl = (exitTob.bid - tob.ask) * size;
    tracker.recordFill(exitTob.bid * size, false, pnl);

    log.info("taker round trip complete", { pnl: Number(pnl.toFixed(4)), ...tracker.summary() });
    await sleep(jitter(config.takerCycleSec * 1000, 0.4));
  }
}
