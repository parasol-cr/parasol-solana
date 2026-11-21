// USDC amounts: Parasol uses bigint base units with 6 decimals (SPEC §1); Trustless Work V2 takes and
// returns human units ("10 = 10 USDC") as JSON numbers. Conversion goes through decimal strings so no
// float arithmetic touches our values; the only float is the final JSON number on the wire.

export const USDC_DECIMALS = 6;
const SCALE = 10n ** BigInt(USDC_DECIMALS);

/** 10_500_000n → 10.5 (exact: every 6-decimal amount below 2^53 base units is a JSON number that round-trips). */
export function toHuman(units: bigint): number {
  if (units < 0n) throw new Error('amount must not be negative');
  if (units > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('amount too large to send exactly');
  const whole = units / SCALE;
  const frac = (units % SCALE).toString().padStart(USDC_DECIMALS, '0').replace(/0+$/, '');
  return Number(frac ? `${whole}.${frac}` : `${whole}`);
}

/** 10.5 or "10.5" → 10_500_000n. Throws on negatives, non-numbers or precision beyond 6 decimals. */
export function fromHuman(value: number | string): bigint {
  let s: string;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`not a finite amount: ${value}`);
    // String(1e-7) is "1e-7"; toFixed gives the plain decimal form for small values.
    s = Math.abs(value) < 1e-6 ? value.toFixed(20) : String(value);
  } else if (typeof value === 'string') {
    s = value.trim();
  } else {
    throw new Error(`not an amount: ${String(value)}`);
  }
  const m = /^(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) throw new Error(`not a non-negative decimal amount: ${String(value)}`);
  const frac = (m[2] ?? '').replace(/0+$/, '');
  if (frac.length > USDC_DECIMALS) throw new Error(`amount ${s} has more than ${USDC_DECIMALS} decimals`);
  return BigInt(m[1]!) * SCALE + BigInt(frac.padEnd(USDC_DECIMALS, '0') || '0');
}
