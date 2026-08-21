import "dotenv/config";

function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var: ${name}`);
  return v;
}

function num(name: string, def: number): number {
  const v = process.env[name];
  if (v === undefined || v === "") return def;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`Env var ${name} is not a number: ${v}`);
  return n;
}

function str(name: string, def: string): string {
  return process.env[name] ?? def;
}

export const config = {
  walletPrivateKey: req("WALLET_PRIVATE_KEY") as `0x${string}`,

  api: {
    baseUrl: str("API_BASE_URL", "https://api.ondoperps.xyz"),
    wsUrl: str("WS_URL", "wss://api.ondoperps.xyz/ws"),
    paths: {
      authChallenge: str("AUTH_CHALLENGE_PATH", "/v1/auth/challenge"),
      authLogin: str("AUTH_LOGIN_PATH", "/v1/auth/login"),
      markets: str("MARKETS_PATH", "/v1/markets"),
      orderbook: str("ORDERBOOK_PATH", "/v1/orderbook"),
      orders: str("ORDERS_PATH", "/v1/orders"),
      positions: str("POSITIONS_PATH", "/v1/positions"),
      account: str("ACCOUNT_PATH", "/v1/account"),
    },
    builderCode: str("BUILDER_CODE", ""),
  },

  market: str("MARKET", "AAPL-PERP"),
  strategy: str("STRATEGY", "maker") as "maker" | "taker",

  orderNotionalUsd: num("ORDER_NOTIONAL_USD", 200),
  notionalJitter: num("NOTIONAL_JITTER", 0.2),
  makerRepriceSec: num("MAKER_REPRICE_SEC", 10),
  maxHoldSec: num("MAX_HOLD_SEC", 120),
  takerCycleSec: num("TAKER_CYCLE_SEC", 20),

  makerFeeBps: num("MAKER_FEE_BPS", 1.5),
  takerFeeBps: num("TAKER_FEE_BPS", 3.5),

  risk: {
    maxPositionNotionalUsd: num("MAX_POSITION_NOTIONAL_USD", 500),
    dailyCostBudgetUsd: num("DAILY_COST_BUDGET_USD", 25),
    dailyVolumeTargetUsd: num("DAILY_VOLUME_TARGET_USD", 0),
    priceMoveKillFraction: num("PRICE_MOVE_KILL_FRACTION", 0.01),
    stopLossBps: num("STOP_LOSS_BPS", 20),
  },

  dryRun: str("DRY_RUN", "true").toLowerCase() !== "false",
  logLevel: str("LOG_LEVEL", "info"),
};

export type Config = typeof config;
