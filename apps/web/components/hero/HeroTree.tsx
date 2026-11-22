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
   * ?tree=clusters, ?tree=leaves, ?tree=rim or ?tree=solid picks the canopy for a preview, so
   * the variants can be compared on the live page before one is chosen.
   */
  const [canopy, setCanopy] = useState<CanopyStyle>(props.canopy ?? 'clusters');
  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get('tree');
    if (asked === 'leaves' || asked === 'solid' || asked === 'rim' || asked === 'clusters') setCanopy(asked);
  }, []);
  return (
    <div className="hero-tree" role="img" aria-label="Parasol logo: a tree whose canopy shades a young plant">
      {failed ? (
        <img className="hero-tree__fallback" src="/brand/parasol-icon.webp" alt="" width={1254} height={1254} />
      ) : (
        <ParasolTree key={canopy} {...props} canopy={canopy} onFail={() => setFailed(true)} />
      )}
    </div>
  );
}
