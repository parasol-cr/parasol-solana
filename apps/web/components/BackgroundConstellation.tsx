'use client';

import dynamic from 'next/dynamic';

/*
 * The page background: a fixed, transparent constellation behind every page. The content scrolls over it, and the
 * field drifts a little with the scroll, which reads as parallax. three.js loads after the page, client side, so
 * nothing waits for it; without WebGL nothing renders and the page background stays.
 */
const Constellation = dynamic(() => import('./hero/Constellation'), { ssr: false, loading: () => null });

export function BackgroundConstellation() {
  return (
    <div className="ps-bg-fx" aria-hidden="true">
      <Constellation />
    </div>
  );
}
