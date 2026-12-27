import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import { v2, type Vec2 } from '../geometry/vec';
import { GroundGrid, clipConvex, subtractConvex } from './drape';
import { polyArea, ribbon, smoothPath } from './poly';
import { buildSiteModel } from './section';
import { dugOutline, elementGroup, surfaceLayers, terrainGroup } from './three';
import { makeElement } from './library';
import { emptySite } from './migrate';
import type { SiteData, SiteGeom } from './types';

/** Plan area of the upward faces of a geometry. */
function planArea(g: BufferGeometry | null): number {
  if (!g) return 0;
  const p = g.getAttribute('position');
  let a = 0;
  for (let i = 0; i + 2 < p.count; i += 3) a += Math.max(0, ((p.getX(i + 1) - p.getX(i)) * (p.getY(i + 2) - p.getY(i)) - (p.getY(i + 1) - p.getY(i)) * (p.getX(i + 2) - p.getX(i))) / 2);
  return a;
}
/** Highest top face over a point, by the triangles of a geometry (−Infinity when there is none). */
function topAt(g: BufferGeometry, q: Vec2): number {
  const p = g.getAttribute('position');
  let best = -Infinity;
  for (let i = 0; i + 2 < p.count; i += 3) {
    const ax = p.getX(i), ay = p.getY(i), bx = p.getX(i + 1), by = p.getY(i + 1), cx = p.getX(i + 2), cy = p.getY(i + 2);
    const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(d) < 1e-6) continue;
    const u = ((by - cy) * (q.x - cx) + (cx - bx) * (q.y - cy)) / d, v = ((cy - ay) * (q.x - cx) + (ax - cx) * (q.y - cy)) / d, w = 1 - u - v;
    if (u < -1e-9 || v < -1e-9 || w < -1e-9) continue;
    best = Math.max(best, u * p.getZ(i) + v * p.getZ(i + 1) + w * p.getZ(i + 2));
  }
  return best;
}
let n = 0;
const newElement = (kind: string, geom: SiteGeom) => makeElement(kind, geom, `e${++n}`);
const square = (x: number, y: number, s: number): Vec2[] => [v2(x, y), v2(x + s, y), v2(x + s, y + s), v2(x, y + s)];

describe('6.1 ground surfaces', () => {
  it('clips and subtracts convex pieces exactly', () => {
    const a = square(0, 0, 100), b = square(50, 50, 100);
    expect(polyArea(clipConvex(a, b))).toBeCloseTo(2500, 6);
    expect(subtractConvex(a, b).reduce((s, p) => s + polyArea(p), 0)).toBeCloseTo(7500, 6);
    expect(subtractConvex(a, square(200, 0, 50))).toEqual([a]);
    expect(subtractConvex(a, square(-10, -10, 200))).toEqual([]);
  });

  it('cuts a path out of a lawn and never lets the lawn rise above it on bent ground', () => {
    const d: SiteData = emptySite();
    const lot = newElement('lot', { type: 'area', pts: square(0, 0, 30000), curved: false });
    const lawn = newElement('lawn', { type: 'area', pts: square(2000, 2000, 26000), curved: false });
    // The path comes before the lawn in the list; the drawing order still puts it on top.
    const path = newElement('path', { type: 'line', pts: [v2(3000, 4000), v2(12000, 15000), v2(26000, 20000)], curved: true });
    d.elements = [lot, path, lawn];
    d.terrain.mounds = [{ id: 'm', c: v2(14000, 15000), r: 9000, h: 2200 }];
    const m = buildSiteModel(d);
    const { group, step } = terrainGroup(d, m);
    const layers = surfaceLayers(m);
    const geoOf = (id: string) => { const it = m.items.find((x) => x.e.id === id)!; return (elementGroup(id, it.s, m.terrain, step, undefined, layers.get(it.s)).children[0] as unknown as { geometry: BufferGeometry }).geometry; };
    const gl = geoOf(lawn.id), gp = geoOf(path.id), gt = (group.children[0] as unknown as { geometry: BufferGeometry }).geometry;
    const outline = m.items.find((x) => x.e.id === path.id)!.s.surfaces[0].poly;
    expect(planArea(gp)).toBeCloseTo(polyArea(outline), -3);
    expect(planArea(gl) + planArea(gp)).toBeCloseTo(26000 * 26000, -4);
    // On the middle line of the path only the path is there, a little above the ground.
    const mid = smoothPath([v2(3000, 4000), v2(12000, 15000), v2(26000, 20000)], false, 25);
    for (const q of mid.slice(1, -1)) {
      expect(topAt(gl, q)).toBe(-Infinity);
      expect(topAt(gp, q) - topAt(gt, q)).toBeCloseTo(25, 1);
    }
    // Beside the path the lawn is there, and lower than the path would be.
    const side = ribbon(mid, 3000);
    for (const q of [side[5], side[12]]) expect(topAt(gl, q) - topAt(gt, q)).toBeCloseTo(14, 1);
  });

  it('opens a lawn over a pond, and cuts again when the path moves', () => {
    const d: SiteData = emptySite();
    const lawn = newElement('lawn', { type: 'area', pts: square(0, 0, 20000), curved: false });
    const pond = newElement('pond', { type: 'area', pts: square(12000, 12000, 5000), curved: false });
    const path = newElement('path', { type: 'line', pts: [v2(1000, 5000), v2(19000, 5000)], curved: false });
    d.elements = [lawn, pond, path];
    const group = (dd: SiteData) => { const m = buildSiteModel(dd); const it = m.items.find((x) => x.e.id === lawn.id)!; return elementGroup(lawn.id, it.s, m.terrain, 500, undefined, surfaceLayers(m).get(it.s)).children[0] as unknown as { geometry: BufferGeometry }; };
    const hole = polyArea(dugOutline(pond)!);
    expect(planArea(group(d).geometry)).toBeCloseTo(4e8 - hole - 18000 * 2000, -2);
    expect(topAt(group(d).geometry, v2(10000, 5000))).toBe(-Infinity);
    const moved: SiteData = { ...d, elements: [lawn, pond, { ...path, geom: { type: 'line', pts: [v2(1000, 9000), v2(19000, 9000)], curved: false } }] };
    expect(topAt(group(moved).geometry, v2(10000, 5000))).toBeGreaterThan(-1000);
    expect(topAt(group(moved).geometry, v2(10000, 9000))).toBe(-Infinity);
  });

  it('follows level areas and hills with one shared grid', () => {
    const d: SiteData = emptySite();
    d.terrain.points = [{ id: 'a', p: v2(0, 0), z: 0, source: 'manual', note: '' }, { id: 'b', p: v2(20000, 0), z: 1000, source: 'manual', note: '' }, { id: 'c', p: v2(0, 20000), z: 500, source: 'manual', note: '' }];
    d.elements = [newElement('lot', { type: 'area', pts: square(0, 0, 20000), curved: false })];
    const t = buildSiteModel(d).terrain;
    const g = new GroundGrid(t, 400);
    for (const p of [v2(3300, 4100), v2(10010, 8000), v2(15000, 1000)]) expect(Math.abs(g.z(p) - t.z(p))).toBeLessThan(15);
    const geo = g.surface(square(1000, 1000, 5000), 25)!;
    expect(planArea(geo)).toBeCloseTo(25e6, -2);
    expect(topAt(geo, v2(3300, 4100))).toBeCloseTo(g.z(v2(3300, 4100)) + 25, 1);
  });
});
