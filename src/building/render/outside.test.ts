// 6.1: the garden and the neighbours in the drawings of a house, and on its sheets.

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ViewCtx } from '../../drawing/viewport';
import { v2 } from '../../geometry/vec';
import { AROUND_USUAL } from '../around61';
import { demoHouse } from '../demo';
import { elevationFrom, elevationPresets } from '../elevations';
import { migrateBuilding } from '../migrate';
import { buildModel } from '../model';
import { outsideOf } from '../outside';
import type { AroundSettings, BSheet, BSheetItem, BuildingData } from '../types';
import { groundFloor, outsideBehind, outsideBox, renderHouseAbove, renderOutsidePlan } from './outside';
import { aroundBSheet, autoBSheet, bSheetArea, buildBSheet } from './sheet';

let n = 0;
const id = () => `x${n++}`, house = demoHouse(id), near: Partial<AroundSettings> = { size: 1 };
const amid = (a: Partial<AroundSettings> = {}): BuildingData => ({ ...house, around: { ...AROUND_USUAL, ...near, ...a } });
const d = amid(), m = buildModel(d, 'proposed'), o = outsideOf(d, m)!;
const ctx: ViewCtx = { T: (p) => v2(p.x / 100, -p.y / 100), k: 0.01, pu: 1, bw: false, screen: false };
const paper = { id: 's', name: '', paper: 'A2' as const, orientation: 'landscape' as const, blackWhite: false, frame: true, ruler: true };
const sheet = (...items: object[]): BSheet => ({ ...paper, items: items as BSheetItem[] });
const plan = (x: object = {}) => ({ id: 'p', type: 'plan', x: 20, y: 20, scale: 100, levelId: groundFloor(d)!.id, plan: 'furniture', dims: true, title: '', ...x });
const front = d.sections.find((s) => s.mode === 'elevation')!, face = (x: object = {}) => ({ id: 'e', type: 'section', x: 20, y: 20, scale: 100, sectionId: front.id, title: '', ...x });
// (The names of clip paths are numbered anew for every sheet.)
const draw = (x: BuildingData, s: BSheet) => { const b = buildBSheet(x, s); return { ...b, html: renderToStaticMarkup(b.svg).replace(/bs[hc]\d+/g, 'c') }; };

describe('surroundings in the drawings of a house', () => {
  it('reaches as far as asked', () => {
    const plot = outsideBox(o, 0), ten = outsideBox(o, 10_000), all = outsideBox(o);
    expect([plot.minX, plot.maxX]).toEqual([Math.min(...o.lot.map((p) => p.x)), Math.max(...o.lot.map((p) => p.x))]);
    expect(ten.maxX - ten.minX).toBeCloseTo(plot.maxX - plot.minX + 20_000);
    expect(all.maxX - all.minX).toBeGreaterThan(ten.maxX - ten.minX);
  });

  it('draws the garden, the neighbours, or both, and leaves the place of the house empty', () => {
    const html = (garden: boolean, around: boolean) => renderToStaticMarkup(renderOutsidePlan(o, ctx, { garden, around }) as never);
    expect(html(true, true)).toMatch(/data-part="around".*data-part="garden"/s);
    expect(html(true, false)).not.toContain('data-part="around"');
    expect(html(false, true)).not.toContain('data-part="garden"');
    // The last thing is the white ground under the house.
    expect(html(true, true)).toMatch(/fill="#fff"><\/path><\/g>$/);
  });

  it('shows the whole house from above, from its roof to its terraces', () => {
    const html = renderToStaticMarkup(renderHouseAbove(d, m, ctx) as never);
    expect(html).toContain('data-testid="house-above"');
    expect(html.match(/<path/g)!.length).toBeGreaterThan(8);
  });

  it('puts behind the house what is beyond the line, the farthest first, and nothing from under the ground', () => {
    const v = outsideBehind(o, front, 20_000)!;
    expect(v.shapes.length).toBeGreaterThan(50);
    expect(v.shapes.every((x, i) => i === 0 || v.shapes[i - 1].depth >= x.depth)).toBe(true);
    expect(Math.min(...v.shapes.flatMap((x) => x.poly?.map((q) => q.z) ?? []))).toBeGreaterThanOrEqual(d.groundLevel - 200.001);
    expect(v.s0).toBe(-20_000);
  });

  it('finds the elevation from the street, or makes it', () => {
    const dirs = elevationPresets(d, m);
    expect(dirs.map((x) => x.dir)).toEqual(['south', 'north', 'east', 'west']);
    const bare = { ...d, sections: [] };
    for (const [side, dir] of [[-90, 'south'], [90, 'north'], [0, 'east'], [180, 'west'], [-180, 'west'], [270, 'south']] as const) {
      const made = elevationFrom(bare, m, side);
      expect([side, made.own, made.made]).toEqual([side, null, dirs.find((x) => x.dir === dir)!.sec]);
      expect(elevationFrom({ ...d, sections: [{ ...made.made!, id: 'mine' }] }, m, side).own?.id).toBe('mine');
    }
  });
});

describe('surroundings on sheets', () => {
  it('changes nothing on a sheet that did not ask for them', () => {
    expect(draw(d, sheet(plan(), face())).html).toBe(draw(house, sheet(plan(), face())).html);
  });

  it('shows the floor in its garden, amid the neighbours, or the whole house from above', () => {
    const size = (x: object) => { const b = draw(d, sheet(plan(x))); return { w: b.boxes.get('p')!.w, html: b.html }; };
    const bare = size({}), garden = size({ outside: 'garden' }), around = size({ outside: 'around' }), top = size({ outside: 'top' });
    expect(bare.w).toBeLessThan(garden.w);
    expect(garden.w).toBeLessThan(around.w);
    // 10 m around the plot, and 25 m.
    expect(top.w - around.w).toBeCloseTo(300, 0);
    expect(garden.html).toContain('data-part="garden"');
    expect(garden.html).not.toContain('data-part="around"');
    expect(around.html).toContain('data-part="around"');
    expect(top.html).toContain('data-testid="house-above"');
    expect(top.html).toContain('תוכנית סביבה');
    expect(size({ outside: 'around', reach: 5000 }).w).toBeCloseTo(around.w - 100, 0);
    // Without surroundings (switched off later) the same items are still drawn.
    for (const x of ['garden', 'around', 'top']) expect(draw(house, sheet(plan({ outside: x }))).problems).toEqual([]);
  });

  it('keeps the size of an elevation, unless more of the street is asked for', () => {
    const size = (x: object) => { const b = draw(d, sheet(face(x))); return { ...b.boxes.get('e')!, html: b.html }; };
    const bare = size({}), behind = size({ behind: true }), street = size({ behind: true, reach: 25_000 });
    expect([behind.w, behind.h]).toEqual([bare.w, bare.h]);
    expect(bare.html).not.toContain('outside-behind');
    expect(behind.html).toContain('outside-behind');
    expect(street.w).toBeGreaterThan(bare.w + 400);
    expect(street.h).toBeGreaterThanOrEqual(bare.h);
  });

  it('draws the surroundings once, and moves them with their drawing', () => {
    const a = draw(d, sheet(plan({ outside: 'around' }))), b = draw(d, sheet(plan({ outside: 'around', x: 60 })));
    const at = (h: string) => Number(h.match(/translate\(([-\d.]+) /)![1]), own = (h: string) => h.slice(h.indexOf('data-testid="outside-plan"'), h.indexOf('data-part="garden"'));
    expect(at(b.html) - at(a.html)).toBeCloseTo(40);
    expect(own(a.html)).toBe(own(b.html));
  });

  it('makes a sheet of the surroundings that fits', () => {
    for (const a of [{}, { side: 0 }, { on: false }, { kind: 'city' as const, side: 180 }]) {
      const x = amid(a), r = aroundBSheet({ ...x, sections: [] }, paper, id, ''), dd = { ...x, sections: r.section ? [r.section] : [] };
      expect(r.section?.mode).toBe('elevation');
      expect(buildBSheet(dd, r.sheet).problems).toEqual([]);
      const p = r.sheet.items.find((i) => i.type === 'plan')!, e = r.sheet.items.find((i) => i.type === 'section')!, b = buildBSheet(dd, r.sheet).boxes, area = bSheetArea(r.sheet);
      expect(p.type === 'plan' && e.type === 'section' && [p.outside, e.behind, p.scale === e.scale]).toEqual(['top', true, true]);
      expect(b.get(p.id)!.y + b.get(p.id)!.h).toBeLessThanOrEqual(b.get(e.id)!.y);
      for (const q of b.values()) { expect(q.x).toBeGreaterThanOrEqual(area.x); expect(q.x + q.w).toBeLessThanOrEqual(area.x + area.w + 0.01); }
      // The column beside them is free.
      const v = b.get(r.sheet.items.find((i) => i.type === 'view3d')!.id)!;
      expect(v.x + v.w).toBeLessThan(Math.min(b.get(p.id)!.x, b.get(e.id)!.x));
    }
    expect(aroundBSheet(d, paper, id, null).section === null).toBe(elevationFrom(d, m, -90).own !== null);
  });

  it('puts the garden on an automatic sheet only when nothing gets smaller for it', () => {
    const scale = (s: BSheet) => s.items.flatMap((x) => (x.type === 'plan' ? [x.scale] : []))[0], plain = autoBSheet(house, paper, id, null), sh = autoBSheet(d, paper, id, null);
    expect(scale(sh)).toBe(scale(plain));
    expect(plain.items.some((x) => 'outside' in x || 'behind' in x)).toBe(false);
    expect(sh.items.filter((x) => x.type === 'section').every((x) => x.type === 'section' && x.behind)).toBe(true);
    expect(buildBSheet(d, sh).problems).toEqual(buildBSheet(house, plain).problems);
  });

  it('is saved with the project', () => {
    const s = sheet(plan({ outside: 'top', reach: 50_000 }), face({ behind: true, reach: 10_000 })), back = migrateBuilding(JSON.parse(JSON.stringify({ ...d, sheets: [s] })), id).data;
    expect(back.sheets[0].items).toEqual(s.items);
  });
});
