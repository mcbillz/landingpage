export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Uniform random in [base*(1-j), base*(1+j)]. */
export function jitter(base: number, j: number): number {
  return base * (1 - j + Math.random() * 2 * j);
}

export function roundToTick(price: number, tickSize: number): number {
  const ticks = Math.round(price / tickSize);
  const p = ticks * tickSize;
  const decimals = Math.max(0, -Math.floor(Math.log10(tickSize)) + 1);
  return Number(p.toFixed(decimals));
}

export function roundSize(size: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.floor(size * f) / f;
}
