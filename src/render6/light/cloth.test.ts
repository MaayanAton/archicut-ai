// Curtains of thick cloth: points of light of their own right behind them.
import { describe, expect, it } from 'vitest';
import { newFurniture, newOpening, newRoom, newWall } from '../../building/factories';
import { emptyBuilding } from '../../building/migrate';
import { buildModel } from '../../building/model';
import { visibleSolids } from '../../building/three';
import type { BuildingData, Furniture } from '../../building/types';
import { packLamps, rgb9e5 } from '../../tracer/core';
import { roomsSource } from '../buildingScene';
import { bakeShape } from './bakeScene';
import { makeBakeThread, type BakeAnswer } from './bakeWorker';
import { Baker, SH, type BakePort, type RoomsLight } from './baker';
import { before, behind, onSheet, sheetGrid, sheetsOf } from './cloth';
import { findSpaces, spaceAt } from './spaces';

const at = (x: number, y: number) => ({ x, y });
/** A room of 4 × 4 m with a window (2 × 1.4 m, 80 cm up) in its left wall, and perhaps a curtain before it. */
function room(curtain?: Partial<Furniture> & { kind: string }): BuildingData {
  const d = emptyBuilding('L'), c = [at(0, 0), at(4000, 0), at(4000, 4000), at(0, 4000)];
  d.walls = c.map((a, i) => newWall(`w${i}`, 'L', a, c[(i + 1) % 4], { thickness: 200 }));
  d.rooms = [newRoom('a', 'L', 'חדר', at(2000, 2000))];
  d.openings = [newOpening('win', 'w3', 'window', 2000, { width: 2000, height: 1400, sill: 800 })];
  // (Its back to the left wall: turned by 90°.)
  if (curtain) { const f = newFurniture('cu', 'L', curtain.kind, at(0, 2000)), w = 2400, t = curtain.d ?? f.d; d.furniture = [{ ...f, ...curtain, w, h: 2500, elev: 0, rot: 90, p: at(100 + t / 2, 2000) }]; }
  return d;
}
const parts = (d: BuildingData) => { const m = buildModel(d), solids = visibleSolids(m, { levels: null, roofs: true, ceilings: true, furniture: true } as Parameters<typeof visibleSolids>[1]); return { m, solids, s: roomsSource(d, m, solids, null) }; };
const sheets = (d: BuildingData) => { const { solids, s } = parts(d); return sheetsOf(solids, s.hung!); };

async function bake(d: BuildingData, own: boolean): Promise<RoomsLight> {
  const { solids, s } = parts(d), { shape } = bakeShape(solids, { ground: { ...s.ground, color: [0.2, 0.2, 0.15] }, lamps: s.lamps, soft: s.soft });
  const port = (): BakePort => { const p: BakePort = { onmessage: null, terminate() { p.onmessage = null; }, postMessage(o) { void run(o); } }, run = makeBakeThread((a: BakeAnswer) => { setTimeout(() => p.onmessage?.({ data: a } as MessageEvent<BakeAnswer>), 0); }); return p; };
  const b = new Baker(port, 1);
  let l: RoomsLight | null = null;
  await new Promise<void>((ok, no) => {
    b.onFail = (e) => no(new Error(e));
    b.onLight = (x) => { l = x; };
    b.setBuilding(findSpaces(s.levels), shape, [], [-1e6, -1e6, -1e6, 1e6, 1e6, 1e6], { lamps: packLamps([]), env: { w: 16, h: 8, px: new Uint32Array(128).fill(rgb9e5(1, 1, 1)), k: 1 }, sun: { dir: [0, 0, 1], e: [0, 0, 0], radius: 0.005 } }, 0, undefined, own ? sheetsOf(solids, s.hung!) : []);
    const wait = () => { if (l && !b.busy) ok(); else setTimeout(wait, 10); };
    wait();
  });
  b.stop();
  return l! as RoomsLight;
}

describe('curtains of thick cloth', () => {
  it('a closed pair is one sheet, a pair drawn to the sides are two; what one sees through is none', () => {
    const [s, ...more] = sheets(room({ kind: 'curtain-wave' }));
    expect(more).toEqual([]);
    expect(s.w).toBeGreaterThan(2350); expect(s.w).toBeLessThan(2450);
    expect(s.h).toBeGreaterThan(2300);
    // It hangs at the left wall: the window is on its left, the room in front of it.
    const [a, b, c] = onSheet(s, 0, 2000, 1500);
    expect(a).toBeCloseTo(s.w / 2, -2); expect(b).toBeGreaterThan(50); expect(c).toBeGreaterThan(1400);
    expect(before(s)[0]).toBeGreaterThan(300);
    expect(behind([s], 115, 2000, 1500)).toBe(true);
    expect(behind([s], 800, 2000, 1500)).toBe(false);
    expect(behind([s], 115, 500, 1500)).toBe(false);
    const two = sheets(room({ kind: 'curtain-wave', opt: { open: 60 } }));
    expect(two.length).toBe(2);
    for (const q of two) expect(q.w).toBeLessThan(620);
    expect(sheets(room({ kind: 'curtain-sheer' }))).toEqual([]);
    // (Of the two layers only the thick one counts.)
    expect(sheets(room({ kind: 'curtain-double' })).length).toBe(2);
    expect(sheets(room())).toEqual([]);
  });

  it('its points stand in rows right behind it', () => {
    const [s] = sheets(room({ kind: 'curtain-pleat' })), { grid, pts } = sheetGrid(s, 3, 40), [nx, nz] = grid.n;
    expect(pts.length).toBe(nx * nz * 4);
    expect(grid.at).toBe(40);
    for (let i = 0; i < pts.length; i += 4) { const [a, b, c] = onSheet(s, pts[i], pts[i + 1], pts[i + 2]); expect(Math.abs(b)).toBeLessThan(0.01); expect(a).toBeGreaterThan(40); expect(a).toBeLessThan(s.w - 40); expect(c).toBeGreaterThan(40); expect(c).toBeLessThan(s.h - 40); expect(pts[i]).toBeGreaterThan(100); }
  });

  it('the light of the window stays behind the cloth, where the window is', async () => {
    const d = room({ kind: 'curtain-wave', mats: [{ mat: 'cu-cotton' }, null] as never }), l = await bake(d, true), g = l.grids.find((q) => q.sheet)!, plain = await bake(d, false);
    // Light on a white surface that faces the window (towards −x): either − more.
    const back = (i: number) => { const f = (g.at + i) * SH + 6; return l.sh[f] - l.sh[f + 3]; }, [nx, nz] = g.n, mid = Math.floor(nx / 2);
    const row = (z: number) => back(Math.round((z - g.o[2] - 50) / g.step[1]) * nx + mid);
    expect(row(1500)).toBeGreaterThan(0.25);
    expect(row(300)).toBeLessThan(row(1500) * 0.12);
    expect(nz).toBeGreaterThan(5);
    // The points of the room itself no longer know it.
    const most = (x: RoomsLight) => { const r = x.grids[0]; let m = 0; for (let i = 0; i < r.n[0] * r.n[1] * r.n[2]; i++) m = Math.max(m, x.sh[(r.at + i) * SH + 6]); return m; };
    expect(most(plain)).toBeGreaterThan(0.1);
    expect(most(l)).toBeLessThan(most(plain) * 0.5);
    expect(spaceAt(l.map, l.tops, 2000, 2000, 1000)).toBe(l.grids[0].space);
  }, 40000);
});
