import { describe, expect, it } from 'vitest';
import { CELL, fieldOf, IN_CELL, LAMPS, lampsAt, reachOf, type FieldLamp } from './field';

const random = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

describe('lamps outside', () => {
  const r = random(5), W = 60000, H = 40000;
  const lamps: FieldLamp[] = Array.from({ length: 14 }, (_, i) => {
    const k = [1.2e7, 2.5e6, 4e5][i % 3];
    return { x: r() * W, y: r() * H, rgb: [k, k * 0.7, k * 0.4], ...(i % 4 === 3 ? { half: [r() * 4000 - 2000, r() * 4000 - 2000, 0] as [number, number, number] } : {}) };
  });
  const far = (l: FieldLamp, x: number, y: number) => { const [a, b] = l.half ?? [0, 0], L = a * a + b * b, t = L ? Math.max(-1, Math.min(1, ((x - l.x) * a + (y - l.y) * b) / L)) : 0; return Math.hypot(x - l.x - t * a, y - l.y - t * b); };
  it('every point knows all the lamps whose light gets there', () => {
    const f = fieldOf(lamps)!;
    let most = 0;
    for (let i = 0; i < 4000; i++) {
      const x = r() * W * 1.4 - W * 0.2, y = r() * H * 1.4 - H * 0.2, have = lampsAt(f, x, y), want = lamps.flatMap((l, j) => (far(l, x, y) < reachOf(l.rgb) ? [j] : []));
      most = Math.max(most, want.length);
      if (want.length <= IN_CELL && have.length < IN_CELL) for (const j of want) expect(have).toContain(j);
    }
    expect(most).toBeGreaterThan(3);
  });
  it('the strongest ones, when there are too many in one place', () => {
    const f = fieldOf(Array.from({ length: 40 }, (_, i) => ({ x: i * 100, y: 0, rgb: [i === 33 ? 1e8 : 1e6, 0, 0] })))!, at = lampsAt(f, 0, 100);
    expect(at).toHaveLength(IN_CELL); expect(at[0]).toBe(33); expect(new Set(at).size).toBe(IN_CELL);
  });
  it('a street lamp reaches about 17 m, a low garden lamp about 12 m; lamps that are off reach nowhere', () => {
    expect(reachOf([1.2e7, 0, 0])).toBeGreaterThan(16000); expect(reachOf([1.2e7, 0, 0])).toBeLessThan(18500);
    expect(reachOf([2.5e6, 0, 0])).toBeGreaterThan(11000); expect(reachOf([2.5e6, 0, 0])).toBeLessThan(12500);
    expect(fieldOf([])).toBeNull(); expect(fieldOf([{ x: 0, y: 0, rgb: [0, 0, 0] }])).toBeNull();
  });
  it('a whole district stays small', () => {
    const t = performance.now(), f = fieldOf(Array.from({ length: 300 }, () => ({ x: r() * 600000, y: r() * 600000, rgb: [1.2e7, 8e6, 4e6] })))!;
    expect(f.w * f.h).toBeLessThan(17000); expect(f.cell).toBeGreaterThan(CELL); expect(performance.now() - t).toBeLessThan(400);
    expect(Math.max(...f.cells)).toBeLessThan(2 ** 24);
    const seen = new Set<number>(); for (let b = 0; b < f.h; b++) for (let a = 0; a < f.w; a++) for (const i of lampsAt(f, f.x + (a + 0.5) * f.cell, f.y + (b + 0.5) * f.cell)) seen.add(i);
    expect(seen.size).toBe(LAMPS);
  });
});
