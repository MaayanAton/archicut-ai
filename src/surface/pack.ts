// 6.1: smaller copies and packed forms of a surface picture (see native/surface.c). Runs in the surface worker.

import wasm64 from './surface.wasm';

/** One size of a picture: colour with roughness, and slopes. Packed (BC7 / BC5) or plain (4 and 2 bytes per pixel). */
export interface Level { w: number; h: number; col: Uint8Array; slope: Uint8Array | null }

interface Exports {
  memory: WebAssembly.Memory;
  init(): void; alloc(n: number): number; mark(): number; release(p: number): void;
  halve(col: number, slope: number, w: number, h: number, gain: number, oc: number, os: number): void;
  bc7(src: number, w: number, h: number, out: number): void; bc5(src: number, w: number, h: number, out: number): void;
}

export class Packer {
  private x: Exports;
  private constructor(x: Exports) { this.x = x; }
  static async create(): Promise<Packer> {
    const { instance } = await WebAssembly.instantiate(Uint8Array.from(atob(wasm64), (c) => c.charCodeAt(0)) as BufferSource, {});
    const x = instance.exports as unknown as Exports;
    x.init();
    return new Packer(x);
  }

  /** Packs one size of a picture that was made elsewhere. */
  one(col: Uint8Array, slope: Uint8Array | null, w: number, h: number): Level {
    const x = this.x, at = x.mark(), b = Math.ceil(w / 4) * Math.ceil(h / 4) * 16;
    const put = (a: Uint8Array) => { const p = x.alloc(a.length); if (!p) throw new Error('memory'); new Uint8Array(x.memory.buffer, p, a.length).set(a); return p; };
    try {
      const c = put(col), s = slope ? put(slope) : 0, o = x.alloc(b), take = () => new Uint8Array(x.memory.buffer, o, b).slice();
      if (!o) throw new Error('memory');
      x.bc7(c, w, h, o);
      const l: Level = { w, h, col: take(), slope: null };
      if (s) { x.bc5(s, w, h, o); l.slope = take(); }
      return l;
    } finally { x.release(at); }
  }

  /** All sizes of a picture, from the full one down to one pixel. `gain`: slope that the value 127 stands for. */
  levels(col: Uint8Array, slope: Uint8Array | null, w: number, h: number, gain: number, packed: boolean): Level[] {
    const x = this.x, at = x.mark(), out: Level[] = [], n = w * h;
    const put = (a: Uint8Array) => { const p = x.alloc(a.length); if (!p) throw new Error('memory'); new Uint8Array(x.memory.buffer, p, a.length).set(a); return p; };
    try {
      let c = put(col), s = slope ? put(slope) : 0;
      const blocks = Math.ceil(w / 4) * Math.ceil(h / 4) * 16, o = packed ? x.alloc(blocks) : 0;
      let c2 = x.alloc(n * 4), s2 = slope ? x.alloc(n * 2) : 0;
      if (!c2 || (packed && !o)) throw new Error('memory');
      for (;;) {
        const b = Math.ceil(w / 4) * Math.ceil(h / 4) * 16, take = (p: number, len: number) => new Uint8Array(x.memory.buffer, p, len).slice();
        const l: Level = { w, h, col: null as unknown as Uint8Array, slope: null };
        if (packed) { x.bc7(c, w, h, o); l.col = take(o, b); if (s) { x.bc5(s, w, h, o); l.slope = take(o, b); } }
        else { l.col = take(c, w * h * 4); if (s) l.slope = take(s, w * h * 2); }
        out.push(l);
        if (w === 1 && h === 1) return out;
        x.halve(c, s, w, h, gain, c2, s2);
        w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
        [c, c2] = [c2, c]; [s, s2] = [s2, s];
      }
    } finally { x.release(at); }
  }
}
