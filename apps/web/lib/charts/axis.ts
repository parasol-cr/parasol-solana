// Axis helpers shared by the charts. Display only: values arrive as integers in their own unit.

/** Clean tick values from 0 to at least `max` (integer units), about `count` of them: steps of 1, 2 or 5 × 10^n. */
export function niceTicks(max: number, count = 4): number[] {
  if (!Number.isFinite(max) || max <= 0) return [0];
  const raw = max / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw)!;
  const ticks: number[] = [];
  for (let v = 0; v < max + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  if (ticks[ticks.length - 1]! < max) ticks.push(ticks[ticks.length - 1]! + step);
  return ticks;
}

/** Whole test USDC, compact on an axis: 0, 50, 1.5K, 20K, 1.2M. */
export function compactUsdc(whole: number): string {
  if (whole >= 1_000_000) return `${trim(whole / 1_000_000)}M`;
  if (whole >= 10_000) return `${trim(whole / 1_000)}K`;
  return whole.toLocaleString('en-US');
}

const trim = (n: number) => (Math.round(n * 10) / 10).toString();

/** Linear scale from a domain to a pixel range. */
export function linear(d0: number, d1: number, r0: number, r1: number): (v: number) => number {
  const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0);
  return (v) => r0 + (v - d0) * k;
}
