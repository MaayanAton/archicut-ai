// 6.1: measuring the garden of a house, and how far the house stands from its plot.

import { describe, expect, it } from 'vitest';
import { type Vec2, v2 } from '../geometry/vec';
import { anchorsFor } from '../measure/anchor';
import type { Measure } from '../measure/model';
import { measureSnap } from '../measure/snap';
import { makeElement } from '../site/library';
import { siteChangeAt } from '../site/measureEdit';
import { dist } from '../site/poly';
import { changeAt } from './measureEdit';
import { migrateBuilding } from './migrate';
import { buildModel } from './model';
import { BUILDING_TEMPLATES } from './templates6';
import { type BuildingData, YARD } from './types';
import { editYard, PLOT_ID, yardSite } from './yard';
import { setbacks, yardLines, yardLook, yardMeasures, yardPlan, yardSnap } from './yardMeasures';

let n = 0;
const id = () => `y${++n}`;
const bare = (): BuildingData => { const d = migrateBuilding(BUILDING_TEMPLATES.find((t) => t.id === 'house-modern')!.make(id), id).data; return { ...d, around: undefined, yard: undefined }; };
const box = (x0: number, y0: number, x1: number, y1: number) => [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)];

describe('the distances from the sides of a plot to the house', () => {
  it('go straight from every side to the nearest wall', () => {
    const walls = [box(3000, 4000, 13000, 10000)], all = setbacks(box(0, 0, 20000, 25000), walls);
    expect(all.map((x) => Math.round(dist(x.a, x.b)))).toEqual([4000, 7000, 15000, 3000]);
    // In the middle of the wall.
    expect(all[0]).toEqual({ a: v2(8000, 0), b: v2(8000, 4000) });
    // A recess in the wall is not measured from the middle of the gap.
    const u = [v2(0, 0), v2(3000, 0), v2(3000, 2000), v2(7000, 2000), v2(7000, 0), v2(10000, 0), v2(10000, 6000), v2(0, 6000)], low = setbacks(box(-5000, -5000, 15000, 11000), [u])[0];
    expect(u.some((p) => dist(p, low.b) < 1)).toBe(true);
    expect(setbacks([], walls)).toEqual([]);
    // A house on the line of its plot has no distance from it.
    expect(setbacks(box(3000, 0, 20000, 25000), walls).length).toBe(3);
  });
});

describe('measuring in the garden of a house', () => {
  const d0 = bare(), m = buildModel(d0), gross = m.levels[0].gross.flat(), x0 = Math.min(...gross.map((p) => p.x)), y0 = Math.min(...gross.map((p) => p.y)), x1 = Math.max(...gross.map((p) => p.x)), y1 = Math.max(...gross.map((p) => p.y));
  const tree = makeElement('tree-round', { type: 'point', p: v2(x0 - 4000, y0 + 1000), rot: 0 }, id()), lawn = makeElement('lawn', { type: 'area', pts: box(x0 - 7000, y0 - 6000, x1, y0 - 1000), curved: false }, id());
  const d1: BuildingData = { ...d0, lot: box(x0 - 8000, y0 - 8000, x1 + 5000, y1 + 6000), yard: [tree, lawn] };
  const on = (d: BuildingData, a: Vec2, b: Vec2): BuildingData => { const l = yardLines(yardPlan(d, m, [])); return { ...d, measures: [{ id: 'g', levelId: YARD, kind: 'dist', pts: [a, b], on: [anchorsFor(a, l), anchorsFor(b, l)] }] }; };
  const first = (d: BuildingData) => yardMeasures(yardPlan(d, m, []))[0];

  it('from a tree to a wall of the house, and the number moves the tree', () => {
    const wall = m.levels[0].gross.flatMap((g) => g.map((p, i) => [p, g[(i + 1) % g.length]] as const)).find(([a, b]) => Math.abs(a.x - x0) < 1 && Math.abs(b.x - x0) < 1)!, y = Math.max(Math.min(wall[0].y, wall[1].y), Math.min(y0 + 1000, Math.max(wall[0].y, wall[1].y)));
    const mine = { ...d1, yard: [{ ...tree, geom: { type: 'point' as const, p: v2(x0 - 4000, y), rot: 0 } }, lawn] }, d = on(mine, v2(x0 - 4000, y), v2(x0, y)), x = first(d);
    expect(d.measures![0].on!.map((a) => !!a?.length)).toEqual([true, true]);
    expect(x.geo!.main).toBe('4 מ׳');
    const site = yardSite(d, []), c = siteChangeAt(site, yardPlan(d, m, []).site, x.m, 0)!, next = editYard(d, [], () => c.apply(2750) as typeof site);
    expect(first(next).geo!.main).toBe('2.75 מ׳');
    // The other end is a wall: its change is that of the plan of the house.
    expect(siteChangeAt(site, yardPlan(d, m, []).site, x.m, 1)).toBeNull();
    expect(changeAt(d, m, { ...x.m, levelId: m.levels[0].level.id }, 1)).not.toBeNull();
  });
  it('surfaces, the plot and things of the house are looked up, and are kept with the project', () => {
    const y = yardPlan(d1, m, []), look = yardLook(y), M = (kind: Measure['kind'], ref: string): Measure => ({ id: id(), levelId: YARD, kind, pts: [], ref });
    expect(look(M('room', lawn.id))!.facts[0].label).toBe('שטח');
    expect(look(M('room', PLOT_ID))!.title).toMatch(/מגרש/);
    expect(look(M('item', d1.walls.find((w) => w.levelId === y.ground)!.id))!.title).toBe('קיר');
    const snap = yardSnap(y, []);
    expect(measureSnap(snap, v2(x0 - 3980, y0 + 1010), 120).p).toEqual(v2(x0 - 4000, y0 + 1000));
    expect(measureSnap(snap, v2(x0 - 7960, y0 - 7990), 120).p).toEqual(v2(x0 - 8000, y0 - 8000));
    const d = { ...on(d1, v2(x0 - 8000, y0), v2(x0, y0)), measureView: { plot: true } }, back = migrateBuilding(JSON.parse(JSON.stringify(d)), id).data;
    expect([back.measures?.length, back.measures?.[0].levelId, back.measureView]).toEqual([1, YARD, { plot: true }]);
  });
});
