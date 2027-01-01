import { describe, expect, it } from 'vitest';
import '../../site/library';
import { houseForm } from '../../town/form';
import { hull, layOut, TOWNS, type Town } from './homes';
import { builtUp, type Ground, settle, STREET, STREETS } from './settle';

const flat = (more: Partial<Ground> = {}): Ground => ({ r0: 70, r1: 700, many: 120, seed: 7, places: (uv) => new Float32Array((uv.length / 2) * 5), heightAt: () => 0, water: null, ...more });
const corners = (q: { u: number; v: number; turn: number }, w: number, d: number) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const c = Math.cos(q.turn), s = Math.sin(q.turn), x = (a * w) / 2, y = (b * d) / 2; return [q.u + x * c - y * s, q.v + x * s + y * c]; });

describe('houses of a landscape', () => {
  for (const [layout, town] of [['suburb', 'suburb'], ['city', 'city']] as const) it(`${layout}: every house stands in its block, and its front looks to a street`, () => {
    const G = STREETS[layout]!, sorts = TOWNS[town], list = settle(layout, sorts, flat()), on = (u: number, v: number) => Math.min(u - Math.floor(u / G) * G, v - Math.floor(v / G) * G) < STREET;
    expect(list.length).toBeGreaterThan(layout === 'suburb' ? 900 : 300);
    for (const q of list) {
      const k = sorts[q.kind];
      for (const [u, v] of corners(q, k.w, k.d)) expect(on(u, v)).toBe(false);
      expect([5, 9, 13, 17, 21].some((e) => on(q.u + Math.sin(q.turn) * (k.d / 2 + e), q.v - Math.cos(q.turn) * (k.d / 2 + e)))).toBe(true);
      expect(q.r).toBeGreaterThan(70);
    }
    // No two of them meet.
    const grid = new Map<string, typeof list>();
    for (const q of list) { const key = `${Math.floor(q.u / 60)},${Math.floor(q.v / 60)}`; grid.set(key, [...(grid.get(key) ?? []), q]); }
    for (const l of grid.values()) for (const a of l) for (const b of l) if (a !== b) { const hit = builtUp([a], sorts); for (const [u, v] of corners(b, sorts[b.kind].w, sorts[b.kind].d)) expect(hit(u, v, 0)).toBe(false); }
  });

  it('villages lie together on good ground, above the water, and look down the hill', () => {
    const sorts = TOWNS.village, slope = (u: number) => 20 + u * 0.1, list = settle('village', sorts, flat({ r1: 1800, water: 0, heightAt: (u) => slope(u), places: (uv) => { const o = new Float32Array((uv.length / 2) * 5); for (let i = 0; i * 2 < uv.length; i++) { o[i * 5] = slope(uv[i * 2]); o[i * 5 + 1] = 0.1; o[i * 5 + 3] = uv[i * 2 + 1] > 0 ? 1 : 0; } return o; }, where: (_u, _v, h) => h > 8 }));
    expect(list.length).toBeGreaterThan(60);
    for (const q of list) { expect(slope(q.u)).toBeGreaterThan(8); expect(q.v).toBeLessThanOrEqual(0); expect(Math.sin(q.turn)).toBeLessThan(-0.85); expect(q.h).toBeCloseTo(slope(q.u), 3); }
    const alone = list.filter((a) => !list.some((b) => b !== a && Math.hypot(a.u - b.u, a.v - b.v) < 35)).length;
    expect(alone / list.length).toBeLessThan(0.08);
  });

  it('is the same every time', () => { expect(settle('suburb', TOWNS.suburb, flat())).toEqual(settle('suburb', TOWNS.suburb, flat())); });

  it('the main shapes are few, lie in their pictures, and the pictures do not meet', () => {
    for (const town of Object.keys(TOWNS) as Town[]) {
      const sorts = TOWNS[town], forms = sorts.map((s) => houseForm(s.style, { w: s.w * 1000, d: s.d * 1000, floors: s.floors, floorH: 3100, look: s.look, mirror: s.mirror, shops: s.shops })), hulls = forms.map((f) => hull(f, 0)), plan = layOut(forms, hulls, sorts, 13);
      forms.forEach((f, i) => {
        const n = ([0, 1, 2] as const).map((l) => hull(f, l).idx.length / 3);
        expect(n[2]).toBeLessThanOrEqual(24); expect(n[1]).toBeLessThanOrEqual(120); expect(n[0]).toBeLessThan(sorts[i].tall ? 2400 : 900);
        // The plain boxes stay as wide as the house, and about as high.
        for (const l of [1, 2] as const) { const h = hull(f, l), x = h.pos.filter((_, k) => k % 3 === 0), z = h.pos.filter((_, k) => k % 3 === 2); expect(Math.max(...x) - Math.min(...x)).toBeGreaterThan(sorts[i].w * 550); expect(Math.max(...z)).toBeGreaterThan(f.h * 0.7); expect(Math.max(...z)).toBeLessThanOrEqual(f.h + 1500); }
      });
      const cells = plan.shots.flatMap((s) => Object.values(s.cells));
      for (const c of cells) { expect(c.x + c.w).toBeLessThanOrEqual(plan.w); expect(c.y + c.h).toBeLessThanOrEqual(plan.h); }
      for (const [i, a] of cells.entries()) for (const b of cells.slice(i + 1)) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
      expect(plan.w * plan.h).toBeLessThan(2.6e6);
    }
  });
});
