'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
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
  return (
    <div className="hero-tree" role="img" aria-label="Parasol logo: a tree whose canopy shades a young plant">
      {failed ? (
        <img className="hero-tree__fallback" src="/brand/parasol-icon.webp" alt="" width={1254} height={1254} />
      ) : (
        <ParasolTree {...props} onFail={() => setFailed(true)} />
      )}
    </div>
  );
}
