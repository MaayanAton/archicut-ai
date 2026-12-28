import { describe, expect, it } from 'vitest';
import { v2, type Vec2 } from '../geometry/vec';
import { pointInPoly } from '../site/poly';
import { linAt } from '../site/prims';
import { emptyBuilding, migrateBuilding } from './migrate';
import { buildModel, type BPrim } from './model';
import { newRoof, newWall } from './factories';
import { quantities } from './quantities';
import { computeBSection } from './section';
import type { BuildingData, Roof } from './types';

const W = 10000, D = 6000;
/** A house of one storey with a wall across the slope, one along the ridge, and a roof. */
function house(roof: Partial<Roof>, more?: (d: BuildingData) => void): BuildingData {
  const d = emptyBuilding('L0');
  Object.assign(d.levels[0], { ceilingHeight: 2800, slabThickness: 200 });
  const wall = (id: string, a: Vec2, b: Vec2) => newWall(id, 'L0', a, b, { thickness: 200 });
  d.walls = [
    wall('s', v2(100, 100), v2(W - 100, 100)), wall('e', v2(W - 100, 100), v2(W - 100, D - 100)), wall('n', v2(W - 100, D - 100), v2(100, D - 100)), wall('w', v2(100, D - 100), v2(100, 100)),
    wall('across', v2(4000, 100), v2(4000, D - 100)), wall('along', v2(4000, 2000), v2(W - 100, 2000)),
  ];
  d.roofs = [{ ...newRoof('r', 'L0', [v2(0, 0), v2(W, 0), v2(W, D), v2(0, D)], d.levels[0]), shape: 'gable', slope: 30, thickness: 200, overhang: 500, ...roof }];
  more?.(d);
  return d;
}
/** The highest point of some pieces at a place. */
const topAt = (prims: BPrim[], p: Vec2) => Math.max(-1, ...prims.map((x) => (x.t === 'prism' && pointInPoly(p, x.poly) ? linAt(x.z1, p) : -1)));
const under = (d: BuildingData, p: Vec2) => { const m = buildModel(d), z = m.levels[0].roofs[0].g.prims.filter((x) => x.part === 'roof' && pointInPoly(p, x.poly)).map((x) => linAt(x.z0, p)); return Math.min(...z); };
const solid = (d: BuildingData, id: string) => buildModel(d).solids.find((s) => s.id === id)!;

describe('walls under a sloped roof', () => {
  it('go up to the roof, between the rooms and at the ends', () => {
    const d = house({});
    for (const [id, pts] of [['across', [v2(3950, 700), v2(4060, 2990), v2(4000, 5000)]], ['along', [v2(5000, 1950), v2(8000, 2060)]], ['e', [v2(W - 60, 1500), v2(W - 150, 4100)]], ['s', [v2(3000, 40), v2(3000, 170)]]] as [string, Vec2[]][]) {
      for (const p of pts) expect(Math.abs(topAt(solid(d, id).prims, p) - under(d, p))).toBeLessThan(1);
    }
    // The ends are the walls themselves now: the plain triangles are gone.
    expect(solid(d, 'r').prims.filter((p) => p.role === 'wall')).toEqual([]);
    // Every added piece keeps the two faces of its wall.
    for (const p of solid(d, 'across').prims) expect(p.t === 'prism' && p.side).toEqual((solid(d, 'across').prims[0] as { side: unknown }).side);
  });

  it('are measured with the part under the roof', () => {
    const d = house({}), low = house({ walls: undefined }), area = (x: BuildingData) => quantities(x, buildModel(x)).walls.reduce((s, r) => s + r.faceArea, 0);
    const m = buildModel(d), end = m.levels[0].walls.find((w) => w.w.id === 'e')!;
    // A triangle of 6 m, 30°.
    expect((end.over ?? 0) / 1e6).toBeCloseTo((6 * 3 * Math.tan(Math.PI / 6)) / 2, 1);
    expect(area(d)).toBeGreaterThan(area(low) + 2 * 5e6);
  });

  it('show no gap in a section', () => {
    const d = house({}), sec = { id: 'x', label: 'A', a: v2(6000, -1000), b: v2(6000, D + 1000), side: 1 as const, mode: 'section' as const, depth: 6000, showFurniture: true };
    const r = computeBSection(d, buildModel(d), sec as unknown as Parameters<typeof computeBSection>[2])!, wall = r.cut.find((c) => c.id === 'along')!;
    const z = wall.poly.map((p) => p.z);
    expect(Math.min(...z)).toBeCloseTo(0, 0);
    // The wall at 2 m from the edge is cut up to the roof, along its slope.
    expect(Math.max(...z)).toBeCloseTo(2800 + 2100 * Math.tan(Math.PI / 6), 0);
    expect(r.cut.filter((c) => c.id === 'along').length).toBe(1);
  });

  it('keep their height in older projects; only the 3D view closes the gap along the eaves', () => {
    const old = house({ walls: undefined }), none = house({}, (d) => { d.roofs = []; });
    for (const id of ['s', 'e', 'n', 'w', 'across', 'along']) expect(solid(old, id).prims).toEqual(solid(none, id).prims);
    expect(solid(old, 'r').prims.filter((p) => p.role === 'wall').length).toBe(4);
    expect(topAt(solid(old, 's').view!, v2(3000, 170))).toBeCloseTo(under(old, v2(3000, 170)), 0);
    expect(solid(old, 'across').view).toBeUndefined();
    expect(solid(old, 'along').view).toBeUndefined();
  });

  it('keep a height of their own', () => {
    const d = house({}, (x) => { x.walls.find((w) => w.id === 'across')!.height = 2100; });
    expect(topAt(solid(d, 'across').prims, v2(4000, 3000))).toBe(2100);
  });

  it('reach round roofs too', () => {
    for (const form of ['vault', 'dome', 'hip', 'pyramid', 'multi', 'butterfly', 'free'] as const) {
      const d = house({ form, ...(form === 'free' ? { corners: [0, 800, 1500, 300] } : {}) });
      for (const p of [v2(4000, 1200), v2(4000, 2900), v2(4000, 4700)]) { const u = under(d, p); if (Number.isFinite(u) && u > 2801) expect(Math.abs(topAt(solid(d, 'across').prims, p) - u), form).toBeLessThan(1); }
    }
  });

  it('do not go into a storey above', () => {
    const d = house({ pts: [v2(0, 0), v2(4000, 0), v2(4000, D), v2(0, D)] }, (x) => {
      x.levels.push({ ...structuredClone(x.levels[0]), id: 'L1', elevation: 3000, name: 'עליונה' });
      for (const w of x.walls.filter((q) => q.id !== 'w').slice()) if (w.id === 'e' || w.id === 'across') x.walls.push({ ...structuredClone(w), id: `${w.id}1`, levelId: 'L1' });
      for (const [i, y] of [100, D - 100].entries()) x.walls.push(newWall(`u${i}`, 'L1', v2(4000, y), v2(W - 100, y), { thickness: 200 }));
    });
    // The wall between the low part and the high part stands under the wall of the upper storey.
    expect(topAt(solid(d, 'across').prims, v2(4050, 3000))).toBeLessThanOrEqual(2800);
    expect(topAt(solid(d, 'w').prims, v2(100, 1000))).toBeGreaterThan(2900);
  });

  it('leave a ceiling and the floor above it side by side, not one inside the other', () => {
    const d = house({}, (x) => {
      x.roofs = [];
      x.levels.push({ ...structuredClone(x.levels[0]), id: 'L1', elevation: 3000, slabThickness: 150, name: 'עליונה' });
      // The upper storey covers the left half only.
      for (const [i, [a, b]] of ([[v2(100, 100), v2(4900, 100)], [v2(4900, 100), v2(4900, D - 100)], [v2(4900, D - 100), v2(100, D - 100)], [v2(100, D - 100), v2(100, 100)]] as [Vec2, Vec2][]).entries()) x.walls.push(newWall(`u${i}`, 'L1', a, b, { thickness: 200 }));
    });
    const c = buildModel(d).solids.find((s) => s.type === 'ceiling')!;
    expect(topAt(c.prims, v2(2000, 3000))).toBe(3000);
    expect(topAt(c.view!, v2(2000, 3000))).toBe(2850);
    expect(topAt(c.view!, v2(7000, 3000))).toBe(3000);
  });

  it('are read from a file only as yes or no', () => {
    const d = house({}), bad = structuredClone(d) as unknown as { roofs: Record<string, unknown>[] };
    bad.roofs[0].walls = 'yes';
    expect(migrateBuilding(bad, () => 'n').data.roofs[0].walls).toBeUndefined();
    expect(migrateBuilding(structuredClone(d), () => 'n').data.roofs[0].walls).toBe(true);
  });
});
