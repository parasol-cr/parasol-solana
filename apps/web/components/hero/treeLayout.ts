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
/*
 * Further from the trunk than in the flat logo, so in 3D the young plant has
 * room of its own under the sweep instead of crowding the trunk.
 */
export const SPROUT_PIVOT = { x: 0.8, y: 0 } as const;
/** Half the young plant's spread, leaf tip to leaf tip. */
export const SPROUT_HALF_WIDTH = 0.16;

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
  const minX = trunk.minX - 0.35;
  const maxX = SPROUT_PIVOT.x + SPROUT_HALF_WIDTH + 0.3;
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

/** Which canopy the tree wears: the logo's solid form, or the same silhouette filled with leaves. */
/**
 * 'logo' is the flat logo figure made solid, exactly as drawn; 'seedling'
 * leaves the tree out and the young plant alone is the hero; 'sprout' is the
 * logo's own young plant alone, drawn larger, with no tree or band.
 */
export type CanopyStyle = 'sprout' | 'logo' | 'solid' | 'leaves' | 'rim' | 'clusters' | 'seedling';

/** True when (x, y) is inside the closed outline (even-odd rule). */
export function insideOutline(outline: Outline, x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, yi] = outline[i]!;
    const [xj, yj] = outline[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** A small seeded generator, so the foliage is the same on every load and in every screenshot. */
export function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export type Leaf = {
  /** Where the leaf's stem sits. */
  x: number;
  y: number;
  z: number;
  /** Radians the leaf points, around the view axis (0 = straight up). */
  angle: number;
  /** Radians it is tipped toward or away from the viewer. */
  tilt: number;
  /** Leaf length. */
  size: number;
  /** 0..1, how far from the palette's base colour toward its lighter shade. */
  shade: number;
  /** 0..1, where it starts in the entrance: leaves near the trunk open first. */
  delay: number;
  /** Its own flutter phase and speed, so no two leaves move in step. */
  phase: number;
  speed: number;
};

/**
 * Leaves that fill an outline: a jittered grid kept to the inside, in a few
 * layers through the depth so the canopy has volume when it turns. Each leaf
 * points roughly away from `from` (the crown), as leaves on a real branch do,
 * with enough scatter that the edge reads as foliage and not as a stamp.
 */
export function foliage(
  outline: Outline,
  opts: { spacing: number; size: number; depth: (x: number) => number; from: { x: number; y: number }; seed: number },
): Leaf[] {
  const rand = seeded(opts.seed);
  const b = boundsOf(outline);
  const maxDist = Math.hypot(Math.max(b.maxX - opts.from.x, opts.from.x - b.minX), b.maxY - b.minY);
  const leaves: Leaf[] = [];
  for (let gy = b.minY; gy <= b.maxY; gy += opts.spacing) {
    for (let gx = b.minX; gx <= b.maxX; gx += opts.spacing) {
      const x = gx + (rand() - 0.5) * opts.spacing;
      const y = gy + (rand() - 0.5) * opts.spacing;
      if (!insideOutline(outline, x, y)) continue;
      const depth = opts.depth(x);
      const layers = Math.max(1, Math.round(depth / opts.spacing));
      for (let l = 0; l < layers; l++) {
        const out = Math.atan2(y - opts.from.y, x - opts.from.x) - Math.PI / 2;
        leaves.push({
          x,
          y,
          z: ((l + 0.5) / layers - 0.5) * depth + (rand() - 0.5) * opts.spacing * 0.5,
          angle: out + (rand() - 0.5) * 1.6,
          tilt: (rand() - 0.5) * 1.1,
          size: opts.size * (0.75 + rand() * 0.5),
          shade: rand(),
          delay: Math.min(1, Math.hypot(x - opts.from.x, y - opts.from.y) / maxDist),
          phase: rand() * Math.PI * 2,
          speed: 2.2 + rand() * 1.8,
        });
      }
    }
  }
  return leaves;
}

/** How far a leaf has opened, given the canopy's entrance and how far it is from the trunk. */
export function leafOpen(canopy: number, delay: number): number {
  return Math.min(1, Math.max(0, (canopy * 1.6 - delay * 0.6)));
}

/**
 * Leaves along an outline's edge only, pointing outward: the smooth canopy keeps
 * its solid inside and the leaves make its silhouette. Each leaf's stem sits a
 * little inside the edge so the leaves grow out of the solid, and they sit in a
 * front and a back row so the edge has leaves whichever way the tree turns.
 */
export function rimLeaves(
  outline: Outline,
  opts: { spacing: number; size: number; depth: (x: number) => number; from: { x: number; y: number }; seed: number },
): Leaf[] {
  const rand = seeded(opts.seed);
  // Signed area tells which side of each edge is outside.
  let area = 0;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    area += (outline[j]![0] - outline[i]![0]) * (outline[j]![1] + outline[i]![1]);
  }
  const outward = area > 0 ? 1 : -1;
  const b = boundsOf(outline);
  const maxDist = Math.hypot(Math.max(b.maxX - opts.from.x, opts.from.x - b.minX), b.maxY - b.minY);
  const leaves: Leaf[] = [];
  let carry = 0;
  for (let i = 0; i < outline.length; i++) {
    const [x0, y0] = outline[i]!;
    const [x1, y1] = outline[(i + 1) % outline.length]!;
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len === 0) continue;
    // Outward normal of this edge.
    const nx = (outward * (y1 - y0)) / len;
    const ny = (outward * -(x1 - x0)) / len;
    let d = carry;
    while (d < len) {
      const f = d / len;
      const size = opts.size * (0.8 + rand() * 0.45);
      const inset = size * 0.35;
      const x = x0 + (x1 - x0) * f - nx * inset;
      const y = y0 + (y1 - y0) * f - ny * inset;
      const depth = opts.depth(x);
      for (const side of [-1, 1]) {
        leaves.push({
          x,
          y,
          z: side * depth * (0.25 + rand() * 0.2),
          angle: Math.atan2(ny, nx) - Math.PI / 2 + (rand() - 0.5) * 0.7,
          tilt: side * (0.25 + rand() * 0.35),
          size,
          shade: rand(),
          delay: Math.min(1, Math.hypot(x - opts.from.x, y - opts.from.y) / maxDist),
          phase: rand() * Math.PI * 2,
          speed: 2.2 + rand() * 1.8,
        });
      }
      d += opts.spacing * (0.8 + rand() * 0.4);
    }
    carry = d - len;
  }
  return leaves;
}

/** Shortest distance from (x, y) to the outline's edge. */
export function distanceToOutline(outline: Outline, x: number, y: number): number {
  let best = Infinity;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, ay] = outline[j]!;
    const [bx, by] = outline[i]!;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1e-12;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
    best = Math.min(best, Math.hypot(x - (ax + t * dx), y - (ay + t * dy)));
  }
  return best;
}

export type Clump = {
  x: number;
  y: number;
  z: number;
  /** Rough radius of the clump. */
  r: number;
  /** 0..1, entrance order: clumps near the trunk open first. */
  delay: number;
  phase: number;
};

/** One rounded lobe of a clump, offset from the clump's centre. */
export type Lobe = { clump: number; dx: number; dy: number; dz: number; r: number; shade: number };

/**
 * Foliage as an illustrator draws a tree: rounded clumps, each a cluster of
 * cloud-like lobes, puffed up on top and flatter underneath, packed to fill
 * the outline. Clumps are sized to the room they have, so big ones fill the
 * crown and small ones carry the silhouette out to the hooked tip.
 */
export function clumpLayout(
  outline: Outline,
  opts: { spacing: number; depth: (x: number) => number; from: { x: number; y: number }; seed: number },
): { clumps: Clump[]; lobes: Lobe[] } {
  const rand = seeded(opts.seed);
  const b = boundsOf(outline);
  const maxDist = Math.hypot(Math.max(b.maxX - opts.from.x, opts.from.x - b.minX), b.maxY - b.minY);
  // Candidates on a fine grid, largest room first: big clumps claim the crown,
  // then smaller ones fill what is left, down into the thin sweep and its tip.
  const fine = opts.spacing / 4;
  const candidates: Array<{ x: number; y: number; r: number }> = [];
  for (let y = b.minY; y <= b.maxY; y += fine) {
    for (let x = b.minX; x <= b.maxX; x += fine) {
      const jx = x + (rand() - 0.5) * fine;
      const jy = y + (rand() - 0.5) * fine;
      if (!insideOutline(outline, jx, jy)) continue;
      const room = distanceToOutline(outline, jx, jy);
      candidates.push({ x: jx, y: jy, r: Math.max(0.055, Math.min(opts.spacing, room * 1.15 + 0.03)) });
    }
  }
  candidates.sort((a, b2) => b2.r - a.r);
  const clumps: Clump[] = [];
  const lobes: Lobe[] = [];
  for (const cand of candidates) {
    if (clumps.some((c) => Math.hypot(c.x - cand.x, c.y - cand.y) < (c.r + cand.r) * 0.62)) continue;
    const { x, y, r } = cand;
    const depth = opts.depth(x);
    const index = clumps.length;
    clumps.push({
      x,
      y,
      z: (rand() - 0.5) * depth * 0.4,
      r,
      delay: Math.min(1, Math.hypot(x - opts.from.x, y - opts.from.y) / maxDist),
      phase: rand() * Math.PI * 2,
    });
    const count = 5 + Math.floor(rand() * 3);
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + rand() * 0.6;
      const spread = r * (0.28 + rand() * 0.18);
      lobes.push({
        clump: index,
        dx: Math.cos(a) * spread,
        // Puffed up on top, flatter underneath.
        dy: Math.sin(a) > 0 ? Math.sin(a) * spread * 0.75 : Math.sin(a) * spread * 0.3,
        dz: (rand() - 0.5) * Math.min(depth, r * 2) * 0.5,
        r: r * (0.55 + rand() * 0.18),
        shade: rand(),
      });
    }
    // A crown lobe on top of every clump.
    lobes.push({ clump: index, dx: 0, dy: r * 0.22, dz: 0, r: r * 0.66, shade: rand() });
  }
  return { clumps, lobes };
}

/** One leaf of the logo's young plant, by the base and tip of its midrib (logo figure units). */
export type LeafAxis = { base: [number, number]; bend: [number, number]; tip: [number, number] };

/** A vein as a polyline, with the half-width it is drawn at (logo figure units). */
export type Vein = { points: Array<[number, number]>; radius: number };

/** The two leaves of the traced plant (logoFigure.ts FIGURE_SPROUT): left and right. */
export const SPROUT_LEAF_AXES: LeafAxis[] = [
  { base: [0.9, 0.2], bend: [0.69, 0.38], tip: [0.5, 0.51] },
  { base: [1.0, 0.24], bend: [1.22, 0.44], tip: [1.44, 0.59] },
];

function bezier(a: LeafAxis, t: number): [number, number] {
  const u = 1 - t;
  return [
    u * u * a.base[0] + 2 * u * t * a.bend[0] + t * t * a.tip[0],
    u * u * a.base[1] + 2 * u * t * a.bend[1] + t * t * a.tip[1],
  ];
}

/**
 * Subtle leaf veins for the plant: a midrib down each leaf and side veins that
 * leave it toward the tip, each stopping well short of the edge so it never
 * touches the bevel. Every point lies inside the outline.
 */
export function sproutVeins(outline: Outline, axes: LeafAxis[] = SPROUT_LEAF_AXES): Vein[] {
  const veins: Vein[] = [];
  for (const axis of axes) {
    const mid: Array<[number, number]> = [];
    for (let i = 0; i <= 16; i++) mid.push(bezier(axis, 0.04 + (0.84 * i) / 16));
    veins.push({ points: mid, radius: 0.0024 });
    for (const t of [0.24, 0.42, 0.6, 0.76]) {
      const p = bezier(axis, t);
      const q = bezier(axis, t + 0.01);
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const tx = (q[0] - p[0]) / len;
      const ty = (q[1] - p[1]) / len;
      for (const side of [1, -1]) {
        // Out to the side and forward, toward the tip.
        const dx = -ty * side * 0.78 + tx * 0.62;
        const dy = tx * side * 0.78 + ty * 0.62;
        let reach = 0;
        while (reach < 0.6 && insideOutline(outline, p[0] + dx * (reach + 0.005), p[1] + dy * (reach + 0.005))) reach += 0.005;
        const l = reach * 0.62;
        if (l < 0.02) continue;
        const pts: Array<[number, number]> = [];
        for (let k = 0; k <= 6; k++) {
          const s = k / 6;
          // A slight curve toward the tip as the vein runs out.
          const fx = dx * l * s + tx * l * 0.18 * s * s;
          const fy = dy * l * s + ty * l * 0.18 * s * s;
          pts.push([p[0] + fx, p[1] + fy]);
        }
        veins.push({ points: pts, radius: 0.0015 });
      }
    }
  }
  return veins;
}

/**
 * A closed outline with its corners rounded off (Chaikin's corner cutting), so
 * a hand-traced polygon reads as one smooth curve once it is lit in 3D. Each
 * pass doubles the points and keeps the shape inside the original.
 */
export function smoothOutline(outline: Outline, passes = 3): Outline {
  let pts = outline;
  for (let p = 0; p < passes; p++) {
    const next: Array<[number, number]> = [];
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i]!;
      const [bx, by] = pts[(i + 1) % pts.length]!;
      next.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25]);
      next.push([ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
    }
    pts = next;
  }
  return pts;
}
