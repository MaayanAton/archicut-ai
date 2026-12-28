import { describe, expect, it } from 'vitest';
import { v2, type Vec2 } from '../geometry/vec';
import { polyArea, pointInPoly } from '../site/poly';
import { ceilingDown, coveShape, inset, NEW_COVE } from './cove61';
import { buildModel, type BSolid } from './model';
import { emptyBuilding, migrateBuilding } from './migrate';
import { placeItem, withCeiling } from './place';
import { newFurniture } from './factories';
import { richFinish } from '../materials/finish';
import type { BuildingData, CeilingDesign, Room } from './types';

const R = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)];
const L: Vec2[] = [v2(0, 0), v2(6000, 0), v2(6000, 3000), v2(3000, 3000), v2(3000, 5000), v2(0, 5000)];
const volume = (s: { pieces: { poly: Vec2[]; holes: Vec2[][]; z0: number; z1: number }[] }) => s.pieces.reduce((a, p) => a + (polyArea(p.poly) - p.holes.reduce((b, h) => b + polyArea(h), 0)) * (p.z1 - p.z0), 0);
const ceiling = (o: Partial<CeilingDesign> = {}): CeilingDesign => ({ finish: richFinish('paint', '#f7f6f2'), drop: 0, beams: 0, beamW: 150, beamH: 200, beamDir: 0, beamColor: '#7a5238', ...o });
const house = (net: Vec2[], c?: CeilingDesign): BuildingData => ({ ...emptyBuilding('L0'), rooms: [{ id: 'r', levelId: 'L0', name: 'סלון', mode: 'manual', state: 'all', seed: net[0], pts: net, showArea: true, floor: { material: 'parquet', color: '#b98f5f', tileW: 0, tileH: 0, angle: 0 }, ...(c ? { ceiling: c } : {}) } as Room] });
const z = (p: BSolid['prims'][number]) => (p.t === 'prism' ? [p.z0.c, p.z1.c] : [p.z0, p.z1]);

describe('hidden light in ceilings', () => {
  it('stays the same distance from all walls, whatever the shape and the direction of the outline', () => {
    for (const net of [R(0, 0, 5000, 4000), R(0, 0, 5000, 4000).reverse()]) { const [q] = inset(net, 500); expect(polyArea(q)).toBeCloseTo(4000 * 3000, -2); }
    // A corner that points into the room stays sharp.
    const [l] = inset(L, 500);
    expect(l).toHaveLength(6);
    expect(l.some((p) => Math.hypot(p.x - 2500, p.y - 2500) < 2)).toBe(true);
    // Two parts of a room that are joined by a narrow passage become two.
    const two = [v2(0, 0), v2(3000, 0), v2(3000, 1000), v2(4000, 1000), v2(4000, 0), v2(7000, 0), v2(7000, 3000), v2(4000, 3000), v2(4000, 1700), v2(3000, 1700), v2(3000, 3000), v2(0, 3000)];
    expect(inset(two, 400)).toHaveLength(2);
    expect(inset(R(0, 0, 900, 900), 500)).toHaveLength(0);
    // Slanted walls: every point of the edge is as far from the nearest wall as asked for.
    const s = [v2(0, 0), v2(5000, 700), v2(6100, 3900), v2(2300, 5200), v2(-600, 2900)], away = (p: Vec2) => Math.min(...s.map((a, i) => { const b = s[(i + 1) % 5], t = Math.hypot(b.x - a.x, b.y - a.y); return ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / t; }));
    for (const p of inset(s, 600)[0]) expect(away(p)).toBeCloseTo(600, 0);
  });

  it('leaves a channel for the light behind the edge, and strips along it', () => {
    const net = R(0, 0, 5000, 4000), b = coveShape(net, NEW_COVE.border)!, i = coveShape(net, NEW_COVE.island)!;
    expect(b.band).toBe(450);
    for (const s of [b, i]) {
      expect(s.strips).toHaveLength(4);
      // Nothing stands where the light is, and nothing between it and the ceiling above.
      for (const q of s.strips) { const m = v2((q.a.x + q.b.x) / 2, (q.a.y + q.b.y) / 2); expect(s.pieces.some((p) => p.z1 > s.z - 20 && pointInPoly(m, p.poly) && !p.holes.some((h) => pointInPoly(m, h)))).toBe(false); }
      expect(Math.min(...s.pieces.map((p) => p.z0))).toBe(-180); expect(Math.max(...s.pieces.map((p) => p.z1))).toBe(0);
    }
    // The board below, the edge and the block at the walls, one beside the other.
    const area = 5000 * 4000 - 4100 * 3100, box = 5000 * 4000 - 4340 * 3340, lip = 4130 * 3130 - 4100 * 3100;
    expect(volume(b)).toBeCloseTo(area * 20 + lip * 40 + box * 160, -7);
    // Smaller rooms get a narrower one, and a cupboard none.
    const small = coveShape(R(0, 0, 1200, 1400), NEW_COVE.border)!;
    expect(small.band).toBeLessThan(450); expect(polyArea(small.edges[0])).toBeGreaterThan((1200 * 1400) / 6);
    expect(coveShape(R(0, 0, 500, 500), NEW_COVE.border)).toBeNull();
    // A rounded wall: a few long strips, not one for every facet.
    const round = Array.from({ length: 64 }, (_, k) => v2(3000 * Math.cos((k * Math.PI) / 32), 3000 * Math.sin((k * Math.PI) / 32)));
    expect(coveShape(round, NEW_COVE.border)!.strips.length).toBeLessThanOrEqual(10);
  });

  it('is part of the building: solids, light that shines up, and beams only in the high part', () => {
    const net = R(0, 0, 5000, 4000), cove = NEW_COVE.border;
    const plain = buildModel(house(net, ceiling({ beams: 2 }))), m = buildModel(house(net, ceiling({ beams: 2, cove })));
    expect(plain.lights).toHaveLength(0);
    const [c, low] = m.solids.filter((s) => s.type === 'ceiling' && s.id === 'r');
    expect(low.hang).toBe(true); expect(c.hang).toBeUndefined();
    // The level's ceiling is at 2700, the finish 8 below it; the lowered part another 180.
    expect(Math.min(...low.prims.map((p) => z(p)[0]))).toBeCloseTo(2700 - 8 - 180, 3);
    for (const p of c.prims.filter((q) => q.role === 'beam')) if (p.t === 'prism') { expect(Math.min(...p.poly.map((q) => q.x))).toBeGreaterThanOrEqual(449.9); expect(Math.max(...p.poly.map((q) => q.x))).toBeLessThanOrEqual(4550.1); }
    expect(m.lights).toHaveLength(4);
    for (const l of m.lights) { expect(l.dir).toEqual([0, 0, 1]); expect(l.type).toBe('strip'); expect(l.z).toBeCloseTo(2700 - 8 - 120, 3); }
    const all = m.lights.reduce((a, l) => a + l.power, 0);
    expect(all).toBeCloseTo((0.12 * 0.7 * 2 * (4100 + 3100)) / 1000, 1);
    expect(buildModel(house(net, ceiling({ cove: { ...cove, on: false } }))).lights).toHaveLength(0);
    expect(buildModel(house(R(0, 0, 500, 500), ceiling({ cove }))).warnings.some((w) => /קטן מדי/.test(w.msg))).toBe(true);
  });

  it('lamps hang from the part that is above them, and go with it', () => {
    const net = R(0, 0, 5000, 4000), c = ceiling({ cove: NEW_COVE.border });
    expect(ceilingDown(c, net, v2(200, 2000))).toBe(188); expect(ceilingDown(c, net, v2(2500, 2000))).toBe(8); expect(ceilingDown(undefined, net, v2(1, 1))).toBe(0);
    expect(ceilingDown(ceiling({ cove: NEW_COVE.island, drop: 100 }), net, v2(2500, 2000))).toBe(320);
    const d = house(net), lamp = (id: string, x: number) => { const p = placeItem(d, buildModel(d), d.levels[0], 'pendant', v2(x, 2000), 0); return { ...newFurniture(id, 'L0', 'pendant', p.p), elev: p.elev }; };
    d.furniture = [lamp('side', 250), lamp('mid', 2500), { ...lamp('low', 300), elev: 500 }];
    const before = d.furniture.map((f) => f.elev), on = withCeiling(d, buildModel(d), 'r', c), e = on.furniture.map((f) => f.elev);
    expect(e[0]).toBe(before[0] - 188); expect(e[1]).toBe(before[1] - 8); expect(e[2]).toBe(500);
    // A lamp that is placed now goes to the same height; without the design all is as it was.
    const at = placeItem(on, buildModel(on), on.levels[0], 'pendant', v2(250, 2000), 0);
    expect(at.elev).toBe(e[0]);
    const off = withCeiling(on, buildModel(on), 'r', undefined);
    expect(off.furniture.map((f) => f.elev)).toEqual(before); expect('ceiling' in off.rooms[0]).toBe(false);
  });

  it('is kept in files, and a damaged one is put right', () => {
    let n = 0;
    const read = (cove: unknown) => migrateBuilding(JSON.parse(JSON.stringify(house(R(0, 0, 5000, 4000), { ...ceiling(), cove } as CeilingDesign))), () => `n${n++}`).data.rooms[0].ceiling!;
    expect(read(NEW_COVE.island).cove).toEqual(NEW_COVE.island);
    expect(read({ kind: 'border', band: 9e9, depth: 'x', dim: 7, temp: 3 }).cove).toEqual({ kind: 'border', band: 2000, depth: 180, on: true, dim: 1, temp: 'warm' });
    expect('cove' in read({ kind: 'spiral' })).toBe(false); expect('cove' in read('border')).toBe(false);
    expect('cove' in migrateBuilding(JSON.parse(JSON.stringify(house(R(0, 0, 5000, 4000), ceiling()))), () => `n${n++}`).data.rooms[0].ceiling!).toBe(false);
  });
});
