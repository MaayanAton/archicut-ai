// The light simulation checked against cases with a known answer: brightness of a white room, sun on a floor, a lamp's
// fall-off with distance, glass, windows, shared objects and the search tree itself.
import { describe, expect, it } from 'vitest';
import { CHANNELS, MAT, TraceCore, octNormal, packInst, packLamps, packMats, packPortals, rgb9e5, type TraceCamera, type TraceInst, type TraceLamp, type TraceMat, type TracePortal, type TraceScene } from './core';

type P3 = [number, number, number];
interface Tri { a: P3; b: P3; c: P3; m: number; obj?: number }
const quad = (a: P3, b: P3, c: P3, d: P3, m: number, obj = 0): Tri[] => [{ a, b, c, m, obj }, { a, b: c, c: d, m, obj }];
/** A box; inside = true turns nothing (surfaces are seen from both sides). */
const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, m: number, obj = 0): Tri[] => [
  ...quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], m, obj), ...quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], m, obj),
  ...quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], m, obj), ...quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], m, obj),
  ...quad([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], m, obj), ...quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], m, obj)];

interface Opt { mats?: TraceMat[]; env?: P3 | ((x: number, y: number, z: number) => P3); sun?: { dir: P3; e: P3 }; lamps?: TraceLamp[]; portals?: TracePortal[]; inside?: TraceScene['inside']; shared?: Tri[]; inst?: TraceInst[]; flag?: number[] }
function sceneOf(world: Tri[], o: Opt = {}): TraceScene {
  const all = [...world, ...(o.shared ?? [])], n = all.length;
  const pos = new Float32Array(n * 9), nrm = new Int16Array(n * 6).fill(-32768), uv = new Float32Array(n * 6), col = new Uint8Array(n * 12).fill(255);
  const tri = new Uint32Array(n * 3).map((_, i) => i), tmat = new Uint16Array(n), tobj = new Uint16Array(n);
  all.forEach((t, i) => { pos.set([...t.a, ...t.b, ...t.c], i * 9); tmat[i] = t.m; tobj[i] = t.obj ?? 0; });
  const w = 256, h = 128, px = new Uint32Array(w * h);
  const env = o.env ?? [0, 0, 0];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const th = ((j + 0.5) / h) * Math.PI, ph = ((i + 0.5) / w - 0.5) * 2 * Math.PI;
    const c = typeof env === 'function' ? env(Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)) : env;
    px[j * w + i] = rgb9e5(...c);
  }
  return {
    pos, nrm, uv, col, tri, tmat, tobj, meshes: new Uint32Array(o.shared ? [0, world.length, world.length, o.shared.length] : [0, world.length]),
    inst: packInst(o.inst ?? []), mats: packMats(o.mats ?? [{ base: [1, 1, 1], spec: 0 }]), lamps: packLamps(o.lamps ?? []), portals: packPortals(o.portals ?? []),
    objFlag: new Uint8Array(o.flag ?? [0, 0, 0, 0]), texInfo: new Int32Array(0), texPx: new Uint8Array(0), holes: new Float32Array(0),
    inside: o.inside ?? [-1e6, -1e6, -1e6, 1e6, 1e6, 1e6], env: { w, h, px, k: 1 },
    sun: { dir: o.sun?.dir ?? [0, 0, 1], e: o.sun?.e ?? [0, 0, 0], radius: 0.01 },
  };
}
const look = (from: P3, to: P3, size = 16, half = 0.02): TraceCamera => {
  const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], unit = (a: P3): P3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
  const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const f = unit(sub(to, from)), r = unit(cross(f, Math.abs(f[2]) > 0.99 ? [0, 1, 0] : [0, 0, 1])), u = cross(r, f);
  return { type: 0, pos: from, right: r, up: u, fwd: f, ax: half, bx: 0, ay: half, by: 0, lens: 0, focus: 1000, w: size, h: size };
};
async function shoot(s: TraceScene, cam: TraceCamera, spp = 64, depth = 8) {
  const c = await TraceCore.create(s);
  c.camera(cam); c.options(1e9, depth, 1);
  const o = c.tile(0, 0, cam.w, cam.h, 0, spp), n = cam.w * cam.h * spp;
  const mean = new Array<number>(CHANNELS).fill(0);
  o.forEach((v, i) => { mean[i % CHANNELS] += v / n; });
  return { l: mean.slice(0, 3), albedo: mean.slice(3, 6), normal: mean.slice(6, 9), back: mean.slice(9, 12), core: c };
}
const big = 1e6;
const floor = (m = 0) => quad([-big, -big, 0], [big, -big, 0], [big, big, 0], [-big, big, 0], m);

describe('light simulation', () => {
  it('finds the same surfaces as a plain search over all triangles', async () => {
    let s = 7; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const tris: Tri[] = [];
    for (let i = 0; i < 1500; i++) { const c: P3 = [r() * 4000, r() * 4000, r() * 4000], q = (): P3 => [c[0] + r() * 500 - 250, c[1] + r() * 500 - 250, c[2] + r() * 500 - 250]; tris.push({ a: q(), b: q(), c: q(), m: 0 }); }
    const c = await TraceCore.create(sceneOf(tris));
    let bad = 0, hits = 0;
    for (let k = 0; k < 400; k++) {
      const o: P3 = [r() * 4000, r() * 4000, r() * 4000], e: P3 = [r() - 0.5, r() - 0.5, r() - 0.5], l = Math.hypot(...e), d: P3 = [e[0] / l, e[1] / l, e[2] / l];
      let best = Infinity;
      for (const t of tris) {
        const e1 = [t.b[0] - t.a[0], t.b[1] - t.a[1], t.b[2] - t.a[2]], e2 = [t.c[0] - t.a[0], t.c[1] - t.a[1], t.c[2] - t.a[2]];
        const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]], det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
        const tv = [o[0] - t.a[0], o[1] - t.a[1], o[2] - t.a[2]], u = (tv[0] * p[0] + tv[1] * p[1] + tv[2] * p[2]) / det;
        const q = [tv[1] * e1[2] - tv[2] * e1[1], tv[2] * e1[0] - tv[0] * e1[2], tv[0] * e1[1] - tv[1] * e1[0]], v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
        const tt = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
        if (u >= 0 && v >= 0 && u + v <= 1 && tt > 0 && tt < best) best = tt;
      }
      const got = c.probe(o, d);
      if (best === Infinity ? got !== -1 : Math.abs(got - best) > 0.5) bad++;
      if (best !== Infinity) hits++;
    }
    expect(hits).toBeGreaterThan(200);
    expect(bad).toBe(0);
  });

  it('keeps the light of an even white sky on a white floor (nothing lost, nothing added)', async () => {
    const r = await shoot(sceneOf(floor(), { env: [1, 1, 1] }), look([0, -2000, 1500], [0, 0, 0]), 64);
    r.l.forEach((v) => expect(v).toBeCloseTo(1, 1));
    expect(Math.abs(r.l[0] - 1)).toBeLessThan(0.02);
    expect(r.normal[2]).toBeCloseTo(1, 2);
    expect(r.back[0]).toBe(0);
  });

  it('gives a sunlit floor its albedo · light · cos / π', async () => {
    const dir: P3 = [0, Math.sin(Math.PI / 3), Math.cos(Math.PI / 3)];
    const r = await shoot(sceneOf(floor(), { mats: [{ base: [0.5, 0.25, 0.8], spec: 0 }], sun: { dir, e: [3, 3, 3] } }), look([0, -2000, 1500], [0, 0, 0]), 16);
    [0.5, 0.25, 0.8].forEach((a, i) => expect(r.l[i]).toBeCloseTo((a * 3 * 0.5) / Math.PI, 2));
  });

  it('lets a lamp fade with the square of the distance, and shades it', async () => {
    const lamp = (z: number): TraceLamp => ({ p: [0, 0, z], r: 5, i: [1e6, 1e6, 1e6], type: 'point', obj: 9 });
    const at = async (z: number, extra: Tri[] = []) => (await shoot(sceneOf([...floor(), ...extra], { lamps: [lamp(z)] }), look([1500, 0, 300], [0, 0, 0], 8, 0.002), 32)).l[0];
    expect(await at(1000)).toBeCloseTo(1 / Math.PI, 2);
    expect(await at(2000)).toBeCloseTo(0.25 / Math.PI, 2);
    expect(await at(2000, quad([-200, -200, 900], [200, -200, 900], [200, 200, 900], [-200, 200, 900], 0))).toBeLessThan(0.004);
  });

  it('fills a closed white room with bounced light', async () => {
    // Only what enters through the open side lights the room; a grey room is darker than a white one, and both are lit in the corners.
    const room = (m: number) => box(0, 0, 0, 4000, 4000, 2700, m).filter((t) => !(t.a[1] === 0 && t.b[1] === 0 && t.c[1] === 0));
    const portal: TracePortal = { c: [2000, 0, 1350], n: [0, 1, 0], a: [1, 0, 0], b: [0, 0, 1], hw: 2000, hh: 1350 };
    const run = async (a: number, portals: TracePortal[]) => (await shoot(sceneOf(room(0), { mats: [{ base: [a, a, a], spec: 0 }], env: [1, 1, 1], portals, inside: [0, 0, 0, 4000, 4000, 2700] }), look([2000, 1000, 1500], [200, 3900, 2600], 16), 128)).l[0];
    const white = await run(0.8, [portal]), grey = await run(0.4, [portal]), plain = await run(0.8, []);
    expect(white).toBeGreaterThan(0.2);
    expect(white).toBeGreaterThan(grey * 2.2);
    // Aiming at the window must not change the result, only the noise.
    expect(Math.abs(white - plain) / plain).toBeLessThan(0.03);
  });

  it('shows the background through clear glass, tinted by the pane', async () => {
    const pane = quad([-5000, 0, -5000], [5000, 0, -5000], [5000, 0, 5000], [-5000, 0, 5000], 0);
    const r = await shoot(sceneOf(pane, { mats: [{ base: [0.5, 0.8, 1], f0: 0.04, flags: MAT.GLASS }], env: [0, 0, 0] }), look([0, -2000, 0], [0, 0, 0]), 32);
    [0.48, 0.768, 0.96].forEach((v, i) => expect(r.back[i]).toBeCloseTo(v, 2));
  });

  it('draws a shared object the same as its own triangles', async () => {
    const chair = box(-200, -200, 0, 200, 200, 450, 1, 1), mats: TraceMat[] = [{ base: [0.7, 0.7, 0.7], spec: 0 }, { base: [0.8, 0.2, 0.1], rough: 0.4 }];
    const a = Math.PI / 6, moved = (t: Tri): Tri => { const q = (p: P3): P3 => [p[0] * Math.cos(a) - p[1] * Math.sin(a) + 300, p[0] * Math.sin(a) + p[1] * Math.cos(a) - 100, p[2]]; return { ...t, a: q(t.a), b: q(t.b), c: q(t.c) }; };
    const light = { env: [0.4, 0.5, 0.7] as P3, sun: { dir: [0.3, -0.5, 0.8] as P3, e: [3, 2.8, 2.5] as P3 }, mats };
    const cam = look([1500, -2500, 1400], [300, -100, 200], 24, 0.25);
    const own = await shoot(sceneOf([...floor(), ...chair.map(moved)], light), cam, 48);
    const shared = await shoot(sceneOf(floor(), { ...light, shared: chair, inst: [{ mesh: 1, obj: 1, m: [Math.cos(a), -Math.sin(a), 0, 300, Math.sin(a), Math.cos(a), 0, -100, 0, 0, 1, 0] }] }), cam, 48);
    own.l.forEach((v, i) => expect(Math.abs(v - shared.l[i]) / v).toBeLessThan(0.01));
    own.albedo.forEach((v, i) => expect(shared.albedo[i]).toBeCloseTo(v, 3));
  });

  it('never gives back more light than a surface gets (shiny, metal, coated, fabric)', async () => {
    const looks: TraceMat[] = [{ base: [1, 1, 1], rough: 0.3 }, { base: [1, 1, 1], rough: 0.25, metal: 1 }, { base: [1, 1, 1], rough: 0.6, cc: 1, ccRough: 0.05 }, { base: [1, 1, 1], rough: 0.95, sheen: 0.8, sheenC: [0.8, 0.8, 0.8] }, { base: [1, 1, 1], rough: 0.02, metal: 1 }, { base: [1, 1, 1], trans: 0.5, spec: 0 }];
    for (const m of looks) {
      const r = await shoot(sceneOf(floor(), { mats: [m], env: [1, 1, 1] }), look([0, -2000, 1500], [0, 0, 0]), 128);
      expect(r.l[0]).toBeGreaterThan(m.trans ? 0.9 : 0.85);
      expect(r.l[0]).toBeLessThan(1.04);
    }
  });

  it('packs normals and colours without visible loss', () => {
    const o = new Int16Array(2);
    octNormal(0.3, -0.5, -0.8, o, 0);
    expect(o[0]).not.toBe(-32768);
    const v = rgb9e5(3.2, 0.5, 0.01), k = 2 ** ((v >>> 27) - 24);
    expect((v & 511) * k).toBeCloseTo(3.2, 1);
    expect(((v >>> 9) & 511) * k).toBeCloseTo(0.5, 2);
  });
});
