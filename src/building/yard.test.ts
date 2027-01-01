import { describe, expect, it } from 'vitest';
import { v2 } from '../geometry/vec';
import { makeElement } from '../site/library';
import { translateEl } from '../site/edit';
import { withAround } from './around61';
import { demoHouse } from './demo';
import { migrateBuilding } from './migrate';
import { buildModel } from './model';
import { outsideOf } from './outside';
import type { BuildingData } from './types';
import { editYard, footprint, gardenShown, PLOT_ID, seenAreas, yardSite } from './yard';

let n = 0;
const house = (): BuildingData => demoHouse(() => `b${n++}`);
const path = (id: string) => makeElement('path', { type: 'line', pts: [v2(0, -3000), v2(4000, -3000)], curved: false }, id);
const SQUARE = [v2(-9000, -9000), v2(20000, -9000), v2(20000, 20000), v2(-9000, 20000)];
const garden = (d: BuildingData) => outsideOf(d, buildModel(d), true).garden;

const R = (x0: number, y0: number, x1: number, y1: number) => [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)];

describe('areas of a garden', () => {
  it('count what is seen from above', () => {
    const s = { ...yardSite({ ...house(), lot: R(0, 0, 20000, 10000) }, []) };
    s.elements = [...s.elements, makeElement('lawn', { type: 'area', pts: R(0, 0, 20000, 10000), curved: false }, 'lawn'), makeElement('path', { type: 'line', pts: [v2(1000, 0), v2(1000, 4000)], curved: false }, 'path', { params: { width: 1000 } }), makeElement('planting', { type: 'area', pts: R(15000, 0, 20000, 2000), curved: false }, 'bed')];
    const a = seenAreas(s, [R(5000, 4000, 15000, 9000)]);
    expect(a.get('path')! / 1e6).toBeCloseTo(4, 3);
    expect(a.get('bed')! / 1e6).toBeCloseTo(10, 3);
    expect(a.get('lawn')! / 1e6).toBeCloseTo(200 - 4 - 10 - 50, 3);
    expect(a.has(PLOT_ID)).toBe(false);
    expect(footprint([R(0, 0, 4000, 2000), R(2000, 0, 6000, 2000)]) / 1e6).toBeCloseTo(12, 3);
  });
});

describe('the garden of a house, drawn by hand', () => {
  it('starts empty, on the ground and in the grid of the house, with its plot', () => {
    const d = { ...house(), lot: SQUARE }, s = yardSite(d, []);
    expect(s.elements.map((e) => [e.id, e.kind])).toEqual([[PLOT_ID, 'lot']]);
    expect(s.terrain.base).toBe(d.groundLevel);
    expect(s.grid).toBe(d.grid);
    expect(s.north).toBe(d.north);
    expect(yardSite({ ...d, lot: [] }, []).elements).toEqual([]);
  });
  it('keeps what is drawn, and a change of nothing changes nothing', () => {
    const d = house(), one = editYard(d, [], (s) => ({ ...s, elements: [...s.elements, path('p')] }));
    expect(one.yard!.map((e) => e.id)).toEqual(['p']);
    expect(one.around).toBeUndefined();
    expect(editYard(one, [], (s) => s)).toBe(one);
    expect(editYard(one, [], (s) => ({ ...s, elements: s.elements.map((e) => e) }))).toBe(one);
  });
  it('makes a garden of its own out of the automatic one with the first change', () => {
    const d = withAround(house(), { on: true, garden: true }), made = garden(d), tree = made.find((e) => e.kind.startsWith('tree-'))!;
    expect(gardenShown(d, made)).toBe(made);
    const moved = editYard(d, made, (s) => ({ ...s, elements: s.elements.map((e) => (e.id === tree.id ? translateEl(e, v2(500, 0)) : e)) }));
    expect(moved.yard).toHaveLength(made.length);
    expect(moved.around).toMatchObject({ on: true, garden: false });
    expect(gardenShown(moved, garden(moved)).find((e) => e.id === tree.id)!.geom).toEqual(translateEl(tree, v2(500, 0)).geom);
    // The next change works on it, whatever the generator would make now.
    const less = editYard(moved, [], (s) => ({ ...s, elements: s.elements.filter((e) => e.id !== tree.id) }));
    expect(less.yard).toHaveLength(made.length - 1);
    // Nothing left is an empty plot, not the automatic garden again.
    const none = editYard(less, [], (s) => ({ ...s, elements: [] }));
    expect('yard' in none).toBe(false);
    expect(none.around!.garden).toBe(false);
    expect(outsideOf(none, buildModel(none))!.own).toBeNull();
  });
  it('takes a plot line for the plot of the house, and leaves the automatic garden to follow it', () => {
    const d = withAround(house(), { garden: true }), made = garden(d);
    const drawn = editYard(d, made, (s) => ({ ...s, elements: [...s.elements, makeElement('lot', { type: 'area', pts: SQUARE, curved: false }, 'new')] }));
    expect(drawn.lot).toEqual(SQUARE);
    expect(drawn.yard).toBeUndefined();
    expect(drawn.around!.garden).toBe(true);
    expect(outsideOf(drawn, buildModel(drawn))!.lot).toHaveLength(4);
    // Drawn again: the new line counts. Moved by a corner: so does the corner. Deleted: no plot.
    const again = editYard(drawn, garden(drawn), (s) => ({ ...s, elements: [...s.elements, makeElement('lot', { type: 'area', pts: SQUARE.map((p) => v2(p.x * 2, p.y)), curved: false }, 'other')] }));
    expect(again.lot[0].x).toBe(-18000);
    const corner = editYard(drawn, garden(drawn), (s) => ({ ...s, elements: s.elements.map((e) => (e.id === PLOT_ID && e.geom.type === 'area' ? { ...e, geom: { ...e.geom, pts: e.geom.pts.map((p, i) => (i ? p : v2(-12000, -12000))) } } : e)) }));
    expect(corner.lot[0]).toEqual(v2(-12000, -12000));
    expect(corner.yard).toBeUndefined();
    expect(editYard(drawn, garden(drawn), (s) => ({ ...s, elements: s.elements.filter((e) => e.id !== PLOT_ID) })).lot).toEqual([]);
  });
  it('is saved and read back as it was drawn', () => {
    const d = editYard({ ...house(), lot: SQUARE }, [], (s) => ({ ...s, elements: [...s.elements, path('p'), makeElement('fence', { type: 'line', pts: [v2(-9000, -9000), v2(20000, -9000)], curved: false }, 'f', { params: { width: 50, h: 1200, style: 1 } })] }));
    const back = migrateBuilding(JSON.parse(JSON.stringify(d)), () => `m${n++}`).data;
    expect(back.yard).toEqual(d.yard);
    expect(back.lot).toEqual(SQUARE);
  });
});
