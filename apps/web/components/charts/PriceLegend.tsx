// Legend and table view for the price map (home). Five fixed bins of the annual rate on the amber sequential ramp,
// plus "no funded bids" as an outlined neutral. Each bin carries its text label and count, so no meaning is colour-only.
import Link from 'next/link';
import { binCounts, markerPrice, PRICE_BINS, type MarketPoint } from '../../lib/charts/price-scale';
import { formatBps } from '../format';
import { marketItemHref } from '../../lib/market-links';
import './charts.css';

/** `place` is the place name when known, else the coordinates; `coords` are always the coordinates. */
export type PricedRow = MarketPoint & { label: string; place: string; coords?: string };

export function PriceLegend({ points }: { points: readonly PricedRow[] }) {
  const counts = binCounts(points);
  const sorted = [...points].sort((a, b) => (a.rateBps ?? Infinity) - (b.rateBps ?? Infinity) || Number(a.id) - Number(b.id));
  return (
    <div className="pc-price-legend">
      <ul className="pc-bins" aria-label="Price map legend: rate a year (clearing rate, or best funded bid while open)">
        {PRICE_BINS.map((b) => (
          <li key={b.index}>
            <span className="pc-bins__swatch" style={{ background: `var(${b.token})` }} aria-hidden="true" />
            {b.label}
            <span className="pc-bins__count">({counts.bins[b.index]})</span>
          </li>
        ))}
        <li>
          <span className="pc-bins__swatch pc-bins__swatch--none" aria-hidden="true" />
          No funded bids
          <span className="pc-bins__count">({counts.noBids})</span>
        </li>
      </ul>
      <p className="pc-note">Rate a year: the clearing rate once an auction clears, the best funded bid while it is open.</p>
      {points.length > 0 ? (
        <details className="pc-tableview">
          <summary>Show prices as a table</summary>
          <div className="pc-table-wrap">
            <table className="pc-table">
              <thead>
                <tr>
                  <th scope="col">Request</th>
                  <th scope="col">Where</th>
                  <th scope="col" className="pc-num">
                    Rate a year
                  </th>
                  <th scope="col">Basis</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((p) => {
                  const m = markerPrice(p);
                  return (
                    <tr key={p.id}>
                      <td>
                        <Link href={marketItemHref(p)}>{p.label}</Link>
                      </td>
                      <td title={p.coords && p.coords !== p.place ? p.coords : undefined}>{p.place}</td>
                      <td className="pc-num">{m.kind === 'no_bids' ? '—' : formatBps(m.rateBps)}</td>
                      <td>{m.kind === 'cleared' ? 'Clearing rate' : m.kind === 'best_bid' ? 'Best funded bid' : 'No funded bids yet'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
    </div>
  );
}
