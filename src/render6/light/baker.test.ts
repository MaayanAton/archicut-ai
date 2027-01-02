// The light of rooms, worked out by the real simulation, with threads that run right here.
import { describe, expect, it } from 'vitest';
import { newFurniture, newOpening, newRoof, newRoom, newWall, rectPts } from '../../building/factories';
import { emptyBuilding, newLevel } from '../../building/migrate';
import { buildModel } from '../../building/model';
import { visibleSolids } from '../../building/three';
import type { BuildingData } from '../../building/types';
import { packLamps, rgb9e5 } from '../../tracer/core';
import { roomsSource, underRoof } from '../buildingScene';
import { bakeShape } from './bakeScene';
import { makeBakeThread, type BakeAnswer, type BakeLight } from './bakeWorker';
import { Baker, calm, SH, type BakePort, type RoomsLight } from './baker';
import { findSpaces, spaceAt } from './spaces';

/** A thread that is none. */
function port(): BakePort {
  const p: BakePort = { onmessage: null, terminate() { p.onmessage = null; }, postMessage(o) { void run(o); } };
  const run = makeBakeThread((a: BakeAnswer) => { setTimeout(() => p.onmessage?.({ data: a } as MessageEvent<BakeAnswer>), 0); });
  return p;
}
const at = (x: number, y: number) => ({ x, y });
/** Two rooms side by side (4 × 4 and 3 × 4 m) with a closed wall between them; a window in the first one. */
function house(): BuildingData {
  const d = emptyBuilding('L'), c = [at(0, 0), at(7000, 0), at(7000, 4000), at(0, 4000)];
  d.walls = [...c.map((a, i) => newWall(`w${i}`, 'L', a, c[(i + 1) % 4], { thickness: 200 })), newWall('mid', 'L', at(4000, 0), at(4000, 4000), { thickness: 100 })];
  d.rooms = [newRoom('a', 'L', 'סלון', at(2000, 2000)), newRoom('b', 'L', 'חדר', at(5500, 2000))];
  d.openings = [newOpening('win', 'w3', 'window', 2000, { width: 2000, height: 1400, sill: 800 })];
  d.furniture = [newFurniture('table', 'L', 'coffee-table', at(2000, 2000))];
  return d;
}
const env = (light: number): BakeLight['env'] => ({ w: 16, h: 8, px: new Uint32Array(128).fill(rgb9e5(light, light, light)), k: 1 });
const dark: BakeLight = { lamps: packLamps([]), env: env(0), sun: { dir: [0, 0, 1], e: [0, 0, 0], radius: 0.005 } };

/** Mean green light at a point, from its numbers. */
const green = (q: Float32Array) => (q[6] + q[7] + q[8]) / 3;

/** Works it out to the end; tells what came after each pass. */
async function bake(d: BuildingData, light: BakeLight): Promise<{ l: RoomsLight; passes: number[]; mean: (x: number, y: number) => number }> {
  const m = buildModel(d), solids = visibleSolids(m, { levels: null, roofs: true, ceilings: true, furniture: true } as Parameters<typeof visibleSolids>[1]), s = roomsSource(d, m, solids, null), map = findSpaces(s.levels)!;
  const { shape } = bakeShape(solids, { ground: { ...s.ground, color: [0.2, 0.2, 0.15] }, lamps: s.lamps, soft: s.soft });
  const b = new Baker(port, 2), passes: number[] = [];
  let l: RoomsLight | null = null;
  await new Promise<void>((ok, no) => {
    b.onFail = (e) => no(new Error(e));
    b.onLight = (x, p) => { l = x; passes.push(p); };
    b.setBuilding(map, shape, [], [-1e6, -1e6, -1e6, 1e6, 1e6, 1e6], light);
    const wait = () => { if (l && !b.busy) ok(); else setTimeout(wait, 10); };
    wait();
  });
  b.stop();
  const light1 = l! as RoomsLight, mean = (x: number, y: number) => { const g = light1.grids.find((q) => q.space === spaceAt(light1.map, light1.tops, x, y, 1200))!, n = g.n[0] * g.n[1] * g.n[2]; let t = 0; for (let i = 0; i < n; i++) t += green(light1.sh.subarray((g.at + i) * SH)) / n; return t; };
  return { l: light1, passes, mean };
}

describe('light of the rooms', () => {
  it('a lamp lights its own room, and a wall keeps it out of the next one', async () => {
    const lamp = { ...dark, lamps: packLamps([{ type: 'point', p: [2000, 2000, 2300], r: 60, i: [1e6, 1e6, 1e6], obj: -1 }]) };
    const r = await bake(house(), lamp);
    // First a quick answer for both rooms at once, then better ones room by room.
    expect(r.passes[0]).toBe(0);
    expect(r.passes.filter((p) => p === 0)).toHaveLength(1);
    expect(r.passes.length).toBeGreaterThan(2);
    expect(r.mean(2000, 2000)).toBeGreaterThan(0.001);
    expect(r.mean(5500, 2000)).toBeLessThan(r.mean(2000, 2000) * 0.002);
    expect(r.l.sh.every((v) => Number.isFinite(v))).toBe(true);
  }, 30000);

  it('daylight comes in through the window, and only there', async () => {
    const r = await bake(house(), { ...dark, env: env(1) });
    // (The other room has no window at all.)
    expect(r.mean(2000, 2000)).toBeGreaterThan(0.01);
    expect(r.mean(5500, 2000)).toBeLessThan(r.mean(2000, 2000) * 0.01);
    // Next to the window it is brighter than at the back, and the light comes from there (the window is in the wall at x = 0).
    const g = r.l.grids.find((q) => q.space === spaceAt(r.l.map, r.l.tops, 2000, 2000, 1200))!, k = Math.floor(g.n[2] / 2), j = Math.floor(g.n[1] / 2), sh = (i: number) => r.l.sh.subarray((g.at + (k * g.n[1] + j) * g.n[0] + i) * SH);
    expect(green(sh(0))).toBeGreaterThan(green(sh(g.n[0] - 1)));
    expect(sh(Math.floor(g.n[0] / 2))[9]).toBeLessThan(0);
  }, 30000);

  it('without any light all is dark', async () => {
    const r = await bake(house(), dark);
    expect(Math.max(...r.l.sh)).toBe(0);
  }, 30000);
});

describe('the grain in the light of a room', () => {
  // Points of light in a row of boxes: dark on the left, bright on the right, with a sharp edge between, and chance on top.
  const nx = 14, ny = 9, nz = 6, n = nx * ny * nz, truth = (i: number, k: number) => ((i % nx) < 7 ? 0.2 : 1) * (k < 6 ? 1 : 0.4) + (Math.floor(i / nx) % ny) * 0.03;
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, chance = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
  /** One pass; the more samples it has, the smaller the chance. */
  const pass = (s: number) => Float32Array.from({ length: n * SH }, (_, i) => truth(Math.floor(i / SH), i % SH) + s * chance());
  const off = (v: Float32Array) => Math.sqrt(v.reduce((a, x, i) => a + (x - truth(Math.floor(i / SH), i % SH)) ** 2, 0) / v.length);
  const step = (v: Float32Array) => { let a = 0; for (let c = 0; c < nz; c++) for (let b = 0; b < ny; b++) { const r = (c * ny + b) * nx; a += v[(r + 7) * SH] - v[(r + 6) * SH]; } return a / (ny * nz); };

  it('is taken out, and edges of light and shadow stay sharp', () => {
    const before = pass(0.12), now = pass(0.06), out = calm(now, before, 4, nx, ny, nz);
    expect(off(now)).toBeGreaterThan(0.055);
    expect(off(out)).toBeLessThan(0.6 * off(now));
    expect(step(out)).toBeGreaterThan(0.72); // (0.8 in truth.)
  });
  it('leaves light without grain as it is', () => {
    const clean = pass(0), out = calm(clean, clean, 4, nx, ny, nz);
    expect(Math.max(...out.map((x, i) => Math.abs(x - clean[i])))).toBeLessThan(1e-6);
  });
});

describe('a house that is closed from above', () => {
  const roof = (d: BuildingData, level: string, x0: number, x1: number): BuildingData => ({ ...d, roofs: [...d.roofs, newRoof(`r${x0}`, level, rectPts(at(x0, -100), at(x1, 4100)), d.levels.find((l) => l.id === level)!)] });
  const closed = (d: BuildingData) => underRoof(buildModel(d));

  it('has a roof or a floor over every room', () => {
    const d = house();
    expect(closed(d)).toBe(false);
    expect(closed(roof(d, 'L', -100, 7100))).toBe(true);
    // Only the first room has a roof: the sky shines into the other one.
    expect(closed(roof(d, 'L', -100, 4050))).toBe(false);
    // Another storey: its floor is over the rooms below, and it needs a roof of its own.
    const two: BuildingData = { ...d, levels: [...d.levels, newLevel('U', 'קומה א׳', 3200, 'upper')], walls: [...d.walls, ...d.walls.map((w) => ({ ...w, id: `u${w.id}`, levelId: 'U' }))], rooms: [...d.rooms, newRoom('c', 'U', 'חדר', at(2000, 2000)), newRoom('e', 'U', 'חדר', at(5500, 2000))] };
    expect(closed(two)).toBe(false);
    expect(closed(roof(two, 'U', -100, 7100))).toBe(true);
  });
});
