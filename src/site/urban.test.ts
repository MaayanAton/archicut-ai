// 6.0 urban concept tools: streets (footprint with sidewalks, raised sidewalks, lane lines), building masses (exact
// height), the land-use table, parking spaces, street trees and the neighbourhood generator.
import { dressed } from '../town/dress';
import { describe, expect, it } from 'vitest';
import { v2 } from '../geometry/vec';
import { emptySite, migrateSite } from './migrate';
import { makeElement, isKnownKind } from './library';
import { buildSiteModel, computeSection } from './section';
import { buildTerrain } from './terrain';
import { elementSolids, primTop } from './prims';
import { elementOutline, pointSize } from './outline';
import { pointInPoly, polyArea, rectAround } from './poly';
import * as THREE from 'three';
import { sidewalkAt, streetsOf } from './streets';
import { elementGroup, surfaceLayers } from './three';
import { DEFAULT_NEIGHBOURHOOD, fillParking, furnishStreet, neighbourhood, zoningTable } from './urban';
import { URBAN_LIBRARY, ZONING_USES } from './urbanLib';
import type { SiteData, SiteElement } from './types';

let n = 0;
const id = () => `u${++n}`;
const rect = (x0: number, y0: number, x1: number, y1: number) => [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)];
const area = (kind: string, pts: ReturnType<typeof rect>, params?: Record<string, number>) => makeElement(kind, { type: 'area', pts, curved: false }, id(), params ? { params: { ...makeElement(kind, { type: 'area', pts, curved: false }, 'x').params, ...params } } : {});
const site = (els: SiteElement[]): SiteData => ({ ...emptySite(), elements: els });
const T = buildTerrain(emptySite());

describe('6.0 urban library', () => {
  it('every urban item is known and builds finite solids', () => {
    for (const L of URBAN_LIBRARY) {
      expect(isKnownKind(L.kind)).toBe(true);
      const g = L.geom === 'point' ? { type: 'point' as const, p: v2(0, 0), rot: 0 } : L.geom === 'line' ? { type: 'line' as const, pts: [v2(0, 0), v2(30000, 0)], curved: false } : { type: 'area' as const, pts: rect(0, 0, 20000, 12000), curved: false };
      const s = elementSolids(makeElement(L.kind, g, id()), T);
      for (const p of s.prims) expect(Number.isFinite(primTop(p))).toBe(true);
    }
    expect(ZONING_USES.length).toBe(6);
  });

  it('a street: footprint = carriageway + two sidewalks, the carriageway below them by the kerb, dashed lane line', () => {
    const road = makeElement('road', { type: 'line', pts: [v2(0, 0), v2(60000, 0)], curved: false }, id());
    const ol = elementOutline(road);
    expect(polyArea(ol)).toBeCloseTo(60000 * (7000 + 2 * 2500), -3);
    const d = site([road]), m = buildSiteModel(d), s = m.items[0].s;
    const asphalt = s.surfaces.filter((x) => x.kind === 'road'), walks = s.surfaces.filter((x) => x.kind === 'sidewalk');
    expect(asphalt.length).toBe(1);
    expect(polyArea(asphalt[0].poly)).toBeCloseTo(60000 * 7000, -3);
    expect(asphalt[0].drop).toBe(150);
    expect(walks.length).toBe(2);
    expect(walks.reduce((n, w) => n + polyArea(w.poly), 0)).toBeCloseTo(2 * 60000 * (2500 - 150), -3); // behind the kerb stones
    // Dashes of 3 m every 9 m.
    expect(s.marks!.length).toBe(7);
    // Whatever stands on the carriageway stands 15 cm lower than on the sidewalk.
    expect(m.terrain.z(v2(30000, 1000)) - m.terrain.z(v2(30000, 5000))).toBeCloseTo(-150, 6);
    // A section across the street: the ground steps down between two kerb stones.
    const sec = computeSection(m, { id: 's', label: 'A', mode: 'section', a: v2(30000, -10000), b: v2(30000, 10000), side: 1, depth: 500, showDims: true, showLevels: true })!;
    const at = (x: number) => sec.ground.filter((g) => Math.abs(g.s - x) < 60).map((g) => g.z);
    expect(Math.max(...at(3000))).toBeCloseTo(0, 6);
    expect(Math.max(...at(10000))).toBeCloseTo(-150, 6);
    expect(sec.levels.some((l) => l.ground && Math.abs(l.z + 150) < 1e-6)).toBe(true);
    expect(sec.cut.filter((c) => c.color === '#bab6ac').length).toBe(2);
    expect(sec.surfaces.find((x) => x.kind === 'road')!.top.every((q) => Math.abs(q.z + 150) < 1e-6)).toBe(true);
  });

  it('a building mass is exactly floors × floor height tall', () => {
    const m = area('massing', rect(0, 0, 20000, 12000), { floors: 6, floorH: 3000 });
    const s = elementSolids(m, T);
    const top = Math.max(...s.prims.map((p) => primTop(p)));
    expect(top - T.z(v2(10000, 6000))).toBeCloseTo(18000, 5);
  });
});

describe('6.0 land-use table', () => {
  it('sums areas by use, built area and dwellings of the masses inside each zone', () => {
    const lot = area('lot', rect(0, 0, 100000, 50000));
    const res = area('zone-res', rect(0, 0, 60000, 50000));
    const open = area('zone-open', rect(60000, 0, 100000, 50000));
    const b1 = area('massing', rect(5000, 5000, 25000, 17000), { floors: 5, unitSize: 100 });
    const b2 = area('massing', rect(5000, 30000, 25000, 42000), { floors: 4, unitSize: 0 });
    const t = zoningTable(site([lot, res, open, b1, b2]));
    const r = t.rows.find((x) => x.kind === 'zone-res')!;
    expect(r.area).toBeCloseTo(3e9, -3);
    expect(r.share).toBeCloseTo(0.6, 6);
    expect(r.gfa).toBeCloseTo(240e6 * 5 + 240e6 * 4, -3);
    expect(r.units).toBe(Math.floor((240 * 5) / 100));
    expect(r.far).toBeCloseTo((240e6 * 9) / 3e9, 6);
    expect(t.rows.find((x) => x.kind === 'zone-open')!.gfa).toBe(0);
  });
});

describe('6.0 generators', () => {
  it('parking: whole spaces inside the area, no two overlapping', () => {
    const p = area('parking', rect(0, 0, 40000, 22000));
    const els = fillParking(p, { stallW: 2500, stallD: 5000, aisle: 6000, margin: 500 }, id);
    expect(els.length).toBeGreaterThan(20);
    const poly = elementOutline(p);
    const boxes = els.map((e) => rectAround(e.geom.type === 'point' ? e.geom.p : v2(0, 0), 2500, 5000, e.geom.type === 'point' ? e.geom.rot : 0));
    for (const b of boxes) for (const c of b) expect(pointInPoly(c, poly)).toBe(true);
    const cs = els.map((e) => (e.geom.type === 'point' ? e.geom.p : v2(0, 0)));
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
      const dx = Math.abs(cs[i].x - cs[j].x), dy = Math.abs(cs[i].y - cs[j].y);
      expect(dx >= 2500 - 1 || dy >= 5000 - 1).toBe(true);
    }
  });

  it('street trees and lamps stand on the sidewalks', () => {
    const road = makeElement('road', { type: 'line', pts: [v2(0, 0), v2(80000, 0)], curved: false }, id());
    const els = furnishStreet(site([road]), road, { tree: 'tree-round', treeSpacing: 8000, lampSpacing: 25000, sides: 'both' }, id);
    const trees = els.filter((e) => e.kind === 'tree-round'), lamps = els.filter((e) => e.kind === 'lamp');
    expect(trees.length).toBeGreaterThan(12);
    expect(lamps.length).toBeGreaterThan(4);
    for (const e of els) if (e.geom.type === 'point') { const y = Math.abs(e.geom.p.y); expect(y).toBeGreaterThan(3500); expect(y).toBeLessThan(6000); }
  });

  it('6.1: trees and lamps keep off rounded corners, crossings, lowered kerbs and lanes', () => {
    const line = (kind: string, pts: [number, number][]) => makeElement(kind, { type: 'line', pts: pts.map(([x, y]) => v2(x * 1000, y * 1000)), curved: false }, id()), pt = (kind: string, x: number, y: number) => makeElement(kind, { type: 'point', p: v2(x * 1000, y * 1000), rot: 0 }, id());
    const a = line('road', [[-60, 0], [60, 0]]), els = [a, line('road', [[0, 5], [0, 60]]), line('street-shared', [[30, 3], [30, 30]]), pt('crosswalk', -30, 0), pt('curb-ramp', 45, 5)], net = streetsOf(els)!;
    const out = els.filter((e) => e.kind === 'road').flatMap((r) => furnishStreet(site(els), r, { tree: 'tree-round', treeSpacing: 3000, lampSpacing: 5000, sides: 'both' }, id));
    expect(out.length).toBeGreaterThan(60);
    const ramps = [...[...net.streets.values()].flatMap((s) => s.ramps), ...[...net.lanes.values()].flatMap((l) => l.ramps)].map((r) => r.outline), paved = [...net.lanes.values()].flatMap((l) => l.paving), roads = [...net.streets.values()].flatMap((s) => s.carriage);
    expect(ramps.length).toBeGreaterThan(3);
    for (const e of out) if (e.geom.type === 'point') {
      const p = e.geom.p;
      expect(sidewalkAt(net, p), JSON.stringify(p)).not.toBeNull();
      for (const q of [...ramps, ...paved, ...roads]) expect(pointInPoly(p, q), JSON.stringify(p)).toBe(false);
    }
  });

  it('6.1: a street tree stands in a pit of soil that is cut out of the paving; a tree in a garden does not', () => {
    const road = makeElement('road', { type: 'line', pts: [v2(-40000, 0), v2(40000, 0)], curved: false }, 'r'), at = (n: string, x: number, y: number) => makeElement('tree-round', { type: 'point', p: v2(x, y), rot: 0 }, n);
    const m = buildSiteModel(site([road, at('a', 0, 4750), at('b', 9000, -4750), at('c', 0, 12000)])), of = (n: string) => m.items.find((i) => i.e.id === n)!, layers = surfaceLayers(m);
    for (const n of ['a', 'b']) {
      const pit = of(n).s.surfaces;
      expect(pit.map((q) => q.kind)).toEqual(['pit']); expect(Math.sqrt(polyArea(pit[0].poly))).toBeCloseTo(1200, 0);
      // Both sidewalks belong to one street: each pit is cut out, whichever sidewalk it is in.
      expect(layers.get(of('r').s)!.cut).toContain(pit[0].poly);
      expect(of(n).s.prims.filter((q) => q.material === 'concrete')).toHaveLength(4);
    }
    expect(of('c').s.surfaces).toHaveLength(0);
    const g = elementGroup('r', of('r').s, m.terrain, 1000, { kind: 'road', wind: false }, layers.get(of('r').s));
    let paved = 0;
    for (const o of g.children as THREE.Mesh[]) if (o.userData.surface) {
      const q = o.geometry.getAttribute('position');
      for (let i = 0; i < q.count; i += 3) { const [A, B, C] = [0, 1, 2].map((k) => v2(q.getX(i + k), q.getY(i + k))), t = polyArea([A, B, C]), c = v2((A.x + B.x + C.x) / 3, (A.y + B.y + C.y) / 3); if (t > 1 && Math.abs(c.y) > 3500) { paved += t; expect(Math.max(Math.abs(c.x), Math.abs(c.y - 4750)) < 590 || Math.max(Math.abs(c.x - 9000), Math.abs(c.y + 4750)) < 590, JSON.stringify(c)).toBe(false); } }
    }
    expect(paved).toBeCloseTo(2 * 80000 * 2350 - 2 * 1200 * 1200, -5);
  });

  it('a neighbourhood: streets do not overlap, plots and buildings inside the area, buildings inside their plots', () => {
    const lot = area('lot', rect(0, 0, 220000, 130000));
    const els = neighbourhood(lot, DEFAULT_NEIGHBOURHOOD, id);
    const roads = els.filter((e) => e.kind === 'road'), plots = els.filter((e) => e.kind === 'zone-res' || e.kind === 'zone-open'), masses = els.filter((e) => e.kind === 'massing');
    expect(roads.length).toBeGreaterThan(4);
    expect(plots.length).toBeGreaterThan(3);
    expect(masses.length).toBeGreaterThan(3);
    // Each of them is shown as a detailed building with a path to its door.
    for (const m of masses) expect(dressed(m), JSON.stringify(m.params)).not.toBeNull();
    expect(els.filter((e) => e.kind === 'path').length).toBeGreaterThanOrEqual(masses.length);
    const lotPoly = elementOutline(lot);
    for (const p of plots) for (const c of elementOutline(p)) expect(pointInPoly(c, lotPoly)).toBe(true);
    for (const m of masses) {
      const mp = elementOutline(m);
      const plot = plots.find((p) => mp.every((c) => pointInPoly(c, elementOutline(p))));
      expect(plot).toBeTruthy();
    }
    // Street land use: no two strips overlap (their total equals the area of their union, checked on a grid).
    const strips = els.filter((e) => e.kind === 'zone-road').map((e) => elementOutline(e));
    let over = 0;
    for (let x = 500; x < 220000; x += 2000) for (let y = 500; y < 130000; y += 2000) if (strips.filter((s) => pointInPoly(v2(x, y), s)).length > 1) over++;
    expect(over).toBe(0);
    // The project with all of it loads and builds.
    const d = site([lot, ...els]);
    const back = migrateSite(JSON.parse(JSON.stringify(d)));
    expect(back.data.elements.length).toBe(d.elements.length);
    expect(buildSiteModel(back.data).items.length).toBe(d.elements.length);
    const t = zoningTable(d);
    expect(t.massGfa).toBeGreaterThan(0);
    void pointSize;
  });
});
