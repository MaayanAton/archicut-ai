// 6.1: the furniture library: every design has its item, its materials and a drawing for the plan, and fills the size of its
// item the way furniture is made. (The files themselves are checked in scripts/library/library.test.mjs.)
import { describe, expect, it } from 'vitest';
import { furn, isKnownFurniture } from '../building/furniture';
import { DESIGNS, DESIGN_STYLES, designById, designLight, designOf, designParts, designPatch, designSize, designsFor, fitDesign } from './designs';

describe('6.1 the furniture library', () => {
  it('has about two hundred designs; each one with a Hebrew name, an item and materials', () => {
    expect(DESIGNS.length).toBeGreaterThan(190);
    expect(new Set(DESIGNS.map((x) => x.id)).size).toBe(DESIGNS.length);
    for (const x of DESIGNS) {
      expect(x.label, x.id).toMatch(/[א-ת]{2}/);
      expect(x.kinds.length && x.kinds.every(isKnownFurniture), x.id).toBe(true);
      expect(x.slots.length, x.id).toBeGreaterThan(0);
      expect(x.slots.length, x.id).toBeLessThanOrEqual(3);
      for (const s of x.slots) { expect(s.color, x.id).toMatch(/^#[0-9a-f]{6}$/); expect(s.label, x.id).toMatch(/[א-ת]/); }
      expect(Math.min(x.w, x.d, x.h), x.id).toBeGreaterThan(0);
      for (const t of x.styles) expect(DESIGN_STYLES.some((s) => s.id === t), `${x.id} ${t}`).toBe(true);
    }
  });

  it('a design belongs to an item only when it is made for its kind', () => {
    expect(designOf({ kind: 'sofa-3', model: 'sofa-loft' })?.id).toBe('sofa-loft');
    expect(designOf({ kind: 'bed-king', model: 'sofa-loft' })).toBeUndefined();
    expect(designOf({ kind: 'sofa-3', model: 'from-the-future' })).toBeUndefined();
    expect(designOf({ kind: 'sofa-3' })).toBeUndefined();
    expect(designsFor('sofa-3').length).toBeGreaterThanOrEqual(8);
    expect(designsFor('stair-spiral')).toEqual([]);
  });

  it('the drawing of a design stays inside its item, whatever the size, mirrored or not', () => {
    for (const x of DESIGNS) for (const [k, flip] of [[1, false], [1.4, true], [0.75, false]] as const) {
      const w = x.w * k, d = x.d, h = x.h * (k > 1 ? 1.1 : 1);
      for (const p of designParts(x, w, d, h, flip)) {
        if (p.t !== 'poly') continue;
        for (const [a, b] of p.pts) { expect(Math.abs(a), x.id).toBeLessThanOrEqual(w / 2 + 2); expect(Math.abs(b), x.id).toBeLessThanOrEqual(d / 2 + 2); }
        expect(p.z0, x.id).toBeGreaterThanOrEqual(-1);
        expect(p.z1, x.id).toBeLessThanOrEqual(h + 1);
        expect(p.z1, x.id).toBeGreaterThan(p.z0);
      }
    }
  });
});

describe('6.1 a design in the size of its item', () => {
  it('ends exactly at the sides of the item and never folds back', () => {
    for (const x of DESIGNS) for (const k of [0.7, 1, 1.5]) {
      const W = x.w * k, D = x.d * k, H = x.h * k, f = fitDesign(x, W, D, H);
      expect(f.x(-x.w / 2), x.id).toBeCloseTo(-W / 2, 3); expect(f.x(x.w / 2), x.id).toBeCloseTo(W / 2, 3);
      expect(f.y(x.d / 2), x.id).toBeCloseTo(D / 2, 3); expect(f.z(0), x.id).toBeCloseTo(0, 3); expect(f.z(x.h), x.id).toBeCloseTo(H, 3);
      for (let i = 0; i < 20; i++) { const a = -x.w / 2 + (x.w * i) / 20, b = a + x.w / 20; expect(f.x(b), x.id).toBeGreaterThan(f.x(a)); }
      for (let i = 0; i < 20; i++) expect(f.z((x.h * (i + 1)) / 20), x.id).toBeGreaterThan(f.z((x.h * i) / 20));
    }
  });

  it('a longer sofa keeps the width of its arms; mirroring turns left into right', () => {
    const x = designById('sofa-loft')!, f = fitDesign(x, x.w + 800, x.d, x.h);
    expect(f.x(-x.w / 2 + 200) + (x.w + 800) / 2).toBeCloseTo(200, 3);
    expect(f.kx(0)).toBeGreaterThan(1.2);
    const m = fitDesign(x, x.w, x.d, x.h, true);
    expect(m.x(300)).toBeCloseTo(-300, 3);
    expect(m.kx(0)).toBeCloseTo(-1, 3);
  });

  it('only the cable of a hanging lamp gets longer or shorter', () => {
    const x = designById('pend-dome')!, [a, b] = x.hang!;
    for (const h of [500, 900, 1600]) {
      const f = fitDesign(x, x.w, x.d, h);
      expect(f.z(a * x.h), `${h}`).toBeCloseTo(a * x.h, 0);
      expect(h - f.z(b * x.h), `${h}`).toBeCloseTo((1 - b) * x.h, 0);
      expect(f.z(x.h)).toBeCloseTo(h, 3);
    }
    expect(designSize(x).h).toBeLessThanOrEqual(900);
  });

  it('lamps know where their light is, inside the item', () => {
    for (const x of DESIGNS.filter((q) => furn(q.kinds[0]).cat === 'lighting')) {
      const p = designLight(x, x.w, x.d, x.h)!;
      expect(p, x.id).not.toBeNull();
      expect(Math.abs(p[0]), x.id).toBeLessThanOrEqual(x.w / 2);
      expect(p[2] >= 0 && p[2] <= x.h, x.id).toBe(true);
    }
  });

  it('taking a design sets the colours it was made in and its size, and clears materials that were chosen before', () => {
    const x = designById('sofa-cognac')!, p = designPatch(x);
    expect(p).toMatchObject({ model: 'sofa-cognac', color: x.slots[0].color, ...designSize(x) });
    expect('mats' in p && p.mats === undefined).toBe(true);
    expect('w' in designPatch(x, false)).toBe(false);
  });
});
