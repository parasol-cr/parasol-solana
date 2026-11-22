// Small-area geometry for the evidence maps (fire perimeter, quake circle). Coordinates become metres east/north of
// the protected point with an equirectangular projection, which is accurate to well under 1 % across the few
// kilometres these charts show. Display only: the outcome itself is computed by the resolver with haversine distances.

export type LonLat = [number, number];
export type XY = [number, number];

const M_PER_DEG = 111_320;

/** Projects lon/lat to metres east (x) and north (y) of `origin`. */
export function localProjector(origin: LonLat): (p: LonLat) => XY {
  const k = Math.cos((origin[1] * Math.PI) / 180);
  return (p) => [(p[0] - origin[0]) * M_PER_DEG * k, (p[1] - origin[1]) * M_PER_DEG];
}

function perpDistance(p: XY, a: XY, b: XY): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Ramer–Douglas–Peucker: drops vertices closer than `tolerance` to the simplified line. Keeps both ends. */
export function simplify(points: readonly XY[], tolerance: number): XY[] {
  if (points.length <= 2) return [...points];
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let maxD = -1, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = perpDistance(points[i]!, points[a]!, points[b]!);
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (idx !== -1 && maxD > tolerance) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  return points.filter((_, i) => keep[i] === 1);
}

/** Bounding box of point sets, as [minX, minY, maxX, maxY]. */
export function boundsOf(sets: readonly (readonly XY[])[]): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of sets) for (const [x, y] of s) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  if (!Number.isFinite(x0)) return [-1, -1, 1, 1];
  return [x0, y0, x1, y1];
}

export type Frame = {
  /** Metres → pixels (y flipped so north is up). */
  toPx: (p: XY) => XY;
  /** Pixels per metre. */
  scale: number;
};

/** Fits a metre box into a pixel box with equal scale on both axes, centred, with `pad` pixels of margin. */
export function fitFrame(bounds: [number, number, number, number], width: number, height: number, pad: number): Frame {
  const [x0, y0, x1, y1] = bounds;
  const w = Math.max(x1 - x0, 1), h = Math.max(y1 - y0, 1);
  const scale = Math.min((width - 2 * pad) / w, (height - 2 * pad) / h);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return { scale, toPx: ([x, y]) => [width / 2 + (x - cx) * scale, height / 2 - (y - cy) * scale] };
}

/** Rings → one SVG path with closed sub-paths (even-odd fill keeps holes open). */
export function ringsPath(rings: readonly (readonly XY[])[], toPx: (p: XY) => XY): string {
  const r = (n: number) => Math.round(n * 10) / 10;
  return rings
    .filter((ring) => ring.length >= 3)
    .map((ring) => ring.map((p, i) => { const [x, y] = toPx(p); return `${i ? 'L' : 'M'}${r(x)},${r(y)}`; }).join('') + 'Z')
    .join('');
}

/** A scale-bar length (1, 2 or 5 × 10^n metres) close to a quarter of `maxMetres`. */
export function scaleBarMetres(maxMetres: number): number {
  const target = maxMetres / 4;
  if (target <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(target));
  return [5, 2, 1].map((m) => m * pow).find((s) => s <= target) ?? pow;
}

/** "250 m", "2 km", "20 km". */
export function metresLabel(m: number): string {
  return m >= 1000 ? `${m / 1000} km` : `${m} m`;
}
