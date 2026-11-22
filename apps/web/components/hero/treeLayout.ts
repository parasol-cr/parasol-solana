/**
 * The Parasol tree, as numbers: where each part of the hero sculpture stands,
 * how thick it is, and how far along its entrance it is at a given moment.
 *
 * Kept free of three.js on purpose. The scene in ParasolTree.tsx turns these
 * values into meshes; the shape itself comes from the logo's own outlines
 * (logoShapes.ts), so the sculpture is the logo and not an approximation of it.
 *
 * Units: as in logoShapes.ts, the ground line is y = 0 and the foot of the
 * trunk is x = 0. Graphics only: nothing here is money, a rate or a measured value.
 */
import { CANOPY, SPROUT, STREAK, TRUNK, type Outline } from './logoShapes';

/** Seconds the entrance takes, from bare ground to a sprouted plant. */
export const ENTRANCE_SECONDS = 2.4;

/** Half the turn either way that the idle auto-rotate sweeps (15 degrees). */
export const AUTO_ROTATE_AMPLITUDE = Math.PI / 12;

/*
 * Where each moving part turns from. The canopy opens from the point where the
 * trunk meets it, the amber band sweeps out from its root by the trunk, and the
 * young plant grows from the foot of its stem.
 */
export const CROWN_PIVOT = { x: 0.08, y: 0.66 } as const;
export const STREAK_PIVOT = { x: 0.23, y: 0.44 } as const;
export const SPROUT_PIVOT = { x: 0.57, y: 0 } as const;

/** How far in front of the tree the young plant stands, so it reads as under the canopy when the tree turns. */
export const SPROUT_FORWARD = 0.1;

export const OUTLINES = { canopy: CANOPY, trunk: TRUNK, streak: STREAK, sprout: SPROUT } as const;

export type Box = { minX: number; maxX: number; minY: number; maxY: number };

export function boundsOf(outline: Outline): Box {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of outline) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  return { minX, maxX, minY, maxY };
}

/** The whole sculpture's extent, which is what the camera frames. */
export function sceneBounds(): Box & { width: number; height: number } {
  const boxes = Object.values(OUTLINES).map(boundsOf);
  const b = {
    minX: Math.min(...boxes.map((x) => x.minX)),
    maxX: Math.max(...boxes.map((x) => x.maxX)),
    minY: 0,
    maxY: Math.max(...boxes.map((x) => x.maxY)),
  };
  return { ...b, width: b.maxX - b.minX, height: b.maxY - b.minY };
}

/*
 * How thick the canopy is at a point along it: full at the rounded crown,
 * thinning along the sweep to a blade at the hooked tip. A uniform slab would
 * read as a cut-out; this way the sculpture has its weight where the logo puts it.
 */
export function canopyDepth(x: number): number {
  const c = boundsOf(CANOPY);
  const f = Math.min(1, Math.max(0, (x - c.minX) / (c.maxX - c.minX)));
  // Held thick over the crown, then a smoothstep down to the tip.
  const s = f < 0.3 ? 0 : (f - 0.3) / 0.7;
  const e = s * s * (3 - 2 * s);
  return 0.3 - 0.22 * e;
}

/** Depth of the trunk, the amber band and the young plant. */
export const TRUNK_DEPTH = 0.16;
/** Deeper than the canopy where it runs, so the band shows on both faces. */
export const STREAK_DEPTH = 0.2;
export const SPROUT_DEPTH = 0.07;

/** The ground disc, centred between the foot of the trunk and the young plant. */
export function groundDisc() {
  const trunk = boundsOf(TRUNK);
  const sprout = boundsOf(SPROUT);
  const minX = trunk.minX - 0.35;
  const maxX = sprout.maxX + 0.35;
  return { x: (minX + maxX) / 2, radius: (maxX - minX) / 2 };
}

const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);
/** A little past the mark and back, for things that grow. */
const easeOutBack = (x: number) => {
  const c = 1.4;
  return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2);
};

/** 0 before `from`, 1 after `to`, eased in between. */
export function phase(t: number, from: number, to: number, ease = easeOutCubic): number {
  if (t <= from) return 0;
  if (t >= to) return 1;
  return ease((t - from) / (to - from));
}

export type Entrance = {
  ground: number;
  trunk: number;
  canopy: number;
  streak: number;
  sprout: number;
  /** True once every part has arrived and the idle motion may begin. */
  done: boolean;
};

/**
 * Where the entrance stands at `seconds` since the tree came into view: ground,
 * then trunk, then the canopy unfolding, then the amber band sweeping along it,
 * then the young plant last. With reduced motion, everything is already there.
 */
export function entranceAt(seconds: number, reducedMotion = false): Entrance {
  const t = reducedMotion ? ENTRANCE_SECONDS : Math.max(0, seconds);
  return {
    ground: phase(t, 0, 0.45),
    trunk: phase(t, 0.2, 1.0),
    canopy: phase(t, 0.8, 1.6, easeOutBack),
    streak: phase(t, 1.3, 1.95),
    sprout: phase(t, 1.75, ENTRANCE_SECONDS, easeOutBack),
    done: t >= ENTRANCE_SECONDS,
  };
}

export function clamp(v: number, lo: number, hi: number, fallback: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.max(lo, Math.min(hi, n));
}
