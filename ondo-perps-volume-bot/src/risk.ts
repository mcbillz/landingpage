import { config } from "./config.js";
import { log } from "./logger.js";
import type { Tracker } from "./tracker.js";
import type { TopOfBook } from "./client.js";

export class KillSwitch extends Error {}

/**
 * Pre-trade and continuous risk checks. Every strategy loop calls check()
 * before acting; a KillSwitch throw stops the bot (after flattening).
 */
export class RiskManager {
  private priceWindow: { ts: number; mid: number }[] = [];

  constructor(private tracker: Tracker) {}

  observePrice(tob: TopOfBook): void {
    const now = Date.now();
    this.priceWindow.push({ ts: now, mid: tob.mid });
    this.priceWindow = this.priceWindow.filter((p) => now - p.ts <= 10_000);

    const oldest = this.priceWindow[0];
    if (oldest && oldest.mid > 0) {
      const move = Math.abs(tob.mid - oldest.mid) / oldest.mid;
      if (move > config.risk.priceMoveKillFraction) {
        throw new KillSwitch(
          `price moved ${(move * 100).toFixed(2)}% in <10s (limit ${(config.risk.priceMoveKillFraction * 100).toFixed(2)}%)`,
        );
      }
    }
  }

  check(openPositionNotionalUsd: number): void {
    if (this.tracker.netCostUsd > config.risk.dailyCostBudgetUsd) {
      throw new KillSwitch(
        `daily cost budget exhausted: net cost $${this.tracker.netCostUsd.toFixed(2)} > $${config.risk.dailyCostBudgetUsd}`,
      );
    }
    if (
      config.risk.dailyVolumeTargetUsd > 0 &&
      this.tracker.volumeUsd >= config.risk.dailyVolumeTargetUsd
    ) {
      throw new KillSwitch(
        `daily volume target reached: $${this.tracker.volumeUsd.toFixed(0)} >= $${config.risk.dailyVolumeTargetUsd}`,
      );
    }
    if (openPositionNotionalUsd > config.risk.maxPositionNotionalUsd) {
      log.warn("position over notional cap — strategy must flatten before adding", {
        openPositionNotionalUsd,
        cap: config.risk.maxPositionNotionalUsd,
      });
    }
  }

  /** True when an open position's unrealized loss breaches the stop. */
  stopLossHit(entryPrice: number, mark: number, side: "long" | "short"): boolean {
    if (entryPrice <= 0) return false;
    const pnlBps =
      ((side === "long" ? mark - entryPrice : entryPrice - mark) / entryPrice) * 10_000;
    return pnlBps < -config.risk.stopLossBps;
  }
}
