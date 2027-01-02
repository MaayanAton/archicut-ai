// 6.1: the light collected so far for a picture (or for a band of rows of a large one), pixel by pixel, with the
// colour and the direction of what each pixel shows (they help the cleaning) and the background behind it.

import { CHANNELS } from './core';
import { halfTable } from './half';

export class Film {
  readonly w: number; readonly h: number;
  /** Sum of light (3 numbers per pixel), and of its brightness in every other pass (to see how settled it is). */
  readonly light: Float32Array; readonly half: Float32Array;
  readonly count: Uint16Array; readonly halfCount: Uint16Array;
  /** Averages: surface colour, surface direction, share of the background. */
  readonly alb: Uint16Array; readonly nrm: Int16Array; readonly back: Uint16Array;
  /** The background itself (linear light as half floats). */
  readonly plate: Uint16Array;
  /** Exposure of the picture once it is known (0 = not yet): edges in front of a bright background are mixed for it. */
  exposure = 0;

  constructor(w: number, h: number, plate?: Uint16Array) {
    this.w = w; this.h = h;
    const n = w * h;
    this.light = new Float32Array(n * 3); this.half = new Float32Array(n); this.count = new Uint16Array(n); this.halfCount = new Uint16Array(n);
    this.alb = new Uint16Array(n * 3); this.nrm = new Int16Array(n * 3); this.back = new Uint16Array(n * 3);
    this.plate = plate ?? new Uint16Array(n * 3);
  }

  /** Adds a tile of n samples per pixel. skip: 8 × 8 blocks that were left out. */
  add(x0: number, y0: number, w: number, h: number, n: number, px: Float32Array, odd: boolean, skip?: Uint8Array | null) {
    const bw = (w + 7) >> 3;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (skip && skip[(y >> 3) * bw + (x >> 3)]) continue;
      const i = (y0 + y) * this.w + x0 + x, s = (y * w + x) * CHANNELS, i3 = i * 3;
      const c1 = this.count[i] + n, k = n / c1;
      this.light[i3] += px[s]; this.light[i3 + 1] += px[s + 1]; this.light[i3 + 2] += px[s + 2];
      if (odd) { this.half[i] += 0.2126 * px[s] + 0.7152 * px[s + 1] + 0.0722 * px[s + 2]; this.halfCount[i] += n; }
      for (let q = 0; q < 3; q++) {
        const a = Math.min(1, px[s + 3 + q] / n) * 65535, m = Math.max(-1, Math.min(1, px[s + 6 + q] / n)) * 32767, b = Math.min(1, px[s + 9 + q] / n) * 65535;
        this.alb[i3 + q] += Math.round((a - this.alb[i3 + q]) * k);
        this.nrm[i3 + q] += Math.round((m - this.nrm[i3 + q]) * k);
        this.back[i3 + q] += Math.round((b - this.back[i3 + q]) * k);
      }
      this.count[i] = c1;
    }
  }

  /** The picture as it stands in a part: average light in front of the background, 3 numbers per pixel. */
  view(x0: number, y0: number, w: number, h: number): Float32Array {
    const out = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y0 + y) * this.w + x0 + x, k = 1 / Math.max(1, this.count[i]), o = (y * w + x) * 3;
      for (let q = 0; q < 3; q++) out[o + q] = this.light[i * 3 + q] * k;
    }
    return this.overPlate(x0, y0, w, h, out);
  }

  /** What the cleaning needs for a part: light without the background, colour and direction (9 numbers per pixel). */
  features(x0: number, y0: number, w: number, h: number): Float32Array {
    const out = new Float32Array(w * h * 9);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y0 + y) * this.w + x0 + x, k = 1 / Math.max(1, this.count[i]), o = (y * w + x) * 9;
      for (let q = 0; q < 3; q++) { out[o + q] = this.light[i * 3 + q] * k; out[o + 3 + q] = this.alb[i * 3 + q] / 65535; out[o + 6 + q] = this.nrm[i * 3 + q] / 32767; }
    }
    return out;
  }

  /**
   * Puts light (3 numbers per pixel) in front of the background. A pixel on the edge of a window frame is part frame,
   * part sky; mixed as light, a sliver of a very bright sky would already look white and the edge ragged. So there the
   * two are mixed as they will look, after the film curve (roughly x / (x + 1) at the picture's exposure).
   */
  overPlate(x0: number, y0: number, w: number, h: number, rgb: Float32Array): Float32Array {
    const H = halfTable(), { back, plate, w: W, h: HH } = this, k = this.exposure > 0 ? 0.7 / this.exposure : 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const px = x0 + x, py = y0 + y, i = (py * W + px) * 3, b = back[i + 1], o = (y * w + x) * 3;
      if (!b && !back[i] && !back[i + 2]) continue;
      // The share of this pixel that is open, compared with its neighbours: 1 inside a window, whatever its glass is.
      let most = b;
      if (k) for (let v = Math.max(0, py - 1); v <= Math.min(HH - 1, py + 1); v++) for (let u = Math.max(0, px - 1); u <= Math.min(W - 1, px + 1); u++) most = Math.max(most, back[(v * W + u) * 3 + 1]);
      const c = most ? b / most : 1;
      for (let q = 0; q < 3; q++) {
        const light = Math.max(0, rgb[o + q]), sky = H[plate[i + q]] * back[i + q] * (1 / 65535);
        if (!k || c > 0.985) { rgb[o + q] = light + sky; continue; }
        const full = light + sky / c, t = (1 - c) * (light / (light + k)) + c * (full / (full + k));
        rgb[o + q] = (k * t) / (1 - t);
      }
    }
    return rgb;
  }

  /**
   * How far a block of 8 × 8 pixels is from settled: the difference between all passes and every other one, compared
   * with the root of the brightness (as the eye sees grain), at the exposure of the final picture.
   */
  noise(bx: number, by: number, exposure: number): number {
    let e = 0, n = 0;
    const x1 = Math.min(this.w, bx * 8 + 8), y1 = Math.min(this.h, by * 8 + 8), H = halfTable(), px = (x1 - bx * 8) * (y1 - by * 8);
    for (let y = by * 8; y < y1; y++) for (let x = bx * 8; x < x1; x++) {
      const i = y * this.w + x, c = this.count[i], hc = this.halfCount[i];
      if (!c || !hc) return Infinity;
      const a = (0.2126 * this.light[i * 3] + 0.7152 * this.light[i * 3 + 1] + 0.0722 * this.light[i * 3 + 2]) / c;
      e += Math.abs(a - this.half[i] / hc);
      n += a + (this.back[i * 3 + 1] / 65535) * H[this.plate[i * 3 + 1]];
    }
    return (e / px) * Math.sqrt(exposure / Math.max(1e-7, n / px));
  }
}
