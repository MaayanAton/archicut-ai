// Spaces found from the walls, and the points of light in them.
import { describe, expect, it } from 'vitest';
import { v2, type Vec2 } from '../../geometry/vec';
import { fillGaps, findSpaces, flatTops, gridsOf, spaceAt, type Gate, type SpaceLevel, type SpaceMap } from './spaces';

const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)];
/** A wall along x or y with its thickness. */
const wall = (a: Vec2, b: Vec2, t = 200) => { const l = Math.hypot(b.x - a.x, b.y - a.y), nx = (-(b.y - a.y) / l) * (t / 2), ny = ((b.x - a.x) / l) * (t / 2); return { a, b, poly: [v2(a.x + nx, a.y + ny), v2(a.x - nx, a.y - ny), v2(b.x - nx, b.y - ny), v2(b.x + nx, b.y + ny)] }; };
const around = (x0: number, y0: number, x1: number, y1: number, t = 200) => [wall(v2(x0, y0), v2(x1, y0), t), wall(v2(x1, y0), v2(x1, y1), t), wall(v2(x1, y1), v2(x0, y1), t), wall(v2(x0, y1), v2(x0, y0), t)];
const level = (o: Partial<SpaceLevel>): SpaceLevel => ({ z: 0, h: 2700, walls: [], rooms: [], gates: [], ...o });
/** Space and share of the other one at a point of a level. */
const at = (m: SpaceMap, x: number, y: number, l = 0) => { const i = (l * m.h + Math.floor((y - m.y) / m.cell)) * m.w + Math.floor((x - m.x) / m.cell); return { id: m.id[i], other: m.other[i], share: m.share[i] / 65535 }; };

describe('spaces of a building', () => {
  // Two rooms side by side, a thin wall between them with a doorway in its middle.
  const gate: Gate = { c: v2(5000, 2000), u: v2(0, 1), n: v2(1, 0), hw: 450, t: 50 };
  const two = level({ walls: [...around(0, 0, 9000, 4000), wall(v2(5000, 0), v2(5000, 4000), 100)], gates: [gate] });

  it('finds rooms from their walls, without any room being marked', () => {
    const m = findSpaces([two])!;
    expect(m.spaces).toHaveLength(2);
    const a = at(m, 2000, 2000).id, b = at(m, 7000, 2000).id;
    expect(new Set([a, b, 0]).size).toBe(3);
    expect(at(m, -50, -50).id === 0 || at(m, -50, -50).id === a).toBe(true);
    expect(at(m, -140, 2000).id).toBe(0);
    // Net areas, as a person would measure them.
    expect(m.spaces[a - 1].area / 1e6).toBeCloseTo(4.85 * 3.8, 0);
    expect(m.spaces[b - 1].area / 1e6).toBeCloseTo(3.85 * 3.8, 0);
    // Each half of a wall goes with its own side.
    expect(at(m, 4975, 800).id).toBe(a); expect(at(m, 5025, 800).id).toBe(b);
    expect(at(m, 40, 2000).id).toBe(a); expect(at(m, -60, 2000).id).toBe(0);
  });

  it('lets the light of two rooms go over smoothly in a doorway, and only there', () => {
    const m = findSpaces([two])!, a = at(m, 2000, 2000).id, b = at(m, 7000, 2000).id;
    const mid = at(m, 4990, 2000), near = at(m, 4800, 2000), far = at(m, 4200, 2000);
    expect(mid.id).toBe(a); expect(mid.other).toBe(b); expect(mid.share).toBeGreaterThan(0.48);
    expect(at(m, 5010, 2000).id).toBe(b); expect(at(m, 5010, 2000).share).toBeGreaterThan(0.48);
    expect(near.share).toBeGreaterThan(0.1); expect(near.share).toBeLessThan(0.45);
    expect(far.share).toBe(0);
    expect(at(m, 4980, 500).share).toBe(0);
  });

  it('closes a room with one open side by its outline, but not a terrace', () => {
    const open = around(0, 0, 5000, 4000).slice(1);
    const m = findSpaces([level({ walls: open, rooms: [rect(100, 100, 4900, 3900), rect(5100, 0, 9000, 4000)] })])!;
    expect(m.spaces).toHaveLength(1);
    expect(at(m, 2500, 2000).id).toBe(1);
    expect(at(m, 7000, 2000).id).toBe(0);
    expect(findSpaces([level({ walls: open })])!.spaces).toHaveLength(0);
  });

  it('keeps thin and slanted walls closed and leaves out shafts', () => {
    const slant = [v2(0, 0), v2(6000, 1500), v2(5000, 6000), v2(-1000, 4000)];
    const m = findSpaces([level({ walls: [...slant.map((p, i) => wall(p, slant[(i + 1) % 4], 40)), ...around(1000, 1500, 1400, 1900, 40)] })])!;
    expect(m.spaces).toHaveLength(1);
    expect(at(m, 3000, 3000).id).toBe(1);
  });

  it('knows on which floor a point is, up to the ceiling above it', () => {
    const m = findSpaces([level({ z: 3000, h: 2600, walls: around(0, 0, 5000, 4000) }), two])!, tops = flatTops(m);
    expect(m.levels.map((l) => l.z)).toEqual([0, 3000]);
    const up = spaceAt(m, tops, 2000, 2000, 3060), down = spaceAt(m, tops, 2000, 2000, 60);
    expect(up).toBeGreaterThan(0); expect(down).toBeGreaterThan(0); expect(up).not.toBe(down);
    expect(spaceAt(m, tops, 2000, 2000, 2690)).toBe(down);
    // Between the ceiling and the floor above, on the roof, and next to the house: outside.
    expect(spaceAt(m, tops, 2000, 2000, 2800)).toBe(0);
    expect(spaceAt(m, tops, 2000, 2000, 5700)).toBe(0);
    expect(spaceAt(m, tops, -500, 2000, 1000)).toBe(0);
  });

  it('spreads points of light over every room and keeps them in it', () => {
    const m = findSpaces([two])!, tops = flatTops(m), { grids, pts, ok } = gridsOf(m, tops);
    expect(grids).toHaveLength(2);
    for (const g of grids) {
      expect(g.step[0]).toBeLessThan(900); expect(g.n[2]).toBeGreaterThan(2);
      for (let i = g.at; i < g.at + g.n[0] * g.n[1] * g.n[2]; i++) { expect(ok[i]).toBe(1); expect(spaceAt(m, tops, pts[i * 4], pts[i * 4 + 1], pts[i * 4 + 2])).toBe(g.space); }
    }
    // A very large building has fewer points per square metre.
    expect(gridsOf(m, tops, 650, 100).pts.length / 4).toBeLessThanOrEqual(110);
  });

  it('moves points out of walls, and fills those without a place from their neighbours', () => {
    // An L-shaped room: the corner of its box is outside.
    const L = [v2(0, 0), v2(8000, 0), v2(8000, 3000), v2(3000, 3000), v2(3000, 7000), v2(0, 7000)];
    const m = findSpaces([level({ walls: L.map((p, i) => wall(p, L[(i + 1) % L.length])) })])!, tops = flatTops(m), { grids: [g], pts, ok } = gridsOf(m, tops);
    const n = g.n[0] * g.n[1] * g.n[2], bad = [...ok].filter((k) => !k).length;
    expect(bad).toBeGreaterThan(n * 0.1); expect(bad).toBeLessThan(n * 0.6);
    for (let i = 0; i < n; i++) if (ok[i]) expect(spaceAt(m, tops, pts[i * 4], pts[i * 4 + 1], pts[i * 4 + 2])).toBe(1);
    const v = new Float32Array(n * 2).map((_, i) => (ok[i >> 1] ? 3 : 0));
    fillGaps(g, v, 2, ok);
    v.forEach((x) => expect(x).toBeCloseTo(3, 5));
  });
});
