import { describe, expect, it } from 'vitest';
import {
  CROWN_PIVOT,
  ENTRANCE_SECONDS,
  OUTLINES,
  SPROUT_HALF_WIDTH,
  SPROUT_PIVOT,
  STREAK_PIVOT,
  boundsOf,
  canopyDepth,
  clamp,
  entranceAt,
  groundDisc,
  foliage,
  insideOutline,
  leafOpen,
  rimLeaves,
  clumpLayout,
  distanceToOutline,
  sceneBounds,
  sproutVeins,
  smoothOutline,
} from './treeLayout';

describe('Parasol tree layout', () => {
  it('keeps the logo proportions: a canopy far wider than the tree is tall', () => {
    const b = sceneBounds();
    expect(b.minY).toBe(0);
    expect(b.width / b.height).toBeGreaterThan(1.6);
    expect(b.width / b.height).toBeLessThan(2.1);
  });

  it('puts the young plant under the sweep of the canopy, on the ground', () => {
    const canopy = boundsOf(OUTLINES.canopy);
    const sprout = boundsOf(OUTLINES.sprout);
    expect(sprout.minY).toBeCloseTo(0, 2);
    expect(sprout.maxY).toBeLessThan(canopy.minY);
    expect(sprout.minX).toBeGreaterThan(boundsOf(OUTLINES.trunk).minX);
    expect(sprout.maxX).toBeLessThan(canopy.maxX);
    const disc = groundDisc();
    expect(sprout.maxX).toBeLessThan(disc.x + disc.radius);
    expect(boundsOf(OUTLINES.trunk).minX).toBeGreaterThan(disc.x - disc.radius);
  });

  it('pivots each moving part where it meets the rest of the tree', () => {
    const trunk = boundsOf(OUTLINES.trunk);
    expect(CROWN_PIVOT.y).toBeGreaterThan(trunk.maxY - 0.05);
    expect(CROWN_PIVOT.x).toBeGreaterThan(trunk.minX);
    expect(STREAK_PIVOT.x).toBeCloseTo(boundsOf(OUTLINES.streak).minX, 1);
    // The young plant stands clear of the trunk, under the sweep, inside the ground line.
    expect(SPROUT_PIVOT.x - SPROUT_HALF_WIDTH).toBeGreaterThan(trunk.maxX + 0.05);
    expect(SPROUT_PIVOT.x + SPROUT_HALF_WIDTH).toBeLessThan(boundsOf(OUTLINES.canopy).maxX);
    const disc = groundDisc();
    expect(SPROUT_PIVOT.x + SPROUT_HALF_WIDTH).toBeLessThan(disc.x + disc.radius);
  });

  it('makes the canopy thick over the crown and thin at the hooked tip', () => {
    const c = boundsOf(OUTLINES.canopy);
    expect(canopyDepth(c.minX)).toBeGreaterThan(canopyDepth(c.maxX) * 3);
    expect(canopyDepth(c.minX + 0.1)).toBeCloseTo(canopyDepth(c.minX));
  });

  it('runs the entrance in order: ground, trunk, canopy, amber band, young plant last', () => {
    const at = (s: number) => entranceAt(s);
    expect(at(0).ground).toBe(0);
    expect(at(0.5).ground).toBe(1);
    expect(at(0.5).trunk).toBeGreaterThan(0);
    expect(at(0.5).canopy).toBe(0);
    expect(at(1.2).canopy).toBeGreaterThan(0);
    expect(at(1.2).streak).toBe(0);
    expect(at(1.7).streak).toBeGreaterThan(0);
    expect(at(1.7).sprout).toBe(0);
    const end = at(ENTRANCE_SECONDS);
    expect(end.done).toBe(true);
    expect([end.ground, end.trunk, end.canopy, end.streak, end.sprout].every((v) => v === 1)).toBe(true);
  });

  it('skips the entrance when the visitor prefers reduced motion', () => {
    const e = entranceAt(0, true);
    expect(e.done).toBe(true);
    expect(e.canopy).toBe(1);
    expect(e.sprout).toBe(1);
  });

  it('clamps props it cannot use', () => {
    expect(clamp(99, 0, 20, 4)).toBe(20);
    expect(clamp(Number.NaN, 0, 20, 4)).toBe(4);
  });
});

describe('Leafy canopy variant', () => {
  const leaves = foliage(OUTLINES.canopy, {
    spacing: 0.06,
    size: 0.12,
    depth: canopyDepth,
    from: CROWN_PIVOT,
    seed: 7,
  });

  it('fills the canopy silhouette with leaves, all inside it', () => {
    expect(leaves.length).toBeGreaterThan(200);
    expect(leaves.every((l) => insideOutline(OUTLINES.canopy, l.x, l.y))).toBe(true);
    const b = boundsOf(OUTLINES.canopy);
    expect(Math.min(...leaves.map((l) => l.x))).toBeLessThan(b.minX + 0.1);
    expect(Math.max(...leaves.map((l) => l.x))).toBeGreaterThan(b.maxX - 0.25);
  });

  it('is the same foliage on every load', () => {
    const again = foliage(OUTLINES.canopy, { spacing: 0.06, size: 0.12, depth: canopyDepth, from: CROWN_PIVOT, seed: 7 });
    expect(again).toEqual(leaves);
  });

  it('opens leaves near the trunk before those at the tip', () => {
    expect(leafOpen(0.4, 0.1)).toBeGreaterThan(leafOpen(0.4, 0.9));
    expect(leafOpen(1, 1)).toBe(1);
    expect(leafOpen(0, 0)).toBe(0);
  });
});

describe('Leaf-rimmed canopy variant', () => {
  const rim = rimLeaves(OUTLINES.canopy, { spacing: 0.07, size: 0.16, depth: canopyDepth, from: CROWN_PIVOT, seed: 3 });

  it('puts leaves only near the edge of the canopy, pointing outward', () => {
    expect(rim.length).toBeGreaterThan(60);
    // Most leaf tips land outside the solid: the leaves make the silhouette.
    const outsideTips = rim.filter((l) => !insideOutline(OUTLINES.canopy, l.x - Math.sin(l.angle) * l.size, l.y + Math.cos(l.angle) * l.size));
    expect(outsideTips.length / rim.length).toBeGreaterThan(0.7);
  });
});

describe('Illustrated clump canopy', () => {
  const { clumps, lobes } = clumpLayout(OUTLINES.canopy, { spacing: 0.22, depth: canopyDepth, from: CROWN_PIVOT, seed: 5 });

  it('fills the canopy with rounded clumps centred inside it, big at the crown and small at the tip', () => {
    expect(clumps.length).toBeGreaterThan(15);
    expect(clumps.every((c) => insideOutline(OUTLINES.canopy, c.x, c.y))).toBe(true);
    const c = boundsOf(OUTLINES.canopy);
    const nearTip = clumps.filter((k) => k.x > c.maxX - 0.3);
    const nearCrown = clumps.filter((k) => k.x < c.minX + 0.9);
    expect(Math.max(...nearCrown.map((k) => k.r))).toBeGreaterThan(Math.max(...nearTip.map((k) => k.r)));
  });

  it('gives every clump several lobes', () => {
    for (let i = 0; i < clumps.length; i++) expect(lobes.filter((l) => l.clump === i).length).toBeGreaterThanOrEqual(6);
  });

  it('measures distance to the outline', () => {
    const [x0, y0] = OUTLINES.canopy[0]!;
    expect(distanceToOutline(OUTLINES.canopy, x0, y0)).toBe(0);
    expect(distanceToOutline(OUTLINES.canopy, x0, y0 + 0.5)).toBeGreaterThan(0.3);
  });
});

describe('sproutVeins', () => {
  it('draws a midrib and side veins on both leaves, all inside the plant and clear of its edge', async () => {
    const { FIGURE_SPROUT } = await import('./logoFigure');
    const veins = sproutVeins(smoothOutline(FIGURE_SPROUT));
    expect(veins.filter((v) => v.radius > 0.002)).toHaveLength(2);
    expect(veins.length).toBeGreaterThanOrEqual(10);
    for (const v of veins) {
      for (const [x, y] of v.points) {
        expect(insideOutline(FIGURE_SPROUT, x, y)).toBe(true);
        expect(distanceToOutline(FIGURE_SPROUT, x, y)).toBeGreaterThan(v.radius);
      }
    }
  });
});

describe('smoothOutline', () => {
  it('rounds the traced plant into many more points that stay on its silhouette', async () => {
    const { FIGURE_SPROUT } = await import('./logoFigure');
    const smooth = smoothOutline(FIGURE_SPROUT);
    expect(smooth.length).toBe(FIGURE_SPROUT.length * 8);
    for (const [x, y] of smooth) expect(distanceToOutline(FIGURE_SPROUT, x, y)).toBeLessThan(0.02);
  });
});
