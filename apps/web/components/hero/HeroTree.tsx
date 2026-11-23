'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import type { CanopyStyle } from './treeLayout';
import type { ParasolTreeProps } from './ParasolTree';
import './hero-tree.css';

/*
 * three.js only runs in the browser, and the hero copy must not wait for it:
 * the sculpture loads after the page, client side, into a frame that already
 * holds its space so nothing shifts when it arrives.
 */
const ParasolTree = dynamic(() => import('./ParasolTree'), {
  ssr: false,
  loading: () => null,
});

/** The hero's right column: the Parasol logo in metal, or the logo image where WebGL is unavailable. */
export function HeroTree(props: Omit<ParasolTreeProps, 'onFail'>) {
  const [failed, setFailed] = useState(false);
  /*
   * ?tree=sprout, logo, seedling, clusters, leaves, rim or solid picks the canopy for a preview, so
   * the variants can be compared on the live page before one is chosen.
   */
  const [canopy, setCanopy] = useState<CanopyStyle>(props.canopy ?? 'sprout');
  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get('tree');
    const styles: CanopyStyle[] = ['sprout', 'logo', 'seedling', 'clusters', 'leaves', 'rim', 'solid'];
    if (asked && (styles as string[]).includes(asked)) setCanopy(asked as CanopyStyle);
  }, []);
  return (
    <div className="hero-tree" role="img" aria-label={canopy === 'seedling' || canopy === 'sprout' ? 'A young plant opening its first leaves' : 'Parasol logo: a tree whose canopy shades a young plant'}>
      {failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- static fallback shown only when WebGL fails
        <img className="hero-tree__fallback" src="/brand/parasol-icon.webp" alt="" width={1254} height={1254} />
      ) : (
        <ParasolTree key={canopy} {...props} canopy={canopy} onFail={() => setFailed(true)} />
      )}
    </div>
  );
}
