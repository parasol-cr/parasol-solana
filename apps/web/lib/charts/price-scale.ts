// The price map's sequential scale (DESIGN.md §3.4): five fixed bins of the annual rate on the amber ramp,
// steps 300–700 in both themes. Fixed breakpoints, not quantiles, so a colour means the same price on every
// visit and a new request never repaints the others. Pure and client-safe.

export type PriceBin = {
  /** 0 (cheapest) … 4 (dearest). */
  index: number;
  /** Inclusive lower bound in bps; null for the first bin. */
  minBps: number | null;
  /** Exclusive upper bound in bps; null for the last bin. */
  maxBps: number | null;
  label: string;
  /** CSS custom property holding the colour; light and dark steps live in globals.css. */
  token: string;
};

/** Breakpoints in basis points: < 2 %, 2–4 %, 4–6 %, 6–8 %, ≥ 8 % a year. */
export const PRICE_BREAKS_BPS = [200, 400, 600, 800] as const;

export const PRICE_BINS: readonly PriceBin[] = [
  { index: 0, minBps: null, maxBps: 200, label: 'under 2 %', token: '--seq-300' },
  { index: 1, minBps: 200, maxBps: 400, label: '2–4 %', token: '--seq-400' },
  { index: 2, minBps: 400, maxBps: 600, label: '4–6 %', token: '--seq-500' },
  { index: 3, minBps: 600, maxBps: 800, label: '6–8 %', token: '--seq-600' },
  { index: 4, minBps: 800, maxBps: null, label: '8 % or more', token: '--seq-700' },
];

/** The bin for an annual rate in whole basis points. */
export function priceBin(bps: number): PriceBin {
  if (!Number.isSafeInteger(bps) || bps < 0) throw new Error(`rate must be a non-negative integer of bps, got ${bps}`);
  let i = 0;
  while (i < PRICE_BREAKS_BPS.length && bps >= PRICE_BREAKS_BPS[i]!) i++;
  return PRICE_BINS[i]!;
}

/** What a marker on the price map shows. */
export type MarketPoint = {
  id: string;
  status: 'open' | 'cleared';
  /** Clearing rate once cleared; the best (lowest) funded bid while open; null while open with no bids. */
  rateBps: number | null;
};

export type MarkerPrice =
  | { kind: 'cleared'; bin: PriceBin; rateBps: number }
  | { kind: 'best_bid'; bin: PriceBin; rateBps: number }
  | { kind: 'no_bids' };

/** Which colour and wording a request gets: cleared and best bid share the scale; no bids stays neutral. */
export function markerPrice(p: MarketPoint): MarkerPrice {
  if (p.rateBps === null) {
    if (p.status === 'cleared') throw new Error(`cleared request ${p.id} without a clearing rate`);
    return { kind: 'no_bids' };
  }
  return { kind: p.status === 'cleared' ? 'cleared' : 'best_bid', bin: priceBin(p.rateBps), rateBps: p.rateBps };
}

/** How many points fall in each bin, for the legend counts. */
export function binCounts(points: readonly MarketPoint[]): { bins: number[]; noBids: number } {
  const bins = PRICE_BINS.map(() => 0);
  let noBids = 0;
  for (const p of points) {
    const m = markerPrice(p);
    if (m.kind === 'no_bids') noBids++;
    else bins[m.bin.index]!++;
  }
  return { bins, noBids };
}
