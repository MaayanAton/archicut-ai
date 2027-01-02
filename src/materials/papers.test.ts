// Wallpapers drawn from curves (6.1): the lines they are made of, the even places of their motifs, and that each one
// draws something sound at every size of its repeat.
import { describe, expect, it } from 'vitest';
import { CATALOG } from './catalog';
import type { Ctx } from './ink';
import { curl, grown, paper61, sateen } from './papers';

/** A canvas that only writes down what it is asked for. */
function paper() {
  const log = { depth: 0, deepest: 0, fills: 0, bad: 0 };
  const g = new Proxy({} as Record<string, unknown>, {
    get: (o, k: string) => (k in o ? o[k] : (...a: unknown[]) => {
      if (k === 'save') log.deepest = Math.max(log.deepest, ++log.depth);
      if (k === 'restore') log.depth--;
      if (k === 'fill' || k === 'stroke') log.fills++;
      if (a.some((v) => typeof v === 'number' && !Number.isFinite(v))) log.bad++;
    }),
    set: (o, k: string, v) => { if (v === undefined || (typeof v === 'number' && !(v > 0)) || (typeof v === 'string' && v.includes('NaN'))) log.bad++; o[k] = v; return true; },
  });
  return { g: g as unknown as CanvasRenderingContext2D, log };
}

describe('wallpapers', () => {
  it('a line bends as it was told and keeps its length', () => {
    const l = curl(10, 20, 0, 100, 0.5, 1.5, 1, 50);
    expect(l).toHaveLength(51);
    expect(l.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0)).toBeCloseTo(100, 6);
    const e = l[50], d = l[49];
    expect(Math.atan2(e[1] - d[1], e[0] - d[0])).toBeCloseTo(1, 1);
  });
  it('what grows along a straight line is as wide as asked on each side', () => {
    const o = grown([[0, 0], [50, 0], [100, 0]], () => 5, () => 8);
    expect(Math.min(...o.map((p) => p[1]))).toBeCloseTo(-5);
    expect(Math.max(...o.map((p) => p[1]))).toBeCloseTo(8);
  });
  it('motifs are spread evenly: one in every row and every column, none close to another (across the edges too)', () => {
    for (const [n, step] of [[5, 2], [7, 3], [8, 3], [10, 3]]) {
      const p = sateen(n, step, 700, 700);
      expect(new Set(p.map((q) => Math.round(q[0]))).size).toBe(n);
      expect(new Set(p.map((q) => Math.round(q[1]))).size).toBe(n);
      let near = Infinity;
      for (let i = 0; i < n; i++) for (let k = 0; k < i; k++) { const dx = Math.abs(p[i][0] - p[k][0]), dy = Math.abs(p[i][1] - p[k][1]); near = Math.min(near, Math.hypot(Math.min(dx, 700 - dx), Math.min(dy, 700 - dy))); }
      expect(near).toBeGreaterThan(0.72 * (700 / Math.sqrt(n)));
    }
  });
  it('every wallpaper of this file draws, at its own size and at an unusual one', () => {
    const own = ['wp-damask', 'wp-luxury', 'wp-tropical', 'wp-palms', 'wp-leaves', 'wp-ferns', 'wp-floral', 'wp-roses', 'wp-blossom', 'wp-kids', 'wp-minimal'], seen = new Set<string>();
    for (const m of CATALOG.filter((q) => q.cat === 'wallpaper')) for (const [w, h] of [[m.w, m.h], [900, 350]]) {
      const { g, log } = paper(), x = { g, W: 512, H: Math.round((512 * h) / w), k: 512 / w, s: { pattern: m.pattern, color: m.color, color2: m.color2, grout: '#999999', groutW: 0, layout: 'grid', tw: w, th: h }, c1: [240, 236, 228], c2: [110, 90, 60], cg: [150, 150, 150], rnd: () => 0.5 } as Ctx;
      const mine = paper61(x, w, h);
      expect(mine, m.id).toBe(own.includes(m.pattern));
      if (!mine) continue;
      seen.add(m.pattern);
      expect(log.fills, m.id).toBeGreaterThan(8);
      expect(log.bad, m.id).toBe(0);
      expect(log.depth, m.id).toBe(0);
    }
    expect([...seen].sort()).toEqual([...own].sort());
  });
});
