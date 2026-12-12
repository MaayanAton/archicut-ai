// 6.0: limits reported after 5.0, fixed: wash basins with real bowls (and a basin set into a vanity worktop cuts it
// out), wall design over part of the height only, and smooth domes and vaults (no steps between facets).
import { describe, expect, it } from 'vitest';
import { v2 } from '../geometry/vec';
import { emptyBuilding, migrateBuilding } from './migrate';
import { buildModel, type BPrim } from './model';
import { rectWalls } from './edit';
import { newFurniture, newRoof } from './factories';
import { furn, itemParts } from './furniture';
import { placeItem } from './place';
import { applySurfaceFinish, clearSurfaceFinish, wallSurfaces } from './surfaces';
import { roofGeom } from './roofs';
import { richFinish } from '../materials/finish';
import type { BuildingData, Roof } from './types';

let n = 0;
const id = () => `v6l${++n}`;
const wallBase = { height: null, kind: 'exterior' as const, phase: 'new' as const, left: { material: 'paint', color: '#ffffff' }, right: { material: 'paint', color: '#eeeeee' }, core: '#cccccc' };
const room = (rid: string, name: string, x: number, y: number) => ({ id: rid, levelId: 'L0', name, mode: 'auto' as const, seed: v2(x, y), pts: [], floor: { material: 'parquet', color: '#c89a64', tileW: 1200, tileH: 180, angle: 0 }, state: 'all' as const, showArea: true });
function house(): BuildingData {
  const d = emptyBuilding('L0');
  d.walls = rectWalls(0, 0, 10000, 6000, 250, 'L0', wallBase, id);
  d.walls.push({ id: 'wp', levelId: 'L0', a: v2(5000, 0), b: v2(5000, 6000), thickness: 100, ...wallBase, kind: 'interior' });
  d.rooms = [room('r1', 'סלון', 2500, 3000), room('r2', 'חדר רחצה', 7500, 3000)];
  return d;
}
const prisms = (m: ReturnType<typeof buildModel>, sid: string) => (m.solids.find((s) => s.id === sid)?.prims ?? []).filter((p): p is Extract<BPrim, { t: 'prism' }> => p.t === 'prism');

describe('6.0 wash basins', () => {
  it('the wall basin and the double vanity have bowls sunk below their top', () => {
    for (const kind of ['basin', 'basin-double']) {
      const it0 = furn(kind);
      const parts = itemParts({ kind, w: it0.w, d: it0.d, h: it0.h });
      const holed = parts.filter((p) => p.t === 'poly' && p.holes?.length);
      expect(holed.length, kind).toBeGreaterThan(kind === 'basin' ? 1 : 3);
      const low = Math.min(...parts.filter((p) => p.t === 'poly').map((p) => (p as { z0: number }).z0));
      expect(low, kind).toBeLessThan(it0.h - 100);
    }
  });

  it('a basin set into the vanity worktop is placed on it and cuts the worktop and the cabinet', () => {
    const d = house();
    d.furniture.push(newFurniture('van', 'L0', 'vanity-cabinet', v2(7500, 5600), 0));
    const pl = placeItem(d, null, d.levels[0], 'basin-inset', v2(7500, 5600), 0);
    expect(pl.elev).toBe(850);
    d.furniture.push(newFurniture('bi', 'L0', 'basin-inset', pl.p, 0, 'new', { elev: pl.elev }));
    const m = buildModel(d);
    const cut = prisms(m, 'van').filter((p) => p.holes?.length);
    expect(cut.length).toBeGreaterThanOrEqual(2);
    const zs = m.solids.find((s) => s.id === 'bi')!.prims.flatMap((p) => (p.t === 'prism' ? [p.z0.c] : [p.z0]));
    expect(Math.min(...zs)).toBeLessThan(850 - 140);
  });
});

describe('6.0 wall design over part of the height', () => {
  const surf = (d: BuildingData, wallId: string, roomId: string) => {
    const m = buildModel(d);
    const w = d.walls.find((x) => x.id === wallId)!;
    return { m, s: wallSurfaces(m, w).find((x) => x.room === roomId)! };
  };
  const south = (d: BuildingData) => d.walls.find((w) => Math.abs(w.a.y - w.b.y) < 1 && Math.min(w.a.y, w.b.y) < 200)!;

  it('a dado in one room changes only that room, only up to its height, and re-applying replaces it', () => {
    const d0 = house();
    const sw = south(d0);
    const { m, s } = surf(d0, sw.id, 'r2');
    const tile = richFinish('tile-white', '#f2f1ed');
    const d1 = applySurfaceFinish(d0, m, [{ wallId: sw.id, side: s.side, room: 'r2' }], tile, { z0: 0, z1: 1200 });
    const zs = d1.walls.find((w) => w.id === sw.id)!.zones!;
    expect(zs.length).toBe(1);
    expect(zs[0]).toMatchObject({ side: s.side, z0: 0, z1: 1200, room: 'r2', seg: true });
    // the surface itself (full height) and the living room's part keep their finish
    expect(surf(d1, sw.id, 'r2').s.finish.material).toBe(s.finish.material);
    expect(surf(d1, sw.id, 'r1').s.zoneId).toBeNull();
    // the other side of the wall is untouched
    expect(d1.walls.find((w) => w.id === sw.id)!.left).toEqual(sw.left);
    expect(d1.walls.find((w) => w.id === sw.id)!.right).toEqual(sw.right);
    const d2 = applySurfaceFinish(d1, buildModel(d1), [{ wallId: sw.id, side: s.side, room: 'r2' }], richFinish('marble-white'), { z0: 0, z1: 1200 });
    const z2 = d2.walls.find((w) => w.id === sw.id)!.zones!;
    expect(z2.length).toBe(1);
    expect(z2[0].finish.material).toBe('marble-white');
    // a band above it is another zone; the room's band follows the room in the model
    const d3 = applySurfaceFinish(d2, buildModel(d2), [{ wallId: sw.id, side: s.side, room: 'r2' }], richFinish('paint-satin', '#ddd'), { z0: 1200, z1: 1300 });
    expect(d3.walls.find((w) => w.id === sw.id)!.zones!.length).toBe(2);
    const mz = buildModel(d3).levels[0].walls.find((x) => x.w.id === sw.id)!.zones;
    expect(mz.every((z) => (z.s0 ?? 0) >= 4900)).toBe(true);
  });

  it('full height still works as in 5.0, and bands survive save / load and are cleared with the surface', () => {
    const d0 = house();
    const sw = south(d0);
    const { m, s } = surf(d0, sw.id, 'r2');
    const ref = { wallId: sw.id, side: s.side, room: 'r2' };
    const full = applySurfaceFinish(d0, m, [ref], richFinish('tile-white'));
    expect(surf(full, sw.id, 'r2').s.finish.material).toBe('tile-white');
    const both = applySurfaceFinish(full, buildModel(full), [ref], richFinish('marble-white'), { z0: 0, z1: 900 });
    const back = migrateBuilding(JSON.parse(JSON.stringify(both)), id).data;
    expect(back.walls.find((w) => w.id === sw.id)!.zones!.map((z) => [z.z0, z.z1])).toEqual(both.walls.find((w) => w.id === sw.id)!.zones!.map((z) => [z.z0, z.z1]));
    expect(clearSurfaceFinish(both, ref).walls.find((w) => w.id === sw.id)!.zones).toBeUndefined();
  });
});

describe('6.0 smooth domes and vaults', () => {
  const base = (): Roof => newRoof('rf', 'L0', [v2(0, 0), v2(9000, 0), v2(9000, 9000), v2(0, 9000)], emptyBuilding('L0').levels[0]);
  /** Largest difference of the top height at a corner shared by several roof pieces. */
  const step = (r: Roof) => {
    const g = roofGeom(r, 0);
    const at = new Map<string, number[]>();
    for (const p of g.prims) if (p.part === 'roof') for (const q of p.poly) {
      const k = `${Math.round(q.x)},${Math.round(q.y)}`;
      if (!at.has(k)) at.set(k, []);
      at.get(k)!.push(p.z1.c + p.z1.cx * q.x + p.z1.cy * q.y);
    }
    let worst = 0;
    for (const zs of at.values()) worst = Math.max(worst, Math.max(...zs) - Math.min(...zs));
    return worst;
  };
  it('the pieces of a dome meet at the same height on top (no steps between rings)', () => {
    expect(step({ ...base(), form: 'dome', shape: 'flat' })).toBeLessThan(1);
    expect(step({ ...base(), form: 'dome', shape: 'flat', radius: 3000 })).toBeLessThan(1);
  });
  it('the strips of a barrel vault meet at the same height on top', () => {
    expect(step({ ...base(), form: 'vault', shape: 'gable' })).toBeLessThan(1);
  });
});
