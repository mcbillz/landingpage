import { config } from "./config.js";
import { log } from "./logger.js";

/**
 * Tracks cumulative volume, fees, and realized PnL for the current UTC day,
 * and answers the only question that matters for this bot: what is each
 * $1M of volume costing us?
 */
export class Tracker {
  private day = new Date().toISOString().slice(0, 10);
  volumeUsd = 0;
  feesUsd = 0;
  realizedPnlUsd = 0;
  fills = 0;

  private rollIfNewDay(): void {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== this.day) {
      log.info("UTC day rolled, resetting daily counters", this.summary());
      this.day = today;
      this.volumeUsd = 0;
      this.feesUsd = 0;
      this.realizedPnlUsd = 0;
      this.fills = 0;
    }
  }

  recordFill(notionalUsd: number, isMaker: boolean, realizedPnlUsd = 0): void {
    this.rollIfNewDay();
    const feeBps = isMaker ? config.makerFeeBps : config.takerFeeBps;
    this.volumeUsd += notionalUsd;
    this.feesUsd += (notionalUsd * feeBps) / 10_000;
    this.realizedPnlUsd += realizedPnlUsd;
    this.fills += 1;
  }

  /** Net cost so far: fees minus any trading profit. Negative = we're being paid. */
  get netCostUsd(): number {
    return this.feesUsd - this.realizedPnlUsd;
  }

  get costPerMillionUsd(): number {
    if (this.volumeUsd === 0) return 0;
    return (this.netCostUsd / this.volumeUsd) * 1_000_000;
  }

  summary(): Record<string, unknown> {
    return {
      day: this.day,
      volumeUsd: round2(this.volumeUsd),
      fills: this.fills,
      feesUsd: round2(this.feesUsd),
      realizedPnlUsd: round2(this.realizedPnlUsd),
      netCostUsd: round2(this.netCostUsd),
      costPerMillionVolumeUsd: round2(this.costPerMillionUsd),
    };
  }

  logSummary(): void {
    this.rollIfNewDay();
    log.info("session stats", this.summary());
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
