// Mock chart styles for the market screens (DESIGN.md §3.4). Synthetic example data, static SVG; the charts
// session builds the real ones from these tokens. Rates are integer basis points, capacities whole test USDC.
import { formatBps } from '../../components/format';
import { HAZARDS, HazardIcon } from './icons';

const fmtK = (n: number) => (n === 0 ? '0' : `${n / 1000}k`);
const grp = (n: number) => n.toLocaleString('en-US');

export type MockBid = { backer: string; rateBps: number; capacity: number };

/** Bids sorted by rate; the limit fills from the cheapest up; the marginal bid sets one price for all. */
export function clearBids(bids: MockBid[], limit: number) {
  let left = limit;
  let clearing = 0;
  const rows = [...bids]
    .sort((a, b) => a.rateBps - b.rateBps)
    .map((b) => {
      const filled = Math.max(0, Math.min(b.capacity, left));
      left -= filled;
      if (filled > 0) clearing = b.rateBps;
      return { ...b, filled };
    });
  return { rows, clearing, filled: limit - left };
}

const W = 640;
const H = 280;
const M = { l: 48, r: 112, t: 16, b: 40 };
const IW = W - M.l - M.r;
const IH = H - M.t - M.b;

function topRounded(x: number, y: number, w: number, h: number, r = 4) {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

export function BidCurve({ bids, limit, maxRateBps }: { bids: MockBid[]; limit: number; maxRateBps: number }) {
  const { rows, clearing } = clearBids(bids, limit);
  const total = rows.reduce((s, r) => s + r.capacity, 0);
  const xMax = Math.ceil((total * 1.05) / 20000) * 20000;
  const yMax = 700;
  const x = (v: number) => M.l + (v / xMax) * IW;
  const y = (bps: number) => M.t + IH - (bps / yMax) * IH;
  let cum = 0;
  return (
    <figure style={{ margin: 0 }}>
      <svg className="pds-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby="bc-title bc-desc">
        <title id="bc-title">Bid curve</title>
        <desc id="bc-desc">
          Bids sorted by rate against cumulative capacity. The limit of {grp(limit)} test USDC fills at a clearing rate of {formatBps(clearing)} a year.
        </desc>
        {[0, 200, 400, 600].map((t) => (
          <g key={t}>
            <line className="c-grid" x1={M.l} x2={M.l + IW} y1={y(t)} y2={y(t)} />
            <text x={M.l - 8} y={y(t) + 4} textAnchor="end">
              {t / 100} %
            </text>
          </g>
        ))}
        {rows.map((r, idx) => {
          const x0 = x(cum) + 1;
          const wIn = x(cum + r.filled) - x(cum);
          const wAll = x(cum + r.capacity) - x(cum) - 2;
          const top = y(r.rateBps);
          const h = y(0) - top;
          cum += r.capacity;
          const tip = `${r.backer}: ${grp(r.capacity)} USDC at ${formatBps(r.rateBps)}${r.filled === 0 ? ', not filled' : r.filled < r.capacity ? `, ${grp(r.filled)} filled` : ', filled'}`;
          return (
            <g key={r.backer} className="c-grow" style={{ ['--i' as string]: idx }}>
              <title>{tip}</title>
              <path className="c-bar-out" d={topRounded(x0, top, wAll, h)} />
              {r.filled > 0 ? (
                <path className="c-bar-in" d={topRounded(x0, top, Math.max(0, Math.min(wAll, wIn - (r.filled === r.capacity ? 2 : 1))), h, r.filled === r.capacity ? 4 : 0)} />
              ) : null}
            </g>
          );
        })}
        <line className="c-axis" x1={M.l} x2={M.l + IW} y1={y(0)} y2={y(0)} />
        {[0, 50000, 100000].filter((t) => t <= xMax).map((t) => (
          <text key={t} x={x(t)} y={y(0) + 18} textAnchor="middle">
            {fmtK(t)}
          </text>
        ))}
        <text x={M.l + IW} y={H - 4} textAnchor="end">
          Cumulative capacity, test USDC
        </text>
        {/* Buyer's maximum rate */}
        <line className="c-ref" x1={M.l} x2={M.l + IW} y1={y(maxRateBps)} y2={y(maxRateBps)} />
        <text className="c-label-2" x={M.l + IW + 8} y={y(maxRateBps) + 4}>
          Buyer max {formatBps(maxRateBps)}
        </text>
        {/* Limit asked */}
        <line className="c-ref" x1={x(limit)} x2={x(limit)} y1={M.t} y2={y(0)} />
        <text className="c-label-2" x={x(limit) + 6} y={M.t + 10}>
          Limit {fmtK(limit)}
        </text>
        {/* Clearing rate: the price */}
        <line className="c-price c-draw c-draw--late" pathLength={1} x1={M.l} x2={M.l + IW} y1={y(clearing)} y2={y(clearing)} />
        <text className="c-label c-fade c-fade--late" x={M.l + IW + 8} y={y(clearing) + 4}>
          Clearing {formatBps(clearing)}
        </text>
      </svg>
      <ul className="pds-legend">
        <li>
          <span className="pds-key" style={{ background: 'var(--chart-1)' }} /> Filled capacity
        </li>
        <li>
          <span className="pds-key" style={{ background: 'var(--chart-muted)' }} /> Not filled
        </li>
        <li>
          <span className="pds-key pds-key--line" style={{ background: 'var(--chart-price)' }} /> Clearing rate, one price for all
        </li>
      </ul>
      <details className="pds-tableview">
        <summary>Show as table</summary>
        <BidTable bids={bids} limit={limit} />
      </details>
    </figure>
  );
}

export function BidTable({ bids, limit }: { bids: MockBid[]; limit: number }) {
  const { rows, clearing } = clearBids(bids, limit);
  const maxCap = Math.max(...rows.map((r) => r.capacity));
  return (
    <div className="pds-table-wrap" data-reveal>
      <table className="pds-table pds-book">
        <thead>
          <tr>
            <th scope="col">Backer</th>
            <th scope="col" className="pds-r">
              Rate a year
            </th>
            <th scope="col">Capacity</th>
            <th scope="col" className="pds-r">
              Filled
            </th>
            <th scope="col">State</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const isClearing = r.rateBps === clearing && r.filled > 0;
            return (
              <tr key={r.backer} className={[r.filled === 0 ? 'is-out' : '', isClearing ? 'is-clearing' : ''].join(' ')}>
                <td>{r.backer}</td>
                <td className="pds-r">{formatBps(r.rateBps)}</td>
                <td className="pds-depth">
                  <span className="pds-depth__bar c-growx" style={{ width: `calc((100% - var(--s-6)) * ${r.capacity / maxCap})`, ['--i' as string]: rows.indexOf(r) }} aria-hidden="true" />
                  <span className="pds-depth__val pds-num" style={{ fontWeight: 500 }}>
                    {grp(r.capacity)}
                  </span>
                </td>
                <td className="pds-r">{r.filled ? grp(r.filled) : '—'}</td>
                <td>
                  <span className="pds-book__state">
                    {r.filled === 0 ? 'Above clearing, refunded' : isClearing ? 'Sets the price' : 'Filled'}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Market price over the bidding window vs the rate implied by history: same unit, one axis, step line. */
export function PriceHistory({ days, historyBps, compact = false }: { days: number[]; historyBps: number; compact?: boolean }) {
  const w = compact ? 520 : W;
  const h = compact ? 150 : 240;
  const m = compact ? { l: 36, r: 92, t: 10, b: 24 } : { l: 48, r: 112, t: 16, b: 36 };
  const iw = w - m.l - m.r;
  const ih = h - m.t - m.b;
  const yMax = 700;
  const x = (i: number) => m.l + (i / (days.length - 1)) * iw;
  const y = (bps: number) => m.t + ih - (bps / yMax) * ih;
  let d = `M${x(0)},${y(days[0]!)}`;
  for (let i = 1; i < days.length; i++) d += `H${x(i)}V${y(days[i]!)}`;
  const last = days[days.length - 1]!;
  return (
    <figure style={{ margin: 0 }}>
      <svg className="pds-chart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Market price fell from ${formatBps(days[0]!)} to ${formatBps(last)} a year over ${days.length} days; history implies ${formatBps(historyBps)}.`}>
        {(compact ? [0, 300, 600] : [0, 200, 400, 600]).map((t) => (
          <g key={t}>
            <line className="c-grid" x1={m.l} x2={m.l + iw} y1={y(t)} y2={y(t)} />
            <text x={m.l - 8} y={y(t) + 4} textAnchor="end">
              {t / 100} %
            </text>
          </g>
        ))}
        <line className="c-axis" x1={m.l} x2={m.l + iw} y1={y(0)} y2={y(0)} />
        {days.map((_, i) =>
          compact && i % 2 ? null : (
            <text key={i} x={x(i)} y={y(0) + 16} textAnchor="middle">
              Day {i + 1}
            </text>
          ),
        )}
        <line className="c-ref" x1={m.l} x2={m.l + iw} y1={y(historyBps)} y2={y(historyBps)} />
        <text className="c-label-2" x={m.l + iw + 8} y={y(historyBps) + 4}>
          History {formatBps(historyBps)}
        </text>
        <path className="c-price c-draw" pathLength={1} d={d} />
        {days.map((v, i) => (
          <g key={i}>
            <title>{`Day ${i + 1}: ${formatBps(v)} a year`}</title>
            <circle cx={x(i)} cy={y(v)} r={12} fill="transparent" />
          </g>
        ))}
        <circle className="c-dot c-pop" cx={x(days.length - 1)} cy={y(last)} r={5} />
        <text className="c-label c-fade c-fade--late" x={m.l + iw + 8} y={y(last) + 4}>
          Market {formatBps(last)}
        </text>
      </svg>
      {compact ? null : (
        <ul className="pds-legend">
          <li>
            <span className="pds-key pds-key--line" style={{ background: 'var(--chart-price)' }} /> Market price (clearing rate if bidding closed that day)
          </li>
          <li>
            <span className="pds-key pds-key--dash" /> Rate implied by the historical record
          </li>
        </ul>
      )}
    </figure>
  );
}

// Deterministic synthetic grid for the price map mock.
const COLS = 11;
const ROWS = 6;
const BINS = [
  { label: '< 2 %', v: 'var(--seq-300)' },
  { label: '2–4 %', v: 'var(--seq-400)' },
  { label: '4–6 %', v: 'var(--seq-500)' },
  { label: '6–8 %', v: 'var(--seq-600)' },
  { label: '≥ 8 %', v: 'var(--seq-700)' },
];

export function PriceMap() {
  const r = 22;
  const hw = Math.sqrt(3) * r;
  const cells: { cx: number; cy: number; bin: number; bps: number; dist: number }[] = [];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const cx = 24 + col * hw + (row % 2 ? hw / 2 : 0);
      const cy = 26 + row * r * 1.5;
      const dist = Math.hypot(col - 7.2, (row - 2.2) * 1.3);
      const wobble = ((col * 7 + row * 13) % 5) - 2;
      const bps = Math.max(80, Math.round(980 - dist * 120 + wobble * 35));
      const bin = bps < 200 ? 0 : bps < 400 ? 1 : bps < 600 ? 2 : bps < 800 ? 3 : 4;
      cells.push({ cx, cy, bin, bps, dist });
    }
  }
  const pts = (cx: number, cy: number) =>
    Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 180) * (60 * i - 30);
      return `${(cx + (r - 1) * Math.cos(a)).toFixed(1)},${(cy + (r - 1) * Math.sin(a)).toFixed(1)}`;
    }).join(' ');
  const pin = cells[2 * COLS + 7]!;
  return (
    <figure style={{ margin: 0 }}>
      <svg className="pds-hexmap" viewBox="0 0 440 236" role="img" aria-label="Synthetic price map: rates rise toward the hazard centre.">
        {cells.map((c, i) => (
          <polygon key={i} className="c-hex" points={pts(c.cx, c.cy)} style={{ fill: BINS[c.bin]!.v, ['--d' as string]: c.dist.toFixed(2) }}>
            <title>{`${formatBps(c.bps)} a year`}</title>
          </polygon>
        ))}
        <circle className="c-pin c-pop" cx={pin.cx} cy={pin.cy} r={6} />
        <text className="c-fade c-fade--late" x={pin.cx + 10} y={pin.cy - 10}>
          Your point {formatBps(pin.bps)}
        </text>
      </svg>
      <div className="pds-bins" aria-label="Legend: price, a year">
        {BINS.map((b) => (
          <div key={b.label}>
            <span style={{ background: b.v }} />
            {b.label}
          </div>
        ))}
      </div>
    </figure>
  );
}

/** Categorical in use: open protections by hazard, direct-labelled, hazard colours fixed. */
export function HazardBars({ counts }: { counts: Record<string, number> }) {
  const max = Math.max(...Object.values(counts));
  return (
    <div role="img" aria-label={HAZARDS.map((h) => `${h.label} ${counts[h.id]}`).join(', ')}>
      {HAZARDS.map((h) => (
        <div key={h.id} style={{ display: 'grid', gridTemplateColumns: '7.5rem 1fr 2.5rem', alignItems: 'center', gap: 'var(--s-3)', marginBottom: 'var(--s-2)' }}>
          <span className="pds-legend" style={{ margin: 0 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--ink)' }}>
              <span style={{ color: h.colour, display: 'inline-flex' }}>
                <HazardIcon hazard={h.id} />
              </span>
              {h.label}
            </span>
          </span>
          <span className="c-growx" style={{ height: 14, borderRadius: '0 4px 4px 0', background: h.colour, width: `${(100 * (counts[h.id] ?? 0)) / max}%`, ['--i' as string]: HAZARDS.indexOf(h) }} />
          <span className="pds-num" style={{ fontSize: 'var(--text-sm)', textAlign: 'right' }}>
            {counts[h.id]}
          </span>
        </div>
      ))}
    </div>
  );
}
