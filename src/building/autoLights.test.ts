import { describe, expect, it } from 'vitest';
import { v2 } from '../geometry/vec';
import { pointInPoly } from '../site/poly';
import { darkRooms, lampSpots, lightRooms } from './autoLights';
import { demoHouse } from './demo';
import { demoLuxuryHouse } from './demo4';
import { furn } from './furniture';
import { buildModel, furnitureOutline } from './model';
import type { BuildingData } from './types';

let n = 0;
const id = () => `t${++n}`;
const bare = (d: BuildingData): BuildingData => ({ ...d, furniture: d.furniture.filter((f) => !furn(f.kind).light), rooms: d.rooms.map(({ ceiling: _c, ...r }) => r) });

describe('lamps for dark rooms', () => {
  it('even places in a plain room, and only inside a room with corners', () => {
    const rect = [v2(0, 0), v2(8000, 0), v2(8000, 3500), v2(0, 3500)];
    expect(lampSpots(rect, v2(1, 1)).map((p) => [Math.round(p.x), Math.round(p.y)])).toEqual([[2000, 1750], [6000, 1750]]);
    const el = [v2(0, 0), v2(8000, 0), v2(8000, 3500), v2(3500, 3500), v2(3500, 8000), v2(0, 8000)], spots = lampSpots(el, v2(1500, 1500));
    expect(spots.length).toBe(3);
    for (const p of spots) expect(pointInPoly(p, el)).toBe(true);
    // A narrow passage: its own middle.
    expect(lampSpots([v2(0, 0), v2(2000, 0), v2(2000, 700), v2(0, 700)], v2(1000, 350))).toEqual([v2(1000, 350)]);
  });

  it('every room of the two-storey house gets light, at the ceiling and away from the cupboards; a second time nothing is added', () => {
    const d = bare(demoHouse(id)), m = buildModel(d), dark = darkRooms(d, m);
    expect(dark.length).toBeGreaterThan(5);
    const r = lightRooms(d, m, id), m2 = buildModel(r.data);
    expect(r.rooms).toBe(dark.length);
    expect(darkRooms(r.data, m2)).toEqual([]);
    expect(lightRooms(r.data, m2, id)).toEqual({ data: r.data, rooms: 0, lamps: 0 });
    for (const f of r.data.furniture.slice(d.furniture.length)) {
      const level = d.levels.find((l) => l.id === f.levelId)!;
      if (furn(f.kind).mount !== 'ceiling') continue;
      // Flat ones touch the ceiling; the others hang from the roof, above people's heads, or over a table.
      if (f.kind === 'ceiling-flush') expect(Math.abs(f.elev + f.h - level.ceilingHeight)).toBeLessThan(20);
      else expect(f.elev + f.h).toBeGreaterThan(level.ceilingHeight - 20);
      expect(f.elev).toBeGreaterThan(d.furniture.some((t) => t.kind.startsWith('dining-') && Math.hypot(t.p.x - f.p.x, t.p.y - f.p.y) < 50) ? 1500 : 2100);
      const box = furnitureOutline(f);
      for (const w of m2.levels.find((l) => l.level.id === f.levelId)!.walls) for (const p of w.pieces) expect(box.some((q) => pointInPoly(q, p))).toBe(false);
    }
    // And lamps beside the way in, outside the house.
    const porch = r.data.furniture.filter((f) => f.kind === 'out-updown');
    expect(porch.length).toBeGreaterThan(0);
    for (const f of porch) expect(m2.levels.some((l) => l.gross.some((g) => pointInPoly(f.p, g)))).toBe(false);
    // The lamps light their rooms.
    expect(m2.lights.filter((l) => !l.decorative).length).toBeGreaterThanOrEqual(r.lamps);
  });

  it('a house that has its lamps is left alone, also when they are switched off', () => {
    const d = demoLuxuryHouse(id), m = buildModel(d), before = darkRooms(d, m).length;
    const off = { ...d, furniture: d.furniture.map((f) => (f.light ? { ...f, light: { ...f.light, on: false } } : f)) };
    expect(darkRooms(off, buildModel(off)).length).toBe(before);
    expect(before).toBeLessThan(m.levels.reduce((s, l) => s + l.rooms.length, 0) / 2);
  });
});
