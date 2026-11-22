// Shapes a request's bid book into the supply step curve of the live bid chart (SPEC §6). Pure and client-safe.
// Capacities stay bigint base units and rates integer basis points; only the chart scales turn them into pixels.
//
// Axes: x = cumulative capacity (the quantity, cheapest bid first), y = annual rate (the price). Each funded bid is
// one step whose width is its capacity and whose height is its rate, so the outline is the supply curve. The
// buyer's limit is a quantity (a vertical line), the buyer's maximum rate a ceiling (a horizontal line), and the
// clearing rate is the height of the step that crosses the limit.

export type BookBid = { id: string; capacity: bigint; rateBps: number; placedAt: number };

export type StepState =
  /** Fully used. */
  | 'filled'
  /** The marginal bid: partly used; the unused part stays locked until settlement (D28). */
  | 'partial'
  /** Above the clearing rate, or the limit was already full: refunded at clearing. */
  | 'refunded'
  /** Book still open and below the minimum fill: nothing would fill if it cleared now. */
  | 'waiting';

export type CurveStep = {
  id: string;
  rateBps: number;
  capacity: bigint;
  /** Cumulative capacity before and after this bid. */
  from: bigint;
  to: bigint;
  /** Accepted part (0 when refunded or waiting). */
  filled: bigint;
  state: StepState;
};

export type BidCurve = {
  steps: CurveStep[];
  total: bigint;
  limit: bigint;
  maxRateBps: number;
  /** Rate of the marginal accepted bid, or null when the book does not fill the minimum. */
  clearingRateBps: number | null;
  filled: bigint;
  /** The D28 partial fill, if any: the marginal bid's unused capacity. */
  lockedUnused: bigint;
  /** True when the numbers describe a done clearing; false when they are "if it cleared now". */
  final: boolean;
  /** Upper end of the capacity axis: the larger of the limit and the book, so both lines are always on screen. */
  xMax: bigint;
};

/** Same order as the core's `clear`: rate, then time, then id. */
export function sortBook(bids: readonly BookBid[]): BookBid[] {
  return [...bids].sort((a, b) => a.rateBps - b.rateBps || a.placedAt - b.placedAt || cmpId(a.id, b.id));
}

function cmpId(a: string, b: string): number {
  const x = BigInt(a), y = BigInt(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

/**
 * Builds the curve. `accepted` maps bid id → accepted amount, from the stored protection shares when the auction is
 * cleared, or from the core's `clear` preview while it is open (pass `final: false`). An empty map means unfilled.
 */
export function buildBidCurve(input: {
  bids: readonly BookBid[];
  limit: bigint;
  maxRateBps: number;
  accepted: ReadonlyMap<string, bigint>;
  final: boolean;
}): BidCurve {
  const { limit, maxRateBps, accepted, final } = input;
  if (limit <= 0n) throw new Error('limit must be positive');
  let cum = 0n;
  let clearingRateBps: number | null = null;
  let filled = 0n;
  let lockedUnused = 0n;
  const anyAccepted = accepted.size > 0;
  const steps: CurveStep[] = sortBook(input.bids).map((b) => {
    if (b.capacity <= 0n) throw new Error(`bid ${b.id} has no capacity`);
    const from = cum;
    cum += b.capacity;
    const take = accepted.get(b.id) ?? 0n;
    if (take < 0n || take > b.capacity) throw new Error(`bid ${b.id} accepted ${take} of ${b.capacity}`);
    let state: StepState;
    if (take === b.capacity) state = 'filled';
    else if (take > 0n) state = 'partial';
    else state = anyAccepted || final ? 'refunded' : 'waiting';
    if (take > 0n) {
      filled += take;
      clearingRateBps = clearingRateBps === null ? b.rateBps : Math.max(clearingRateBps, b.rateBps);
    }
    if (state === 'partial') lockedUnused += b.capacity - take;
    return { id: b.id, rateBps: b.rateBps, capacity: b.capacity, from, to: cum, filled: take, state };
  });
  return { steps, total: cum, limit, maxRateBps, clearingRateBps, filled, lockedUnused, final, xMax: cum > limit ? cum : limit };
}

/**
 * The outline as SVG path commands, given scales. Starts at the origin, rises to each step's rate and runs along it,
 * and drops back to the baseline at the end of the book. Coordinates are rounded to tenths of a pixel.
 */
export function stepPath(steps: readonly CurveStep[], x: (v: bigint) => number, y: (bps: number) => number): string {
  if (steps.length === 0) return '';
  const r = (n: number) => Math.round(n * 10) / 10;
  let d = `M${r(x(0n))},${r(y(0))}`;
  for (const s of steps) d += `V${r(y(s.rateBps))}H${r(x(s.to))}`;
  return `${d}V${r(y(0))}`;
}
