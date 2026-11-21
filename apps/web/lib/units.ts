// Decimal text <-> scaled integers, with no floating point (SPEC §1 invariant 2).
// Used for USDC (6 decimals, base units) and coordinates (6 decimals, micro-degrees).

export const USDC_DECIMALS = 6;
export const MICRO_DEGREE_DECIMALS = 6;

/**
 * Parses "1234.5" into 1234500000n for 6 decimals. Throws on anything that is not a plain
 * decimal number or that has more fractional digits than `decimals`.
 */
export function parseScaled(text: string, decimals: number, { allowNegative = false } = {}): bigint {
  const s = text.trim();
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) throw new Error(`"${text}" is not a number`);
  const [, sign, whole, frac = ''] = m;
  if (sign && !allowNegative) throw new Error(`"${text}" must not be negative`);
  if (frac.length > decimals) throw new Error(`"${text}" has more than ${decimals} decimals`);
  const v = BigInt(whole! + frac.padEnd(decimals, '0'));
  return sign ? -v : v;
}

/** Formats 1234500000n as "1234.5" for 6 decimals. */
export function formatScaled(v: bigint, decimals: number): string {
  const neg = v < 0n;
  const abs = (neg ? -v : v).toString().padStart(decimals + 1, '0');
  const whole = abs.slice(0, abs.length - decimals);
  const frac = abs.slice(abs.length - decimals).replace(/0+$/, '');
  return `${neg ? '-' : ''}${whole}${frac ? `.${frac}` : ''}`;
}
