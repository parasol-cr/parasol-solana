'use client';
// Live bid curve (request page): funded bids, cheapest first, as a supply staircase. x = cumulative capacity, y = the
// annual rate. The buyer's limit is a vertical line (a quantity), the maximum rate a horizontal ceiling, and the
// clearing rate the amber line at the height of the step that crosses the limit. The marginal bid's unused part is
// hatched: it stays locked in its escrow until settlement (D28). Hand-written SVG, measured to the container width.
import { useId, useState } from 'react';
import { linear, niceTicks, compactUsdc } from '../../lib/charts/axis';
import type { BidCurve, CurveStep } from '../../lib/charts/bid-curve';
import { formatBps, formatUnits } from '../format';
import { ChartTooltip, type Tip } from './ChartTooltip';
import { useChartWidth } from './useChartWidth';
import './charts.css';

const U = 1_000_000n;
const usdc = (v: bigint) => `${formatUnits(v, 6, 2)} USDC`;
const STATE_TEXT: Record<CurveStep['state'], string> = {
  filled: 'Filled',
  partial: 'Partly filled',
  refunded: 'Above the clearing rate: refunded',
  waiting: 'Waiting for more capacity',
};

function topRounded(x: number, y: number, w: number, h: number, r: number): string {
  if (w <= 0 || h <= 0) return '';
  const rr = Math.max(0, Math.min(r, w / 2, h));
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

/** settled: the protection settled, so a partial fill's unused capacity already went back to its backer (D28). */
export function BidCurveChart({ curve, idPrefix, settled = false }: { curve: BidCurve; idPrefix?: string; settled?: boolean }) {
  const [box, width] = useChartWidth<HTMLDivElement>();
  const [tip, setTip] = useState<Tip>(null);
  const rid = useId();
  const uid = (idPrefix ?? rid).replace(/[^a-zA-Z0-9_-]/g, '');
  const narrow = width < 480;
  const H = narrow ? 240 : 280;
  const M = { l: narrow ? 40 : 48, r: narrow ? 12 : 20, t: 34, b: 40 };
  const IW = Math.max(40, width - M.l - M.r);
  const IH = H - M.t - M.b;

  // x: bigint base units → px, with 5 % air after the larger of the book and the limit.
  const xDomain = (curve.xMax * 105n) / 100n;
  const x = (v: bigint) => M.l + (Number((v * 1_000_000n) / xDomain) / 1_000_000) * IW;
  const yTicks = niceTicks(curve.maxRateBps, narrow ? 3 : 4);
  const yTop = Math.max(yTicks[yTicks.length - 1]!, curve.maxRateBps);
  const y = linear(0, yTop, M.t + IH, M.t);
  const xTicks = niceTicks(Number(xDomain / U), narrow ? 3 : 4).filter((t) => BigInt(Math.round(t * 1e6)) <= xDomain);

  const { steps, clearingRateBps, filled, limit, maxRateBps, final, lockedUnused } = curve;
  const clearingLabel = clearingRateBps === null ? null : `${final ? 'Clearing' : 'If cleared now'} ${formatBps(clearingRateBps)}`;
  const limitX = x(limit);
  const limitAnchor = limitX > M.l + IW - 70 ? 'end' : 'start';

  const show = (s: CurveStep, cx: number, cy: number) =>
    setTip({
      x: cx,
      y: cy,
      value: `${formatBps(s.rateBps)} a year · ${usdc(s.capacity)}`,
      label: `Bid #${s.id}: ${STATE_TEXT[s.state]}`,
      lines: [
        `Cumulative ${usdc(s.to)}`,
        ...(s.state === 'partial' ? [`${usdc(s.filled)} accepted, ${usdc(s.capacity - s.filled)} ${settled ? 'went back to the backer at settlement' : 'locked until settlement'}`] : []),
      ],
    });

  const partial = steps.find((s) => s.state === 'partial');
  const summary =
    steps.length === 0
      ? `No funded bids yet. The buyer asks for ${usdc(limit)} at no more than ${formatBps(maxRateBps)} a year.`
      : [
          `${steps.length} funded ${steps.length === 1 ? 'bid' : 'bids'} offer ${usdc(curve.total)} against a limit of ${usdc(limit)}, at rates from ${formatBps(steps[0]!.rateBps)} to ${formatBps(steps[steps.length - 1]!.rateBps)} a year.`,
          clearingRateBps === null
            ? 'Not enough capacity to clear yet.'
            : `${final ? 'Cleared' : 'If the auction cleared now it would clear'} at ${formatBps(clearingRateBps)} a year with ${usdc(filled)} filled.`,
          partial
            ? settled
              ? `Bid #${partial.id} was partly filled: ${usdc(lockedUnused)} went back to its backer at settlement (D28).`
              : final
              ? `Bid #${partial.id} is partly filled: ${usdc(lockedUnused)} stays locked in its escrow until settlement (D28).`
              : `Bid #${partial.id} would be partly filled: ${usdc(lockedUnused)} would stay locked in its escrow until settlement (D28).`
            : '',
        ]
          .filter(Boolean)
          .join(' ');

  return (
    <figure className="pc-figure" aria-labelledby={`${uid}-cap`}>
      <div className="pc-box" ref={box} onPointerLeave={() => setTip(null)}>
        <svg className="pc-svg" width="100%" height={H} viewBox={`0 0 ${width} ${H}`} role="img" aria-label={`Bid curve. ${summary}`}>
          <defs>
            <pattern id={`${uid}-hatch`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect className="c-hatch-bg" width="5" height="5" />
              <line className="c-hatch-line" x1="0" y1="0" x2="0" y2="5" />
            </pattern>
          </defs>
          {yTicks.map((t) => (
            <g key={t}>
              <line className="c-grid" x1={M.l} x2={M.l + IW} y1={y(t)} y2={y(t)} />
              <text x={M.l - 8} y={y(t) + 4} textAnchor="end">
                {t / 100} %
              </text>
            </g>
          ))}
          {steps.map((s) => {
            const x0 = x(s.from) + 1;
            const x1 = x(s.to) - 1;
            const xf = x(s.from + s.filled);
            const top = y(s.rateBps);
            const h = y(0) - top;
            const hitW = Math.max(24, x1 - x0);
            const hitX = (x0 + x1) / 2 - hitW / 2;
            return (
              <g
                key={s.id}
                className="c-mark c-block"
                tabIndex={0}
                role="img"
                aria-label={`Bid ${s.id}: ${formatBps(s.rateBps)} a year, ${usdc(s.capacity)}, ${STATE_TEXT[s.state]}`}
                onPointerEnter={() => show(s, (x0 + x1) / 2, top)}
                onFocus={() => show(s, (x0 + x1) / 2, top)}
                onBlur={() => setTip(null)}
              >
                {s.state === 'filled' ? <path className="c-shape c-in" d={topRounded(x0, top, x1 - x0, h, 4)} /> : null}
                {s.state === 'partial' ? (
                  <>
                    <path className="c-shape c-in" d={topRounded(x0, top, xf - x0 - 1, h, 4)} />
                    <path className="c-shape" style={{ fill: `url(#${uid}-hatch)` }} d={topRounded(xf + 1, top, x1 - xf - 1, h, 4)} />
                  </>
                ) : null}
                {s.state === 'refunded' || s.state === 'waiting' ? <path className="c-shape c-out" d={topRounded(x0, top, x1 - x0, h, 4)} /> : null}
                <rect className="c-hit" x={hitX} y={top - 6} width={hitW} height={h + 6} />
              </g>
            );
          })}
          <line className="c-axis" x1={M.l} x2={M.l + IW} y1={y(0)} y2={y(0)} />
          {xTicks.map((t) => (
            <text key={t} x={x(BigInt(Math.round(t * 1e6)))} y={y(0) + 16} textAnchor="middle">
              {compactUsdc(t)}
            </text>
          ))}
          <text x={M.l + IW} y={H - 4} textAnchor="end">
            Cumulative capacity, test USDC
          </text>

          {/* The buyer's maximum rate: a ceiling no bid can pass. */}
          <line className="c-ref" x1={M.l} x2={M.l + IW} y1={y(maxRateBps)} y2={y(maxRateBps)} />
          <text className="c-label-2 c-halo" x={M.l + 4} y={y(maxRateBps) - 6}>
            Max rate {formatBps(maxRateBps)}
          </text>

          {/* The buyer's limit: the quantity to fill. */}
          <line className="c-ref" x1={limitX} x2={limitX} y1={M.t - 22} y2={y(0)} />
          <text className="c-label-2 c-halo" x={limitX + (limitAnchor === 'start' ? 6 : -6)} y={M.t - 12} textAnchor={limitAnchor}>
            Limit {formatUnits(limit, 6, 0)}
          </text>

          {/* The clearing rate: one public price for every accepted backer. */}
          {clearingRateBps !== null ? (
            <>
              <line className="c-price" x1={M.l} x2={x(filled)} y1={y(clearingRateBps)} y2={y(clearingRateBps)} strokeDasharray={final ? undefined : '6 3'} />
              <circle className="c-price-dot" cx={x(filled)} cy={y(clearingRateBps)} r={5} />
              <text
                className="c-label c-halo"
                x={Math.min(x(filled) + 8, M.l + IW)}
                y={y(clearingRateBps) - 8}
                textAnchor={x(filled) + 120 > M.l + IW ? 'end' : 'start'}
              >
                {clearingLabel}
              </text>
            </>
          ) : null}
          {steps.length === 0 ? (
            <text className="c-label-2" x={M.l + IW / 2} y={M.t + IH / 2} textAnchor="middle">
              No funded bids yet
            </text>
          ) : null}
        </svg>
        <ChartTooltip tip={tip} width={width} />
      </div>
      <ul className="pc-legend" aria-label="Legend">
        {steps.some((s) => s.filled > 0n) ? (
          <li>
            <span className="pc-key" style={{ background: 'var(--chart-1)' }} /> {final ? 'Filled capacity' : 'Would fill now'}
          </li>
        ) : null}
        {partial ? (
          <li>
            <span className="pc-key pc-key--hatch" /> {settled ? 'Unused, returned at settlement (D28)' : 'Unused, locked until settlement (D28)'}
          </li>
        ) : null}
        {steps.some((s) => s.state === 'refunded' || s.state === 'waiting') ? (
          <li>
            <span className="pc-key" style={{ background: 'var(--chart-muted)' }} /> {final ? 'Refunded' : 'Not filled'}
          </li>
        ) : null}
        {clearingRateBps !== null ? (
          <li>
            <span className="pc-key pc-key--line" style={{ background: 'var(--chart-price)' }} /> {final ? 'Clearing rate' : 'Indicative clearing rate'}
          </li>
        ) : null}
        <li>
          <span className="pc-key pc-key--dash" /> Limit and max rate
        </li>
      </ul>
      <figcaption id={`${uid}-cap`} className="pc-summary">
        {summary} Every bid is also listed in the table below.
      </figcaption>
    </figure>
  );
}
