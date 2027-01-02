// 6.1: kitchens divided into real units, options of kitchens and beds, bed linen that stays with its mattress.
import { describe, expect, it } from 'vitest';
import { furn, itemParts, optOf, type FurnOptValues, type Part } from './furniture';
import { newFurniture } from './factories';
import { emptyBuilding, migrateBuilding } from './migrate';
import { frontParts, FRONT_OPT, HANDLE_OPT, kitchenLook, kitchenPlan, L_OPTS, PLINTH, STRAIGHT_OPTS, tallFronts, tallParts, topHoles, turnPoint, U_OPTS, upperModules, baseFronts, runModules, type KitchenKind, type TallKind } from './kitchen61';
import { ACCENTS, BED_OPTS, MATTRESS } from './beds61';
import { DESIGNS } from '../library/designs';

const KITCHENS: [KitchenKind, number, number, number][] = [['kitchen-straight', 3600, 600, 900], ['kitchen-straight', 1700, 600, 900], ['kitchen-straight', 6200, 650, 920], ['kitchen-l', 3200, 2400, 900], ['kitchen-l', 1900, 1700, 900], ['kitchen-u', 3000, 2600, 900], ['kitchen-u', 2300, 2000, 880], ['kitchen-base', 600, 600, 900], ['kitchen-drawers', 900, 600, 900], ['island', 1800, 900, 900], ['peninsula', 1800, 700, 900]];
/** The box around a part. */
function box(p: Part) {
  const pts: [number, number][] = p.t === 'poly' ? p.pts : p.t === 'cyl' ? [[p.cx - p.r, p.cy - p.r], [p.cx + p.r, p.cy + p.r]] : [[p.x0, p.y0], [p.x1, p.y1]], x = pts.map((q) => q[0]), y = pts.map((q) => q[1]);
  return { x0: Math.min(...x), x1: Math.max(...x), y0: Math.min(...y), y1: Math.max(...y), z0: p.t === 'slice' ? Math.min(p.b0, p.b1) : p.z0, z1: p.t === 'slice' ? Math.max(p.t0, p.t1) : p.z1 };
}
const values = (key: string) => [...STRAIGHT_OPTS, ...L_OPTS, ...U_OPTS].find((o) => o.key === key)!.choices!.map((c) => c.v);

describe('6.1 kitchens are divided into units', () => {
  it('the units of a run lie side by side, without gaps, for every size and side', () => {
    for (const [k, w, d, h] of KITCHENS) for (const side of ['left', 'right']) for (const r of kitchenPlan(k, w, d, h, { side }).runs) {
      const m = runModules(r);
      expect(m.length, `${k} ${w}`).toBeGreaterThan(0);
      expect(m[0].x0).toBeCloseTo(r.f0, 3); expect(m[m.length - 1].x1).toBeCloseTo(r.f1, 3);
      for (let i = 1; i < m.length; i++) expect(m[i].x0, `${k} ${w} unit ${i}`).toBeCloseTo(m[i - 1].x1, 3);
      for (const q of m) expect(q.x1 - q.x0, `${k} ${w} ${q.kind}`).toBeGreaterThan(20);
      // The oven stands under the hob, the sink over its own unit.
      if (r.hob !== null) expect(m.some((q) => q.x0 <= r.hob! && q.x1 >= r.hob!)).toBe(true);
      if (r.sink !== null) expect(m.some((q) => q.kind === 'sink' && q.x0 <= r.sink! && q.x1 >= r.sink!), `${k} ${w}`).toBe(true);
    }
  });
  it('the wall units cover their run as well', () => {
    for (const [a, b, hob] of [[-1800, 1800, 600], [-900, 900, null], [0, 2600, 1300]] as const) {
      const m = upperModules(a, b, hob);
      expect(m[0].x0).toBeCloseTo(a, 3); expect(m[m.length - 1].x1).toBeCloseTo(b, 3);
      for (let i = 1; i < m.length; i++) expect(m[i].x0).toBeCloseTo(m[i - 1].x1, 3);
    }
  });
  it('fronts do not overlap and stay between the plinth and the worktop', () => {
    const r = kitchenPlan('kitchen-straight', 3600, 600, 900).runs[0];
    for (const handle of values('handle')) {
      const f = baseFronts(runModules(r), 900, handle as never);
      for (const q of f) { expect(q.z0).toBeGreaterThanOrEqual(PLINTH - 0.01); expect(q.z1).toBeLessThanOrEqual(860.01); expect(q.x1).toBeGreaterThan(q.x0); }
      for (let i = 0; i < f.length; i++) for (let j = i + 1; j < f.length; j++) {
        const x = Math.min(f[i].x1, f[j].x1) - Math.max(f[i].x0, f[j].x0), z = Math.min(f[i].z1, f[j].z1) - Math.max(f[i].z0, f[j].z0);
        expect(x > 0.5 && z > 0.5, `${handle}: ${JSON.stringify([f[i], f[j]])}`).toBe(false);
      }
      expect(frontParts(f, r.y, handle as never, 'base', 3).length).toBeGreaterThanOrEqual(f.length);
    }
  });
  it('sinks and hobs are cut inside the worktop', () => {
    for (const [k, w, d, h] of KITCHENS) for (const bowls of values('bowls')) {
      const { runs, top } = kitchenPlan(k, w, d, h, { bowls }), xs = top.map((p) => p[0]), ys = top.map((p) => p[1]);
      for (const hole of topHoles(runs, kitchenLook({ bowls }))) for (const [x, y] of hole) {
        expect(x).toBeGreaterThan(Math.min(...xs)); expect(x).toBeLessThan(Math.max(...xs)); expect(y).toBeGreaterThan(Math.min(...ys)); expect(y).toBeLessThan(Math.max(...ys));
      }
    }
  });
  it('a run on another wall is turned, never mirrored', () => {
    for (const turn of ['x', 'yl', 'yr', 'back'] as const) {
      const t = turnPoint({ turn, y: -300, d: 600 } as never), o = t(0, 0), a = t(100, 0), b = t(0, 100);
      expect((a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), turn).toBeCloseTo(10000, 3);
    }
  });
  it('choosing the other side mirrors the kitchen', () => {
    const l = kitchenPlan('kitchen-straight', 3600, 600, 900, { side: 'left' }).runs[0], r = kitchenPlan('kitchen-straight', 3600, 600, 900, { side: 'right' }).runs[0];
    expect(l.sink! + r.sink!).toBeCloseTo(0, 3); expect(Math.sign(l.sink!)).toBe(-1);
  });
});

describe('6.1 kitchen items in the plan and in elevations', () => {
  const all = (k: string): FurnOptValues[] => { const it = furn(k), out: FurnOptValues[] = [{}]; for (const o of it.opts ?? []) for (const c of o.choices ?? []) out.push({ [o.key]: c.v }); return out; };
  it('every option keeps the parts inside the item, apart from what is meant to stand out', () => {
    for (const k of ['kitchen-straight', 'kitchen-l', 'kitchen-u', 'kitchen-base', 'kitchen-drawers', 'kitchen-tall', 'kitchen-upper', 'island', 'peninsula', 'pantry', 'cooktop']) {
      const it = furn(k); expect(it.kind, k).toBe(k);
      for (const opt of all(k)) {
        const f = { ...newFurniture('a', 'L', k, { x: 0, y: 0 }, 0, 'new'), opt }, p = itemParts(f);
        expect(p.length, `${k} ${JSON.stringify(opt)}`).toBeGreaterThan(0);
        for (const q of p) { const b = box(q), over = k === 'island' || k === 'peninsula' ? 21 : 1; /* their worktop has always stood out by 2 cm */ expect(b.x0, k).toBeGreaterThanOrEqual(-f.w / 2 - over); expect(b.x1, k).toBeLessThanOrEqual(f.w / 2 + over); expect(b.y0, k).toBeGreaterThanOrEqual(-f.d / 2 - 60); expect(b.y1, k).toBeLessThanOrEqual(f.d / 2 + (k === 'island' ? 25 : 1)); expect(b.z1).toBeGreaterThan(b.z0); expect([b.x0, b.y1, b.z1].every(Number.isFinite)).toBe(true); }
      }
    }
  });
  it('the tall unit has what was chosen', () => {
    for (const t of ['oven', 'micro', 'fridge', 'pantry'] as TallKind[]) {
      const f = tallFronts(-300, 300, 2200, t);
      expect(f.some((q) => q.kind === 'oven'), t).toBe(t === 'oven' || t === 'micro'); expect(f.some((q) => q.kind === 'micro')).toBe(t === 'micro');
      expect(tallParts(600, 600, 2200, t, 'bar').length).toBeGreaterThan(f.length);
    }
  });
  it('unknown choices fall back, and a kitchen of an older project keeps its look and size', () => {
    expect(kitchenLook(optOf({ kind: 'kitchen-straight', opt: { front: 'x', handle: 'y', upper: 'z', hob: 1, tap: 'q' } }))).toEqual(kitchenLook());
    expect(optOf({ kind: 'kitchen-straight', opt: { front: 'nope' } }).front).toBe(FRONT_OPT.def);
    const d = emptyBuilding('L1'); d.furniture.push({ ...newFurniture('k', 'L1', 'kitchen-l', { x: 0, y: 0 }, 0, 'new'), opt: undefined, w: 3111, d: 2222 });
    const back = migrateBuilding(JSON.parse(JSON.stringify(d)), () => 'n').data.furniture[0];
    expect([back.w, back.d, back.h]).toEqual([3111, 2222, 900]); expect(optOf(back)).toMatchObject({ front: 'flat', handle: HANDLE_OPT.def, splash: 'none', upper: 'closed' });
  });
  it('new kitchens start with cladding on the wall', () => {
    expect(newFurniture('k', 'L1', 'kitchen-straight', { x: 0, y: 0 }, 0, 'new').opt).toMatchObject({ splash: 'full' });
    expect(newFurniture('c', 'L1', 'chair', { x: 0, y: 0 }, 0, 'new').opt).toBeUndefined();
  });
});

describe('6.1 made beds', () => {
  it('every bed of the library has its mattress, inside the model', () => {
    const beds = DESIGNS.filter((x) => x.kinds.some((k) => /^bed-(single|double|queen|king|kids|bunk)$/.test(k)));
    expect(beds.length).toBeGreaterThan(8); expect(Object.keys(MATTRESS).sort()).toEqual(beds.map((x) => x.id).sort());
    for (const x of beds) for (const m of MATTRESS[x.id]) {
      expect(m.x0, x.id).toBeGreaterThanOrEqual(-x.w / 2); expect(m.x1).toBeLessThanOrEqual(x.w / 2); expect(m.y0).toBeGreaterThanOrEqual(-x.d / 2); expect(m.y1).toBeLessThanOrEqual(x.d / 2);
      expect(m.x1 - m.x0).toBeGreaterThan(800); expect(m.y1 - m.y0).toBeGreaterThan(1700); expect(m.top).toBeLessThan(x.h); expect(m.side).toBeLessThan(m.top);
    }
  });
  it('the linen can be chosen for beds with a design too; old beds are made without a blanket', () => {
    for (const k of ['bed-single', 'bed-double', 'bed-queen', 'bed-king', 'bed-kids', 'bed-bunk']) { expect(furn(k).opts!.slice(0, BED_OPTS.length), k).toEqual(BED_OPTS); expect(optOf({ kind: k })).toMatchObject({ linen: 'made', accent: 'auto' }); }
    expect(BED_OPTS.every((o) => o.design)).toBe(true);
    expect(newFurniture('b', 'L1', 'bed-double', { x: 0, y: 0 }, 0, 'new').opt).toMatchObject({ linen: 'throw' });
    expect(BED_OPTS[1].choices!.filter((c) => c.v !== 'auto').map((c) => c.v).sort()).toEqual(Object.keys(ACCENTS).sort());
  });
});
