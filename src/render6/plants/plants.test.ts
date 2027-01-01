// The plants: they keep the size the project gives them, the same project always grows the same plants, and a colour that
// was chosen shows.
import { describe, expect, it } from 'vitest';
import { GARDEN_PLANTS } from '../../building/plants61';
import { hedge, plant, type Part, type PlantKind, type PlantSize } from './grow';
import { paintOf, plantShapes, SITE_PLANTS } from './plants';

const KINDS: PlantKind[] = [...new Set([...Object.values(SITE_PLANTS), ...GARDEN_PLANTS.map((p) => p.grows), 'areca', 'snake', 'leafy', 'fan'] as PlantKind[])];
const SMALL = new Set<PlantKind>(['areca', 'snake', 'leafy', 'agave', 'cactus', 'lavender', 'rosemary', 'grass', 'flowers', 'shrub', 'clipped', 'cone']);
const size = (k: PlantKind): PlantSize => (SMALL.has(k) ? { dia: 700, h: 900, trunkH: 0, trunkD: 0 } : { dia: 3200, h: 5000, trunkH: k === 'date' || k === 'fan' ? 4100 : 1500, trunkD: 220 });
const spread = (p: Part) => { let r = 0, lo = Infinity, hi = -Infinity; for (let i = 0; i < p.pos.length; i += 3) { r = Math.max(r, Math.hypot(p.pos[i], p.pos[i + 1])); lo = Math.min(lo, p.pos[i + 2]); hi = Math.max(hi, p.pos[i + 2]); } return { r, lo, hi }; };

describe('6.1 plants', () => {
  it('every kind grows whole triangles, with straight normals, in every detail', () => {
    for (const k of KINDS) for (const d of [0, 1, 2] as const) {
      const p = plant(k, size(k), 5, d);
      let n = 0;
      for (const q of [p.leaves, p.wood]) {
        const verts = q.pos.length / 3;
        n += q.idx.length / 3;
        expect([q.nor.length / 3, q.col.length / 3, q.uv.length / 2, q.sway.length], `${k} ${d}`).toEqual([verts, verts, verts, verts]);
        expect(q.idx.length % 3, k).toBe(0);
        expect(q.idx.every((i) => i >= 0 && i < verts), k).toBe(true);
        expect([...q.pos, ...q.col, ...q.uv, ...q.sway].every(Number.isFinite), `${k} ${d}`).toBe(true);
        expect(Math.min(0, ...q.col.slice(0, 3000)), k).toBeGreaterThanOrEqual(0);
        for (let i = 0; i < q.nor.length; i += 3) expect(Math.abs(Math.hypot(q.nor[i], q.nor[i + 1], q.nor[i + 2]) - 1) < 0.02 || [k, d, i, q.nor[i], q.nor[i + 1], q.nor[i + 2]].join()).toBe(true);
      }
      expect(n, `${k} ${d}`).toBeGreaterThan(12);
      expect(n, `${k} ${d}`).toBeLessThan([9000, 16000, 90000][d]);
    }
  });

  it('is the same plant for the same number, and another one for another number', () => {
    for (const k of KINDS) {
      const a = plant(k, size(k), 5, 1), b = plant(k, size(k), 5, 1), c = plant(k, size(k), 6, 1);
      expect(a.leaves.pos.length ? a.leaves.pos : a.wood.pos, k).toEqual(b.leaves.pos.length ? b.leaves.pos : b.wood.pos);
      if (k !== 'cactus') expect([...a.leaves.pos, ...a.wood.pos], k).not.toEqual([...c.leaves.pos, ...c.wood.pos]);
    }
  });

  it('keeps the size of the project: the crown fills its circle and its height, and stands on the ground', () => {
    for (const k of KINDS) for (const f of [1, 0.6, 1.5]) {
      const s0 = size(k), s = { ...s0, dia: s0.dia * f, h: s0.h * (2 - f), trunkH: s0.trunkH * (2 - f) }, g = plantShapes(k, s, 3, 1), a = (g.leaves ?? g.wood)!.getAttribute('position'), p: number[] = Array.from(a.array);
      const { r, hi } = spread({ pos: p } as unknown as Part), low = Math.min(spread({ pos: p } as unknown as Part).lo, g.wood ? spread({ pos: Array.from(g.wood.getAttribute('position').array) } as unknown as Part).lo : 0);
      expect(r / (s.dia / 2), `${k} ${f} width`).toBeGreaterThan(0.6);
      expect(r / (s.dia / 2), `${k} ${f} width`).toBeLessThan(1.75);
      expect(hi / s.h, `${k} ${f} height`).toBeGreaterThan(0.72);
      expect(hi / s.h, `${k} ${f} height`).toBeLessThan(1.25);
      expect(low, `${k} ${f} foot`).toBeGreaterThan(-41);
    }
  });

  it('a hedge fills its box from end to end', () => {
    for (const d of [0, 1, 2] as const) {
      // (The corners of the cards are empty, so a few of them may stand out.)
      const p = hedge(3000, 600, 1500, 9, d).leaves, at = (k: number) => { const v: number[] = []; for (let i = k; i < p.pos.length; i += 3) v.push(Math.abs(p.pos[i])); v.sort((a, b) => a - b); return v[Math.floor(v.length * 0.97)]; };
      expect(at(0), `${d}`).toBeGreaterThan(1430); expect(at(0), `${d}`).toBeLessThan(1590);
      expect(at(1), `${d}`).toBeGreaterThan(270); expect(at(1), `${d}`).toBeLessThan(440);
      expect(at(2), `${d}`).toBeGreaterThan(1420); expect(at(2), `${d}`).toBeLessThan(1590);
    }
  });

  it('a group of flowers has the one colour that was chosen for it, near and far', () => {
    for (const d of [0, 1, 2] as const) {
      // The share of points that are clearly red.
      const reds = (color: string) => { const c = plant('flowers', { dia: 520, h: 370, trunkH: 0, trunkD: 0, paint: paintOf(color, '#6fa35a') }, 1, d).leaves.col; let n = 0; for (let i = 0; i < c.length; i += 3) if (c[i] > 3 * c[i + 1]) n++; return (3 * n) / c.length; };
      expect(reds('#c93f4a')).toBeGreaterThan(0.2);
      expect(reds('#f3eee4')).toBe(0);
    }
  });
  it('shows the natural leaves for the usual colour, and any other colour as it was chosen', () => {
    expect(paintOf('#5b8f4a', '#5b8f4a').share).toBe(0);
    expect(paintOf('#c02020', '#5b8f4a').share).toBe(1);
    expect(paintOf('#5b8f4b', '#5b8f4a').share).toBeLessThan(0.1);
    const mean = (g: { getAttribute(n: string): { array: ArrayLike<number> } }) => { const a = g.getAttribute('color').array, m = [0, 0, 0]; for (let i = 0; i < a.length; i++) m[i % 3] += (a[i] * 3) / a.length; return m; };
    const s = size('round'), plain = plantShapes('round', s, 1, 1), red = plantShapes('round', { ...s, paint: paintOf('#c02020', '#5b8f4a') }, 1, 1), dark = plantShapes('round', { ...s, bark: paintOf('#20140c', '#6e5a44') }, 1, 1);
    expect(mean(red.leaves!)[0] / mean(red.leaves!)[1]).toBeGreaterThan(3 * (mean(plain.leaves!)[0] / mean(plain.leaves!)[1]));
    // The colour of the trunk is chosen by itself and leaves the leaves alone.
    expect(mean(dark.wood!)[0]).toBeLessThan(0.5 * mean(plain.wood!)[0]);
    expect(mean(dark.leaves!)).toEqual(mean(plain.leaves!));
    // The same request gives the kept shape.
    expect(plantShapes('round', s, 1, 1)).toBe(plain);
    expect(plantShapes('round', s, 6, 1)).toBe(plain);
  });
});
