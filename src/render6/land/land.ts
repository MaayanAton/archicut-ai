// 6.1: the land around a project as numbers (native/land.c): its shape as a net of points, pictures of its colours, kinds
// of ground and slopes, and the height and kind of ground at single places. Lengths in metres, u along the main view.

import wasm64 from './land.wasm';

export type LandKind = 'none' | 'open' | 'sea' | 'beach' | 'med' | 'mountains' | 'forest' | 'hills' | 'fields' | 'rural' | 'garden' | 'park' | 'urban' | 'neighborhood' | 'desert' | 'lake' | 'river';
/** In the order of native/land.c. */
const KINDS: LandKind[] = ['none', 'open', 'sea', 'beach', 'med', 'mountains', 'forest', 'hills', 'fields', 'rural', 'garden', 'park', 'urban', 'neighborhood', 'desert', 'lake', 'river'];

/** What decides the shape: the kind, a number that varies it, the radius of the flat ground, and where that ends in front of water. */
export interface LandShape { kind: LandKind; seed: number; r0: number; plateau: number }

interface Exports {
  memory: WebAssembly.Memory;
  init(): void; alloc(n: number): number; mark(): number; release(p: number): void;
  land(kind: number, seed: number, r0: number, plateau: number): void;
  water_level(): number; spread(out: number): void;
  mesh(na: number, nr: number, out: number): void;
  heights(w: number, h: number, j0: number, j1: number, z: number, at: number): void;
  pictures(w: number, h: number, j0: number, j1: number, z0: number, z1: number, z: number, at: number, col: number, kind: number, slope: number): void;
  places(n: number, uv: number, out: number): void; near(n: number, uv: number, rgb: number): void;
  grain(k: number, n: number, out: number, tmp: number): void;
}

let module: WebAssembly.Module | null = null;
function open(): Exports {
  module ??= new WebAssembly.Module(Uint8Array.from(atob(wasm64), (c) => c.charCodeAt(0)));
  const x = new WebAssembly.Instance(module, {}).exports as unknown as Exports;
  x.init();
  return x;
}

/**
 * Pictures over the net: columns go once around the project (from the main view, counter-clockwise), rows from the edge of
 * the flat ground to the horizon. col: colour (sRGB) and depth of water (255 = 16 m); kind: shares of rock, tree tops and
 * bare ground, and how open the place is to the sky; slope: slopes along u and v (half floats, 2 per point).
 */
export interface LandPictures { w: number; h: number; col: Uint8Array<ArrayBuffer>; kind: Uint8Array<ArrayBuffer>; slope: Uint16Array<ArrayBuffer> }

export class Land {
  private x = open();
  /** Height of the water, m, or null. */
  readonly water: number | null;
  /** How the rows are spread: the two marks (share of the rows) and their distances, m. */
  readonly spread: [number, number, number, number];

  constructor(o: LandShape) {
    const { x } = this;
    x.land(KINDS.indexOf(o.kind), o.seed, o.r0, o.plateau);
    const w = x.water_level();
    this.water = w < -1e6 ? null : w;
    this.spread = this.run(() => { const p = x.alloc(16); x.spread(p); return [...new Float32Array(x.memory.buffer, p, 4)] as [number, number, number, number]; });
  }
  /** Runs fn and gives back the memory it took. */
  private run<T>(fn: () => T): T { const at = this.x.mark(); try { return fn(); } finally { this.x.release(at); } }
  private floats(p: number, n: number) { return new Float32Array(this.x.memory.buffer, p, n); }

  /** (na + 1) × (nr + 1) corner points: u, v, height. */
  net(na: number, nr: number): Float32Array<ArrayBuffer> {
    const n = (na + 1) * (nr + 1) * 3;
    return this.run(() => { const p = this.x.alloc(n * 4); this.x.mesh(na, nr, p); return this.floats(p, n).slice(); });
  }

  pictures(w: number, h: number): LandPictures {
    const { x } = this, n = w * h;
    return this.run(() => {
      const z = x.alloc(n * 4), at = x.alloc(n * 4), col = x.alloc(n * 4), kind = x.alloc(n * 4), slope = x.alloc(n * 4);
      if (!slope) throw new Error('memory');
      x.heights(w, h, 0, h, z, at);
      x.pictures(w, h, 0, h, 0, h, z, at, col, kind, slope);
      const b = x.memory.buffer;
      return { w, h, col: new Uint8Array(b, col, n * 4).slice(), kind: new Uint8Array(b, kind, n * 4).slice(), slope: new Uint16Array(b, slope, n * 2).slice() };
    });
  }

  /** For places (u, v): height, steepness, and shares of rock, tree tops and bare ground (5 numbers each). */
  places(uv: ArrayLike<number>): Float32Array {
    const n = uv.length >> 1;
    if (!n) return new Float32Array(0);
    return this.run(() => { const p = this.x.alloc(n * 8), q = this.x.alloc(n * 20); this.floats(p, n * 2).set(uv); this.x.places(n, p, q); return this.floats(q, n * 5).slice(); });
  }

  /** Colours (linear) of the flat ground around the project at places (u, v). */
  near(uv: ArrayLike<number>): Float32Array<ArrayBuffer> {
    const n = uv.length >> 1;
    if (!n) return new Float32Array(0);
    return this.run(() => { const p = this.x.alloc(n * 8), q = this.x.alloc(n * 12); this.floats(p, n * 2).set(uv); this.x.near(n, p, q); return this.floats(q, n * 3).slice(); });
  }
}

/** The four small repeating pictures of fine structure (meadow, rock, tree tops, sand), n × n each, one after another. */
export function grain(n: number): Uint8Array<ArrayBuffer> {
  const x = open(), out = x.alloc(n * n * 4), tmp = x.alloc(n * n * 8), all = new Uint8Array(n * n * 16);
  x.land(1, 7, 45, 9);
  for (let k = 0; k < 4; k++) { x.grain(k, n, out, tmp); all.set(new Uint8Array(x.memory.buffer, out, n * n * 4), k * n * n * 4); }
  return all;
}
