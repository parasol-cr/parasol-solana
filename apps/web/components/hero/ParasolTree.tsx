'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Outline } from './logoShapes';
import { FIGURE_SPROUT, FIGURE_STREAK, FIGURE_TREE, FIGURE_TREE_NOTCH } from './logoFigure';
import {
  AUTO_ROTATE_AMPLITUDE,
  CROWN_PIVOT,
  OUTLINES,
  SPROUT_FORWARD,
  SPROUT_PIVOT,
  STREAK_DEPTH,
  STREAK_PIVOT,
  TRUNK_DEPTH,
  canopyDepth,
  clamp,
  entranceAt,
  foliage,
  leafOpen,
  rimLeaves,
  clumpLayout,
  type Clump,
  type Lobe,
  type CanopyStyle,
  type Leaf,
  groundDisc,
  sceneBounds,
  sproutVeins,
  smoothOutline,
} from './treeLayout';

/**
 * The Parasol logo as a soft, organic sculpture: the tree whose canopy shades a young
 * plant, rising out of the ground when the page opens and turning under the
 * pointer.
 *
 * Every part is the logo's own outline (traced into logoShapes.ts) extruded into
 * a solid with a rounded bevel, so the silhouette from the front is the logo
 * exactly: the rounded crown, the long sweep with its hooked tip, the fork in
 * the trunk, the amber band, the two-leaf sprout. The canopy is not a slab: it
 * is thick over the crown and thins along the sweep to a blade, so it has its
 * weight where the logo puts it and catches light differently along its length
 * as it turns.
 *
 * The finish is a matcap: a lit sphere baked into an image and looked up by the
 * view-space normal, so the scene needs no lights. Each colour of the palette
 * gets its own, painted on a canvas at start-up as a soft satin sheen, so the
 * forms keep the logo's exact colours and nothing is fetched from another host.
 *
 * Where everything stands, and how far along its entrance it is, is decided in
 * treeLayout.ts without three.js, so the timing and the layout are under test.
 */

/** The logo's palette: the purple of its field, the amber of the band and the plant. */
const LOGO_PURPLE = '#280324';
const LOGO_AMBER = '#FCA921';
const LOGO_CREAM = '#FEF3E2';
/** The ground line: cream, a few shades deeper than the hero behind it. */
const GROUND_LINE = '#E3CFAE';

/** Radians the pointer turns the sculpture, per pixel of travel. */
const DRAG_SENSITIVITY = 0.008;

/*
 * How far the sculpture may turn from square on, either way. The logo reads
 * from the front; past this it is mostly edge.
 */
const MAX_TURN = Math.PI / 3.2;

/** Camera distance: far enough that the perspective stays gentle. */
const CAMERA_DISTANCE = 7;

/** Radians the sculpture is tipped toward the viewer, so the ground reads as a disc and not a line. */
const BASE_TILT = 0.12;

/*
 * The rounded edge every extruded part gets. Deep and soft, so each part reads
 * as a smooth pebble-like form and not as a cut slab.
 */
const BEVEL = { thickness: 0.06, size: 0.026, segments: 10 } as const;

/** Mixes two #rrggbb colours: t = 0 gives `a`, t = 1 gives `b`. */
function mix(a: string, b: string, t: number): string {
  const ca = new THREE.Color(a);
  const cb = new THREE.Color(b);
  return `#${ca.lerp(cb, t).getHexString()}`;
}

/**
 * A satin matcap painted in one colour of the palette: the colour itself across
 * most of the face, a soft sheen toward cream where the surface faces the light,
 * and a deeper shade at the rim. The material stays white, so the colour on
 * screen is the palette colour and not a tint of grey metal.
 */
function paintMatcap(base: string): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  if (!g) return null;

  const c = size / 2;
  g.save();
  g.beginPath();
  g.arc(c, c, c, 0, Math.PI * 2);
  g.clip();

  // Lighter above, deeper below: a soft daylight from overhead.
  const room = g.createLinearGradient(0, 0, 0, size);
  room.addColorStop(0, mix(base, LOGO_CREAM, 0.18));
  room.addColorStop(0.36, base);
  room.addColorStop(0.64, base);
  room.addColorStop(1, mix(base, '#000000', 0.35));
  g.fillStyle = room;
  g.fillRect(0, 0, size, size);

  // The sheen: broad and low, which is what reads as satin rather than chrome.
  const sheen = g.createRadialGradient(size * 0.32, size * 0.24, 0, size * 0.32, size * 0.24, size * 0.3);
  sheen.addColorStop(0, `${mix(base, LOGO_CREAM, 0.4)}bb`);
  sheen.addColorStop(1, `${mix(base, LOGO_CREAM, 0.4)}00`);
  g.fillStyle = sheen;
  g.fillRect(0, 0, size, size);

  // The rim, where the surface turns away.
  const rim = g.createRadialGradient(c, c, c * 0.62, c, c, c);
  rim.addColorStop(0, `${mix(base, '#000000', 0.5)}00`);
  rim.addColorStop(1, `${mix(base, '#000000', 0.5)}aa`);
  g.fillStyle = rim;
  g.fillRect(0, 0, size, size);
  g.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * One part of the logo as a solid: its outline extruded, centred on z = 0 with
 * a depth that may vary along x, a rounded bevel all round, and moved so that
 * `pivot` is its origin (the point it grows and turns from).
 *
 * The extrusion is built one unit deep and then squeezed per vertex: the core
 * takes the depth at that x, the bevel keeps its own thickness, so a thin part
 * keeps the same rounded edge as a thick one.
 */
function extrudeOutline(
  outline: Outline,
  depthAt: (x: number) => number,
  pivot: { x: number; y: number },
): THREE.BufferGeometry {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const raw = new THREE.ExtrudeGeometry(shape, {
    depth: 1,
    steps: 1,
    curveSegments: 1,
    bevelEnabled: true,
    bevelThickness: BEVEL.thickness,
    bevelSize: BEVEL.size,
    bevelSegments: BEVEL.segments,
  });
  const pos = raw.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const core = Math.max(0.01, depthAt(x) - 2 * BEVEL.thickness);
    let nz: number;
    if (z < 0) nz = -core / 2 + z;
    else if (z > 1) nz = core / 2 + (z - 1);
    else nz = (z - 0.5) * core;
    pos.setXYZ(i, x - pivot.x, pos.getY(i) - pivot.y, nz);
  }
  // Welded and re-shaded, so the bevel sweeps into the faces instead of breaking in steps.
  raw.deleteAttribute('normal');
  raw.deleteAttribute('uv');
  const geo = mergeVertices(raw, 1e-5);
  raw.dispose();
  geo.computeVertexNormals();
  return geo;
}

/**
 * A flat logo shape made solid: an even slab with a soft rounded edge, the
 * bevel set inside the outline so the silhouette stays exactly the artwork's.
 * Moved so `pivot` sits at the origin, the slab centred on z = 0.
 */
function extrudeFigure(
  outline: Outline,
  holes: Outline[],
  depth: number,
  pivot: { x: number; y: number },
  maxBevel = 0.018,
): THREE.BufferGeometry {
  const toPath = (o: Outline) => o.map(([x, y]) => new THREE.Vector2(x - pivot.x, y - pivot.y));
  const shape = new THREE.Shape(toPath(outline));
  for (const h of holes) shape.holes.push(new THREE.Path(toPath(h)));
  const bevel = Math.min(maxBevel, depth * 0.2);
  const raw = new THREE.ExtrudeGeometry(shape, {
    depth: depth - 2 * bevel,
    steps: 1,
    curveSegments: 1,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 8,
  });
  raw.translate(0, 0, -(depth - 2 * bevel) / 2);
  raw.deleteAttribute('normal');
  raw.deleteAttribute('uv');
  const geo = mergeVertices(raw, 1e-5);
  raw.dispose();
  geo.computeVertexNormals();
  return geo;
}

/** The traced logo figure's frame, and the points each part moves about. */
const FIGURE_BOUNDS = { minX: -0.92, maxX: 2.73, minY: 0, maxY: 1.98 };
/** The amber band's root, where it leaves the trunk: its lowest, leftmost point. */
const FIGURE_STREAK_ROOT = FIGURE_STREAK.reduce((a, p) => (p[0] < a.x ? { x: p[0], y: p[1] } : a), { x: Infinity, y: 0 });
/** The middle of the young plant's foot. */
const FIGURE_SPROUT_FOOT = (() => {
  const foot = FIGURE_SPROUT.filter(([, y]) => y < 0.03);
  return { x: foot.reduce((a, [x]) => a + x, 0) / Math.max(1, foot.length), y: 0 };
})();
const FIGURE_DEPTH = { tree: 0.22, streak: 0.26, sprout: 0.16 } as const;
/** How much larger the young plant is drawn when it stands alone ('sprout'), in the same frame as the whole figure: 1.6, then 120% more. */
const SPROUT_ALONE_SCALE = 3.52;
/** The lone plant is a thin, delicate sheet rather than a thick slab. */
const SPROUT_ALONE_DEPTH = 0.045;
/** Where the lone plant's foot goes so that, at that scale, it sits in the middle of the figure's frame. */
const SPROUT_ALONE_FOOT = (() => {
  const xs = FIGURE_SPROUT.map(([x]) => x);
  const top = Math.max(...FIGURE_SPROUT.map(([, y]) => y));
  const midX = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cx = (FIGURE_BOUNDS.minX + FIGURE_BOUNDS.maxX) / 2;
  const cy = (FIGURE_BOUNDS.minY + FIGURE_BOUNDS.maxY) / 2;
  return { x: cx - SPROUT_ALONE_SCALE * (midX - FIGURE_SPROUT_FOOT.x), y: cy - (SPROUT_ALONE_SCALE * top) / 2 };
})();

/**
 * One leaf as a parametric sheet: length along +Y from its stem at the origin,
 * width across X, cupped in Z with a slight fold down the midrib and the tip
 * curling back. Every leaf in the leafy canopy is this sheet with its own matrix.
 */
function buildLeafSheet(width: number): THREE.BufferGeometry {
  const nu = 10;
  const nv = 6;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let iu = 0; iu <= nu; iu++) {
    const u = iu / nu;
    // Widest just below the middle, coming to a point at the tip: a leaf, not a petal.
    const halfWidth = width * 0.5 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.8)), 0.9);
    for (let iv = 0; iv <= nv; iv++) {
      const v = (iv / nv) * 2 - 1;
      positions.push(v * halfWidth, u, 0.18 * width * v * v - 0.05 * Math.abs(v) - 0.08 * u * u);
    }
  }
  for (let iu = 0; iu < nu; iu++) {
    for (let iv = 0; iv < nv; iv++) {
      const a = iu * (nv + 1) + iv;
      const b = a + nv + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * A tube swept along a smooth curve through `points`, tapering from `r0` at the
 * first point to `r1` at the last, with a flare at the foot when `flare` is set.
 * Rings are cut square to the curve (Frenet frames), so a branch that leans
 * keeps its full width.
 */
function buildTaperedTube(
  points: ReadonlyArray<readonly [number, number, number?]>,
  r0: number,
  r1: number,
  flare = 0,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z ?? 0)));
  const rings = 40;
  const sides = 14;
  const frames = curve.computeFrenetFrames(rings, false);
  const positions: number[] = [];
  const indices: number[] = [];
  const p = new THREE.Vector3();
  for (let i = 0; i <= rings; i++) {
    const f = i / rings;
    curve.getPointAt(f, p);
    const r = r0 + (r1 - r0) * f + flare * Math.pow(1 - f, 8);
    const n = frames.normals[i]!;
    const b = frames.binormals[i]!;
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const c = Math.cos(a) * r;
      const sn = Math.sin(a) * r;
      positions.push(p.x + n.x * c + b.x * sn, p.y + n.y * c + b.y * sn, p.z + n.z * c + b.z * sn);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * (sides + 1) + j;
      const b = a + sides + 1;
      // Wound so the faces point outward: the tube is solid from every side.
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * A petal-shaped leaf for the young plant: a teardrop sheet, widest past the
 * middle, cupped so its inside catches the light and its tip curling back, the
 * way a seedling's first leaves open. Length along +Y from its base.
 */
function buildPetal(width: number, cup: number, curl: number): THREE.BufferGeometry {
  const nu = 16;
  const nv = 10;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let iu = 0; iu <= nu; iu++) {
    const u = iu / nu;
    const halfWidth = width * 0.5 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.75)), 0.7);
    for (let iv = 0; iv <= nv; iv++) {
      const v = (iv / nv) * 2 - 1;
      positions.push(v * halfWidth, u, cup * v * v * (0.4 + u) - curl * u * u * u);
    }
  }
  for (let iu = 0; iu < nu; iu++) {
    for (let iv = 0; iv < nv; iv++) {
      const a = iu * (nv + 1) + iv;
      const b = a + nv + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/*
 * The trunk as a living tree draws it: a main stem with a flared foot rising to
 * the crown, and the branch the logo forks off toward the sweep. Points follow
 * the logo's trunk (logo units, see logoShapes.ts).
 */
const TRUNK_PATH = [[0.0, 0], [-0.01, 0.12], [0.02, 0.3], [0.08, 0.5], [0.07, 0.7]] as const;
const BRANCH_PATH = [[0.07, 0.44], [0.2, 0.56], [0.38, 0.64], [0.6, 0.7]] as const;
/** Limbs reaching up into the leaves, seen through the gaps between them. */
const LIMB_PATHS = [
  [[0.07, 0.66], [-0.1, 0.8, 0.03], [-0.36, 0.88, -0.02]],
  [[0.07, 0.66], [0.12, 0.84, -0.03], [0.2, 1.02, 0.02]],
  [[0.58, 0.7], [0.88, 0.8, 0.03], [1.22, 0.84, 0]],
] as const;

/**
 * A seedling's leaf as an illustrator draws it: an ovate blade, broad and
 * rounded at the base and drawn to a point, folded a little along a raised
 * midrib, with paired side veins sweeping out toward the tip. One half is a
 * shade deeper than the other, and the veins are a lighter line, all carried
 * in vertex colours. Length along +Y from its base.
 */
function buildOvateLeaf(opts: { width: number; fold: number; curl: number; deep: string; light: string; vein: string }): THREE.BufferGeometry {
  const nu = 72;
  const nv = 32;
  const positions: number[] = [];
  const colours: number[] = [];
  const indices: number[] = [];
  const deep = new THREE.Color(opts.deep);
  const light = new THREE.Color(opts.light);
  const vein = new THREE.Color(opts.vein);
  const c = new THREE.Color();
  const veinStarts = [0.1, 0.24, 0.38, 0.52, 0.66];
  for (let iu = 0; iu <= nu; iu++) {
    const u = iu / nu;
    // Widest a little below the middle, rounded at the base, pointed at the tip.
    const halfWidth = opts.width * 0.5 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 0.85);
    for (let iv = 0; iv <= nv; iv++) {
      const v = (iv / nv) * 2 - 1;
      const av = Math.abs(v);
      // Side veins: lines leaving the midrib and curving up toward the tip.
      let line = Math.exp(-Math.pow(v / 0.045, 2)) * (1 - u * 0.7);
      for (const u0 of veinStarts) {
        const along = u - (u0 + 0.2 * Math.pow(av, 1.3));
        line = Math.max(line, Math.exp(-Math.pow(along / 0.011, 2)) * Math.max(0, 1 - av * 1.15) * (1 - u0 * 0.6));
      }
      const z = opts.fold * av * (1 - u * 0.5) - opts.curl * u * u + 0.004 * line;
      positions.push(v * halfWidth, u, z);
      c.copy(v < 0 ? deep : light).lerp(deep, (1 - u) * 0.15).lerp(vein, Math.min(1, line) * 0.6);
      colours.push(c.r, c.g, c.b);
    }
  }
  for (let iu = 0; iu < nu; iu++) {
    for (let iv = 0; iv < nv; iv++) {
      const a = iu * (nv + 1) + iv;
      const b = a + nv + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** The seedling's frame: the sprout alone, its foot at the origin. */
const SEEDLING_BOUNDS = { minX: -0.54, maxX: 0.5, minY: -0.02, maxY: 0.7 };
/** One short stem that forks: the main line ends in the right leaf, a side stem carries the left. */
const SEEDLING_MAIN_STEM = [[0, 0], [0.003, 0.09], [0.014, 0.18], [0.05, 0.27], [0.11, 0.33]] as const;
// It starts inside the main stem and a touch behind it, so the main stem's outline stays whole at the fork.
const SEEDLING_SIDE_STEM = [[0.004, 0.1, -0.006], [0.01, 0.16, -0.006], [-0.012, 0.215, -0.003], [-0.05, 0.26], [-0.1, 0.29]] as const;
/** Each leaf grows straight on from the end of its stem, so the midrib continues the stem's line. */
const SEEDLING_LEAVES = [SEEDLING_MAIN_STEM, SEEDLING_SIDE_STEM].map((path, i) => {
  const [x0, y0] = path[path.length - 2]!;
  const [x1, y1] = path[path.length - 1]!;
  const angle = Math.atan2(-(x1 - x0), y1 - y0);
  return { at: [x1, y1, 0] as const, angle, size: 0.4, phase: i * 1.7 };
});

/** Roots spreading over the ground from the foot of the trunk, as in a drawn tree. */
const ROOT_PATHS = [
  [[-0.02, 0.06], [-0.14, 0.01, 0.04], [-0.32, -0.005, 0.1]],
  [[0.0, 0.06], [-0.1, 0.01, -0.08], [-0.24, -0.005, -0.2]],
  [[0.03, 0.06], [0.14, 0.01, 0.06], [0.3, -0.005, 0.14]],
  [[0.02, 0.06], [0.12, 0.01, -0.07], [0.26, -0.005, -0.18]],
  [[0.0, 0.05], [0.02, 0.0, 0.14], [0.05, -0.005, 0.3]],
] as const;

/** The darker line drawn round every lobe of the illustrated canopy. */
const CLUMP_LINE = '#1a0218';

export type SceneConfig = {
  canopy: CanopyStyle;
  tint: string;
  accent: string;
  plant: string;
  sway: number;
  sizePercent: number;
};

class TreeScene {
  private container: HTMLElement;
  private cfg: SceneConfig;
  private reducedMotion: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  /** Turned by the pointer, about the middle of the sculpture. */
  private pivot = new THREE.Group();
  /** Offset so the sculpture's middle sits on the pivot. */
  private model = new THREE.Group();

  private treeMat = new THREE.MeshMatcapMaterial();
  private accentMat = new THREE.MeshMatcapMaterial();
  // Both faces: the young plant's leaves are thin sheets, and their backs show as it turns.
  private plantMat = new THREE.MeshMatcapMaterial({ side: THREE.DoubleSide });
  /** The plant's veins: a few shades deeper than its amber, so they read only up close. */
  private veinMat = new THREE.MeshMatcapMaterial();
  private limbs = new THREE.Group();
  private stemMat = new THREE.MeshMatcapMaterial();
  /** Leaves carry their colour in their vertices; the matcap only lights them. */
  private seedLeafMat = new THREE.MeshMatcapMaterial({ side: THREE.DoubleSide, vertexColors: true });
  private stemMesh: THREE.Mesh | null = null;
  private seedLeaves: Array<{ pivot: THREE.Group; angle: number; phase: number }> = [];
  /** The purple canopy's clumps and, separately, the amber band's. */
  private clumpSets: Array<{ clumps: Clump[]; lobes: Lobe[]; fill: THREE.InstancedMesh; line: THREE.InstancedMesh; entrance: 'canopy' | 'streak' }> = [];
  private lineMat = new THREE.MeshBasicMaterial({ color: CLUMP_LINE, side: THREE.BackSide });
  private groundMat = new THREE.MeshBasicMaterial({ transparent: true });
  /*
   * Leaves are lit by a matcap painted in their palette colour, and each one
   * carries its own brightness per instance, so the canopy has light and deep
   * leaves without ever leaving the palette.
   */
  private leafMat = new THREE.MeshMatcapMaterial({ side: THREE.DoubleSide });
  private streakLeafMat = new THREE.MeshMatcapMaterial({ side: THREE.DoubleSide });
  private leafMesh: THREE.InstancedMesh | null = null;
  private streakLeafMesh: THREE.InstancedMesh | null = null;
  private leaves: Leaf[] = [];
  private streakLeaves: Leaf[] = [];
  /*
   * Scratch, held rather than made: the leaves are re-placed every frame, and
   * allocating inside that loop hands the collector thousands of objects a second.
   */
  private matrix = new THREE.Matrix4();
  private quat = new THREE.Quaternion();
  private euler = new THREE.Euler(0, 0, 0, 'ZXY');
  private posVec = new THREE.Vector3();
  private scaleVec = new THREE.Vector3();
  private geometries: THREE.BufferGeometry[] = [];

  private ground = new THREE.Mesh();
  private trunk: THREE.Object3D = new THREE.Mesh();
  private canopyGroup = new THREE.Group();
  private streakGroup = new THREE.Group();
  private sproutGroup = new THREE.Group();

  private elapsed = 0;
  private swayTime = 0;
  private idleTime = 0;
  private userTurned = false;
  private dragX = 0;
  private dragY = 0;
  private velX = 0;
  private velY = 0;
  private isDragging = false;
  private lastX = 0;
  private lastY = 0;

  private width = 1;
  private height = 1;
  private frameId = 0;
  private lastT = 0;
  private visible = true;
  private disposed = false;

  constructor(container: HTMLElement, cfg: SceneConfig, reducedMotion: boolean) {
    this.container = container;
    this.cfg = cfg;
    this.reducedMotion = reducedMotion;

    // Throws when there is no WebGL; the caller falls back to the static logo.
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x000000, 0);
    const el = this.renderer.domElement;
    el.style.position = 'absolute';
    el.style.inset = '0';
    el.style.width = '100%';
    el.style.height = '100%';
    el.style.cursor = 'grab';
    // Vertical swipes still scroll the page on touch screens; sideways ones turn the tree.
    el.style.touchAction = 'pan-y';
    container.appendChild(el);

    this.paint();

    this.pivot.add(this.model);
    this.scene.add(this.pivot);
    this.build();

    el.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  /** Each material gets a matcap painted in its own palette colour. */
  private paint() {
    const pairs: Array<[THREE.MeshMatcapMaterial, string]> = [
      [this.treeMat, this.cfg.tint],
      [this.accentMat, this.cfg.accent],
      [this.plantMat, this.cfg.plant],
      [this.veinMat, mix(this.cfg.plant, '#9a5a08', 0.06)],
    ];
    for (const [mat, colour] of pairs) {
      mat.matcap?.dispose();
      mat.matcap = paintMatcap(colour);
      mat.needsUpdate = true;
    }
    // A soft line, a few shades darker than the cream it sits on.
    this.groundMat.color.set(GROUND_LINE);
    const leafPairs: Array<[THREE.MeshMatcapMaterial, string]> = [
      // A touch lighter than the logo purple, so the darkest leaves land on it exactly.
      [this.leafMat, mix(this.cfg.tint, '#7a3a72', 0.35)],
      [this.streakLeafMat, this.cfg.accent],
    ];
    for (const [mat, colour] of leafPairs) {
      mat.matcap?.dispose();
      mat.matcap = paintMatcap(colour);
      mat.needsUpdate = true;
    }
    const seedPairs: Array<[THREE.MeshMatcapMaterial, string]> = [
      [this.stemMat, '#D98E1A'],
      // Near white: the leaves' own vertex colours carry the palette.
      [this.seedLeafMat, '#F4EEE6'],
    ];
    for (const [mat, colour] of seedPairs) {
      mat.matcap?.dispose();
      mat.matcap = paintMatcap(colour);
      mat.needsUpdate = true;
    }
    this.colourLeaves();
  }

  /** Each leaf its own brightness of its palette colour, from deep to full. */
  private colourLeaves() {
    const colour = new THREE.Color();
    const set = (mesh: THREE.InstancedMesh | null, leaves: Leaf[], deepest: number) => {
      if (!mesh) return;
      leaves.forEach((leaf, i) => {
        const v = deepest + (1 - deepest) * leaf.shade;
        mesh.setColorAt(i, colour.setRGB(v, v, v));
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };
    set(this.leafMesh, this.leaves, 0.55);
    set(this.streakLeafMesh, this.streakLeaves, 0.8);
  }

  private track<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo);
    return geo;
  }

  /** Everything that owns a buffer. Built once: the shape is the logo and does not change. */
  private build() {
    if (this.cfg.canopy === 'seedling') {
      this.buildSeedling();
      return;
    }
    if (this.cfg.canopy === 'logo' || this.cfg.canopy === 'sprout') {
      this.buildFigure();
      return;
    }
    const bounds = sceneBounds();
    const disc = groundDisc();

    // Ground: only its outline, a fine ring on the ground plane, as the logo draws a single line.
    this.ground = new THREE.Mesh(this.track(new THREE.TorusGeometry(disc.radius, 0.009, 8, 160)), this.groundMat);
    this.ground.rotation.x = Math.PI / 2;
    this.ground.position.set(disc.x, 0, 0);
    this.model.add(this.ground);

    // Trunk with its fork, grown from the ground up.
    if (this.cfg.canopy === 'leaves' || this.cfg.canopy === 'clusters') {
      // A round, tapering trunk and branch: the realistic tree under real leaves.
      const trunk = new THREE.Group();
      trunk.add(new THREE.Mesh(this.track(buildTaperedTube(TRUNK_PATH, 0.085, 0.045, 0.07)), this.treeMat));
      trunk.add(new THREE.Mesh(this.track(buildTaperedTube(BRANCH_PATH, 0.045, 0.02)), this.treeMat));
      for (const root of ROOT_PATHS) {
        trunk.add(new THREE.Mesh(this.track(buildTaperedTube(root, 0.03, 0.006)), this.treeMat));
      }
      this.trunk = trunk;
    } else {
      this.trunk = new THREE.Mesh(this.track(extrudeOutline(OUTLINES.trunk, () => TRUNK_DEPTH, { x: 0, y: 0 })), this.treeMat);
    }
    this.model.add(this.trunk);

    this.canopyGroup.position.set(CROWN_PIVOT.x, CROWN_PIVOT.y, 0);
    this.model.add(this.canopyGroup);
    if (this.cfg.canopy === 'leaves') {
      this.buildLeaves();
    } else if (this.cfg.canopy === 'clusters') {
      this.buildClumps();
    } else if (this.cfg.canopy === 'rim') {
      this.buildSolidCanopy();
      this.buildRim();
    } else {
      this.buildSolidCanopy();
    }

    // The young plant, a little in front of the trunk so it stays under the canopy as the tree turns.
    this.buildSprout();
    this.sproutGroup.position.set(SPROUT_PIVOT.x, SPROUT_PIVOT.y, SPROUT_FORWARD);
    this.model.add(this.sproutGroup);

    // The pivot turns about the middle of what the camera frames.
    this.model.position.set(-(bounds.minX + bounds.maxX) / 2, -(bounds.minY + bounds.maxY) / 2, 0);

    this.place();
    this.updateCamera();
  }

  /**
   * The seedling on its own, as the whole hero: a little mound of earth, a stem
   * with the gentle S of a plant that has just pushed through, two fleshy
   * cotyledons opening in the logo's V with a groove down each midrib, and the
   * first true leaves unfolding between them. Leaves deepen in colour toward
   * their base, like a living leaf in sun.
   */
  /**
   * The logo exactly as drawn, made solid: tree, amber band and young plant, with no ground.
   * For 'sprout' only the young plant is built, larger, in the middle of the same frame.
   */
  private buildFigure() {
    // A ground line is kept off the model so the shared code can still scale it.
    this.ground = new THREE.Mesh(this.track(new THREE.TorusGeometry(0.5, 0.006, 8, 16)), this.groundMat);
    const alone = this.cfg.canopy === 'sprout';
    if (alone) {
      // Drawn this large, the traced polygon's corners show: round them into one smooth curve.
      const outline = smoothOutline(FIGURE_SPROUT);
      const sprout = new THREE.Mesh(
        this.track(extrudeFigure(outline, [], SPROUT_ALONE_DEPTH, FIGURE_SPROUT_FOOT, 0.012)),
        this.plantMat,
      );
      this.sproutGroup.position.set(SPROUT_ALONE_FOOT.x, SPROUT_ALONE_FOOT.y, 0);
      this.sproutGroup.add(sprout);
      // Faint veins, mostly sunk into the front face, so the leaves read as leaves only up close.
      const face = SPROUT_ALONE_DEPTH / 2;
      for (const vein of sproutVeins(outline)) {
        const curve = new THREE.CatmullRomCurve3(
          vein.points.map(([x, y]) => {
            const px = x - FIGURE_SPROUT_FOOT.x;
            const py = y - FIGURE_SPROUT_FOOT.y;
            return new THREE.Vector3(px, py, face - vein.radius * 0.7);
          }),
        );
        this.sproutGroup.add(
          new THREE.Mesh(this.track(new THREE.TubeGeometry(curve, vein.points.length * 3, vein.radius, 6, false)), this.veinMat),
        );
      }
      this.model.add(this.sproutGroup);
      const fb = FIGURE_BOUNDS;
      this.model.position.set(-(fb.minX + fb.maxX) / 2, -(fb.minY + fb.maxY) / 2, 0);
      this.place();
      this.updateCamera();
      return;
    }

    const tree = new THREE.Mesh(
      this.track(extrudeFigure(FIGURE_TREE, [FIGURE_TREE_NOTCH], FIGURE_DEPTH.tree, { x: 0, y: 0 })),
      this.treeMat,
    );
    this.trunk = tree;
    this.model.add(tree);

    const streak = new THREE.Mesh(
      this.track(extrudeFigure(FIGURE_STREAK, [], FIGURE_DEPTH.streak, FIGURE_STREAK_ROOT)),
      this.accentMat,
    );
    this.canopyGroup.position.set(FIGURE_STREAK_ROOT.x, FIGURE_STREAK_ROOT.y, 0);
    this.canopyGroup.add(streak);
    this.model.add(this.canopyGroup);

    const sprout = new THREE.Mesh(
      this.track(extrudeFigure(FIGURE_SPROUT, [], FIGURE_DEPTH.sprout, FIGURE_SPROUT_FOOT)),
      this.plantMat,
    );
    this.sproutGroup.position.set(FIGURE_SPROUT_FOOT.x, 0, 0);
    this.sproutGroup.add(sprout);
    this.model.add(this.sproutGroup);

    const b = FIGURE_BOUNDS;
    this.model.position.set(-(b.minX + b.maxX) / 2, -(b.minY + b.maxY) / 2, 0);
    this.place();
    this.updateCamera();
  }

  /** The figure this frame: the tree rises, the band sweeps out, the plant comes up last; then all of it breathes. */
  private placeFigure(e: { trunk: number; canopy: number; streak: number; sprout: number }, sway: number) {
    const tiny = (v: number) => Math.max(0.001, v);
    const t = this.swayTime;
    if (this.cfg.canopy === 'sprout') {
      // Alone, the plant does not wait for a tree: it comes up first and moves in the air about its foot.
      this.sproutGroup.scale.setScalar(SPROUT_ALONE_SCALE * tiny(e.canopy));
      this.sproutGroup.rotation.z = Math.sin(t * 0.9) * sway * 1.6 + Math.sin(t * 2.2) * sway * 0.35;
      this.sproutGroup.rotation.x = Math.sin(t * 0.6 + 1) * sway * 0.5;
      return;
    }
    // The tree grows up from its foot and its canopy spreads out to the sides.
    const spread = 0.55 + 0.45 * Math.min(1, e.canopy);
    this.trunk.scale.set(tiny(spread * Math.min(1, e.trunk * 1.4)), tiny(e.trunk), 1);
    this.trunk.rotation.z = Math.sin(t * 0.7) * sway * 0.25;
    // The band sweeps out along the canopy from its root.
    this.canopyGroup.scale.set(tiny(e.streak), tiny(Math.min(1, e.streak * 1.6)), 1);
    this.canopyGroup.rotation.z = Math.sin(t * 0.7 - 0.4) * sway * 0.3;
    // The plant comes up last and moves in the air about its foot.
    this.sproutGroup.scale.setScalar(tiny(e.sprout));
    this.sproutGroup.rotation.z = Math.sin(t * 0.9) * sway * 1.6 + Math.sin(t * 2.2) * sway * 0.35;
    this.sproutGroup.rotation.x = Math.sin(t * 0.6 + 1) * sway * 0.5;
  }

  private buildSeedling() {
    // No ground: the sprout alone. The ground line is kept off the model so the shared code can still scale it.
    this.ground = new THREE.Mesh(this.track(new THREE.TorusGeometry(0.5, 0.006, 8, 16)), this.groundMat);

    const plant = this.sproutGroup;
    const stem = new THREE.Mesh(this.track(buildTaperedTube(SEEDLING_MAIN_STEM, 0.022, 0.007)), this.stemMat);
    this.stemMesh = stem;
    plant.add(stem);
    // A rounded foot closes the stem's open end.
    const foot = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.022, 20, 12)), this.stemMat);
    plant.add(foot);
    const side = new THREE.Mesh(this.track(buildTaperedTube(SEEDLING_SIDE_STEM, 0.01, 0.007)), this.stemMat);
    plant.add(side);

    const blade = this.track(
      buildOvateLeaf({ width: 0.66, fold: 0.07, curl: 0.05, deep: '#E5900F', light: '#FCB43C', vein: '#FFDD94' }),
    );
    for (const l of SEEDLING_LEAVES) {
      const pivot = new THREE.Group();
      pivot.position.set(l.at[0], l.at[1], l.at[2]);
      const leaf = new THREE.Mesh(blade, this.seedLeafMat);
      leaf.scale.setScalar(l.size);
      // Barely tilted toward the viewer, so the blade stays in line with its stem.
      leaf.rotation.set(-0.08, 0, 0);
      pivot.add(leaf);
      plant.add(pivot);
      this.seedLeaves.push({ pivot, angle: l.angle, phase: l.phase });
    }
    this.model.add(plant);

    const b = SEEDLING_BOUNDS;
    this.model.position.set(-(b.minX + b.maxX) / 2, -(b.minY + b.maxY) / 2, 0);
    this.place();
    this.updateCamera();
  }

  /** The seedling this frame: it pushes up, its leaves open, and then it moves in the air. */
  private placeSeedling(e: { ground: number; trunk: number; canopy: number; sprout: number }, sway: number) {
    const tiny = (v: number) => Math.max(0.001, v);
    const t = this.swayTime;
    this.ground.scale.set(tiny(e.ground), tiny(e.ground), 1);
    this.groundMat.opacity = e.ground;

    // The stem pushes up, and the whole plant bends a little in the air.
    this.sproutGroup.scale.set(1, tiny(e.trunk), 1);
    this.sproutGroup.rotation.z = Math.sin(t * 0.8) * sway * 1.4 + Math.sin(t * 2.1) * sway * 0.3;
    this.sproutGroup.rotation.x = Math.sin(t * 0.6 + 1) * sway * 0.6;

    // Each leaf opens from upright and folded to its own angle, then flutters.
    const grow = [e.canopy, e.sprout];
    this.seedLeaves.forEach((l, i) => {
      const open = Math.min(1.05, grow[i] ?? 1);
      l.pivot.scale.setScalar(tiny(open));
      const flutter = Math.sin(t * 1.6 + l.phase) * sway * 1.1 + Math.sin(t * 3.1 + l.phase) * sway * 0.3;
      l.pivot.rotation.set(Math.sin(t * 1.2 + l.phase) * sway * 0.8, 0, l.angle * (0.25 + 0.75 * open) + flutter);
    });
  }

  /**
   * The young plant: a slender stem, two cupped petal-shaped leaves opening in
   * the logo's V, and a closed bud between them, so it reads as a seedling about
   * to flower rather than as a flat symbol.
   */
  private buildSprout() {
    const stemTop = 0.25;
    const stem = new THREE.Mesh(
      this.track(buildTaperedTube([[0, 0], [0.012, 0.08], [-0.004, 0.15], [0, stemTop]], 0.016, 0.01, 0.006)),
      this.plantMat,
    );
    this.sproutGroup.add(stem);

    const petal = this.track(buildPetal(0.62, 0.2, 0.12));
    const leaves: Array<{ lean: number; size: number; turn: number }> = [
      { lean: 0.72, size: 0.3, turn: 0.45 },
      { lean: -0.66, size: 0.34, turn: -0.45 },
    ];
    for (const l of leaves) {
      const leaf = new THREE.Mesh(petal, this.plantMat);
      leaf.position.set(0, stemTop * 0.9, 0);
      // Leaning out to its side, turned a little toward the viewer so the cup shows.
      leaf.rotation.set(-0.35, l.turn, l.lean, 'YXZ');
      leaf.scale.setScalar(l.size);
      this.sproutGroup.add(leaf);
    }

    // The bud: three small petals closed around each other at the top of the stem.
    for (let i = 0; i < 3; i++) {
      const bud = new THREE.Mesh(petal, this.plantMat);
      bud.position.set(0, stemTop * 0.95, 0);
      bud.rotation.set(-0.18, (i / 3) * Math.PI * 2, 0.16, 'YXZ');
      bud.scale.set(0.075, 0.12, 0.075);
      this.sproutGroup.add(bud);
    }
  }

  /** The logo's canopy as one soft solid, with the amber band under its sweep. */
  private buildSolidCanopy() {
    // Canopy, opening from where the trunk meets it.
    const canopy = new THREE.Mesh(this.track(extrudeOutline(OUTLINES.canopy, canopyDepth, CROWN_PIVOT)), this.treeMat);
    this.canopyGroup.add(canopy);

    // The amber band rides with the canopy and sweeps out along it from its root.
    const streak = new THREE.Mesh(
      this.track(extrudeOutline(OUTLINES.streak, () => STREAK_DEPTH, STREAK_PIVOT)),
      this.accentMat,
    );
    this.streakGroup.position.set(STREAK_PIVOT.x - CROWN_PIVOT.x, STREAK_PIVOT.y - CROWN_PIVOT.y, 0);
    this.streakGroup.add(streak);
    this.canopyGroup.add(this.streakGroup);
  }

  /**
   * The same silhouette filled with leaves: purple ones through the canopy's
   * depth, amber ones along the band under the sweep. One draw call each.
   */
  private buildLeaves() {
    this.leaves = foliage(OUTLINES.canopy, {
      spacing: 0.085,
      size: 0.21,
      depth: canopyDepth,
      from: CROWN_PIVOT,
      seed: 7,
    });
    this.streakLeaves = foliage(OUTLINES.streak, {
      spacing: 0.048,
      size: 0.11,
      depth: () => 0.06,
      from: STREAK_PIVOT,
      seed: 11,
    }).map((l) => ({ ...l, z: l.z + 0.02 }));

    // Limbs grow into the canopy with it; they live in the canopy group, so they sway with the leaves.
    for (const path of LIMB_PATHS) {
      const local = path.map(([x, y, z]) => [x - CROWN_PIVOT.x, y - CROWN_PIVOT.y, z ?? 0] as const);
      this.limbs.add(new THREE.Mesh(this.track(buildTaperedTube(local, 0.026, 0.008)), this.treeMat));
    }
    this.canopyGroup.add(this.limbs);

    const sheet = this.track(buildLeafSheet(0.52));
    const make = (count: number, mat: THREE.MeshMatcapMaterial) => {
      const mesh = new THREE.InstancedMesh(sheet, mat, count);
      // The matrices place every leaf, so three cannot find this mesh from its geometry.
      mesh.frustumCulled = false;
      this.canopyGroup.add(mesh);
      return mesh;
    };
    this.leafMesh = make(this.leaves.length, this.leafMat);
    this.streakLeafMesh = make(this.streakLeaves.length, this.streakLeafMat);
    this.colourLeaves();
  }

  /**
   * The illustrated canopy: rounded clumps of cloud-like lobes in the parasol's
   * shape, each lobe drawn with a dark line round it (an inverted hull: the same
   * sphere a little larger, showing only its back faces), branches fanning from
   * the crown to every clump, and the amber band under the sweep.
   */
  private buildClumps() {
    const canopy = clumpLayout(OUTLINES.canopy, { spacing: 0.22, depth: canopyDepth, from: CROWN_PIVOT, seed: 5 });

    // Branches first, so they read behind the foliage they carry.
    for (const c of canopy.clumps) {
      const start = [0.07 - CROWN_PIVOT.x, 0.6 - CROWN_PIVOT.y, 0] as const;
      const end = [c.x - CROWN_PIVOT.x, c.y - CROWN_PIVOT.y - c.r * 0.3, c.z * 0.6] as const;
      const mid = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2 + 0.05, end[2] * 0.5] as const;
      this.limbs.add(new THREE.Mesh(this.track(buildTaperedTube([start, mid, end], 0.026, 0.009)), this.treeMat));
    }
    this.canopyGroup.add(this.limbs);

    const sphere = this.track(new THREE.SphereGeometry(1, 22, 16));
    const addSet = (
      layout: { clumps: Clump[]; lobes: Lobe[] },
      mat: THREE.MeshMatcapMaterial,
      entrance: 'canopy' | 'streak',
    ) => {
      const fill = new THREE.InstancedMesh(sphere, mat, layout.lobes.length);
      const line = new THREE.InstancedMesh(sphere, this.lineMat, layout.lobes.length);
      for (const m of [fill, line]) {
        m.frustumCulled = false;
        this.canopyGroup.add(m);
      }
      const colour = new THREE.Color();
      layout.lobes.forEach((l, i) => fill.setColorAt(i, colour.setScalar(0.72 + 0.28 * l.shade)));
      if (fill.instanceColor) fill.instanceColor.needsUpdate = true;
      this.clumpSets.push({ ...layout, fill, line, entrance });
    };
    addSet(canopy, this.leafMat, 'canopy');
    // The amber band, drawn in the same clumps, along the underside of the sweep.
    addSet(
      clumpLayout(OUTLINES.streak, { spacing: 0.085, depth: () => 0.08, from: STREAK_PIVOT, seed: 9 }),
      this.streakLeafMat,
      'streak',
    );
  }

  /** Every lobe this frame: each clump bobs on its own phase, and a gust runs from the crown to the tip. */
  private placeClumps(e: { canopy: number; streak: number }, t: number, strength: number) {
    for (const set of this.clumpSets) {
      const open = set.entrance === 'canopy' ? e.canopy : e.streak;
      const offsets = set.clumps.map((c) => {
        const o = leafOpen(open, c.delay);
        const grow = o < 1 ? 1 - Math.pow(1 - o, 3) : 1;
        const gust = Math.max(0, Math.sin(c.x * 2.2 - t * 1.4));
        return {
          grow,
          dx: (Math.sin(t * 0.9 + c.phase) * 0.008 + gust * 0.018) * strength,
          dy: Math.cos(t * 1.1 + c.phase) * 0.006 * strength,
          breath: 1 + Math.sin(t * 1.3 + c.phase) * 0.025 * strength,
        };
      });
      set.lobes.forEach((l, i) => {
        const c = set.clumps[l.clump]!;
        const o = offsets[l.clump]!;
        this.posVec.set(
          c.x - CROWN_PIVOT.x + (l.dx * o.breath + o.dx) * o.grow,
          c.y - CROWN_PIVOT.y + (l.dy * o.breath + o.dy) * o.grow,
          c.z + l.dz * o.grow,
        );
        this.quat.identity();
        const r = Math.max(0.001, l.r * o.grow * o.breath);
        // Slightly flattened, as foliage clumps are.
        this.scaleVec.set(r, r * 0.86, r);
        this.matrix.compose(this.posVec, this.quat, this.scaleVec);
        set.fill.setMatrixAt(i, this.matrix);
        // The line: the same lobe a fixed width larger, back faces only.
        const w = r + (o.grow > 0.01 ? 0.016 : 0);
        this.scaleVec.set(w, w * 0.86 + 0.002, w);
        this.matrix.compose(this.posVec, this.quat, this.scaleVec);
        set.line.setMatrixAt(i, this.matrix);
      });
      set.fill.instanceMatrix.needsUpdate = true;
      set.line.instanceMatrix.needsUpdate = true;
    }
  }

  /** Leaves around the solid canopy's edge only: the smooth form keeps its inside, the leaves move. */
  private buildRim() {
    this.leaves = rimLeaves(OUTLINES.canopy, {
      spacing: 0.07,
      size: 0.17,
      depth: canopyDepth,
      from: CROWN_PIVOT,
      seed: 3,
    });
    const mesh = new THREE.InstancedMesh(this.track(buildLeafSheet(0.5)), this.leafMat, this.leaves.length);
    mesh.frustumCulled = false;
    this.canopyGroup.add(mesh);
    this.leafMesh = mesh;
    this.colourLeaves();
  }

  /**
   * Every leaf this frame. Each flutters on its own phase and speed, and a gust
   * runs across the canopy from the crown to the tip, lifting the leaves it
   * passes, so the movement reads as wind through a tree and not as a shimmer.
   */
  private placeLeaves(mesh: THREE.InstancedMesh | null, leaves: Leaf[], open: number, t: number, strength: number) {
    if (!mesh) return;
    leaves.forEach((leaf, i) => {
      const o = leafOpen(open, leaf.delay);
      const grow = o < 1 ? 1 - Math.pow(1 - o, 3) : 1;
      const gust = Math.max(0, Math.sin(leaf.x * 2.4 - t * 1.6));
      const flutter = Math.sin(t * leaf.speed + leaf.phase) * (0.18 + 0.5 * gust) * strength;
      this.euler.set(leaf.tilt + flutter * 0.8, 0, leaf.angle + flutter * 0.5 + (1 - grow) * 0.8);
      this.quat.setFromEuler(this.euler);
      this.posVec.set(leaf.x - CROWN_PIVOT.x, leaf.y - CROWN_PIVOT.y + gust * 0.012 * strength, leaf.z);
      this.scaleVec.setScalar(Math.max(0.001, leaf.size * grow));
      this.matrix.compose(this.posVec, this.quat, this.scaleVec);
      mesh.setMatrixAt(i, this.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }

  /** Where every part stands this frame: its entrance, then its sway. */
  private place() {
    const e = entranceAt(this.elapsed, this.reducedMotion);
    const tiny = (v: number) => Math.max(0.001, v);
    const sway = clamp(this.cfg.sway, 0, 20, 4) * 0.004;
    if (this.cfg.canopy === 'seedling') {
      this.placeSeedling(e, this.reducedMotion ? 0 : sway);
      return;
    }
    if (this.cfg.canopy === 'logo' || this.cfg.canopy === 'sprout') {
      this.placeFigure(e, this.reducedMotion ? 0 : sway);
      return;
    }

    this.ground.scale.set(tiny(e.ground), tiny(e.ground), 1);
    this.groundMat.opacity = e.ground;
    this.trunk.scale.set(1, tiny(e.trunk), 1);

    if (this.cfg.canopy === 'clusters') {
      const strength = this.reducedMotion ? 0 : clamp(this.cfg.sway, 0, 20, 4) / 4;
      this.canopyGroup.rotation.z = Math.sin(this.swayTime) * sway * 0.4;
      this.limbs.scale.setScalar(tiny(Math.min(1, e.canopy * 1.4)));
      this.placeClumps(e, this.swayTime, strength);
    } else if (this.cfg.canopy === 'leaves') {
      // Leaves open from the trunk outward; the band's leaves follow a beat later.
      const strength = this.reducedMotion ? 0 : clamp(this.cfg.sway, 0, 20, 4) / 4;
      this.canopyGroup.rotation.z = Math.sin(this.swayTime) * sway * 0.5;
      this.limbs.scale.setScalar(tiny(Math.min(1, e.canopy * 1.4)));
      this.placeLeaves(this.leafMesh, this.leaves, e.canopy, this.swayTime, strength);
      this.placeLeaves(this.streakLeafMesh, this.streakLeaves, e.streak, this.swayTime, strength * 0.8);
    } else {
      // The canopy unfolds sideways from a closed bud, and dips back to level.
      // Once open it breathes a little, so it reads as living rather than cast.
      const breath = 1 + Math.sin(this.swayTime * 0.7) * sway * 0.5;
      this.canopyGroup.scale.set(tiny(0.15 + 0.85 * e.canopy), tiny(e.canopy * breath), 1);
      this.canopyGroup.rotation.z = (1 - Math.min(1, e.canopy)) * 0.45 + Math.sin(this.swayTime) * sway;
      this.streakGroup.scale.set(tiny(e.streak), tiny(0.4 + 0.6 * e.streak), 1);
      if (this.cfg.canopy === 'rim') {
        const strength = this.reducedMotion ? 0 : clamp(this.cfg.sway, 0, 20, 4) / 4;
        this.placeLeaves(this.leafMesh, this.leaves, e.canopy, this.swayTime, strength);
      }
    }

    // The young plant sprouts last and sways less: it is sheltered.
    this.sproutGroup.scale.setScalar(tiny(e.sprout));
    this.sproutGroup.rotation.z = Math.sin(this.swayTime * 1.3 + 1) * sway * 0.6;

  }

  private onPointerDown = (e: PointerEvent) => {
    this.isDragging = true;
    if (!this.userTurned) {
      // Carry the idle turn into the drag so the tree does not jump under the pointer.
      this.dragY += this.idleYaw();
      this.userTurned = true;
    }
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.renderer.domElement.style.cursor = 'grabbing';
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.dragY += dx * DRAG_SENSITIVITY;
    this.dragX += dy * DRAG_SENSITIVITY;
    // Kept, so the tree carries on turning after the pointer lets go.
    this.velY = dx * DRAG_SENSITIVITY;
    this.velX = dy * DRAG_SENSITIVITY;
  };

  private onPointerUp = () => {
    if (!this.isDragging) return;
    this.isDragging = false;
    this.renderer.domElement.style.cursor = 'grab';
  };

  private idleYaw() {
    if (this.reducedMotion || this.userTurned) return 0;
    return AUTO_ROTATE_AMPLITUDE * Math.sin(this.idleTime * 0.45);
  }

  setVisible(visible: boolean) {
    this.visible = visible;
    // Resume without a jump: the frame clock restarts from now.
    this.lastT = performance.now();
  }

  start() {
    this.lastT = performance.now();
    const loop = () => {
      this.frameId = requestAnimationFrame(loop);
      this.step();
    };
    loop();
  }

  setSize(width: number, height: number) {
    if (this.disposed || width <= 0 || height <= 0) return;
    this.renderer.setSize(width, height, false);
    this.width = width;
    this.height = height;
    this.updateCamera();
  }

  /** Framed on the whole sculpture; the canopy's width is what has to fit. */
  private updateCamera() {
    const aspect = Math.max(1, this.width) / Math.max(1, this.height);
    const tree = sceneBounds();
    const frame = (f: { minX: number; maxX: number; minY: number; maxY: number }) => ({ ...f, width: f.maxX - f.minX, height: f.maxY - f.minY });
    const b = this.cfg.canopy === 'seedling' ? frame(SEEDLING_BOUNDS) : this.cfg.canopy === 'logo' || this.cfg.canopy === 'sprout' ? frame(FIGURE_BOUNDS) : tree;
    const size = clamp(this.cfg.sizePercent, 40, 160, 100) / 100;
    const spanX = (b.width * 1.12) / size;
    const spanY = (b.height * 1.5) / size;
    const visibleHeight = Math.max(spanY, spanX / aspect);

    this.camera.aspect = aspect;
    this.camera.position.set(0, 0, CAMERA_DISTANCE);
    this.camera.lookAt(0, 0, 0);
    this.camera.fov = 2 * Math.atan(visibleHeight / 2 / CAMERA_DISTANCE) * (180 / Math.PI);
    this.camera.near = 0.1;
    this.camera.far = CAMERA_DISTANCE + 20;
    this.camera.updateProjectionMatrix();
  }

  updateConfig(cfg: SceneConfig) {
    if (this.disposed) return;
    const recolour = cfg.tint !== this.cfg.tint || cfg.accent !== this.cfg.accent || cfg.plant !== this.cfg.plant;
    this.cfg = cfg;
    if (recolour) this.paint();
    this.updateCamera();
  }

  private step() {
    if (this.disposed || !this.visible) return;
    const now = performance.now();
    let dt = (now - this.lastT) / 1000;
    this.lastT = now;
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    // A returning tab must not spin the tree through a dozen turns.
    if (dt > 0.1) dt = 0.1;

    this.elapsed += dt;
    const arrived = entranceAt(this.elapsed, this.reducedMotion).done;

    if (!this.isDragging) {
      const decay = Math.exp(-dt * 3);
      this.dragY += this.velY;
      this.dragX += this.velX;
      this.velX *= decay;
      this.velY *= decay;
    }

    if (!this.reducedMotion) {
      this.swayTime += dt * 1.1;
      if (arrived) this.idleTime += dt;
    }
    this.place();

    this.pivot.rotation.y = clamp(this.dragY + this.idleYaw(), -MAX_TURN, MAX_TURN, 0);
    this.pivot.rotation.x = BASE_TILT + clamp(this.dragX * 0.5, -0.25, 0.35, 0);

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    for (const g of this.geometries) g.dispose();
    for (const m of [this.treeMat, this.accentMat, this.plantMat, this.veinMat]) {
      m.matcap?.dispose();
      m.dispose();
    }
    this.groundMat.dispose();
    this.leafMesh?.dispose();
    for (const m of [this.stemMat, this.seedLeafMat]) {
      m.matcap?.dispose();
      m.dispose();
    }
    for (const set of this.clumpSets) {
      set.fill.dispose();
      set.line.dispose();
    }
    this.lineMat.dispose();
    this.streakLeafMesh?.dispose();
    for (const m of [this.leafMat, this.streakLeafMat]) {
      m.matcap?.dispose();
      m.dispose();
    }
    this.renderer.dispose();
    if (el.parentNode === this.container) this.container.removeChild(el);
  }
}

export interface ParasolTreeProps {
  /** The logo's solid canopy, or the same silhouette filled with moving leaves. Read once, at mount. */
  canopy?: CanopyStyle;
  /** Colour of the trunk, the canopy and the ground line. Defaults to the logo's purple. */
  tint?: string;
  /** Colour of the band under the canopy. Defaults to the logo's amber. */
  accent?: string;
  /** Colour of the young plant. Defaults to the logo's amber. */
  plant?: string;
  /** Sway strength, 0..20. 0 holds the tree still. */
  sway?: number;
  /** How much of the frame the sculpture fills, 40..160. */
  sizePercent?: number;
  /** Called when WebGL is unavailable, so the caller can show the static logo. */
  onFail?: () => void;
}

export default function ParasolTree({
  canopy = 'solid',
  tint = LOGO_PURPLE,
  accent = LOGO_AMBER,
  plant = LOGO_AMBER,
  sway = 4,
  sizePercent = 100,
  onFail,
}: ParasolTreeProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<TreeScene | null>(null);
  const cfgRef = useRef<SceneConfig>({ canopy, tint, accent, plant, sway, sizePercent });
  cfgRef.current = { canopy, tint, accent, plant, sway, sizePercent };
  const failRef = useRef(onFail);
  failRef.current = onFail;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let scene: TreeScene;
    try {
      scene = new TreeScene(container, cfgRef.current, reduced);
    } catch {
      failRef.current?.();
      return;
    }
    sceneRef.current = scene;
    scene.setSize(container.clientWidth, container.clientHeight);
    scene.start();

    const ro = new ResizeObserver(() => scene.setSize(container.clientWidth, container.clientHeight));
    ro.observe(container);
    // Off screen, the tree stops drawing; its entrance waits until it is seen.
    const io = new IntersectionObserver(([entry]) => scene.setVisible(entry?.isIntersecting ?? true));
    io.observe(container);
    return () => {
      ro.disconnect();
      io.disconnect();
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.updateConfig(cfgRef.current);
  }, [tint, accent, plant, sway, sizePercent]);

  return <div ref={containerRef} className="hero-tree__canvas" />;
}
