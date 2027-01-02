import { describe, expect, it } from 'vitest';
import { v2, type Vec2 } from '../../geometry/vec';
import { lookout, thingsOf, type Box } from './lookout';
import { findSpaces, flatTops, spaceAt } from './spaces';
import { buildModel } from '../../building/model';
import { emptyBuilding } from '../../building/migrate';
import { newFurniture } from '../../building/factories';

/** Walls, 200 mm thick, along a closed line. */
const walls = (p: Vec2[]) => p.map((a, i) => {
  const b = p[(i + 1) % p.length], l = Math.hypot(b.x - a.x, b.y - a.y), n = v2((-(b.y - a.y) / l) * 100, ((b.x - a.x) / l) * 100), e = v2(((b.x - a.x) / l) * 100, ((b.y - a.y) / l) * 100);
  return { a, b, poly: [v2(a.x - e.x + n.x, a.y - e.y + n.y), v2(b.x + e.x + n.x, b.y + e.y + n.y), v2(b.x + e.x - n.x, b.y + e.y - n.y), v2(a.x - e.x - n.x, a.y - e.y - n.y)] };
});
const place = (p: Vec2[], at: Vec2, things: Box[] = []) => { const m = findSpaces([{ z: 0, h: 2700, walls: walls(p), rooms: [], gates: [] }])!, tops = flatTops(m), id = spaceAt(m, tops, at.x, at.y, 1000); expect(id).toBeGreaterThan(0); return lookout(m, tops, id, things)!; };
const R = [v2(0, 0), v2(6000, 0), v2(6000, 4000), v2(0, 4000)];

describe('from where a room is looked at', () => {
  it('an empty room: from its middle, at the height of the eyes, and its box is the room', () => {
    const l = place(R, v2(3000, 2000));
    expect(Math.hypot(l.at[0] - 3000, l.at[1] - 2000)).toBeLessThan(300); expect(l.at[2]).toBeGreaterThan(1100); expect(l.at[2]).toBeLessThan(1800);
    [100, 100, 0].forEach((v, k) => expect(Math.abs(l.lo[k] - v)).toBeLessThan(60)); [5900, 3900, 2700].forEach((v, k) => expect(Math.abs(l.hi[k] - v)).toBeLessThan(60));
  });

  it('not from inside a thing, and not from right in front of one', () => {
    const lamp: Box = [[2700, 1700, 1100], [3300, 2300, 2700]], l = place(R, v2(3000, 2000), [lamp]);
    const away = Math.hypot(Math.max(lamp[0][0] - l.at[0], 0, l.at[0] - lamp[1][0]), Math.max(lamp[0][1] - l.at[1], 0, l.at[1] - lamp[1][1]), Math.max(lamp[0][2] - l.at[2], 0, l.at[2] - lamp[1][2]));
    expect(away).toBeGreaterThan(500);
  });

  it('a room with a corner cut out: from a place that is in it', () => {
    const L = [v2(0, 0), v2(8000, 0), v2(8000, 2500), v2(2500, 2500), v2(2500, 8000), v2(0, 8000)], l = place(L, v2(1000, 1000));
    expect(l.at[0] < 2400 || l.at[1] < 2400).toBe(true); expect(Math.min(l.at[0], l.at[1])).toBeGreaterThan(300);
    expect(l.hi[0]).toBeGreaterThan(7800); expect(l.hi[1]).toBeGreaterThan(7800);
  });

  it('knows the boxes of the furniture', () => {
    const d = { ...emptyBuilding('L0'), furniture: [newFurniture('t', 'L0', 'dining-table', v2(1000, 2000), 90, 'new')] }, f = d.furniture[0], b = thingsOf(buildModel(d).solids);
    const lo = (k: number) => Math.min(...b.map((x) => x[0][k])), hi = (k: number) => Math.max(...b.map((x) => x[1][k]));
    expect(b.length).toBeGreaterThan(2); expect(hi(0) - lo(0)).toBeCloseTo(f.d, -1); expect(hi(1) - lo(1)).toBeCloseTo(f.w, -1); expect(hi(2)).toBeCloseTo(f.h, -1);
  });
});
