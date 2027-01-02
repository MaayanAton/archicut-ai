// Small scenes for the tests of the light simulation.
import { packInst, packLamps, packMats, packPortals, rgb9e5, type TraceCamera, type TraceInst, type TraceLamp, type TraceMat, type TracePortal, type TraceScene } from './core';

export type P3 = [number, number, number];
export interface Tri { a: P3; b: P3; c: P3; m: number; obj?: number }
export const quad = (a: P3, b: P3, c: P3, d: P3, m: number, obj = 0): Tri[] => [{ a, b, c, m, obj }, { a, b: c, c: d, m, obj }];
/** A box; inside = true turns nothing (surfaces are seen from both sides). */
export const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, m: number, obj = 0): Tri[] => [
  ...quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], m, obj), ...quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], m, obj),
  ...quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], m, obj), ...quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], m, obj),
  ...quad([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], m, obj), ...quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], m, obj)];
/** A closed block whose faces all look outwards. */
export const block = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, m: number, obj = 0): Tri[] => [
  ...quad([x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], m, obj), ...quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], m, obj),
  ...quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], m, obj), ...quad([x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], m, obj),
  ...quad([x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], m, obj), ...quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], m, obj)];

export interface Opt { mats?: TraceMat[]; env?: P3 | ((x: number, y: number, z: number) => P3); sun?: { dir: P3; e: P3 }; lamps?: TraceLamp[]; portals?: TracePortal[]; inside?: TraceScene['inside']; shared?: Tri[]; inst?: TraceInst[]; flag?: number[] }
export function sceneOf(world: Tri[], o: Opt = {}): TraceScene {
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
export const look = (from: P3, to: P3, size = 16, half = 0.02): TraceCamera => {
  const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], unit = (a: P3): P3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
  const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const f = unit(sub(to, from)), r = unit(cross(f, Math.abs(f[2]) > 0.99 ? [0, 1, 0] : [0, 0, 1])), u = cross(r, f);
  return { type: 0, pos: from, right: r, up: u, fwd: f, ax: half, bx: 0, ay: half, by: 0, lens: 0, focus: 1000, w: size, h: size };
};
export const big = 1e6;
export const floor = (m = 0) => quad([-big, -big, 0], [big, -big, 0], [big, big, 0], [-big, big, 0], m);
