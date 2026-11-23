'use client';
// Visual trigger evidence (protection page), per template: the fire perimeter around the point (WFIGS), the rolling
// rainfall series with its threshold and triggering window (ERA5 via Open-Meteo), or the epicentres around the
// trigger circle with magnitude against the threshold (USGS). Every view names its source, the event id and the data
// SHA-256 stored with the outcome, and has a table alternative. Hand-written SVG measured to the container width.
import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { linear, niceTicks } from '../../lib/charts/axis';
import { boundsOf, fitFrame, metresLabel, ringsPath, scaleBarMetres, type XY } from '../../lib/charts/geo-frame';
import { windowDayRange } from '../../lib/charts/rain-series';
import type { Evidence, QuakeEvidence, RainEvidence, WildfireEvidence } from '../../lib/evidence';
import { ChartTooltip, type Tip } from './ChartTooltip';
import { useChartWidth } from './useChartWidth';
import './charts.css';

/** 4624 → "462.4" (integer tenths, no floating point). */
const tenths = (v: number) => `${Math.floor(v / 10)}.${v % 10}`;
const mm = (v: number) => `${tenths(v)} mm`;
const mag = (v: number) => `M${tenths(v)}`;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function Provenance({ e }: { e: Evidence }) {
  return (
    <div className="pc-caption">
      <span>
        Source:{' '}
        <a href={e.sourceUrl} target="_blank" rel="noreferrer">
          {e.sourceShort}
        </a>
        , retrieved {e.retrievedAtUtc.slice(0, 10)}
      </span>
      <span>
        Event id: <code>{e.eventId}</code>
      </span>
      <span>
        <details className="ps-verify">
          <summary>Data fingerprint</summary>
          <code>{e.dataSha256}</code>
        </details>
      </span>
    </div>
  );
}

// ---------------------------------------------------------------- wildfire

function WildfireChart({ e }: { e: WildfireEvidence }) {
  const [box, width] = useChartWidth<HTMLDivElement>();
  const H = Math.round(Math.min(380, Math.max(240, width * 0.72)));
  const point: XY = [0, 0];
  const r = e.radiusM;
  const sets: XY[][] = [...e.rings, [point, [-r, -r], [r, r]], ...(e.ignition ? [[e.ignition]] : [])];
  const b = boundsOf(sets);
  const f = fitFrame(b, width, H, 28);
  const [px, py] = f.toPx(point);
  const rPx = r * f.scale;
  const tooSmall = rPx < 7;
  const bar = scaleBarMetres((width - 56) / f.scale);
  const barPx = bar * f.scale;
  const ign = e.ignition ? f.toPx(e.ignition) : null;
  const inside = e.distanceM === 0;
  // The point's label goes to whichever side has room for about 130 px of text.
  const gap = Math.max(rPx, 7) + 6;
  const labelAnchor = px + gap + 130 > width ? 'end' : 'start';
  const labelX = labelAnchor === 'start' ? px + gap : px - gap;
  const label = e.fire
    ? `${e.fire.name} fire perimeter (${e.fire.acres.toLocaleString('en-US')} acres, discovered ${e.fire.discovered}). The protected point is ${inside ? 'inside the perimeter' : `${metresLabel(e.distanceM ?? 0)} from it`}; the trigger needs the perimeter within ${metresLabel(r)}.`
    : 'No fire perimeter in the stored data.';

  return (
    <figure className="pc-figure">
      <div className="pc-box" ref={box}>
        <svg className="pc-svg" width="100%" height={H} viewBox={`0 0 ${width} ${H}`} role="img" aria-label={label}>
          <rect className="c-map-bg" x={0} y={0} width={width} height={H} rx={10} />
          {e.rings.length ? <path className="c-fire" d={ringsPath(e.rings, f.toPx)} /> : null}
          {ign ? (
            <g>
              <circle className="c-ignition" cx={ign[0]} cy={ign[1]} r={5} />
              <text className="c-label-2 c-halo" x={ign[0] + 9} y={ign[1] + 4} style={{ stroke: 'var(--surface-2)' }}>
                Ignition
              </text>
            </g>
          ) : null}
          <circle className="c-circle" cx={px} cy={py} r={Math.max(rPx, 7)} />
          <circle className="c-point" cx={px} cy={py} r={4.5} />
          <text className="c-label c-halo" x={labelX} y={py - 6} textAnchor={labelAnchor} style={{ stroke: 'var(--surface-2)' }}>
            Protected point
          </text>
          <text className="c-label-2 c-halo" x={labelX} y={py + 10} textAnchor={labelAnchor} style={{ stroke: 'var(--surface-2)' }}>
            {inside ? 'inside the perimeter' : `${metresLabel(e.distanceM ?? 0)} away`}
          </text>
          <g transform={`translate(16 ${H - 18})`}>
            <line className="c-scale" x1={0} x2={barPx} y1={0} y2={0} />
            <line className="c-scale" x1={0} x2={0} y1={-4} y2={4} />
            <line className="c-scale" x1={barPx} x2={barPx} y1={-4} y2={4} />
            <text x={barPx / 2} y={-8} textAnchor="middle">
              {metresLabel(bar)}
            </text>
          </g>
          <text x={width - 14} y={22} textAnchor="end" className="c-label-2">
            N ↑
          </text>
        </svg>
      </div>
      <ul className="pc-legend" aria-label="Legend">
        <li>
          <span className="pc-key" style={{ background: 'color-mix(in srgb, var(--chart-2) 30%, transparent)', outline: '2px solid var(--chart-2)', outlineOffset: -2 }} /> Official fire perimeter
        </li>
        <li>
          <span className="pc-key pc-key--ring" /> {metresLabel(r)} trigger circle{tooSmall ? ' (enlarged to be visible)' : ''}
        </li>
        <li>
          <span className="pc-key pc-key--dot" style={{ background: 'var(--ink)' }} /> Protected point
        </li>
        {ign ? (
          <li>
            <span className="pc-key pc-key--dot" style={{ background: 'var(--surface)', boxShadow: 'inset 0 0 0 2px var(--chart-2)' }} /> Point of origin
          </li>
        ) : null}
      </ul>
      <p className="pc-summary">{label}</p>
      {e.fire ? (
        <details className="pc-tableview">
          <summary>Show as table</summary>
          <div className="pc-table-wrap">
            <table className="pc-table">
              <tbody>
                <tr><th scope="row">Fire</th><td>{e.fire.name}</td></tr>
                <tr><th scope="row">Perimeter id</th><td><code>{e.fire.id}</code></td></tr>
                <tr><th scope="row">Area</th><td>{e.fire.acres.toLocaleString('en-US')} acres</td></tr>
                <tr><th scope="row">Discovered</th><td>{e.fire.discovered}</td></tr>
                <tr><th scope="row">Distance from the point</th><td>{inside ? '0 m (inside)' : metresLabel(e.distanceM ?? 0)}</td></tr>
                <tr><th scope="row">Trigger radius</th><td>{metresLabel(r)}</td></tr>
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
    </figure>
  );
}

// ---------------------------------------------------------------- rain

function RainChart({ e }: { e: RainEvidence }) {
  const [box, width] = useChartWidth<HTMLDivElement>();
  const [idx, setIdx] = useState<number | null>(null);
  const s = e.series;
  const days = s.days;
  const narrow = width < 480;
  const H = narrow ? 240 : 280;
  const M = { l: narrow ? 44 : 52, r: narrow ? 12 : 20, t: 24, b: 32 };
  const IW = Math.max(40, width - M.l - M.r);
  const IH = H - M.t - M.b;
  const maxV = Math.max(s.thresholdTenths, s.peak?.tenths ?? 0, 10);
  const yTicks = niceTicks(maxV / 10, narrow ? 3 : 4).map((t) => Math.round(t * 10)); // tenths
  const y = linear(0, yTicks[yTicks.length - 1]!, M.t + IH, M.t);
  const x = linear(0, Math.max(1, days.length - 1), M.l, M.l + IW);

  // Line with gaps where no complete window ends that day (missing hours are never zero).
  let line = '';
  let area = '';
  let run: [number, number][] = [];
  const flush = () => {
    if (run.length) {
      line += run.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)},${b.toFixed(1)}`).join('');
      area += `M${run[0]![0].toFixed(1)},${y(0)}` + run.map(([a, b]) => `L${a.toFixed(1)},${b.toFixed(1)}`).join('') + `L${run[run.length - 1]![0].toFixed(1)},${y(0)}Z`;
    }
    run = [];
  };
  days.forEach((d, i) => (d.maxTenths === null ? flush() : run.push([x(i), y(d.maxTenths)])));
  flush();

  const band = e.window ? windowDayRange(days, e.window.startUtc, e.window.endUtc) : null;
  const peakIdx = s.peak ? days.findIndex((d) => d.windowEndUtc === s.peak!.endUtc) : -1;
  const monthTicks = days
    .map((d, i) => ({ d, i }))
    .filter(({ d }) => d.day.endsWith('-01'))
    .filter((_, k) => (narrow ? k % 3 === 0 : width < 760 ? k % 2 === 0 : true));

  const pick = (ev: PointerEvent<SVGRectElement>) => {
    const rect = (ev.currentTarget.ownerSVGElement ?? ev.currentTarget).getBoundingClientRect();
    const i = Math.round(((ev.clientX - rect.left - M.l) / IW) * (days.length - 1));
    setIdx(Math.max(0, Math.min(days.length - 1, i)));
  };
  const onKey = (ev: KeyboardEvent<SVGSVGElement>) => {
    const step = ev.shiftKey ? 7 : 1;
    if (ev.key === 'ArrowRight') setIdx((i) => Math.min(days.length - 1, (i ?? -1) + step));
    else if (ev.key === 'ArrowLeft') setIdx((i) => Math.max(0, (i ?? days.length) - step));
    else if (ev.key === 'Home') setIdx(0);
    else if (ev.key === 'End') setIdx(days.length - 1);
    else return;
    ev.preventDefault();
  };
  const cur = idx !== null ? days[idx] : undefined;
  const tip: Tip =
    cur && idx !== null
      ? {
          x: x(idx),
          y: cur.maxTenths === null ? M.t : y(cur.maxTenths),
          value: cur.maxTenths === null ? 'No complete window' : mm(cur.maxTenths),
          label: `Largest ${s.windowHours} h total ending ${cur.day}`,
          lines: cur.maxTenths !== null && cur.maxTenths >= s.thresholdTenths ? ['At or above the threshold'] : [],
        }
      : null;

  // Monthly maxima for the table view.
  const months = new Map<string, number | null>();
  for (const d of days) {
    const k = d.day.slice(0, 7);
    const prev = months.get(k);
    months.set(k, d.maxTenths === null ? prev ?? null : Math.max(prev ?? 0, d.maxTenths));
  }

  const summary = `${s.windowHours} h rolling rainfall at the ERA5 grid cell over the term, the largest total ending each day. Threshold ${mm(s.thresholdTenths)}. ${
    s.peak ? `Peak ${mm(s.peak.tenths)} in the window ${s.peak.startUtc.slice(0, 16).replace('T', ' ')} to ${s.peak.endUtc.slice(0, 16).replace('T', ' ')} UTC.` : 'No complete window.'
  } ${s.daysAtOrAbove} ${s.daysAtOrAbove === 1 ? 'day' : 'days'} at or above the threshold.${s.missingHours ? ` ${s.missingHours} hours missing (gaps, never counted as zero).` : ''}`;

  return (
    <figure className="pc-figure">
      <div className="pc-box" ref={box} onPointerLeave={() => setIdx(null)}>
        <svg
          className="pc-svg"
          width="100%"
          height={H}
          viewBox={`0 0 ${width} ${H}`}
          role="img"
          aria-label={summary}
          tabIndex={0}
          onKeyDown={onKey}
          onBlur={() => setIdx(null)}
          style={{ outlineOffset: 4 }}
        >
          {yTicks.map((t) => (
            <g key={t}>
              <line className="c-grid" x1={M.l} x2={M.l + IW} y1={y(t)} y2={y(t)} />
              <text x={M.l - 8} y={y(t) + 4} textAnchor="end">
                {t / 10}
              </text>
            </g>
          ))}
          <text x={M.l - 8} y={M.t - 10} textAnchor="end">
            mm
          </text>
          {band ? <rect className="c-window" x={x(band.from) - 2} y={M.t} width={Math.max(4, x(band.to) - x(band.from) + 4)} height={IH} rx={2} /> : null}
          <path className="c-rain-area" d={area} />
          <path className="c-rain" d={line} />
          <line className="c-axis" x1={M.l} x2={M.l + IW} y1={y(0)} y2={y(0)} />
          {monthTicks.map(({ d, i }) => {
            const m = Number(d.day.slice(5, 7)) - 1;
            return (
              <text key={d.day} x={x(i)} y={y(0) + 16} textAnchor="middle">
                {MONTHS[m]}
                {m === 0 || i === monthTicks[0]?.i ? ` ${d.day.slice(2, 4)}` : ''}
              </text>
            );
          })}
          <line className="c-ref" x1={M.l} x2={M.l + IW} y1={y(s.thresholdTenths)} y2={y(s.thresholdTenths)} />
          <text className="c-label-2 c-halo" x={M.l + 4} y={y(s.thresholdTenths) - 6}>
            Threshold {mm(s.thresholdTenths)}
          </text>
          {s.peak && peakIdx >= 0 ? (
            <g>
              <circle className="c-dot" cx={x(peakIdx)} cy={y(s.peak.tenths)} r={5} />
              <text
                className="c-label c-halo"
                x={x(peakIdx) + (x(peakIdx) > M.l + IW - 110 ? -9 : 9)}
                y={y(s.peak.tenths) + 4}
                textAnchor={x(peakIdx) > M.l + IW - 110 ? 'end' : 'start'}
              >
                {e.window ? 'Trigger' : 'Peak'} {mm(s.peak.tenths)}
              </text>
            </g>
          ) : null}
          {cur && idx !== null ? (
            <g>
              <line className="c-cross" x1={x(idx)} x2={x(idx)} y1={M.t} y2={y(0)} />
              {cur.maxTenths !== null ? <circle className="c-dot" cx={x(idx)} cy={y(cur.maxTenths)} r={4} /> : null}
            </g>
          ) : null}
          <rect x={M.l} y={M.t} width={IW} height={IH} fill="transparent" onPointerMove={pick} onPointerDown={pick} />
        </svg>
        <ChartTooltip tip={tip} width={width} />
      </div>
      <ul className="pc-legend" aria-label="Legend">
        <li>
          <span className="pc-key pc-key--line" style={{ background: 'var(--chart-1)' }} /> Largest {s.windowHours} h total ending each day
        </li>
        <li>
          <span className="pc-key pc-key--dash" /> Threshold
        </li>
        {band ? (
          <li>
            <span className="pc-key" style={{ background: 'color-mix(in srgb, var(--chart-1) 22%, transparent)' }} /> Triggering window
          </li>
        ) : null}
      </ul>
      <p className="pc-summary">{summary} Use the arrow keys on the chart to read each day.</p>
      <details className="pc-tableview">
        <summary>Show as table</summary>
        <div className="pc-table-wrap">
          <table className="pc-table">
            <caption className="sr-only">Largest {s.windowHours} h rainfall total by month</caption>
            <thead>
              <tr>
                <th scope="col">Month</th>
                <th scope="col" className="pc-num">
                  Largest {s.windowHours} h total
                </th>
                <th scope="col">Reached threshold</th>
              </tr>
            </thead>
            <tbody>
              {[...months.entries()].map(([k, v]) => (
                <tr key={k}>
                  <td>{k}</td>
                  <td className="pc-num">{v === null ? 'no complete window' : mm(v)}</td>
                  <td>{v !== null && v >= s.thresholdTenths ? 'Yes' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

// ---------------------------------------------------------------- quake

function QuakeChart({ e }: { e: QuakeEvidence }) {
  const [box, width] = useChartWidth<HTMLDivElement>();
  const [tip, setTip] = useState<Tip>(null);
  const H = Math.round(Math.min(360, Math.max(240, width * 0.7)));
  const R = e.queryRadiusKm * 1000;
  const f = fitFrame([-R, -R, R, R], width, H, 24);
  const [px, py] = f.toPx([0, 0]);
  const rPx = e.radiusKm * 1000 * f.scale;
  const trigger = e.quakes.find((q) => q.id === e.triggerId) ?? null;
  const largest = trigger ?? [...e.quakes].sort((a, b) => b.magnitudeTenths - a.magnitudeTenths)[0] ?? null;
  const size = (m: number) => Math.max(4, 4 + (m - 50) * 0.45);
  const bar = scaleBarMetres(2 * R);
  const barPx = bar * f.scale;
  // Labels on opposite sides: the event's beyond its dot, away from the point; the point's on the far side.
  const tq = trigger ? f.toPx(trigger.xy) : null;
  const dir = ((): XY => {
    if (!tq) return [1, 0];
    const dx = tq[0] - px, dy = tq[1] - py, len = Math.hypot(dx, dy);
    return len < 1 ? [1, 0] : [dx / len, dy / len];
  })();
  const pointLabel = { x: px - dir[0] * 12, y: py - dir[1] * 12 + 4, anchor: dir[0] >= 0 ? 'end' : 'start' } as const;
  const triggerLabel = tq
    ? { x: tq[0] + dir[0] * (size(trigger!.magnitudeTenths) + 10), y: tq[1] + dir[1] * (size(trigger!.magnitudeTenths) + 10) + 4, anchor: dir[0] >= 0 ? 'start' : 'end' } as const
    : null;

  // Magnitude meter: threshold against the observed (or largest) event, on a tenths scale.
  const observed = largest?.magnitudeTenths ?? null;
  const lo = Math.min(e.thresholdTenths, observed ?? e.thresholdTenths) - 10;
  const hi = Math.max(e.thresholdTenths, observed ?? e.thresholdTenths) + 5;
  const MW = Math.max(120, width - 32);
  const mx = linear(lo, hi, 16, 16 + MW - 32);

  const summary = trigger
    ? `USGS event ${trigger.id}: ${mag(trigger.magnitudeTenths)} on ${trigger.timeUtc.slice(0, 10)}, epicentre ${tenths(trigger.distanceKmTenths)} km from the point, inside the ${e.radiusKm} km circle. The trigger needs ${mag(e.thresholdTenths)} or stronger.`
    : `${e.quakes.length} catalog ${e.quakes.length === 1 ? 'event' : 'events'} within ${e.queryRadiusKm} km; none of ${mag(e.thresholdTenths)} or stronger inside the ${e.radiusKm} km circle during the term.`;

  return (
    <figure className="pc-figure">
      <div className="pc-box" ref={box} onPointerLeave={() => setTip(null)}>
        <svg className="pc-svg" width="100%" height={H} viewBox={`0 0 ${width} ${H}`} role="img" aria-label={summary}>
          <rect className="c-map-bg" x={0} y={0} width={width} height={H} rx={10} />
          <circle className="c-circle" cx={px} cy={py} r={rPx} />
          <text className="c-label-2 c-halo" x={px} y={py - rPx - 6} textAnchor="middle" style={{ stroke: 'var(--surface-2)' }}>
            {e.radiusKm} km
          </text>
          {trigger ? (
            <line className="c-leader" x1={px} y1={py} x2={tq![0]} y2={tq![1]} />
          ) : null}
          {e.quakes.map((q) => {
            const [qx, qy] = f.toPx(q.xy);
            const isT = q.id === e.triggerId;
            const inside = q.distanceKmTenths <= e.radiusKm * 10;
            const show = () =>
              setTip({
                x: qx,
                y: qy,
                value: `${mag(q.magnitudeTenths)} · ${tenths(q.distanceKmTenths)} km`,
                label: `USGS ${q.id}, ${q.timeUtc.slice(0, 10)}`,
                lines: [inside ? 'Inside the circle' : 'Outside the circle', q.inTerm ? 'During the term' : 'Outside the term'],
              });
            return (
              <g
                key={q.id}
                className="c-mark"
                tabIndex={0}
                role="img"
                aria-label={`Event ${q.id}, ${mag(q.magnitudeTenths)}, ${tenths(q.distanceKmTenths)} km away, ${q.timeUtc.slice(0, 10)}`}
                onPointerEnter={show}
                onFocus={show}
                onBlur={() => setTip(null)}
              >
                <circle className={`c-shape c-quake${isT ? ' is-trigger' : ''}${inside ? '' : ' is-outside'}`} cx={qx} cy={qy} r={size(q.magnitudeTenths)} />
                <circle className="c-hit" cx={qx} cy={qy} r={Math.max(12, size(q.magnitudeTenths) + 4)} />
              </g>
            );
          })}
          <circle className="c-point" cx={px} cy={py} r={4.5} />
          <text className="c-label c-halo" x={pointLabel.x} y={pointLabel.y} textAnchor={pointLabel.anchor} style={{ stroke: 'var(--surface-2)' }}>
            Protected point
          </text>
          {trigger && triggerLabel ? (
            <text className="c-label c-halo" x={triggerLabel.x} y={triggerLabel.y} textAnchor={triggerLabel.anchor} style={{ stroke: 'var(--surface-2)' }}>
              {mag(trigger.magnitudeTenths)} · {tenths(trigger.distanceKmTenths)} km
            </text>
          ) : null}
          <g transform={`translate(16 ${H - 18})`}>
            <line className="c-scale" x1={0} x2={barPx} y1={0} y2={0} />
            <line className="c-scale" x1={0} x2={0} y1={-4} y2={4} />
            <line className="c-scale" x1={barPx} x2={barPx} y1={-4} y2={4} />
            <text x={barPx / 2} y={-8} textAnchor="middle">
              {metresLabel(bar)}
            </text>
          </g>
          <text x={width - 14} y={22} textAnchor="end" className="c-label-2">
            N ↑
          </text>
        </svg>
        <ChartTooltip tip={tip} width={width} />
      </div>

      <svg className="pc-svg" width="100%" height={64} viewBox={`0 0 ${width} 64`} role="img" aria-label={`Magnitude ${observed === null ? 'none' : mag(observed)} against a threshold of ${mag(e.thresholdTenths)}.`}>
        <line className="c-axis" x1={mx(lo)} x2={mx(hi)} y1={34} y2={34} />
        {Array.from({ length: Math.floor((hi - lo) / 5) + 1 }, (_, k) => lo + k * 5)
          .filter((v) => v % 5 === 0)
          .map((v) => (
            <g key={v}>
              <line className="c-axis" x1={mx(v)} x2={mx(v)} y1={31} y2={37} />
              {v % 10 === 0 ? (
                <text x={mx(v)} y={54} textAnchor="middle">
                  {mag(v)}
                </text>
              ) : null}
            </g>
          ))}
        <line className="c-ref" x1={mx(e.thresholdTenths)} x2={mx(e.thresholdTenths)} y1={14} y2={40} />
        <text className="c-label-2" x={mx(e.thresholdTenths)} y={10} textAnchor={observed !== null && observed > e.thresholdTenths ? 'end' : 'start'}>
          Threshold {mag(e.thresholdTenths)}
        </text>
        {observed !== null ? (
          <g>
            <line className="c-price" style={{ stroke: 'var(--chart-3)' }} x1={mx(lo)} x2={mx(observed)} y1={34} y2={34} />
            <circle className="c-quake is-trigger" cx={mx(observed)} cy={34} r={6} />
            <text className="c-label" x={mx(observed)} y={22} textAnchor={observed > e.thresholdTenths ? 'start' : 'end'} dx={observed > e.thresholdTenths ? 8 : -8}>
              {trigger ? 'Observed' : 'Largest'} {mag(observed)}
            </text>
          </g>
        ) : null}
      </svg>

      <ul className="pc-legend" aria-label="Legend">
        <li>
          <span className="pc-key pc-key--dot" style={{ background: 'var(--chart-3)' }} /> Epicentre (size by magnitude)
        </li>
        <li>
          <span className="pc-key pc-key--ring" /> {e.radiusKm} km trigger circle
        </li>
        <li>
          <span className="pc-key pc-key--dot" style={{ background: 'var(--ink)' }} /> Protected point
        </li>
      </ul>
      <p className="pc-summary">{summary}</p>
      <details className="pc-tableview">
        <summary>Show as table</summary>
        <div className="pc-table-wrap">
          <table className="pc-table">
            <thead>
              <tr>
                <th scope="col">USGS event</th>
                <th scope="col" className="pc-num">
                  Magnitude
                </th>
                <th scope="col" className="pc-num">
                  Distance
                </th>
                <th scope="col">Date (UTC)</th>
                <th scope="col">Counts</th>
              </tr>
            </thead>
            <tbody>
              {[...e.quakes].reverse().map((q) => (
                <tr key={q.id}>
                  <td>
                    <code>{q.id}</code>
                  </td>
                  <td className="pc-num">{mag(q.magnitudeTenths)}</td>
                  <td className="pc-num">{tenths(q.distanceKmTenths)} km</td>
                  <td>{q.timeUtc.slice(0, 10)}</td>
                  <td>{q.id === e.triggerId ? 'Trigger' : q.distanceKmTenths > e.radiusKm * 10 ? 'Outside the circle' : !q.inTerm ? 'Outside the term' : q.magnitudeTenths < e.thresholdTenths ? 'Below threshold' : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

export function TriggerEvidence({ evidence }: { evidence: Evidence }) {
  return (
    <div className="pc-evidence">
      {evidence.kind === 'wildfire' ? <WildfireChart e={evidence} /> : null}
      {evidence.kind === 'rain' ? <RainChart e={evidence} /> : null}
      {evidence.kind === 'quake' ? <QuakeChart e={evidence} /> : null}
      <Provenance e={evidence} />
    </div>
  );
}
