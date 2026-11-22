import { describe, expect, it } from 'vitest';
import {
  CROWN,
  ENTRANCE_SECONDS,
  SPROUT,
  TREE_DEFAULTS,
  TRUNK_HEIGHT,
  canopyLeaves,
  entranceAt,
  groundDisc,
  leafReachX,
  sceneBounds,
  settingsFor,
  trunkPoint,
} from './treeLayout';

describe('Parasol tree layout', () => {
  it('spans a canopy about two and a half times the trunk height', () => {
    const { width } = sceneBounds(TREE_DEFAULTS);
    expect(width / TRUNK_HEIGHT).toBeGreaterThan(2.2);
    expect(width / TRUNK_HEIGHT).toBeLessThan(2.9);
  });

  it('keeps the young plant under the canopy and on the ground disc', () => {
    const leaves = canopyLeaves(TREE_DEFAULTS);
    const reachTowardSprout = Math.max(...leaves.filter((l) => Math.cos(l.around) > 0.9).map(leafReachX));
    expect(SPROUT.x).toBeLessThan(reachTowardSprout - 0.2);
    expect(SPROUT.x).toBeGreaterThan(trunkPoint(0).x);
    const disc = groundDisc(TREE_DEFAULTS);
    expect(Math.hypot(SPROUT.x - disc.x, SPROUT.z)).toBeLessThan(disc.radius);
  });

  it('offsets each canopy row by half a step', () => {
    const S = settingsFor(TREE_DEFAULTS);
    const leaves = canopyLeaves(TREE_DEFAULTS);
    expect(leaves).toHaveLength(S.leaves * S.rows);
    const first = leaves.find((l) => l.row === 0)!;
    const second = leaves.find((l) => l.row === 1)!;
    expect(second.around - first.around).toBeCloseTo(Math.PI / S.leaves);
  });

  it('opens outer rows wider, lower and longer than the top row', () => {
    const leaves = canopyLeaves(TREE_DEFAULTS);
    const top = leaves.find((l) => l.row === 0)!;
    const outer = leaves.find((l) => l.row === TREE_DEFAULTS.rows - 1)!;
    expect(outer.droop).toBeGreaterThan(top.droop);
    expect(outer.drop).toBeLessThan(top.drop);
    expect(outer.length).toBeGreaterThan(top.length);
  });

  it('grows the trunk from the ground to the crown', () => {
    expect(trunkPoint(0).y).toBe(0);
    expect(trunkPoint(1)).toEqual({ x: CROWN.x, y: CROWN.y });
  });

  it('runs the entrance in order: ground, trunk, canopy row by row, young plant last', () => {
    const at = (s: number) => entranceAt(s, 3);
    expect(at(0).ground).toBe(0);
    expect(at(0.5).ground).toBe(1);
    expect(at(0.5).trunk).toBeGreaterThan(0);
    expect(at(0.5).rows[0]).toBe(0);
    expect(at(1.2).rows[0]).toBeGreaterThan(at(1.2).rows[1]!);
    expect(at(1.2).rows[1]).toBeGreaterThan(at(1.2).rows[2]!);
    expect(at(1.7).sprout).toBe(0);
    const end = at(ENTRANCE_SECONDS);
    expect(end.done).toBe(true);
    expect([end.ground, end.trunk, end.crown, ...end.rows, end.underside, end.sprout].every((v) => v === 1)).toBe(true);
  });

  it('skips the entrance when the visitor prefers reduced motion', () => {
    const e = entranceAt(0, 3, true);
    expect(e.done).toBe(true);
    expect(e.rows).toEqual([1, 1, 1]);
    expect(e.sprout).toBe(1);
  });

  it('clamps props it cannot draw', () => {
    expect(settingsFor({ canopyLeaves: 99, rows: 0, sway: -5 })).toMatchObject({ leaves: 18, rows: 1, sway: 0 });
    expect(settingsFor({ canopyLeaves: Number.NaN, rows: 3, sway: 4 }).leaves).toBe(TREE_DEFAULTS.canopyLeaves);
  });
});
