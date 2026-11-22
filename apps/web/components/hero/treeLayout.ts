/**
 * The Parasol tree, as numbers: where every part of the hero sculpture stands
 * and how far along its entrance it is at a given moment.
 *
 * Kept free of three.js on purpose. The scene in ParasolTree.tsx reads these
 * values and turns them into matrices; the shape of the logo (a tree whose
 * canopy shades a young plant) is decided here, where a test can check it
 * without a GPU.
 *
 * Units: the trunk is one unit tall and the ground is the plane y = 0.
 * Graphics only: nothing here is money, a rate or a measured value.
 */

/** Trunk height. Everything else is a share of it. */
export const TRUNK_HEIGHT = 1;

/** Where the trunk leaves the ground and where it meets the canopy. */
export const TRUNK_BASE = { x: -0.3, y: 0 } as const;
export const CROWN = { x: -0.12, y: TRUNK_HEIGHT } as const;

/** The loop bound for canopy rows. The prop maximum must not exceed it. */
export const MAX_ROWS = 4;

/** Seconds the entrance takes, from bare ground to a sprouted plant. */
export const ENTRANCE_SECONDS = 2.4;

/** Half the turn either way that the idle auto-rotate sweeps (15 degrees). */
export const AUTO_ROTATE_AMPLITUDE = Math.PI / 12;

export type TreeConfig = {
  /** Leaves in each canopy row. */
  canopyLeaves: number;
  /** Canopy rows, front (upper) row first. */
  rows: number;
  /** Sway strength, 0..20. 0 holds the canopy still. */
  sway: number;
};

export const TREE_DEFAULTS: TreeConfig = {
  canopyLeaves: 14,
  rows: 3,
  sway: 4,
};

export function clamp(v: number, lo: number, hi: number, fallback: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.max(lo, Math.min(hi, n));
}

/*
 * Rows of the canopy, as a share of the way from the top row (t = 0) to the
 * outermost (t = 1). The top row is short and nearly flat, the outer rows are
 * longer and droop further, which is what turns a ring of leaves into an
 * umbrella. Each row also sits a little lower than the one above it, so the
 * outer leaves pass under the inner ones rather than through them.
 */
export const rowReach = (t: number) => 0.62 + t * 0.38;
export const rowDroop = (t: number) => 0.01 + t * 0.1;
export const rowDrop = (t: number) => 0.1 - t * 0.12;

/*
 * The logo's canopy is not centred on its trunk: it sweeps out over the young
 * plant. Leaves on the +x side reach further than those behind the trunk, by
 * this share at the very front of the sweep.
 */
export const CANOPY_SWEEP = 0.32;

/** The canopy reaches further on the side of the young plant, as the logo does. */
export const sweepFactor = (around: number) => 1 + CANOPY_SWEEP * Math.max(0, Math.cos(around));

/** Leaf length on the outermost row, so the canopy spans ~2.5x the trunk height. */
export const OUTER_LEAF_LENGTH = 1.18;

/** The young plant: under the side of the canopy the sweep reaches over. */
export const SPROUT = { x: 0.58, z: 0.18, stem: 0.24, leaf: 0.3 } as const;

export function settingsFor(cfg: TreeConfig) {
  const rows = Math.round(clamp(cfg.rows, 1, MAX_ROWS, TREE_DEFAULTS.rows));
  const leaves = Math.round(clamp(cfg.canopyLeaves, 6, 18, TREE_DEFAULTS.canopyLeaves));
  // Radians a leaf lifts and drops as it sways: about three degrees at the default.
  const sway = clamp(cfg.sway, 0, 20, TREE_DEFAULTS.sway) * 0.014;
  /*
   * Wide enough that a row closes on itself at the leaf's widest point, so the
   * canopy reads as one surface from above and not as a star.
   */
  const leafWidth = ((Math.PI * 2 * OUTER_LEAF_LENGTH * 0.55) / leaves) * 1.25;
  return { rows, leaves, sway, leafWidth };
}

export type LeafPlacement = {
  row: number;
  /** Angle around the trunk, radians, 0 = towards the young plant (+x). */
  around: number;
  /** Leaf length. */
  length: number;
  /** Radians the leaf is tipped below the horizontal at rest. */
  droop: number;
  /** Height offset from the crown. */
  drop: number;
};

/**
 * Every leaf of the canopy at rest. Rows are offset by half a step against each
 * other: in line, each row hides behind the one above it and the canopy reads as
 * a single ragged ring; offset, every row shows through the gaps of the last.
 */
export function canopyLeaves(cfg: TreeConfig): LeafPlacement[] {
  const S = settingsFor(cfg);
  const out: LeafPlacement[] = [];
  for (let row = 0; row < S.rows; row++) {
    const t = S.rows > 1 ? row / (S.rows - 1) : 1;
    const twist = (row * Math.PI) / S.leaves;
    for (let p = 0; p < S.leaves; p++) {
      const around = (p / S.leaves) * Math.PI * 2 + twist;
      out.push({
        row,
        around,
        length: (OUTER_LEAF_LENGTH * rowReach(t)) / rowReach(1) * sweepFactor(around),
        droop: rowDroop(t),
        drop: rowDrop(t),
      });
    }
  }
  return out;
}

/** Horizontal reach of a leaf from the crown, given its length and droop. */
export function leafReachX(leaf: LeafPlacement): number {
  return CROWN.x + Math.cos(leaf.around) * Math.cos(leaf.droop) * leaf.length;
}

/**
 * The sculpture's extent, which is what the camera frames. The canopy is the
 * widest thing in it; the ground disc is sized to just pass it.
 */
export function sceneBounds(cfg: TreeConfig) {
  const leaves = canopyLeaves(cfg);
  let minX = Infinity;
  let maxX = -Infinity;
  for (const l of leaves) {
    const x = leafReachX(l);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
  }
  return { minX, maxX, minY: 0, maxY: CROWN.y + 0.18, width: maxX - minX };
}

/** The ground disc, centred under the canopy so the plant sits in its shade. */
export function groundDisc(cfg: TreeConfig) {
  const b = sceneBounds(cfg);
  return { x: (b.minX + b.maxX) / 2, radius: b.width * 0.42 };
}

const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);

/** 0 before `from`, 1 after `to`, eased in between. */
export function phase(t: number, from: number, to: number): number {
  if (t <= from) return 0;
  if (t >= to) return 1;
  return easeOutCubic((t - from) / (to - from));
}

export type Entrance = {
  ground: number;
  trunk: number;
  crown: number;
  /** One value per canopy row, front row first. */
  rows: number[];
  underside: number;
  sprout: number;
  /** True once every part has arrived and the idle motion may begin. */
  done: boolean;
};

/**
 * Where the entrance stands at `seconds` since mount: ground, then trunk, then
 * the canopy unfolding row by row, then the young plant last. With reduced
 * motion, everything is already there.
 */
export function entranceAt(seconds: number, rows: number, reducedMotion = false): Entrance {
  const t = reducedMotion ? ENTRANCE_SECONDS : Math.max(0, seconds);
  const rowValues: number[] = [];
  for (let r = 0; r < rows; r++) {
    const start = 0.85 + r * 0.2;
    rowValues.push(phase(t, start, start + 0.75));
  }
  return {
    ground: phase(t, 0, 0.45),
    trunk: phase(t, 0.2, 1.0),
    crown: phase(t, 0.75, 1.05),
    rows: rowValues,
    underside: phase(t, 1.3, 2.0),
    sprout: phase(t, 1.8, ENTRANCE_SECONDS),
    done: t >= ENTRANCE_SECONDS,
  };
}

/** A point on the trunk, f = 0 at the ground and 1 at the crown: a gentle bow, as in the logo. */
export function trunkPoint(f: number) {
  // Quadratic curve whose control point pulls the middle of the trunk to the left.
  const cx = TRUNK_BASE.x - 0.16;
  const cy = TRUNK_HEIGHT * 0.45;
  const a = (1 - f) * (1 - f);
  const b = 2 * (1 - f) * f;
  const c = f * f;
  return {
    x: a * TRUNK_BASE.x + b * cx + c * CROWN.x,
    y: a * TRUNK_BASE.y + b * cy + c * CROWN.y,
  };
}
