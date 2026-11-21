// Display helpers with no floating point (SPEC §1 invariant 2).
import { USDC_DECIMALS, formatScaled } from '../../../../lib/units';

/** "5000000000" base units → "5,000 USDC". */
export function usdc(baseUnits: string): string {
  const [whole, frac] = formatScaled(BigInt(baseUnits), USDC_DECIMALS).split('.');
  const grouped = whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${grouped}${frac ? `.${frac}` : ''} USDC`;
}

/** 420 bps → "4.20 %". */
export function percent(bps: number): string {
  return `${Math.floor(bps / 100)}.${String(bps % 100).padStart(2, '0')} %`;
}

export function utc(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toISOString().replace('T', ' ').replace(/:\d\d\.\d{3}Z$/, ' UTC');
}

export function countdown(seconds: number): string {
  if (seconds <= 0) return 'ended';
  const d = Math.floor(seconds / 86_400);
  const h = Math.floor((seconds % 86_400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${d > 0 ? `${d}d ` : ''}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
