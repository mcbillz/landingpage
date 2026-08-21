import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { config } from "./config.js";
import { log } from "./logger.js";

export interface Market {
  symbol: string;
  tickSize: number;
  minOrderSize: number;
  sizeDecimals: number;
}

export interface TopOfBook {
  bid: number;
  ask: number;
  mid: number;
  ts: number;
}

export interface Order {
  id: string;
  symbol: string;
  side: "buy" | "sell";
  price: number;
  size: number;
  status: "open" | "filled" | "partial" | "cancelled" | "rejected";
  filledSize: number;
}

export interface Position {
  symbol: string;
  size: number; // signed: >0 long, <0 short
  entryPrice: number;
  unrealizedPnl: number;
}

export interface PlaceOrderParams {
  symbol: string;
  side: "buy" | "sell";
  type: "limit" | "market";
  size: number;
  price?: number;
  postOnly?: boolean;
  reduceOnly?: boolean;
}

/**
 * REST client for Ondo Perps.
 *
 * Auth flow (per docs.ondoperps.xyz): request a SIWE challenge for the wallet
 * address, sign it with the wallet key, exchange the signature for a JWT, then
 * send the JWT as a Bearer token on every call. Orders carry the builder code
 * when one is configured.
 *
 * Endpoint paths and payload field names are driven by config so mismatches
 * with the live API are fixable in .env without code changes. See
 * docs/API_NOTES.md for what to verify before running live.
 */
export class OndoClient {
  private account: PrivateKeyAccount;
  private jwt: string | null = null;
  private jwtIssuedAt = 0;

  constructor() {
    this.account = privateKeyToAccount(config.walletPrivateKey);
  }

  get address(): string {
    return this.account.address;
  }

  async login(): Promise<void> {
    const challengeRes = await this.http("POST", config.api.paths.authChallenge, {
      address: this.account.address,
    }, false);
    const message: string = challengeRes.message ?? challengeRes.challenge;
    if (!message) throw new Error(`No SIWE message in challenge response: ${JSON.stringify(challengeRes)}`);

    const signature = await this.account.signMessage({ message });

    const loginRes = await this.http("POST", config.api.paths.authLogin, {
      address: this.account.address,
      message,
      signature,
    }, false);
    const token: string = loginRes.token ?? loginRes.jwt ?? loginRes.accessToken;
    if (!token) throw new Error(`No JWT in login response: ${JSON.stringify(loginRes)}`);

    this.jwt = token;
    this.jwtIssuedAt = Date.now();
    log.info("authenticated", { address: this.account.address });
  }

  private async ensureAuth(): Promise<void> {
    // Re-login proactively every 50 minutes; also retried on 401 in http().
    if (!this.jwt || Date.now() - this.jwtIssuedAt > 50 * 60_000) {
      await this.login();
    }
  }

  async getMarket(symbol: string): Promise<Market> {
    const res = await this.http("GET", config.api.paths.markets);
    const list: any[] = Array.isArray(res) ? res : res.markets ?? [];
    const m = list.find((x) => x.symbol === symbol || x.name === symbol);
    if (!m) throw new Error(`Market ${symbol} not found. Available: ${list.map((x) => x.symbol ?? x.name).join(", ")}`);
    return {
      symbol,
      tickSize: Number(m.tickSize ?? m.tick_size ?? 0.01),
      minOrderSize: Number(m.minOrderSize ?? m.min_order_size ?? 0),
      sizeDecimals: Number(m.sizeDecimals ?? m.size_decimals ?? 4),
    };
  }

  async getTopOfBook(symbol: string): Promise<TopOfBook> {
    const res = await this.http("GET", `${config.api.paths.orderbook}?symbol=${encodeURIComponent(symbol)}&depth=1`);
    const bid = Number(res.bids?.[0]?.[0] ?? res.bids?.[0]?.price);
    const ask = Number(res.asks?.[0]?.[0] ?? res.asks?.[0]?.price);
    if (!Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask <= 0 || ask < bid) {
      throw new Error(`Bad orderbook for ${symbol}: ${JSON.stringify(res).slice(0, 300)}`);
    }
    return { bid, ask, mid: (bid + ask) / 2, ts: Date.now() };
  }

  async placeOrder(p: PlaceOrderParams): Promise<Order> {
    if (config.dryRun) {
      log.info("DRY_RUN placeOrder", { ...p });
      return {
        id: `dry-${Date.now()}`,
        symbol: p.symbol,
        side: p.side,
        price: p.price ?? 0,
        size: p.size,
        status: "open",
        filledSize: 0,
      };
    }
    const body: Record<string, unknown> = {
      symbol: p.symbol,
      side: p.side,
      type: p.type,
      size: String(p.size),
      ...(p.price !== undefined ? { price: String(p.price) } : {}),
      ...(p.postOnly ? { postOnly: true, timeInForce: "ALO" } : {}),
      ...(p.reduceOnly ? { reduceOnly: true } : {}),
      ...(config.api.builderCode ? { builderCode: config.api.builderCode } : {}),
    };
    const res = await this.http("POST", config.api.paths.orders, body);
    return this.normalizeOrder(res.order ?? res);
  }

  async cancelOrder(symbol: string, orderId: string): Promise<void> {
    if (config.dryRun) {
      log.info("DRY_RUN cancelOrder", { symbol, orderId });
      return;
    }
    await this.http("DELETE", `${config.api.paths.orders}/${encodeURIComponent(orderId)}?symbol=${encodeURIComponent(symbol)}`);
  }

  async getOrder(symbol: string, orderId: string): Promise<Order> {
    if (config.dryRun) {
      return { id: orderId, symbol, side: "buy", price: 0, size: 0, status: "cancelled", filledSize: 0 };
    }
    const res = await this.http("GET", `${config.api.paths.orders}/${encodeURIComponent(orderId)}?symbol=${encodeURIComponent(symbol)}`);
    return this.normalizeOrder(res.order ?? res);
  }

  async getPosition(symbol: string): Promise<Position | null> {
    if (config.dryRun) return null;
    const res = await this.http("GET", config.api.paths.positions);
    const list: any[] = Array.isArray(res) ? res : res.positions ?? [];
    const pos = list.find((x) => x.symbol === symbol);
    if (!pos) return null;
    const size = Number(pos.size ?? pos.szi ?? 0) * (pos.side === "short" ? -1 : 1);
    if (size === 0) return null;
    return {
      symbol,
      size,
      entryPrice: Number(pos.entryPrice ?? pos.entry_price ?? 0),
      unrealizedPnl: Number(pos.unrealizedPnl ?? pos.unrealized_pnl ?? 0),
    };
  }

  private normalizeOrder(o: any): Order {
    return {
      id: String(o.id ?? o.orderId ?? o.order_id),
      symbol: o.symbol,
      side: o.side,
      price: Number(o.price ?? 0),
      size: Number(o.size ?? 0),
      status: (o.status ?? "open") as Order["status"],
      filledSize: Number(o.filledSize ?? o.filled_size ?? o.filled ?? 0),
    };
  }

  private async http(
    method: string,
    path: string,
    body?: Record<string, unknown>,
    auth = true,
    isRetry = false,
  ): Promise<any> {
    if (auth) await this.ensureAuth();
    const res = await fetch(`${config.api.baseUrl}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        ...(auth && this.jwt ? { authorization: `Bearer ${this.jwt}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

    if (res.status === 401 && auth && !isRetry) {
      this.jwt = null;
      return this.http(method, path, body, auth, true);
    }
    if (res.status === 429) {
      const wait = Number(res.headers.get("retry-after") ?? 2);
      log.warn("rate limited, backing off", { path, waitSec: wait });
      await new Promise((r) => setTimeout(r, wait * 1000));
      if (!isRetry) return this.http(method, path, body, auth, true);
    }
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${method} ${path}: ${text.slice(0, 500)}`);
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`Non-JSON response from ${path}: ${text.slice(0, 200)}`);
    }
  }
}
