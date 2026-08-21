import { config } from "./config.js";
import { log, setLogLevel } from "./logger.js";
import { OndoClient } from "./client.js";
import { RiskManager, KillSwitch } from "./risk.js";
import { Tracker } from "./tracker.js";
import { runMakerStrategy } from "./strategies/maker.js";
import { runTakerStrategy } from "./strategies/taker.js";

async function flatten(client: OndoClient): Promise<void> {
  if (config.dryRun) return;
  try {
    const pos = await client.getPosition(config.market);
    if (pos && pos.size !== 0) {
      log.warn("flattening open position", { size: pos.size });
      await client.placeOrder({
        symbol: config.market,
        side: pos.size > 0 ? "sell" : "buy",
        type: "market",
        size: Math.abs(pos.size),
        reduceOnly: true,
      });
    }
  } catch (e) {
    log.error("FAILED TO FLATTEN — close the position manually in the UI", {
      err: String(e),
    });
  }
}

async function main(): Promise<void> {
  setLogLevel(config.logLevel);
  log.info("ondo-perps-volume-bot starting", {
    market: config.market,
    strategy: config.strategy,
    dryRun: config.dryRun,
    orderNotionalUsd: config.orderNotionalUsd,
    dailyCostBudgetUsd: config.risk.dailyCostBudgetUsd,
  });
  if (config.dryRun) {
    log.warn("DRY_RUN is on — no orders will be sent. Set DRY_RUN=false to go live.");
  }

  const client = new OndoClient();
  await client.login();

  const market = await client.getMarket(config.market);
  log.info("market loaded", { ...market });

  const tracker = new Tracker();
  const risk = new RiskManager(tracker);

  const statsInterval = setInterval(() => tracker.logSummary(), 60_000);

  const shutdown = async (reason: string) => {
    clearInterval(statsInterval);
    log.warn("shutting down", { reason });
    await flatten(client);
    tracker.logSummary();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  try {
    if (config.strategy === "taker") {
      await runTakerStrategy(client, market, risk, tracker);
    } else {
      await runMakerStrategy(client, market, risk, tracker);
    }
  } catch (e) {
    if (e instanceof KillSwitch) {
      log.warn("kill switch tripped", { reason: e.message });
      await shutdown(`kill switch: ${e.message}`);
    } else {
      log.error("fatal error", { err: e instanceof Error ? e.stack : String(e) });
      await flatten(client);
      process.exit(1);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
