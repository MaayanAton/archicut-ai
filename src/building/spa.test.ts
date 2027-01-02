// 6.1: the spa tubs: shapes and heights, how they are set into the floor, the plan, the sections and the lamp.
import { describe, expect, it } from 'vitest';
import { v2 } from '../geometry/vec';
import { pointInPoly } from '../site/poly';
import { linAt } from '../site/prims';
import { holesOf } from '../render6/groundHoles';
import { newFurniture, newSlab } from './factories';
import { FURNITURE, LIBRARY, furn, itemParts, partBottom, partTop, type FurnOptValues } from './furniture';
import { emptyBuilding, migrateBuilding } from './migrate';
import { buildModel, type BPrim } from './model';
import { computeBSection } from './section';
import { spaAt, spaOf, spaRing, spaSeats, spaSteps } from './spa';
import { sunkHole, sunkOutline } from './sunken';
import type { Furniture } from './types';

const TUBS = ['jacuzzi-round', 'jacuzzi-square', 'jacuzzi-rect'];
const tub = (kind: string, opt?: FurnOptValues, o: Partial<Furniture> = {}) => newFurniture('t', 'L0', kind, v2(4000, 3000), 0, 'new', { ...(opt ? { opt } : {}), ...o });
const zs = (f: Furniture) => { const p = itemParts(f); return [Math.min(...p.map(partBottom)), Math.max(...p.map(partTop))]; };

describe('6.1 spa tubs', () => {
  it('offers a round, a square and a rectangular tub; the old raised spa stays for existing projects', () => {
    for (const k of TUBS) expect(LIBRARY.some((f) => f.kind === k)).toBe(true);
    expect(LIBRARY.some((f) => f.kind === 'spa-round')).toBe(false);
    expect(FURNITURE.some((f) => f.kind === 'spa-round')).toBe(true);
    expect(itemParts(newFurniture('o', 'L0', 'spa-round', v2(0, 0)))).toHaveLength(3);
  });

  it('fills its size, and stands on the floor, half in it or flush with it', () => {
    for (const k of TUBS) {
      const f = tub(k);
      for (const p of itemParts(f)) if (p.t === 'poly') for (const [x, y] of p.pts) { expect(Math.abs(x)).toBeLessThanOrEqual(f.w / 2 + 0.01); expect(Math.abs(y)).toBeLessThanOrEqual(f.d / 2 + 0.01); }
      expect(zs(f)).toEqual([0, 900]);
      expect(zs(tub(k, { set: 'half' }))).toEqual([-450, 450]);
      expect(zs(tub(k, { set: 'sunk' }))).toEqual([-860, 40]);
      expect(zs(tub(k, { set: 'sunk' }, { h: 1100 }))).toEqual([-1060, 40]);
    }
  });

  it('keeps rings inside each other for any size and rim', () => {
    for (const k of TUBS) for (const [w, d] of [[1500, 1500], [2200, 1600], [3600, 2400], [900, 900]]) for (const rim of [80, 400]) {
      const s = spaOf(k, w, d, 900, { rim });
      expect(s.rim).toBeLessThan(s.bench);
      expect(s.bench).toBeLessThan(Math.min(w, d) / 2);
      expect(s.floor).toBeLessThan(s.seat);
      expect(s.seat).toBeLessThan(s.water);
      expect(s.water).toBeLessThan(s.top);
      const poly = (i: number) => spaRing(s, i, 64).map(([x, y]) => v2(x, y));
      const outer = poly(0), mid = poly(s.rim), well = poly(s.bench);
      expect(mid.every((q) => pointInPoly(q, outer))).toBe(true);
      expect(well.every((q) => pointInPoly(q, mid))).toBe(true);
      for (const u of spaSteps(s, 40)) { const { p, n } = spaAt(s, u, s.rim), q = v2(p[0] + n[0] * 20, p[1] + n[1] * 20); expect(Math.hypot(...n)).toBeCloseTo(1, 6); expect(pointInPoly(q, mid)).toBe(true); }
    }
  });

  it('spreads the seats evenly and leaves the middle of the front open; four seats of a square tub sit in its corners', () => {
    const s = spaOf('jacuzzi-square', 2100, 2100, 900, { seats: 4 });
    for (const u of spaSeats(s)) { const [x, y] = spaAt(s, u, s.rim).p; expect(Math.abs(Math.abs(x) - Math.abs(y))).toBeLessThan(1); }
    for (const k of TUBS) for (let n = 2; n <= 8; n++) {
      const t = spaOf(k, 2800, 2100, 900, { seats: n }), seats = spaSeats(t);
      expect(seats).toHaveLength(n);
      expect(Math.min(...seats.map((u) => { const [x, y] = spaAt(t, u, t.rim).p; return Math.hypot(x, y + t.d / 2 - t.rim); }))).toBeGreaterThan(300);
    }
  });

  it('a sunken tub opens the slab, the ground and the earth in a section; a raised one does not', () => {
    const flatIn = (ps: BPrim[], x: number, y: number) => ps.some((p) => p.t === 'prism' && pointInPoly(v2(x, y), p.poly) && !(p.holes ?? []).some((h) => pointInPoly(v2(x, y), h)));
    const d = emptyBuilding('L0');
    d.slabs = [newSlab('s', 'L0', 'floor', [v2(0, 0), v2(8000, 0), v2(8000, 6000), v2(0, 6000)], d.levels[0])];
    const section = (dd: typeof d) => computeBSection(dd, buildModel(dd), { id: 'x', label: 'A', mode: 'section', a: v2(-1000, 3000), b: v2(9000, 3000), side: 1, depth: 9000, showDims: true, showLevels: true, showFurniture: true })!;
    for (const k of TUBS) {
      expect(sunkHole(tub(k))).toBeNull();
      for (const set of ['half', 'sunk']) {
        const f = tub(k, { set }, { rot: 30 }), dd = { ...d, furniture: [f] }, h = sunkHole(f)!, slab = buildModel(dd).solids.find((s) => s.type === 'slab')!;
        expect(flatIn(slab.prims, 4000, 3000)).toBe(false);
        expect(flatIn(slab.prims, 500, 500)).toBe(true);
        // The body fills its opening: no gap around it.
        const s = spaOf(k, f.w, f.d, f.h, { set });
        expect(f.w / 2 - h.hw).toBeGreaterThan(s.clad);
        expect(sunkOutline(f)!.length).toBeGreaterThan(20);
        expect(holesOf(dd)).toHaveLength(1);
        const r = section(dd);
        expect(r.pits).toHaveLength(1);
        expect(r.pits[0].z).toBe(set === 'sunk' ? -860 : -450);
        expect(r.cut.some((c) => c.role === 'water')).toBe(true);
      }
      const up = { ...d, furniture: [tub(k)] };
      expect(section(up).pits).toHaveLength(0);
      expect(flatIn(buildModel(up).solids.find((s) => s.type === 'slab')!.prims, 4000, 3000)).toBe(true);
    }
  });

  it('is drawn as water with a lamp under it: blue by default, dimmed and coloured like any light', () => {
    for (const set of ['raised', 'half', 'sunk']) {
      const f = tub('jacuzzi-round', { set }), d = { ...emptyBuilding('L0'), furniture: [f] }, m = buildModel(d), s = spaOf(f.kind, f.w, f.d, f.h, { set });
      const water = m.solids[0].prims.find((p) => p.role === 'water')!;
      expect(water.color).toBe(f.color3);
      expect(water.t === 'prism' && linAt(water.z1, v2(0, 0))).toBe(s.water);
      const l = m.lights[0];
      expect(l.z).toBeGreaterThan(s.seat);
      expect(l.z).toBeLessThan(s.water);
      expect(l.color).toBe('#8fdcff');
      expect(l.range).toBeGreaterThan(1000);
    }
    const off = tub('jacuzzi-rect', undefined, { light: { on: false, dim: 1, temp: 'warm' } });
    expect(buildModel({ ...emptyBuilding('L0'), furniture: [off] }).lights).toHaveLength(0);
    const warm = tub('jacuzzi-rect', undefined, { light: { on: true, dim: 0.5, temp: 'warm' } }), l = buildModel({ ...emptyBuilding('L0'), furniture: [warm] }).lights[0];
    expect(l.color).toBe('#ffd7a8');
    expect(l.power).toBeCloseTo(furn(warm.kind).light!.power / 2, 6);
  });

  it('keeps all its settings when a project is saved and loaded, and ignores broken ones', () => {
    const f = tub('jacuzzi-rect', { set: 'sunk', bub: 85, seats: 7, rim: 240, rimAs: 'clad' }, { color3: '#3f8fc9', w: 3200 });
    const { data: d, dropped } = migrateBuilding(JSON.parse(JSON.stringify({ ...emptyBuilding('L0'), furniture: [f] })), () => 'n');
    expect(dropped).toBe(0);
    expect(d.furniture[0]).toEqual(f);
    const bad = tub('jacuzzi-round', { set: 'wrong', bub: 900, seats: 50, rim: -5 });
    expect(zs(bad)).toEqual([0, 900]);
    for (const p of itemParts(bad)) if (p.t === 'poly') expect(p.pts.flat().every(Number.isFinite)).toBe(true);
  });
});
