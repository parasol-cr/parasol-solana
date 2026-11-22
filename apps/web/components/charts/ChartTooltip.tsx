'use client';
// One tooltip per chart: value first, label after (dataviz interaction rules). Positioned in the chart's own box,
// shown on pointer hover and on keyboard focus of the same mark. Text goes through React, never innerHTML.
import type { ReactNode } from 'react';

export type Tip = { x: number; y: number; value: ReactNode; label: ReactNode; lines?: ReactNode[] } | null;

export function ChartTooltip({ tip, width }: { tip: Tip; width: number }) {
  if (!tip) return null;
  const flip = tip.x > width - 180;
  return (
    <div
      className="pc-tip"
      role="presentation"
      style={{ left: flip ? undefined : tip.x + 12, right: flip ? width - tip.x + 12 : undefined, top: Math.max(0, tip.y - 12) }}
    >
      <strong className="pc-tip__value">{tip.value}</strong>
      <span className="pc-tip__label">{tip.label}</span>
      {tip.lines?.map((l, i) => (
        <span key={i} className="pc-tip__line">
          {l}
        </span>
      ))}
    </div>
  );
}
