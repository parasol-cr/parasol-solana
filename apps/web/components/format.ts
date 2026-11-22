// Display formatting for the UI. Integer arithmetic only (SPEC §1): money is bigint base units,
// rates are integer basis points, and nothing here goes through floating point.

export const USDC_DECIMALS = 6;
export const NETWORK = 'testnet' as const;

/** Groups the integer part with commas: "1234567" -> "1,234,567". */
function group(whole: string): string {
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * Formats base units as a decimal string with grouping, e.g. 100000000000n -> "100,000".
 * `maxFraction` truncates (never rounds up) extra fractional digits; trailing zeros are dropped.
 */
export function formatUnits(value: bigint | string, decimals = USDC_DECIMALS, maxFraction = 2): string {
  const v = typeof value === 'bigint' ? value : BigInt(value);
  const neg = v < 0n;
  const digits = (neg ? -v : v).toString().padStart(decimals + 1, '0');
  const whole = digits.slice(0, digits.length - decimals);
  const frac = digits.slice(digits.length - decimals, digits.length - decimals + maxFraction).replace(/0+$/, '');
  return `${neg ? '−' : ''}${group(whole)}${frac ? `.${frac}` : ''}`;
}

/** 420 -> "4.20 %". */
export function formatBps(bps: number): string {
  if (!Number.isInteger(bps)) throw new Error('basis points must be an integer');
  const neg = bps < 0;
  const abs = Math.abs(bps);
  return `${neg ? '−' : ''}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, '0')} %`;
}

/** Shortens a Stellar address or hash: "GABC…WXYZ". */
export function shortAddress(value: string, head = 4, tail = 4): string {
  if (value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export type ExplorerKind = 'account' | 'contract' | 'tx';

/** Stellar Expert link on the test network. */
export function explorerUrl(value: string, kind?: ExplorerKind): string {
  const k: ExplorerKind = kind ?? (value.startsWith('C') && value.length === 56 ? 'contract' : value.length === 64 ? 'tx' : 'account');
  return `https://stellar.expert/explorer/${NETWORK}/${k}/${value}`;
}

/** Whole seconds left -> "2 d 4 h", "3 h 12 min", "45 s". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const d = Math.floor(s / 86_400);
  const h = Math.floor((s % 86_400) / 3_600);
  const m = Math.floor((s % 3_600) / 60);
  if (d > 0) return h > 0 ? `${d} d ${h} h` : `${d} d`;
  if (h > 0) return m > 0 ? `${h} h ${m} min` : `${h} h`;
  if (m > 0) return `${m} min`;
  return `${s} s`;
}

/** Unix seconds -> "22 Nov 2026" in UTC, the same for every viewer. */
export function formatDateUtc(unix: number): string {
  return new Date(unix * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}
