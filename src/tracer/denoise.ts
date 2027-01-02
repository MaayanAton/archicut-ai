// 6.1: takes the grain out of a rendered picture. It runs the network of Intel Open Image Denoise (see THIRD_PARTY.md)
// in the app's own small interpreter (native/denoise.c), in the same web workers that rendered the picture.

import wasm64 from './denoise.wasm';

interface Exports {
  memory: WebAssembly.Memory;
  alloc(n: number): number; mark(): number; release(m: number): void;
  load(p: number): number; run(px: number, w: number, h: number, out: number): number;
}

// The network sees light on a scale that follows the eye ("perceptually uniform"); these are its own constants.
const A = 1.41283765e3, B = 1.64593172, C = 4.31384981e-1, D = -2.94139609e-3, E = 1.92653254e-1, F = 6.26026094e-3, G = 9.98620152e-1;
const forward = (y: number) => (y <= 1.5794576e-6 ? A * y : y <= 3.22087631e-2 ? B * Math.pow(y, C) + D : E * Math.log(y + F) + G);
const inverse = (x: number) => (x <= 2.23151711e-3 ? x / A : x <= 3.70974749e-1 ? Math.pow((x - D) / B, 1 / C) : Math.exp((x - G) / E) - F);
const TOP = forward(65504);

/** The network's weights as bytes (loaded only when a professional render needs them). */
export async function loadWeights(): Promise<Uint8Array> {
  const { default: text } = await import('./weights');
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

/** Numbers per pixel given to clean(): light, colour of the surface (0…1) and its direction (−1…1). */
export const CLEAN_IN = 9;

export class Denoiser {
  private x: Exports;
  private constructor(x: Exports) { this.x = x; }

  static async create(weights: Uint8Array): Promise<Denoiser> {
    const mod = await WebAssembly.compile(Uint8Array.from(atob(wasm64), (c) => c.charCodeAt(0)) as BufferSource);
    const x = (await WebAssembly.instantiate(mod, {})).exports as unknown as Exports;
    // The packed weights go to the end of the memory first, so that their room is free again after unpacking.
    const p = x.alloc(weights.length + 4_200_000);
    if (!p) throw new Error('memory');
    x.release(p);
    const at = p + 4_100_000;
    new Uint8Array(x.memory.buffer, at, weights.length).set(weights);
    if (x.load(at) !== weights.length) throw new Error('weights');
    return new Denoiser(x);
  }

  /**
   * Cleans a tile of w × h pixels. scale brings the picture's typical light to the level the network was trained on
   * (see lightScale). Returns the light, 3 numbers per pixel.
   */
  clean(px: Float32Array, w: number, h: number, scale: number): Float32Array {
    const x = this.x, W = (w + 15) & ~15, H = (h + 15) & ~15, m = x.mark();
    const ip = x.alloc(W * H * CLEAN_IN * 4), op = x.alloc(W * H * 12);
    if (!ip || !op) throw new Error('memory');
    const a = new Float32Array(x.memory.buffer, ip, W * H * CLEAN_IN);
    for (let y = 0; y < H; y++) for (let q = 0; q < W; q++) {
      // Sizes are filled up to multiples of 16 by mirroring the border.
      const sy = y < h ? y : Math.max(0, 2 * h - 1 - y), sx = q < w ? q : Math.max(0, 2 * w - 1 - q), s = (sy * w + sx) * CLEAN_IN, t = (y * W + q) * CLEAN_IN;
      for (let k = 0; k < 3; k++) {
        a[t + k] = forward(Math.max(0, px[s + k]) * scale) / TOP;
        a[t + 3 + k] = Math.min(1, Math.max(0, px[s + 3 + k]));
        a[t + 6 + k] = Math.min(1, Math.max(-1, px[s + 6 + k])) * 0.5 + 0.5;
      }
    }
    if (!x.run(ip, W, H, op)) { x.release(m); throw new Error('memory'); }
    const r = new Float32Array(x.memory.buffer, op, W * H * 3), out = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let q = 0; q < w * 3; q++) out[y * w * 3 + q] = Math.max(0, inverse(Math.max(0, r[y * W * 3 + q]) * TOP)) / scale;
    x.release(m);
    return out;
  }
}

/** The light scale of a picture for the network: its typical brightness (mean of the logarithm over blocks) goes to 0.18. */
export function lightScale(film: { w: number; h: number; light: Float32Array; count: Uint16Array }): number {
  const { w, h, light, count } = film, nx = Math.ceil(w / 16), ny = Math.ceil(h / 16);
  let s = 0, n = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x0 = Math.floor((i * w) / nx), x1 = Math.floor(((i + 1) * w) / nx), y0 = Math.floor((j * h) / ny), y1 = Math.floor(((j + 1) * h) / ny);
    let l = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const q = y * w + x, o = q * 3; l += (0.212671 * light[o] + 0.71516 * light[o + 1] + 0.072169 * light[o + 2]) / Math.max(1, count[q]); }
    l /= (x1 - x0) * (y1 - y0);
    if (l > 1e-8) { s += Math.log2(l); n++; }
  }
  return n ? 0.18 / 2 ** (s / n) : 1;
}
