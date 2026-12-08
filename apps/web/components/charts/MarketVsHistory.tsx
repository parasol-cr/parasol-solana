// "Market says X % a year, history says Y %" (request page). Two bars on one shared axis in the same unit (% a year),
// the price in amber, history neutral (hatched when the record is too short to trust). The verdict pill uses the
// diverging pair (cheaper ↔ dearer) and always says it in words; with thin history it declines to pick a side.
import { compareToHistory, thinHistoryNote, yearsDisplay, type HistoryView } from '../../lib/charts/history';
import { niceTicks } from '../../lib/charts/axis';
import { formatBps } from '../format';
import './charts.css';

export type MarketRate = { bps: number; kind: 'clearing' | 'indicative' | 'best_bid' } | null;

const KIND_TEXT: Record<NonNullable<MarketRate>['kind'], string> = {
  clearing: 'clearing rate',
  indicative: 'if the auction cleared now',
  best_bid: 'best funded bid so far',
};

const VERDICT = {
  cheaper: { text: 'The market prices this below its historical frequency', swatch: 'var(--div-low)' },
  close: { text: 'The market price is close to the historical frequency', swatch: 'var(--div-mid)' },
  dearer: { text: 'The market prices this above its historical frequency', swatch: 'var(--div-high)' },
  not_comparable: { text: 'Not enough history to say whether the price is high or low', swatch: null },
} as const;

export function MarketVsHistory({ market, history }: { market: MarketRate; history: HistoryView | null }) {
  const freq = history?.frequencyBps ?? null;
  // One shared axis in % a year, never past 100 % (a frequency cannot exceed every year).
  const top = niceTicks(Math.max(market?.bps ?? 0, freq ?? 0, 100), 4);
  const max = Math.min(10_000, top[top.length - 1]!);
  const pct = (bps: number) => `${(bps * 100) / max}%`;
  const verdict = history ? VERDICT[compareToHistory(market?.bps ?? null, history)] : VERDICT.not_comparable;
  const note = history ? thinHistoryNote(history) : 'No stored public data cover this point, so there is no history to compare with.';
  const thin = history?.thin ?? true;

  const marketText = market ? `${formatBps(market.bps)} a year` : 'no price yet';
  const historyText = freq === null ? 'no data' : `${formatBps(freq)} a year`;

  return (
    <figure className="pc-figure" aria-label={`Market says ${marketText}; history says ${historyText}.`}>
      <dl className="pc-says">
        <div className="is-market">
          <dt>Market says</dt>
          <dd>
            {market ? formatBps(market.bps) : '—'} <small>a year</small>
          </dd>
          <dt className="sr-only">Based on</dt>
          <dd>
            <small>{market ? KIND_TEXT[market.kind] : 'no funded bids yet'}</small>
          </dd>
        </div>
        <div>
          <dt>History says</dt>
          <dd>
            {freq === null ? '—' : `${thin ? '≈ ' : ''}${formatBps(freq)}`} <small>a year</small>
          </dd>
          <dt className="sr-only">Based on</dt>
          <dd>
            <small>{history ? `${yearsDisplay(history.yearsTenths)} ${history.yearsTenths === 10 ? 'year' : 'years'} of ${history.source}` : 'no stored data'}</small>
          </dd>
        </div>
      </dl>

      <div className="pc-bars" aria-hidden="true">
        <div className="pc-bar">
          <span className="pc-bar__name">
            Market <strong>{market ? formatBps(market.bps) : '—'}</strong>
          </span>
          <span className="pc-bar__track">
            {market ? <span className="pc-bar__fill pc-bar__fill--market" style={{ width: pct(market.bps) }} /> : null}
          </span>
        </div>
        <div className="pc-bar">
          <span className="pc-bar__name">
            History <strong>{freq === null ? '—' : formatBps(freq)}</strong>
          </span>
          <span className="pc-bar__track">
            {freq !== null ? <span className={`pc-bar__fill ${thin ? 'pc-bar__fill--thin' : 'pc-bar__fill--history'}`} style={{ width: pct(freq) }} /> : null}
          </span>
        </div>
      </div>
      <div className="pc-axis-note" aria-hidden="true">
        <span>0 %</span>
        <span>{max / 100} % a year</span>
      </div>

      <p className="pc-verdict">
        {verdict.swatch ? <span className="pc-verdict__swatch" style={{ background: verdict.swatch }} aria-hidden="true" /> : null}
        {verdict.text}
      </p>
      {history ? <p className="pc-note">{history.basis}</p> : null}
      {note ? <p className="pc-note">{note}</p> : null}
      <p className="pc-note">
        The rate is what backers ask a year for each unit of limit, including their margin and cost of capital: a price, not a forecast or a probability.
      </p>
    </figure>
  );
}
