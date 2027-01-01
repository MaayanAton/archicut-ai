// 6.1: the measuring system in sites: what the numbers say, that they follow the elements, that a typed number changes the
// right thing exactly, and that they are kept in the project and drawn on its sheets.

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { type Vec2, v2 } from '../geometry/vec';
import { anchorsFor } from '../measure/anchor';
import type { Measure } from '../measure/model';
import { measureSnap } from '../measure/snap';
import { translateEl } from './edit';
import { demoParkData } from './demo';
import { makeElement } from './library';
import { siteChangeAt } from './measureEdit';
import { drawingOf, elementLines, shownPts, siteLook, siteMeasures, siteSectionMeasures, siteSnap } from './measures';
import { sectionLines } from '../measure/shapes';
import { emptySite, migrateSite } from './migrate';
import { dist } from './poly';
import { autoSheet, buildSiteSheet } from './render/sheet';
import { buildSiteModel, computeSection } from './section';
import type { SiteData, SiteElement, SiteSection } from './types';

let n = 0;
const id = () => `m${++n}`;
const point = (kind: string, x: number, y: number, rot = 0, params?: Record<string, number>): SiteElement => { const e = makeElement(kind, { type: 'point', p: v2(x, y), rot }, id()); return params ? { ...e, params: { ...e.params, ...params } } : e; };
const line = (kind: string, pts: Vec2[], params?: Record<string, number>, curved = false): SiteElement => { const e = makeElement(kind, { type: 'line', pts, curved }, id()); return params ? { ...e, params: { ...e.params, ...params } } : e; };
const area = (kind: string, pts: Vec2[]): SiteElement => makeElement(kind, { type: 'area', pts, curved: false }, id());
const box = (x0: number, y0: number, x1: number, y1: number) => [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)];
const site = (elements: SiteElement[], x: Partial<SiteData> = {}): SiteData => ({ ...emptySite(), elements, ...x });
const M = (kind: Measure['kind'], pts: Vec2[], x: Partial<Measure> = {}): Measure => ({ id: id(), levelId: '', kind, pts, ...x });
/** A distance between two points, kept on the edges they are on as the tool does. */
function between(d: SiteData, a: Vec2, b: Vec2, x: Partial<Measure> = {}): Measure {
  const lines = elementLines(buildSiteModel(d).items);
  return M('dist', [a, b], { on: [anchorsFor(a, lines), anchorsFor(b, lines)], ...x });
}
const drawn = (d: SiteData) => siteMeasures(d, buildSiteModel(d))[0].geo!;
const get = (d: SiteData, e: SiteElement) => d.elements.find((q) => q.id === e.id)!;
/** Types a number at an end of the first measurement and gives the new project. */
function type(d: SiteData, end: 0 | 1, mm: number): SiteData {
  const x = siteMeasures(d, buildSiteModel(d))[0].m, c = siteChangeAt(d, buildSiteModel(d), x, end), next = c?.apply(mm);
  if (!next || typeof next === 'string') throw new Error(next ?? 'nothing moves');
  return next;
}

describe('what measurements in a site show', () => {
  it('distances follow the elements they were put on', () => {
    const lawn = area('lawn', box(0, 0, 8000, 5000)), bench = point('bench', 12000, 2000);
    const d0 = site([lawn, bench]), side = elementLines(buildSiteModel(d0).items).find((l) => l.id === bench.id && l.k === 'e3')!;
    const from = v2(8000, 2000), to = v2(side.a.x, 2000), d = { ...d0, measures: [between(d0, from, to)] }, was = dist(from, to);
    expect(d.measures[0].on!.every((a) => a!.length > 0)).toBe(true);
    expect(drawn(d).main).toBe(`${(was / 1000).toFixed(2).replace(/\.?0+$/, '')} מ׳`);
    const moved = { ...d, elements: [lawn, translateEl(bench, v2(1500, 300))] }, g = siteMeasures(moved, buildSiteModel(moved))[0];
    expect(dist(g.m.pts[0], g.m.pts[1])).toBeCloseTo(was + 1500, 6);
  });
  it('whole surfaces, items and round items, in metres and in centimetres', () => {
    const lawn = area('lawn', box(0, 0, 8000, 5000)), path = line('path', [v2(0, 7000), v2(6000, 7000)], { width: 1500 }), tree = point('tree-round', 12000, 0, 0, { dia: 4000, h: 5000 }), bench = point('bench', 0, 12000);
    const d = site([lawn, path, tree, bench]), m = buildSiteModel(d), look = siteLook(m, 'm'), val = (k: 'room' | 'item', ref: string, u: 'm' | 'cm' = 'm') => siteLook(m, u)({ ...M(k, []), ref })!;
    expect(val('room', lawn.id).facts).toEqual([{ label: 'שטח', text: '40 מ״ר' }, { label: 'היקף', text: '26 מ׳' }]);
    expect(val('room', lawn.id, 'cm').facts[1].text).toBe('2600 ס״מ');
    expect(val('room', path.id).facts.map((f) => f.text)).toEqual(['9 מ״ר', '6 מ׳', '15 מ׳']);
    expect(val('item', path.id).sides.map((s) => [s.label, Math.round(dist(s.a, s.b))])).toEqual([['אורך', 6000], ['רוחב', 1500]]);
    expect(val('item', tree.id).sides.map((s) => [s.label, Math.round(dist(s.a, s.b))])).toEqual([['קוטר', 4000]]);
    expect(val('item', tree.id).facts).toContainEqual({ label: 'גובה', text: '5 מ׳' });
    expect(val('item', bench.id).sides.map((s) => s.label)).toEqual(['רוחב', 'עומק']);
    expect(look({ ...M('item', []), ref: 'gone' })).toBeNull();
    // A measurement of something that was deleted is not drawn.
    const gone = { ...d, measures: [M('item', [], { ref: 'gone' })] };
    expect(siteMeasures(gone, buildSiteModel(gone))[0].geo).toBeNull();
  });
  it('the slope of the ground between two points, pointing downhill', () => {
    const at = (x: number, y: number, z: number) => ({ id: id(), p: v2(x, y), z, source: 'survey' as const, note: '' });
    const d = site([], { terrain: { ...emptySite().terrain, points: [at(0, 0, 0), at(20000, 0, 1000), at(0, 20000, 0), at(20000, 20000, 1000)] } });
    const x = { ...d, measures: [M('slope', [v2(2000, 10000), v2(12000, 10000)])] }, g = drawn(x);
    expect(g.main).toContain('5%');
    expect(g.arrow!.from.x).toBeGreaterThan(g.arrow!.to.x);
    expect(g.marks!.length).toBe(2);
    // A distance on the same ground tells the difference too.
    const t = { ...d, measures: [M('dist', [v2(2000, 10000), v2(12000, 10000)])] }, v = drawn(t).values;
    expect(v.find((q) => q.label === 'הפרש גובה בקרקע')?.text).toBe('\u200e+0.5 מ׳');
  });
  it('catches corners, the middle of trees, kerbs and survey points', () => {
    const lawn = area('lawn', box(0, 0, 8000, 5000)), tree = point('tree-round', 12000, 1000), road = line('road', [v2(0, -12000), v2(30000, -12000)], { width: 6000, sidewalk: 1800 });
    const d = site([lawn, tree, road], { terrain: { ...emptySite().terrain, points: [{ id: 'h', p: v2(20000, 9000), z: 200, source: 'survey', note: '' }] } }), snap = siteSnap(buildSiteModel(d), d);
    const near = (x: number, y: number) => measureSnap(snap, v2(x, y), 150);
    expect(near(8060, 5040)).toEqual({ p: v2(8000, 5000), at: 'corner' });
    expect(near(12050, 960).p).toEqual(v2(12000, 1000));
    expect(near(20080, 9010).p).toEqual(v2(20000, 9000));
    expect(near(15000, -8940).p.y).toBeCloseTo(-9000, 3);
  });
});

describe('a typed number changes the site exactly', () => {
  it('a side of a surface moves, and a plot keeps its other sides', () => {
    for (const kind of ['lawn', 'lot']) {
      const a = area(kind, box(0, 0, 8000, 5000)), d0 = site([a]), d = { ...d0, measures: [between(d0, v2(0, 2000), v2(8000, 2000))] };
      const next = type(d, 1, 9250);
      expect(get(next, a).geom).toMatchObject({ pts: box(0, 0, 9250, 5000) });
      expect(drawn(next).main).toBe('9.25 מ׳');
      expect(get(type(d, 0, 9250), a).geom).toMatchObject({ pts: box(-1250, 0, 8000, 5000) });
      expect(siteChangeAt(d, buildSiteModel(d), siteMeasures(d, buildSiteModel(d))[0].m, 1)!.apply(0)).toBe('המידה קטנה מדי.');
    }
  });
  it('an item moves away from a surface', () => {
    const lawn = area('lawn', box(0, 0, 8000, 5000)), bench = point('bench', 12000, 2000), d0 = site([lawn, bench]);
    const side = elementLines(buildSiteModel(d0).items).find((l) => l.id === bench.id && l.k === 'e3')!;
    const d = { ...d0, measures: [between(d0, v2(8000, 2000), v2(side.a.x, 2000))] }, next = type(d, 1, 1234);
    expect(drawn(next).main).toBe('1.23 מ׳');
    const x = siteMeasures(next, buildSiteModel(next))[0].m;
    expect(dist(x.pts[0], x.pts[1])).toBeCloseTo(1234, 6);
    expect(get(next, lawn)).toBe(lawn);
  });
  it('the width of a path and of a street, and the length of a wall', () => {
    const path = line('path', [v2(0, 0), v2(6000, 0)], { width: 1500 }), d0 = site([path]), d = { ...d0, measures: [between(d0, v2(3000, -750), v2(3000, 750))] };
    expect(get(type(d, 1, 2100), path).params.width).toBe(2100);
    const road = line('road', [v2(0, 0), v2(30000, 0)], { width: 6000, sidewalk: 1800 }), r0 = site([road]);
    const street = { ...r0, measures: [between(r0, v2(9000, -3000), v2(9000, 3000))] }, walk = { ...r0, measures: [between(r0, v2(9000, 3000), v2(9000, 4800))] };
    expect(get(type(street, 1, 7200), road).params).toMatchObject({ width: 7200, sidewalk: 1800 });
    expect(get(type(walk, 1, 2400), road).params).toMatchObject({ width: 6000, sidewalk: 2400 });
    const wall = line('wall', [v2(0, 0), v2(4000, 0)]), w0 = site([wall]), t = Number(wall.params.width) / 2, w = { ...w0, measures: [between(w0, v2(0, t), v2(4000, t))] };
    expect(get(type(w, 1, 5500), wall).geom).toMatchObject({ pts: [v2(0, 0), v2(5500, 0)] });
    expect(get(type(w, 0, 5500), wall).geom).toMatchObject({ pts: [v2(-1500, 0), v2(4000, 0)] });
  });
  it('the size of an item, within its limits and not when its layer is locked', () => {
    const deck = point('pergola', 0, 0, 90, { w: 4000, d: 3000 }), d0 = site([deck]), ls = elementLines(buildSiteModel(d0).items), s = (k: string) => ls.find((l) => l.k === k)!;
    const mid = (l: { a: Vec2; b: Vec2 }) => v2((l.a.x + l.b.x) / 2, (l.a.y + l.b.y) / 2), d = { ...d0, measures: [between(d0, mid(s('e3')), mid(s('e1')))] };
    const next = type(d, 1, 4600), e = get(next, deck);
    expect(e.params.w).toBe(4600);
    // The side where the measurement began stays where it was.
    const was = mid(s('e3')), now = mid(elementLines(buildSiteModel(next).items).find((l) => l.k === 'e3')!);
    expect(dist(was, now)).toBeCloseTo(0, 6);
    const m = buildSiteModel(d), x = siteMeasures(d, m)[0].m;
    expect(siteChangeAt(d, m, x, 1)!.apply(300)).toMatch(/קטנה מדי/);
    const shut = { ...d, layers: d.layers.map((l) => (l.id === deck.layer ? { ...l, locked: true } : l)) };
    expect(siteChangeAt(shut, m, x, 1)!.apply(4600)).toMatch(/נעולה/);
  });
  it('the height of a wall in a section', () => {
    const wall = line('wall', [v2(0, 0), v2(8000, 0)], { h: 1800, width: 200 }), sec: SiteSection = { id: 's', name: 'א', a: v2(4000, -5000), b: v2(4000, 5000), flip: false, depth: 6000, mode: 'section', showDims: true, showLevels: true } as unknown as SiteSection;
    const d0 = site([wall], { sections: [sec] }), m = buildSiteModel(d0), res = computeSection(m, sec)!, lines = sectionLines(drawingOf(res));
    const a = v2(5000, 0), b = v2(5000, 1800), x = M('dist', [a, b], { sectionId: 's', on: [anchorsFor(a, lines), anchorsFor(b, lines)] }), d = { ...d0, measures: [x] };
    expect(siteSectionMeasures(d, m, res, 's')[0].geo!.main).toBe('1.8 מ׳');
    const next = siteChangeAt(d, m, siteSectionMeasures(d, m, res, 's')[0].m, 1, res)!.apply(2350) as SiteData;
    expect(get(next, wall).params.h).toBe(2350);
    const m2 = buildSiteModel(next);
    expect(siteSectionMeasures(next, m2, computeSection(m2, sec)!, 's')[0].geo!.main).toBe('2.35 מ׳');
    expect(siteMeasures(next, m2)).toEqual([]);
  });
});

describe('kept with the project and drawn on its sheets', () => {
  const park = demoParkData(id);
  const text = (d: SiteData) => renderToStaticMarkup(createElement('svg', null, buildSiteSheet(d, buildSiteModel(d), d.sheets[0]).svg));
  it('saving and loading keep measurements, units and hiding; a broken one is dropped', () => {
    const d: SiteData = { ...park, units: 'cm', measureView: { hide: true }, measures: [M('dist', [v2(0, 0), v2(1000, 0)]), M('slope', [v2(0, 0), v2(1000, 0)]), { id: 'x', levelId: '', kind: 'dist', pts: [v2(0, 0)] } as Measure] };
    const back = migrateSite(JSON.parse(JSON.stringify(d))).data;
    expect([back.units, back.measureView, back.measures?.length]).toEqual(['cm', { hide: true }, 2]);
    const old = migrateSite(JSON.parse(JSON.stringify(park))).data;
    expect(['units', 'measures', 'measureView'].filter((k) => k in old)).toEqual([]);
  });
  it('a sheet shows them, in the unit of the project, and can leave them out', () => {
    const d0: SiteData = { ...park, measures: [M('dist', [v2(1000, 1000), v2(8770, 1000)], { name: 'בדיקה' })] };
    const d = { ...d0, sheets: [autoSheet(d0, buildSiteModel(d0), { id: id(), name: 'ג', paper: 'A3', orientation: 'landscape', size: null } as never, id, null)] };
    expect(text(d)).toContain('בדיקה 7.77');
    expect(text({ ...d, units: 'cm' })).toContain('בדיקה 777');
    expect(text({ ...d, measureView: { hide: true } })).not.toContain('בדיקה');
    expect(text({ ...d, sheets: d.sheets.map((s) => ({ ...s, items: s.items.map((i) => (i.type === 'plan' ? { ...i, measures: false } : i)) })) } as SiteData)).not.toContain('בדיקה');
    expect(shownPts(siteMeasures(d, buildSiteModel(d))).length).toBeGreaterThan(1);
  });
});
