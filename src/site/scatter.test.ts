// 6.0 scatter plants: even spacing, inside the area, away from the edge and from paths and items, repeatable,
// real editable plant elements, and plants on a terrace or a raised bed stand on it.
import { describe, expect, it } from 'vitest';
import { v2 } from '../geometry/vec';
import { emptySite, migrateSite } from './migrate';
import { makeElement } from './library';
import { pointInPoly } from './poly';
import { buildSiteModel } from './section';
import { canScatterIn, scatterElements, scatterPoints, SCATTER_MIXES } from './scatter';
import type { SiteData, SiteElement } from './types';

let n = 0;
const id = () => `s${++n}`;
const rect = (x0: number, y0: number, x1: number, y1: number) => [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)];
const area = (kind: string, pts = rect(0, 0, 20000, 12000)) => makeElement(kind, { type: 'area', pts, curved: false }, id());
const site = (els: SiteElement[]): SiteData => ({ ...emptySite(), elements: els });
const pt = (e: SiteElement) => (e.geom.type === 'point' ? e.geom.p : v2(NaN, NaN));

describe('6.0 scatter plants', () => {
  it('spreads points evenly inside the area, keeping the spacing and the edge margin', () => {
    const poly = rect(0, 0, 20000, 12000);
    const pts = scatterPoints(poly, { spacing: 1500, margin: 500, seed: 4 });
    expect(pts.length).toBeGreaterThan(60);
    for (const p of pts) {
      expect(pointInPoly(p, poly)).toBe(true);
      expect(Math.min(p.x, p.y, 20000 - p.x, 12000 - p.y)).toBeGreaterThanOrEqual(500 - 1e-6);
    }
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) expect(Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y)).toBeGreaterThanOrEqual(1500 - 1e-6);
  });

  it('is repeatable for a seed and changes with another seed', () => {
    const poly = rect(0, 0, 10000, 10000);
    expect(scatterPoints(poly, { spacing: 1200, margin: 0, seed: 9 })).toEqual(scatterPoints(poly, { spacing: 1200, margin: 0, seed: 9 }));
    expect(scatterPoints(poly, { spacing: 1200, margin: 0, seed: 10 })).not.toEqual(scatterPoints(poly, { spacing: 1200, margin: 0, seed: 9 }));
  });

  it('keeps off paths, plazas and items already placed', () => {
    const lawn = area('lawn');
    const path = makeElement('path', { type: 'line', pts: [v2(-1000, 6000), v2(21000, 6000)], curved: false }, id());
    const plaza = area('plaza', rect(14000, 0, 20000, 4000));
    const bench = makeElement('bench', { type: 'point', p: v2(4000, 3000), rot: 0 }, id());
    const d = site([lawn, path, plaza, bench]);
    const els = scatterElements(d, lawn, { plant: 'shrub', spacing: 1000, margin: 200, vary: 0, seed: 2, avoid: true }, id);
    expect(els.length).toBeGreaterThan(20);
    const halfPath = (path.params.width ?? 1500) / 2;
    for (const e of els) {
      const p = pt(e);
      expect(Math.abs(p.y - 6000)).toBeGreaterThan(halfPath);
      expect(p.x >= 14000 && p.y <= 4000).toBe(false);
      expect(Math.hypot(p.x - 4000, p.y - 3000)).toBeGreaterThan(900);
    }
    const free = scatterElements(d, lawn, { plant: 'shrub', spacing: 1000, margin: 200, vary: 0, seed: 2, avoid: false }, id);
    expect(free.length).toBeGreaterThan(els.length);
  });

  it('makes real plant elements: mixes pick their kinds, sizes vary within the range, and the project stays valid', () => {
    const lawn = area('lawn');
    const mix = SCATTER_MIXES.find((m) => m.id === 'mix-trees')!;
    const els = scatterElements(site([lawn]), lawn, { plant: mix.id, spacing: 5000, margin: 1000, vary: 0.2, seed: 3, avoid: true }, id);
    expect(els.length).toBeGreaterThan(4);
    for (const e of els) {
      expect(mix.kinds).toContain(e.kind);
      expect(e.layer).toBe('plants');
      expect(e.geom.type).toBe('point');
    }
    const dia = els.filter((e) => e.kind === 'tree-round').map((e) => e.params.dia);
    for (const v of dia) { expect(v).toBeGreaterThanOrEqual(6000 * 0.8 - 10); expect(v).toBeLessThanOrEqual(6000 * 1.2 + 10); }
    const d = site([lawn, ...els]);
    const back = migrateSite(JSON.parse(JSON.stringify(d)));
    expect(back.data.elements.length).toBe(d.elements.length);
    const model = buildSiteModel(back.data);
    expect(model.items.length).toBe(d.elements.length);
  });

  it('plants on a level terrace or a raised bed stand on it', () => {
    const terr = makeElement('terrace', { type: 'area', pts: rect(0, 0, 8000, 8000), curved: false }, id(), { params: { level: 1200 } });
    const a = scatterElements(site([terr]), terr, { plant: 'shrub', spacing: 1500, margin: 300, vary: 0, seed: 1, avoid: true }, id);
    expect(a.length).toBeGreaterThan(3);
    for (const e of a) { expect(e.elevMode).toBe('absolute'); expect(e.elev).toBe(1200); }
    const bed = area('bed', rect(0, 0, 4000, 2000));
    const b = scatterElements(site([bed]), bed, { plant: 'flowers', spacing: 600, margin: 150, vary: 0, seed: 1, avoid: true }, id);
    for (const e of b) { expect(e.elevMode).toBe('ground'); expect(e.elev).toBe(450); }
  });

  it('is offered for green and open areas, not for buildings or water', () => {
    expect(canScatterIn(area('lawn'))).toBe(true);
    expect(canScatterIn(area('zone'))).toBe(true);
    expect(canScatterIn(area('building'))).toBe(false);
    expect(canScatterIn(area('pond'))).toBe(false);
  });
});
