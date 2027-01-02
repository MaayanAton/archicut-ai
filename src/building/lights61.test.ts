// 6.1: strips hidden in furniture, lamps that are aimed, and lights outside: where they are, where they shine, and that
// nothing changes for furniture without them.
import { describe, expect, it } from 'vitest';
import { FURNITURE, furn, itemLights, itemParts, optOf, type FurnOptValues, type ItemLight } from './furniture';
import { newFurniture } from './factories';
import { emptyBuilding, migrateBuilding } from './migrate';
import { buildModel } from './model';
import { BAR, HIDDEN, LAMPS4, LIGHTS61, spotsAt } from './lights61';
import { UPPER } from './kitchen61';
import type { BuildingData, Furniture } from './types';

const item = (kind: string, opt: FurnOptValues = {}, ex: Partial<Furniture> = {}): Furniture => ({ ...newFurniture('f', 'L0', kind, { x: 0, y: 0 }, 0, 'new'), opt, ...ex });
const home = (...furniture: Furniture[]): BuildingData => ({ ...emptyBuilding('L0'), furniture });
const len = (v: number[]) => Math.hypot(...v), dot = (a: number[], b: number[]) => a.reduce((s, v, k) => s + v * b[k], 0);
/** Every choice of an item by itself, and everything as it comes. */
const choices = (kind: string): FurnOptValues[] => [{}, ...(furn(kind).opts ?? []).flatMap((o): FurnOptValues[] => (o.kind === 'range' ? [{ [o.key]: o.min! }, { [o.key]: o.max! }] : (o.choices ?? []).map((c) => ({ [o.key]: c.v }))))];
const sizes = (kind: string): Partial<Furniture>[] => { const { w, d, h } = furn(kind); return [{}, { w: w * 0.7, d: d * 0.85, h: h * 0.8 }, { w: w * 1.4, d: d * 1.1, h: h * 1.25 }]; };

/** What must be true of any light: a direction of length 1, a strip that shines square to its length, and some power. */
function sound(l: ItemLight, say: string) {
  expect(l.at.every(Number.isFinite), say).toBe(true);
  expect(l.power, say).toBeGreaterThan(0); expect(l.power, say).toBeLessThan(3);
  if (l.dir) expect(len(l.dir), say).toBeCloseTo(1, 4);
  if (l.type === 'strip') { expect(len(l.half!), say).toBeGreaterThan(20); if (l.dir) expect(Math.abs(dot(l.half!, l.dir)) / len(l.half!), say).toBeLessThan(0.02); }
  if (l.type === 'spot') expect(l.cone ?? 60, say).toBeLessThan(90);
}

describe('strips hidden in furniture', () => {
  it.each(Object.keys(HIDDEN))('%s: nothing by itself, light for every choice', (kind) => {
    const it0 = furn(kind), o = it0.opts!.find((x) => x.key === 'led')!;
    expect(it0.kind).toBe(kind); expect(o.def).toBe('none'); expect(it0.light!.hidden).toBe(true);
    expect(newFurniture('a', 'L0', kind, { x: 0, y: 0 }, 0, 'new').light).toBeUndefined();
    expect(itemLights(item(kind))).toHaveLength(0);
    for (const s of sizes(kind)) for (const c of o.choices!.filter((x) => x.v !== 'none')) {
      const f = item(kind, { led: c.v }, s), list = itemLights(f), say = `${kind} ${c.v} ${JSON.stringify(s)}`;
      expect(list.length, say).toBeGreaterThan(0); expect(list.length, say).toBeLessThanOrEqual(12);
      for (const l of list) {
        sound(l, say); expect(l.type).toBe('strip'); expect(l.inside, say).toBeUndefined();
        // In the item, or right beside it.
        const e = l.half!.map(Math.abs);
        expect(Math.abs(l.at[0]) + e[0], say).toBeLessThanOrEqual(f.w / 2 + 12); expect(Math.abs(l.at[1]) + e[1], say).toBeLessThanOrEqual(f.d / 2 + 30);
        expect(l.at[2] - e[2], say).toBeGreaterThanOrEqual(-12); expect(l.at[2] + e[2], say).toBeLessThanOrEqual(Math.max(f.h, 2300) + 12);
      }
      // A bar for each strip that is seen, right behind its light.
      expect(itemParts(f).filter((p) => p.c === 'lamp').length - itemParts(item(kind, {}, s)).filter((p) => p.c === 'lamp').length, say).toBe(list.filter((l) => l.bar).length);
    }
  });

  it('kitchens at a wall: under the wall units, not where the hood is, and in the plinth', () => {
    const on = (kind: string, opt: FurnOptValues) => itemLights(item(kind, opt)), up = (l: ItemLight[]) => l.filter((x) => x.at[2] > 1000), low = (l: ItemLight[]) => l.filter((x) => x.at[2] < 200);
    for (const kind of ['kitchen-straight', 'kitchen-l', 'kitchen-u']) {
      const top = on(kind, { led: 'top' }), foot = on(kind, { led: 'foot' }), both = on(kind, { led: 'both' });
      expect(up(top)).toHaveLength(top.length); expect(low(foot)).toHaveLength(foot.length); expect(both).toHaveLength(top.length + foot.length);
      expect(top.every((l) => l.at[2] < UPPER.z0 && l.at[2] > UPPER.z0 - 20 && l.dir![2] < -0.99)).toBe(true);
      expect(on(kind, { led: 'top', upper: 'none' })).toHaveLength(0);
    }
    for (const kind of ['island', 'peninsula']) {
      const over = on(kind, { led: 'over' }); expect(over).toHaveLength(1); expect(on(kind, { led: 'both' })).toHaveLength(over.length + on(kind, { led: 'foot' }).length);
    }
  });

  it('beds and cabinets: behind the headboard, on the wall above it, and around on the floor', () => {
    const back = itemLights(item('bed-queen', { led: 'back' })), f = item('bed-queen');
    expect(back).toHaveLength(1); expect(back[0].dir![2]).toBeGreaterThan(0.9); expect(back[0].at[1]).toBeGreaterThan(f.d / 2 - 60);
    const under = itemLights(item('bed-queen', { led: 'under' })); expect(under).toHaveLength(3); expect(under.every((l) => l.dir![2] < -0.8 && l.at[2] < 120)).toBe(true);
    // A round mirror has a ring of them, a square one four.
    expect(itemLights(item('mirror', { led: 'halo' }))).toHaveLength(4);
    const ring = itemLights(item('mirror-round', { led: 'halo' })), { w, h } = furn('mirror-round');
    expect(ring.length).toBeGreaterThan(6); for (const l of ring) expect(Math.hypot(l.at[0] / (w / 2), (l.at[2] - h / 2) / (h / 2))).toBeCloseTo(1, 1);
    // Shelves hold the light of their strips back; one with a design (whose shelves are not known) gets it from the sides.
    const book = itemLights(item('bookcase', { led: 'in' })); expect(book.length).toBeGreaterThan(3); expect(book.every((l) => l.within! < 500 && Math.abs(l.half![0]) > 100)).toBe(true);
    expect(itemLights(item('bookcase', { led: 'in' }, { model: 'book-oak' })).map((l) => l.half![2] > 100)).toEqual([true, true]);
  });

  it('is part of the building: turned with its item, in its colour and strength, and off with it', () => {
    const f = item('tv-unit', { led: 'back' }, { p: { x: 5000, y: 3000 }, rot: 90, light: { on: true, dim: 0.5, temp: 'cold' } }), [l] = buildModel(home(f)).lights, own = itemLights(f)[0];
    expect([l.x - 5000, l.y - 3000, l.z]).toEqual([-own.at[1], own.at[0], own.at[2]].map((v) => expect.closeTo(v, 3)));
    expect(l.half!.map(Math.round)).toEqual([-own.half![1], own.half![0], 0].map((v) => Math.round(v) + 0)); expect(l.power).toBeCloseTo(own.power / 2, 6); expect(l.shaded).toBe(true); expect(l.color).not.toBe(buildModel(home({ ...f, light: undefined })).lights[0].color);
    expect(buildModel(home({ ...f, light: { on: false, dim: 1, temp: 'warm' } })).lights).toHaveLength(0);
    // Several strips: each has a name of its own, and they know whose they are.
    const many = buildModel(home(item('tv', { led: 'halo' }))).lights; expect(new Set(many.map((q) => q.id)).size).toBe(many.length); expect(many.every((q) => q.item === 'f')).toBe(true);
  });

  it('stays in the file, and old projects stay as they were', () => {
    const d = home(item('kitchen-straight', { led: 'both' }), { ...item('sideboard'), id: 'g' }), back = migrateBuilding(JSON.parse(JSON.stringify(d)), () => 'new').data;
    expect(back.furniture[0].opt).toEqual({ led: 'both' }); expect(buildModel(back).lights).toEqual(buildModel(d).lights);
    // Nothing of the furniture shines by itself.
    const all = Object.keys(HIDDEN).map((kind, i) => ({ ...item(kind, undefined as never), id: `q${i}`, opt: undefined }));
    expect(buildModel(home(...all)).lights).toHaveLength(0);
  });
});

describe('lamps', () => {
  it('those of earlier versions shine as before until something is chosen', () => {
    for (const kind of Object.keys(LAMPS4)) {
      const list = itemLights(item(kind)), l = furn(kind).light!;
      expect(list.reduce((s, x) => s + x.power, 0), kind).toBeCloseTo(kind === 'spots' ? 0.6 : l.power, 5);
      for (const c of choices(kind)) for (const x of itemLights(item(kind, c))) sound(x, `${kind} ${JSON.stringify(c)}`);
    }
    // A track: one light at every head, and all lean the same way.
    const t = itemLights(item('spots', { n: 4, tilt: 30, aim: 'back' })), w = furn('spots').w;
    expect(t.map((l) => l.at[0])).toEqual(spotsAt(w, 4)); for (const l of t) { expect(l.dir![1]).toBeCloseTo(0.5, 5); expect(l.dir![2]).toBeCloseTo(-Math.cos(Math.PI / 6), 5); }
    expect(itemLights(item('led-strip', { dir: 'up' }))[0].dir).toEqual([0, 0, 1]);
  });

  it.each(LIGHTS61.map((x) => x.kind))('%s: in its box, for every choice and size', (kind) => {
    const it0 = furn(kind);
    expect(it0.kind).toBe(kind); expect(it0.cat).toBe('lighting'); expect(FURNITURE.filter((x) => x.kind === kind)).toHaveLength(1);
    expect(newFurniture('a', 'L0', kind, { x: 0, y: 0 }, 0, 'new').light?.on).toBe(true);
    for (const s of sizes(kind)) for (const c of choices(kind)) {
      const f = item(kind, c, s), say = `${kind} ${JSON.stringify(c)} ${JSON.stringify(s)}`, list = itemLights(f), parts = itemParts(f);
      expect(list.length, say).toBeGreaterThan(0);
      for (const l of list) { sound(l, say); expect(Math.abs(l.at[0]), say).toBeLessThanOrEqual(f.w / 2 + 1); expect(Math.abs(l.at[1]), say).toBeLessThanOrEqual(f.d / 2 + 90); expect(l.at[2], say).toBeGreaterThan(-40); expect(l.at[2], say).toBeLessThan(f.h + 60); }
      // What glows is part of the item, and the item keeps to its box.
      expect(parts.some((p) => p.c === 'lamp'), say).toBe(kind !== 'panel-lit');
      for (const p of parts) {
        const [x0, x1, y0, y1, z0, z1] = p.t === 'cyl' ? [p.cx - p.r, p.cx + p.r, p.cy - p.r, p.cy + p.r, p.z0, p.z1] : p.t === 'poly' ? [...[0, 1].flatMap((k) => [Math.min(...p.pts.map((q) => q[k])), Math.max(...p.pts.map((q) => q[k]))]), p.z0, p.z1] : [p.x0, p.x1, p.y0, p.y1, p.t === 'slice' ? Math.min(p.b0, p.b1) : p.z0, p.t === 'slice' ? Math.max(p.t0, p.t1) : p.z1];
        expect(x0, say).toBeGreaterThanOrEqual(-f.w / 2 - 8); expect(x1, say).toBeLessThanOrEqual(f.w / 2 + 8); expect(y0, say).toBeGreaterThanOrEqual(-f.d / 2 - 50); expect(y1, say).toBeLessThanOrEqual(f.d / 2 + 50);
        expect(z0, say).toBeGreaterThanOrEqual(-60); expect(z1, say).toBeLessThanOrEqual(f.h + 5); expect(z1 - z0, say).toBeGreaterThan(0);
      }
    }
    expect(optOf(item(kind))).toEqual(Object.fromEntries((it0.opts ?? []).map((o) => [o.key, o.def])));
  });

  it('a strip shines from right in front of its bar', () => {
    const f = item('led-cornice', { dir: 'up' }), [l] = itemLights(f), bar = itemParts(f).filter((p) => p.c === 'lamp').at(-1)!;
    expect(l.bar).toBe(true); expect(bar.t === 'box' && l.at[2] - (bar.z0 + bar.z1) / 2).toBeCloseTo(BAR, 5);
  });
});
