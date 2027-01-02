// The plants as items of the building library: their drawings stay inside their size, pots and planters can hold other
// plants, and planters of older projects look and measure as before.
import { describe, expect, it } from 'vitest';
import { furn, FURNITURE, optOf, type Part } from './furniture';
import { newFurniture } from './factories';
import { GARDEN_PLANTS, IN_A_BOX, IN_A_POT, PLANT_ITEMS, POT_PLANTS } from './plants61';
import { designOf } from '../library/designs';
import { v2 } from '../geometry/vec';

const box = (parts: Part[]) => {
  let x = 0, y = 0, lo = Infinity, hi = -Infinity;
  for (const p of parts) {
    if (p.t === 'cyl') { x = Math.max(x, Math.abs(p.cx) + p.r); y = Math.max(y, Math.abs(p.cy) + p.r); }
    else if (p.t === 'poly') for (const [a, b] of p.pts) { x = Math.max(x, Math.abs(a)); y = Math.max(y, Math.abs(b)); }
    else if (p.t === 'box') { x = Math.max(x, Math.abs(p.x0), Math.abs(p.x1)); y = Math.max(y, Math.abs(p.y0), Math.abs(p.y1)); }
    if (p.t !== 'slice') { lo = Math.min(lo, p.z0); hi = Math.max(hi, p.z1); }
  }
  return { x, y, lo, hi };
};

describe('6.1 plants of the building library', () => {
  it('every garden plant is an item of its own with a Hebrew name, once', () => {
    expect(PLANT_ITEMS).toHaveLength(18);
    expect(new Set(GARDEN_PLANTS.map((p) => p.kind)).size).toBe(GARDEN_PLANTS.length);
    for (const p of GARDEN_PLANTS) {
      expect(FURNITURE.filter((f) => f.kind === p.kind), p.kind).toHaveLength(1);
      expect(furn(p.kind).cat, p.kind).toBe('outdoor');
      expect(furn(p.kind).label, p.kind).toMatch(/[א-ת]{2}/);
      expect(designOf(newFurniture('x', 'l', p.kind, v2(0, 0))), p.kind).toBeUndefined();
    }
  });

  it('the plan and the section of a plant fill its size and never leave it', () => {
    for (const it of PLANT_ITEMS) for (const k of [1, 0.5, 2]) {
      const w = it.w * k, d = it.d * k, h = it.h * k, b = box(it.parts(w, d, h));
      expect(b.x, it.kind).toBeLessThanOrEqual(w / 2 + 0.5); expect(b.y, it.kind).toBeLessThanOrEqual(d / 2 + 0.5);
      expect(b.x, it.kind).toBeGreaterThan(w * 0.4);
      expect(Math.abs(b.hi - h), it.kind).toBeLessThan(0.5); expect(Math.abs(b.lo), it.kind).toBeLessThan(0.5);
      for (const [x1, y1, x2, y2] of it.lines?.(w, d, {}) ?? []) expect(Math.max(Math.hypot(x1, y1), Math.hypot(x2, y2)), it.kind).toBeLessThanOrEqual(Math.hypot(w, d) / 2);
    }
  });

  it('pots and planters can hold another plant; what is unknown falls back to the usual one', () => {
    for (const [kind, def, list] of [['plant', 'areca', IN_A_POT], ['plant-small', 'leaves', IN_A_POT], ['plant-large', 'ficus', IN_A_POT], ['planter', 'leaves', IN_A_POT], ['planter-box', 'shrubs', IN_A_BOX]] as const) {
      const o = furn(kind).opts?.find((x) => x.key === 'plant');
      expect(o?.def, kind).toBe(def);
      expect(o?.choices?.map((c) => c.v), kind).toEqual(list);
      expect(o?.choices?.every((c) => c.label === POT_PLANTS[c.v as keyof typeof POT_PLANTS] && /[א-ת]/.test(c.label)), kind).toBe(true);
      const f = newFurniture('x', 'l', kind, v2(0, 0));
      expect(optOf(f).plant, kind).toBe(def);
      expect(optOf({ ...f, opt: { plant: 'cactus' } }).plant, kind).toBe(kind === 'planter-box' ? 'shrubs' : 'cactus');
      expect(optOf({ ...f, opt: { plant: 'from-the-future' } }).plant, kind).toBe(def);
    }
  });

  it('a planter of a usual size is drawn as before, and a low or a high one keeps to its height', () => {
    const it0 = furn('planter-box');
    expect(it0.parts(1200, 450, 900)[0]).toMatchObject({ z0: 0, z1: 500 });
    for (const h of [500, 900, 1600]) expect(Math.abs(box(it0.parts(1200, 450, h)).hi - h)).toBeLessThan(h * 0.12);
  });
});
