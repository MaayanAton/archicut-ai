import { describe, expect, it } from 'vitest';
import { v2 } from '../geometry/vec';
import { lib, makeElement } from './library';
import { buildSiteModel } from './section';
import { emptySite } from './migrate';
import { linAt } from './prims';
import { pointInPoly } from './poly';
import { coveredSides, surfaceLayers } from './three';

describe('the pieces of an arch', () => {
  it.each(['gate-arch', 'gate-triumphal', 'gate-pointed'])('%s: the sides between its slices are left out, and only those', (kind) => {
    const d = emptySite();
    d.elements.push(makeElement(kind, { type: 'point', p: v2(0, 0), rot: 20 }, 'g'));
    const { s } = buildSiteModel(d).items[0], hidden = coveredSides(s.prims);
    let n = 0, sides = 0;
    for (const p of s.prims) if (p.t === 'prism') sides += p.poly.length;
    for (const [p, set] of hidden) for (const i of set) {
      if (p.t !== 'prism') continue;
      n++;
      // A little way off this side, over its whole height, there is another piece.
      const a = p.poly[i], b = p.poly[(i + 1) % p.poly.length], l = Math.hypot(b.x - a.x, b.y - a.y), m = v2((a.x + b.x) / 2, (a.y + b.y) / 2);
      for (const k of [1, -1]) {
        const q = v2(m.x + ((b.y - a.y) / l) * 2 * k, m.y - ((b.x - a.x) / l) * 2 * k);
        const at = s.prims.filter((o) => o.t === 'prism' && o.poly.every((c, j) => { const e = o.poly[(j + 1) % o.poly.length], w = o.poly.reduce((t, v, h) => { const u = o.poly[(h + 1) % o.poly.length]; return t + v.x * u.y - u.x * v.y; }, 0); return ((e.x - c.x) * (q.y - c.y) - (e.y - c.y) * (q.x - c.x)) * Math.sign(w) > 0; }));
        const z0 = linAt(p.z0, m), z1 = linAt(p.z1, m);
        for (const z of [0.2, 0.5, 0.98].map((t) => z0 + (z1 - z0) * t)) expect(at.some((o) => o.t === 'prism' && linAt(o.z0, q) < z + 6 && linAt(o.z1, q) > z - 6), `${kind} ${i} ${z}`).toBe(true);
      }
    }
    expect(n).toBeGreaterThan(20);
    expect(n).toBeLessThan(sides * 0.5);
  });
});

describe('a street over a lawn', () => {
  it('no grass under the asphalt, the kerb stones and the sidewalks', () => {
    const d = emptySite(), R = (x0: number, y0: number, x1: number, y1: number) => [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)];
    const road = (id: string, x0: number, y0: number, x1: number, y1: number) => makeElement('road', { type: 'line', pts: [v2(x0, y0), v2(x1, y1)], curved: false }, id, { params: { ...lib('road').params, width: 7000, sidewalk: 2500 } });
    d.elements.push(makeElement('lawn', { type: 'area', pts: R(0, 0, 60000, 50000), curved: false }, 'g'), road('a', 2000, 25000, 58000, 25000), road('b', 30000, 25000, 30000, 48000));
    const m = buildSiteModel(d), lawn = m.items.find((i) => i.e.id === 'g')!.s, cut = surfaceLayers(m).get(lawn)!.cut, off = (x: number, y: number) => cut.some((p) => pointInPoly(v2(x, y), p));
    for (let x = 3000; x < 57000; x += 1300) for (let y = 25000 - 5900; y <= 25000 + 5900; y += 37) expect(off(x, y), `${x} ${y}`).toBe(true);
    for (let y = 31000; y < 47000; y += 1100) for (let x = 30000 - 5900; x <= 30000 + 5900; x += 37) expect(off(x, y), `${x} ${y}`).toBe(true);
    expect(off(10000, 10000)).toBe(false); expect(off(10000, 45000)).toBe(false);
  });
});
