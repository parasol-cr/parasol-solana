import Link from 'next/link';
import type { ReactNode } from 'react';

/** A row or grid of key figures, as a description list. Put `<Stat>`s inside. */
export function StatGroup({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <dl className={['ps-stats', className].filter(Boolean).join(' ')} aria-label={label}>
      {children}
    </dl>
  );
}

/**
 * One key figure: a small label over a large value, with an optional hint. Must sit inside StatGroup.
 * With `href`, the label is a link stretched over the whole tile, so the tile routes to the figure's content.
 */
export function Stat({ label, value, hint, className, href }: { label: ReactNode; value: ReactNode; hint?: ReactNode; className?: string; href?: string }) {
  return (
    <div className={['ps-stat', href ? 'ps-stat--link' : '', className].filter(Boolean).join(' ')}>
      <dt className="ps-stat__label">
        {href ? (
          <Link href={href} className="ps-stretched">
            {label}
          </Link>
        ) : (
          label
        )}
      </dt>
      <dd className="ps-stat__value">{value}</dd>
      {hint ? <dd className="ps-stat__hint">{hint}</dd> : null}
    </div>
  );
}
