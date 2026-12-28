// 6.1: the light simulation of the professional render, as seen from TypeScript. The work itself is done by the native
// part (native/tracer.c, compiled to WebAssembly); this file puts a scene into its memory and asks for tiles.
// It runs in web workers (see worker.ts) and, for the tests, directly in Node.

import wasm64 from './tracer.wasm';

export interface TraceScene {
  /** Corner points of all triangles (mm): positions, normals (octahedral, −32768 = flat), texture coordinates, colours (root of half the value). */
  pos: Float32Array; nrm: Int16Array; uv: Float32Array; col: Uint8Array;
  /** Triangles: three corners, material and object number each. */
  tri: Uint32Array; tmat: Uint16Array; tobj: Uint16Array;
  /** First triangle and count of every mesh; mesh 0 is the world, the others are placed by instances. */
  meshes: Uint32Array;
  /** 128 bytes per instance, 160 per material, 64 per lamp, 64 per window: see the structures in tracer.c. */
  inst: Uint8Array; mats: Uint8Array; lamps: Uint8Array; portals: Uint8Array;
  /** 1 = objects that hold a lamp: they do not shade their own light. 2 = parts of the building itself, 4 = lowered parts of ceilings (see above()). */
  objFlag: Uint8Array;
  /** Offset (a multiple of 16), width, height and kind of each texture, and all their pixels. */
  texInfo: Int32Array; texPx: Uint8Array;
  /** Holes in the ground: 8 numbers each. */
  holes: Float32Array;
  /** The box in which the windows bring the sky light in. */
  inside: [number, number, number, number, number, number];
  env: { w: number; h: number; px: Uint32Array; k: number };
  sun: { dir: [number, number, number]; e: [number, number, number]; radius: number };
}

export interface TraceCamera {
  /** 0 = perspective, 1 = parallel, 2 = 360° picture. */
  type: 0 | 1 | 2;
  pos: [number, number, number]; right: [number, number, number]; up: [number, number, number]; fwd: [number, number, number];
  /** Half sizes of the picture plane at distance 1 (mm for a parallel camera) and its shift. */
  ax: number; bx: number; ay: number; by: number;
  /** Radius of the lens (mm, 0 = all sharp) and the distance that is sharp (mm). */
  lens: number; focus: number;
  w: number; h: number;
}

interface Exports {
  memory: WebAssembly.Memory;
  alloc(n: number): number; mark(): number; release(m: number): void;
  set_geometry(...a: number[]): void; set_meshes(...a: number[]): void; set_materials(...a: number[]): void; set_textures(...a: number[]): void;
  set_lamps(p: number, n: number): void; set_portals(...a: number[]): void; set_holes(p: number, n: number): void; set_sun(...a: number[]): void;
  set_env(p: number, w: number, h: number, k: number): void; build(keep: number): number;
  set_camera(p: number, type: number, w: number, h: number): void; set_options(clamp: number, depth: number, seed: number): void;
  render(x: number, y: number, w: number, h: number, s0: number, n: number, out: number, skip: number): void;
  probe(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, through: number): number;
  set_cache(size: number): void; train(first: number, n: number): void;
  bake(pts: number, np: number, s0: number, n: number, seed: number, out: number): void;
  above(pts: number, n: number, none: number, out: number): void;
  rays(): number; stat(k: number): number;
}

let modulePromise: Promise<WebAssembly.Module> | null = null;
/** The compiled native part (compiled once per thread). */
export function tracerModule(): Promise<WebAssembly.Module> {
  modulePromise ??= WebAssembly.compile(Uint8Array.from(atob(wasm64), (c) => c.charCodeAt(0)) as BufferSource);
  return modulePromise;
}

/** Numbers per pixel that render() adds up: light (3), colour (3), normal (3), share of the background (3). */
export const CHANNELS = 12;
/** Numbers per light probe that bake() adds up: mean r g b, first moment of r (x y z), g and b, samples that met the inside of something, samples, light × |direction| of r (x y z), g and b, one unused. */
export const PROBE = 24;

export class TraceCore {
  private x: Exports;
  private out = 0;
  private outN = 0;
  private skipP = 0;
  private camP = 0;
  private bakeP = 0;
  private bakeN = 0;
  private envP = 0;
  private envN = 0;
  private lampP = 0;
  private lampN = 0;

  private constructor(x: Exports) { this.x = x; }

  static async create(s: TraceScene): Promise<TraceCore> {
    const inst = await WebAssembly.instantiate(await tracerModule(), {});
    const c = new TraceCore(inst.exports as unknown as Exports);
    c.load(s);
    return c;
  }

  private put(a: ArrayBufferView): number {
    const p = this.x.alloc(Math.max(16, a.byteLength));
    if (!p) throw new Error('memory');
    new Uint8Array(this.x.memory.buffer, p, a.byteLength).set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
    return p;
  }

  private load(s: TraceScene) {
    const x = this.x;
    const nt = s.tri.length / 3, nv = s.pos.length / 3;
    const nrm = this.put(s.nrm), uv = this.put(s.uv), col = this.put(s.col), tri = this.put(s.tri), tmat = this.put(s.tmat), tobj = this.put(s.tobj);
    const mats = this.put(s.mats), flag = this.put(s.objFlag), inst = this.put(s.inst), meshes = this.put(s.meshes);
    this.camP = x.alloc(72);
    const keep = x.mark();
    const pos = this.put(s.pos);
    x.set_geometry(pos, nrm, uv, col, nv, tri, tmat, tobj, nt);
    x.set_meshes(meshes, s.meshes.length / 2, inst, s.inst.byteLength / 128);
    x.set_materials(mats, s.mats.byteLength / 160, flag);
    if (!x.build(keep)) throw new Error('memory');
    // The textures take the memory that building the tree has used.
    x.set_textures(this.put(s.texInfo), s.texInfo.length / 4, this.put(s.texPx));
    x.set_portals(this.put(s.portals), s.portals.byteLength / 64, ...s.inside);
    x.set_holes(this.put(s.holes), s.holes.length / 8);
    this.relight(s);
  }

  /** Puts another sky, sun and other lamps over the same things. */
  relight(s: Pick<TraceScene, 'lamps' | 'env' | 'sun'>) {
    const x = this.x, over = (a: ArrayBufferView, at: number) => new Uint8Array(x.memory.buffer, at, a.byteLength).set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
    if (!this.lampP || s.lamps.byteLength > this.lampN) { this.lampP = this.put(s.lamps); this.lampN = s.lamps.byteLength; } else over(s.lamps, this.lampP);
    x.set_lamps(this.lampP, s.lamps.byteLength / 64);
    if (!this.envP || s.env.px.byteLength > this.envN) { this.envP = this.put(s.env.px); this.envN = s.env.px.byteLength; } else over(s.env.px, this.envP);
    x.set_env(this.envP, s.env.w, s.env.h, s.env.k);
    x.set_sun(...s.sun.dir, ...s.sun.e, s.sun.radius);
  }

  camera(c: TraceCamera) {
    new Float32Array(this.x.memory.buffer, this.camP, 18).set([...c.pos, ...c.right, ...c.up, ...c.fwd, c.ax, c.bx, c.ay, c.by, c.lens, c.focus]);
    this.x.set_camera(this.camP, c.type, c.w, c.h);
  }

  /** clamp: brightest light one bounced path may bring (keeps out lone bright dots); depth: most bounces. */
  options(clamp: number, depth: number, seed: number) { this.x.set_options(clamp, depth, seed); }

  /** Memory of bounced light: size of its cells in mm (0 = off: every path is followed to its end). */
  cache(size: number) { this.x.set_cache(size); }
  /** Fills that memory with n more paths. */
  train(first: number, n: number) { this.x.train(first, n); }

  /** Samples s0 … s0 + n − 1 of a tile, as a new array of w · h · CHANNELS sums. skip: blocks of 8 × 8 px to leave out. */
  tile(px: number, py: number, w: number, h: number, s0: number, n: number, skip?: Uint8Array | null): Float32Array {
    const need = w * h * CHANNELS;
    if (need > this.outN) { this.out = this.x.alloc(need * 4); this.skipP = this.x.alloc(((w + 7) >> 3) * ((h + 7) >> 3) + 16); this.outN = need; if (!this.out || !this.skipP) throw new Error('memory'); }
    const mem = new Float32Array(this.x.memory.buffer, this.out, need);
    mem.fill(0);
    if (skip) new Uint8Array(this.x.memory.buffer, this.skipP, skip.length).set(skip);
    this.x.render(px, py, w, h, s0, n, this.out, skip ? this.skipP : 0);
    return mem.slice();
  }

  /**
   * Light at points in space (x, y, z and the number of the room, one after the other): samples s0 … s0 + n − 1 of each,
   * as sums of PROBE numbers per point. Needs cache() and learns more light for that memory on the way.
   */
  bake(pts: Float32Array, s0: number, n: number, seed: number): Float32Array {
    const np = pts.length / 4;
    if (np > this.bakeN) { this.bakeP = this.x.alloc(np * (4 + PROBE) * 4); this.bakeN = np; if (!this.bakeP) throw new Error('memory'); }
    new Float32Array(this.x.memory.buffer, this.bakeP, pts.length).set(pts);
    const at = this.bakeP + this.bakeN * 16;
    new Float32Array(this.x.memory.buffer, at, np * PROBE).fill(0);
    this.x.bake(this.bakeP, np, s0, n, seed, at);
    return new Float32Array(this.x.memory.buffer, at, np * PROBE).slice();
  }

  /** Heights at which points (x, y, z each) meet the building above them; `none` where there is only sky. Two for each: with and without lowered parts of ceilings. */
  above(pts: Float32Array, none: number): Float32Array {
    const n = pts.length / 3, need = Math.ceil((n * 5) / (4 + PROBE)) + 1;
    if (need > this.bakeN) { this.bakeP = this.x.alloc(need * (4 + PROBE) * 4); this.bakeN = need; if (!this.bakeP) throw new Error('memory'); }
    new Float32Array(this.x.memory.buffer, this.bakeP, pts.length).set(pts);
    const at = this.bakeP + pts.length * 4;
    this.x.above(this.bakeP, n, none, at);
    return new Float32Array(this.x.memory.buffer, at, n * 2).slice();
  }

  /** Distance from a point along a direction to the first thing met (−1 = nothing). */
  probe(o: [number, number, number], d: [number, number, number], throughGlass = false) { return this.x.probe(...o, ...d, throughGlass ? 1 : 0); }
  get rays() { return this.x.rays(); }
  /** Nodes, packs, triangles and bytes in use. */
  get stats() { return { nodes: this.x.stat(0), packs: this.x.stat(1), tris: this.x.stat(2), bytes: this.x.stat(3) }; }
}

// ------------------------------------------------------------------ writing the native structures

export const MAT = { GLASS: 1, WATER: 2, CUT: 4, VCOL: 8, FOLIAGE: 16, HOLES: 32, NOSHADOW: 64, TINT: 128, ALPHA: 256, FLAT: 512, GLOW: 1024, FROST: 2048, UV1: 4096, SURF: 8192, LEAF: 16384 } as const;

export interface TraceMat {
  base: [number, number, number]; opacity?: number; rough?: number; metal?: number; f0?: number; spec?: number;
  cc?: number; ccRough?: number; sheen?: number; sheenRough?: number; sheenC?: [number, number, number]; trans?: number;
  emis?: [number, number, number]; nscale?: number; uvm?: [number, number, number, number, number, number]; bump?: number; foam?: number;
  tex?: number; ntex?: number; atex?: number; etex?: number; rtex?: number; flags?: number; lamp?: number;
  /** With MAT.UV1: first place in the relief picture and size of the range (corners keep 16-bit parts of it in their colour). */
  uv1?: [number, number, number, number];
  /** With MAT.SURF: the slopes of a composed surface (bump: the slope that the full value stands for); tex holds its roughness too. With MAT.LEAF: the slopes of leaves; tex holds their outline. */
  stex?: number;
}

export function packMats(list: TraceMat[]): Uint8Array {
  const buf = new ArrayBuffer(Math.max(1, list.length) * 160), f = new Float32Array(buf), i = new Int32Array(buf);
  list.forEach((m, k) => {
    const o = k * 40;
    f.set(m.base, o); f[o + 3] = m.opacity ?? 1;
    f[o + 4] = m.rough ?? 0.6; f[o + 5] = m.metal ?? 0; f[o + 6] = m.f0 ?? 0.04; f[o + 7] = m.spec ?? 1;
    f[o + 8] = m.cc ?? 0; f[o + 9] = m.ccRough ?? 0.1; f[o + 10] = m.sheen ?? 0; f[o + 11] = m.sheenRough ?? 0.6;
    f.set(m.sheenC ?? [0, 0, 0], o + 12); f[o + 15] = m.trans ?? 0;
    f.set(m.emis ?? [0, 0, 0], o + 16); f[o + 19] = m.nscale ?? 1;
    f.set(m.uvm ?? [1, 0, 0, 0, 1, 0], o + 20); f[o + 26] = m.bump ?? 1; f[o + 27] = m.foam ?? 0;
    i[o + 28] = m.tex ?? -1; i[o + 29] = m.ntex ?? -1; i[o + 30] = m.atex ?? -1; i[o + 31] = m.etex ?? -1;
    i[o + 32] = m.flags ?? 0; i[o + 33] = m.lamp ?? 0; i[o + 34] = m.rtex ?? -1; i[o + 35] = m.stex ?? -1;
    if (m.uv1) f.set([m.uv1[0], m.uv1[1], m.uv1[2] / 65535, m.uv1[3] / 65535], o + 36);
  });
  return new Uint8Array(buf);
}

export interface TraceInst { /** Rows of the 3 × 4 transform. */ m: number[]; mesh: number; obj: number; tint?: [number, number, number] }
export function packInst(list: TraceInst[]): Uint8Array {
  const buf = new ArrayBuffer(list.length * 128), f = new Float32Array(buf), i = new Int32Array(buf);
  list.forEach((q, k) => { const o = k * 32; f.set(q.m, o); f.set(q.tint ?? [1, 1, 1], o + 24); i[o + 27] = q.mesh; i[o + 28] = q.obj; });
  return new Uint8Array(buf);
}

export interface TraceLamp {
  p: [number, number, number]; r: number; i: [number, number, number]; range?: number; type: 'point' | 'spot' | 'strip';
  /** Direction of a spot, or half the length vector of a strip. */
  ax?: [number, number, number]; /** Cosines of the outer and inner angle of a spot. */ c0?: number; c1?: number; /** Which way a strip shines, square to it (none: all round). */ dir?: readonly [number, number, number]; obj: number;
  /** The room it is in (for the light probes). */ space?: number;
}
export function packLamps(list: TraceLamp[]): Uint8Array {
  const buf = new ArrayBuffer(list.length * 64), f = new Float32Array(buf), i = new Int32Array(buf);
  list.forEach((l, k) => {
    const o = k * 16;
    f.set(l.p, o); f[o + 3] = l.r; f.set(l.i, o + 4); f[o + 7] = l.range ?? 0; f.set(l.ax ?? [0, 0, -1], o + 8);
    i[o + 11] = l.type === 'spot' ? 1 : l.type === 'strip' ? 2 : 0; f[o + 12] = l.c0 ?? 0; f[o + 13] = l.c1 ?? 0; i[o + 14] = l.obj;
    if (l.type === 'strip') { const d = l.dir ?? [0, 0, 0]; f[o + 12] = d[0]; f[o + 13] = d[1]; f[o + 7] = d[2]; }
    f[o + 15] = l.space ?? 0;
  });
  return new Uint8Array(buf);
}

export interface TracePortal { c: [number, number, number]; /** Into the room. */ n: [number, number, number]; a: [number, number, number]; b: [number, number, number]; hw: number; hh: number; k?: number }
export function packPortals(list: TracePortal[]): Uint8Array {
  const buf = new ArrayBuffer(list.length * 64), f = new Float32Array(buf);
  list.forEach((p, k) => {
    const o = k * 16;
    f.set(p.c, o); f[o + 3] = p.hw; f.set(p.n, o + 4); f[o + 7] = p.hh; f.set(p.a, o + 8); f[o + 11] = 4 * p.hw * p.hh; f.set(p.b, o + 12); f[o + 15] = p.k ?? 1;
  });
  return new Uint8Array(buf);
}

/** A unit normal in two 16-bit numbers (octahedral mapping). */
export function octNormal(x: number, y: number, z: number, out: Int16Array, at: number) {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z);
  if (!(s > 0)) { out[at] = -32768; out[at + 1] = 0; return; }
  let u = x / s, v = y / s;
  if (z < 0) { const a = (1 - Math.abs(v)) * (u >= 0 ? 1 : -1), b = (1 - Math.abs(u)) * (v >= 0 ? 1 : -1); u = a; v = b; }
  out[at] = Math.round(Math.max(-1, Math.min(1, u)) * 32767); out[at + 1] = Math.round(Math.max(-1, Math.min(1, v)) * 32767);
}

/** Three linear colour values as one shared-exponent number. */
export function rgb9e5(r: number, g: number, b: number): number {
  const MAX = 65408, c = (v: number) => (v > 0 ? Math.min(v, MAX) : 0);
  r = c(r); g = c(g); b = c(b);
  const m = Math.max(r, g, b);
  let e = Math.max(-16, Math.floor(Math.log2(m || 1e-30))) + 16;
  let k = 2 ** (e - 24);
  if (Math.floor(m / k + 0.5) === 512) { e++; k *= 2; }
  return ((Math.floor(r / k + 0.5) | (Math.floor(g / k + 0.5) << 9) | (Math.floor(b / k + 0.5) << 18) | (e << 27)) >>> 0);
}
