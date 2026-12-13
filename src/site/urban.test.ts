// 6.0 urban concept tools: streets (footprint with sidewalks, raised sidewalks, lane lines), building masses (exact
// height), the land-use table, parking spaces, street trees and the neighbourhood generator.
import { describe, expect, it } from 'vitest';
import { v2 } from '../geometry/vec';
import { emptySite, migrateSite } from './migrate';
import { makeElement, isKnownKind } from './library';
import { buildSiteModel, computeSection } from './section';
import { buildTerrain } from './terrain';
import { elementSolids, linAt, primTop } from './prims';
import { elementOutline, pointSize } from './outline';
import { pointInPoly, polyArea, rectAround } from './poly';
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

  it('a street: footprint = carriageway + two sidewalks, sidewalks raised by the curb, dashed lane line', () => {
    const road = makeElement('road', { type: 'line', pts: [v2(0, 0), v2(60000, 0)], curved: false }, id());
    const ol = elementOutline(road);
    expect(polyArea(ol)).toBeCloseTo(60000 * (7000 + 2 * 2500), -3);
    const s = elementSolids(road, T);
    expect(s.surfaces.length).toBe(1);
    expect(polyArea(s.surfaces[0].poly)).toBeCloseTo(60000 * 7000, -3);
    const walks = s.prims.filter((p) => p.t === 'prism' && p.material === 'paving' && p.color !== '#f4f4f0');
    expect(walks.length).toBe(2);
    for (const w of walks) if (w.t === 'prism') expect(linAt(w.z1, v2(100, 0)) - T.z(v2(100, 0))).toBeCloseTo(150, 5);
    const dashes = s.prims.filter((p) => p.color === '#f4f4f0');
    expect(dashes.length).toBe(Math.ceil(60000 / 9000));
    // In a section across the street the sidewalks show as raised solids.
    const d = site([road]);
    const sec = computeSection(buildSiteModel(d), { id: 's', label: 'A', mode: 'section', a: v2(30000, -10000), b: v2(30000, 10000), side: 1, depth: 500, showDims: true, showLevels: true });
    expect(sec).toBeTruthy();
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

  it('a neighbourhood: streets do not overlap, plots and buildings inside the area, buildings inside their plots', () => {
    const lot = area('lot', rect(0, 0, 220000, 130000));
    const els = neighbourhood(lot, DEFAULT_NEIGHBOURHOOD, id);
    const roads = els.filter((e) => e.kind === 'road'), plots = els.filter((e) => e.kind === 'zone-res' || e.kind === 'zone-open'), masses = els.filter((e) => e.kind === 'massing');
    expect(roads.length).toBeGreaterThan(4);
    expect(plots.length).toBeGreaterThan(3);
    expect(masses.length).toBeGreaterThan(3);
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
