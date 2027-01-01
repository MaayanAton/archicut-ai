import { beforeAll, describe, expect, it } from 'vitest';
import type { Vec2 } from '../geometry/vec';
import { emptySite, migrateSite } from '../site/migrate';
import { makeElement } from '../site/library';
import { pointInPoly } from '../site/poly';
import { AROUND_KINDS } from '../town/around';
import { AROUND_LABELS, AROUND_SIZES, AROUND_USUAL, cleanAround } from './around61';
import { demoApartment, demoHouse, demoRenovation } from './demo';
import { demoLuxuryHouse, demoModernApartment } from './demo4';
import { demoSeasideHouse } from './demo6';
import { emptyBuilding, migrateBuilding } from './migrate';
import { buildModel } from './model';
import { houseSeen, levelSite, outsideOf, usualSide } from './outside';
import type { AroundSettings, BuildingData } from './types';

const make = (f: (id: () => string) => BuildingData): BuildingData => { let n = 0; return f(() => `t${n++}`); };
const withAround = (d: BuildingData, o: Partial<AroundSettings> = {}): BuildingData => ({ ...d, around: { ...AROUND_USUAL, size: 1, ...o } });
const see = (d: BuildingData) => outsideOf(d, buildModel(d, 'proposed'));
const inAny = (p: Vec2, polys: Vec2[][]) => polys.some((g) => pointInPoly(p, g));
const cars = (els: { kind: string }[]) => els.filter((e) => e.kind.startsWith('car')).length;

describe('6.1 what lies outside a house', () => {
  let sea: BuildingData, two: BuildingData;
  beforeAll(() => { sea = make(demoSeasideHouse); two = make(demoHouse); });

  it('is nothing until it is asked for: older projects stay as they are', () => {
    for (const f of [demoApartment, demoHouse, demoRenovation, demoModernApartment, demoLuxuryHouse, demoSeasideHouse]) { const d = make(f); expect(d.around).toBeUndefined(); expect(d.yard).toBeUndefined(); expect(see(d)).toBeNull(); }
    expect(see({ ...two, around: { ...AROUND_USUAL, on: false, garden: false } })).toBeNull();
  });

  it('puts streets and houses around every house, never on its plot', () => {
    for (const [d, kind] of [[sea, 'villas'], [two, 'stone'], [two, 'rows'], [make(demoLuxuryHouse), 'village'], [make(demoApartment), 'flats'], [make(demoRenovation), 'city']] as const) {
      const o = see(withAround(d, { kind }))!, els = o.around!.made.elements, seen = houseSeen(d, buildModel(d, 'proposed'));
      expect(els.length).toBeGreaterThan(60); expect(els.some((e) => e.kind === 'road')).toBe(true); expect(els.filter((e) => e.kind.startsWith('house')).length).toBeGreaterThan(2);
      for (const e of els) if (e.kind.startsWith('house') && e.geom.type === 'point') { const q = e.geom.p, w = e.params.w / 2, h = e.params.d / 2, c = Math.cos((e.geom.rot * Math.PI) / 180), s = Math.sin((e.geom.rot * Math.PI) / 180);
        for (const [x, y] of [[-w, -h], [w, -h], [w, h], [-w, h]]) { const p = { x: q.x + c * x - s * y, y: q.y + s * x + c * y }; expect(inAny(p, seen.walls)).toBe(false); expect(pointInPoly(p, o.lot)).toBe(false); } }
      // The street runs on its side of the plot.
      const ramps = o.garden.filter((e) => e.kind === 'curb-ramp').length;
      expect(o.around!.model.items.length).toBe(els.length + ramps); if (ramps) expect([...o.around!.model.terrain.streets!.streets.values()].flatMap((s) => s.ramps).length).toBeGreaterThan(0); expect(new Set(els.map((e) => e.id)).size).toBe(els.length);
    }
  }, 30000);

  it('keeps the garden off the house, its terraces and its pool', () => {
    for (const d of [sea, two]) for (const seed of [1, 2]) {
      const o = see(withAround(d, { seed }))!;
      expect(o.garden.length).toBeGreaterThan(8); expect(o.own!.items.length).toBe(o.garden.length);
      for (const e of o.garden) if (e.geom.type === 'point' && /^(tree|palm|shrub|agave|flowers|car)/.test(e.kind)) expect(inAny(e.geom.p, o.covered)).toBe(false);
    }
  }, 30000);

  it('gives the same objects while a wall moves inside, and others when the house grows', () => {
    const d = withAround(two), a = see(d)!, b = see({ ...d, rooms: d.rooms.map((r) => ({ ...r, name: 'x' })) })!;
    expect(b.around!.made).toBe(a.around!.made); expect(b.own).toBe(a.own);
    const c = see(withAround(two, { seed: 5 }))!; expect(c.around!.made).not.toBe(a.around!.made);
    expect(see(d)!.around!.made).toBe(a.around!.made);
    // The same numbers in another visit give the same neighbourhood.
    expect(JSON.stringify(see(withAround(two, { seed: 5 }))!.around!.made.elements)).toBe(JSON.stringify(c.around!.made.elements));
  }, 30000);

  it('is the same object as long as nothing outside changed, so that a view does not build it again', () => {
    const d = withAround(two), a = see(d)!;
    expect(see({ ...d, name: 'other', rooms: d.rooms.map((r) => ({ ...r, name: 'y' })) } as BuildingData)).toBe(a);
    expect(see({ ...d, around: { ...d.around!, hide: false } })).toBe(a);
    expect(see({ ...d, around: { ...d.around!, garden: false } })).not.toBe(a);
  }, 20000);

  it('puts the street where the entrance looks, and never between the house and the water', () => {
    const side = (d: BuildingData) => usualSide(d, buildModel(d, 'proposed')), door = houseSeen(two, buildModel(two, 'proposed')).door!;
    const s = side(two), a = (s * Math.PI) / 180; expect([-90, 0, 90, 180]).toContain(s); expect(Math.cos(a) * door.out.x + Math.sin(a) * door.out.y).toBeGreaterThan(0.7);
    expect(side({ ...two, viz: { ...two.viz, landscape: 'sea', viewDir: s } })).not.toBe(s);
    expect(side({ ...two, viz: { ...two.viz, landscape: 'forest', viewDir: s } })).toBe(s);
    expect([-90, 0, 90, 180]).toContain(side(emptyBuilding('l')));
  }, 20000);

  it('leaves the sea open', () => {
    const d = withAround({ ...sea, viz: { ...sea.viz, landscape: 'sea', viewDir: 90 } }), o = see(d)!, C = o.lot.reduce((s, p) => ({ x: s.x + p.x / o.lot.length, y: s.y + p.y / o.lot.length }), { x: 0, y: 0 });
    for (const e of o.around!.made.elements) if (e.kind.startsWith('house') && e.geom.type === 'point') { const q = e.geom.p; expect(q.y - C.y > 25000 && Math.abs(q.x - C.x) < 12000).toBe(false); }
  }, 20000);

  it('shows what the owner drew in place of the garden that was made', () => {
    const tree = makeElement('tree-olive', { type: 'point', p: { x: -30000, y: 0 }, rot: 0 }, 'mine'), d = { ...withAround(two), yard: [tree] }, o = see(d)!;
    expect(o.garden).toHaveLength(0); expect(o.yard).toEqual([tree]); expect(o.own!.items.map((x) => x.e.id)).toEqual(['mine']);
    const alone = see({ ...two, yard: [tree] })!; expect(alone.around).toBeNull(); expect(alone.own!.items).toHaveLength(1);
  }, 20000);

  it('keeps a garden with a style when the neighbours change, and makes another one when asked', () => {
    const garden = (a: Partial<AroundSettings>) => see(withAround(two, { on: false, look: 'med', ...a }))!.garden;
    const one = garden({});
    expect(one.some((e) => e.kind === 'urn' || e.kind === 'shrub-lavender')).toBe(true);
    expect(garden({ seed: 9 })).toBe(one); expect(garden({ turn: 1 })).not.toEqual(one); expect(garden({ look: 'dry' }).some((e) => e.kind === 'lawn')).toBe(false); expect(garden({ look: undefined }).some((e) => e.kind === 'lawn')).toBe(true);
  });
  it('sits on the ground of the project', () => {
    const d = withAround({ ...two, groundLevel: -450 }), o = see(d)!;
    expect(cars(o.garden)).toBeGreaterThan(0); expect(o.own!.items.find((x) => x.e.kind.startsWith('car'))!.s.car!.z).toBeCloseTo(-450, 0);
    expect(o.around!.model.terrain.z({ x: 90000, y: 90000 })).toBe(-450); expect(levelSite([], -450).terrain.base).toBe(-450);
  }, 20000);

  it('has a name for every kind and size', () => {
    for (const k of AROUND_KINDS) { expect(AROUND_LABELS[k].label).toMatch(/[א-ת]/); expect(AROUND_LABELS[k].hint).toMatch(/[א-ת]/); }
    expect(AROUND_SIZES.map((s) => s.v)).toEqual([1, 2, 3]);
  });
});

describe('6.1 saving what lies outside', () => {
  const back = (d: unknown) => { let n = 0; return migrateBuilding(JSON.parse(JSON.stringify(d)), () => `n${n++}`).data; };
  it('comes back as it was saved', () => {
    const d = emptyBuilding('l'), tree = makeElement('tree-oak', { type: 'point', p: { x: 1, y: 2 }, rot: 0 }, 'a'), path = makeElement('path', { type: 'line', pts: [{ x: 0, y: 0 }, { x: 5, y: 5 }], curved: true }, 'b', { params: { width: 1500 } });
    const x = back({ ...d, around: { ...AROUND_USUAL, kind: 'city', size: 3, side: 180, seed: 77, plan: false }, yard: [tree, path] });
    expect(x.around).toEqual({ on: true, kind: 'city', size: 3, side: -180, seed: 77, garden: true, plan: false }); expect('hide' in x.around!).toBe(false);
    expect(back({ ...d, around: { ...AROUND_USUAL, look: 'flowers', turn: 3 } }).around).toEqual({ ...AROUND_USUAL, look: 'flowers', turn: 3 }); expect(back({ ...d, around: { ...AROUND_USUAL, look: 'castle', turn: -2 } }).around).toEqual(AROUND_USUAL);
    expect(back({ ...d, around: { ...AROUND_USUAL, hide: false } }).around!.hide).toBe(false); expect('hide' in back({ ...d, around: { ...AROUND_USUAL, hide: true } }).around!).toBe(false); expect(x.yard).toEqual([tree, { ...path, params: { ...makeElement('path', path.geom, 'b').params, ...path.params } }]);
  });
  it('adds nothing to a project without it', () => { const x = back(emptyBuilding('l')); expect('around' in x).toBe(false); expect('yard' in x).toBe(false); });
  it('drops what cannot be read and keeps the rest', () => {
    const d = emptyBuilding('l'), ok = makeElement('shrub', { type: 'point', p: { x: 0, y: 0 }, rot: 0 }, 'ok');
    const x = back({ ...d, around: { on: true, kind: 'castle', size: 9, side: 'x', seed: -4 }, yard: [ok, { id: 'bad' }, 7, { ...ok, id: 'bad2', geom: { type: 'point' } }] });
    expect(x.yard).toHaveLength(1); expect(x.around).toEqual({ on: true, kind: 'villas', size: 3, side: -90, seed: 0, garden: false });
    expect('around' in back({ ...d, around: 5 })).toBe(false); expect('yard' in back({ ...d, yard: [] })).toBe(false); expect(cleanAround(null)).toBeNull();
  });
  it('reads the elements of a site as before', () => {
    const s = emptySite(), e = makeElement('bench', { type: 'point', p: { x: 0, y: 0 }, rot: 30 }, 'e');
    const r = migrateSite({ ...s, elements: [e, { id: 1 }] }); expect(r.dropped).toBe(1); expect(r.data.elements).toEqual([e]);
  });
});
