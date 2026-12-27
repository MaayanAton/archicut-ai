// 6.1: the picture being made: the light of all samples so far, and what turns it into a photo: exposure measured from
// the picture itself, a gentle balance between a dim room and a bright view outside, the same film curve as the live
// view, glow around lamps, and the project's colour settings.

import { CHANNELS } from './core';

export interface Grade { brightness: number; contrast: number; saturation: number; warmth: number; vignette: number }
export interface Develop {
  /** Multiplies the light before the film curve. */
  exposure: number;
  grade: Grade;
  /** 0 = as measured, 1 = strong: how much bright windows and dark corners are evened out. */
  balance: number;
  /** Glow around very bright spots, 0…1. */
  glow: number;
}

/** Sums of samples per pixel for a picture (or a band of it). */
export class Film {
  readonly w: number; readonly h: number;
  /** Sum of light (3 numbers per pixel), and of its brightness in every other pass (to see how settled it is). */
  readonly light: Float32Array; readonly half: Float32Array;
  readonly count: Uint16Array; readonly halfCount: Uint16Array;
  /** Averages: surface colour, surface direction, share of the background. */
  readonly alb: Uint16Array; readonly nrm: Int16Array; readonly back: Uint16Array;
  /** The background itself (linear), when the picture has one. */
  plate: Float32Array | null = null;

  constructor(w: number, h: number) {
    this.w = w; this.h = h;
    const n = w * h;
    this.light = new Float32Array(n * 3); this.half = new Float32Array(n); this.count = new Uint16Array(n); this.halfCount = new Uint16Array(n);
    this.alb = new Uint16Array(n * 3); this.nrm = new Int16Array(n * 3); this.back = new Uint16Array(n * 3);
  }

  /** Adds a tile of n samples per pixel. skip: 8 × 8 blocks that were left out. */
  add(x0: number, y0: number, w: number, h: number, n: number, px: Float32Array, odd: boolean, skip?: Uint8Array | null) {
    const bw = (w + 7) >> 3;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (skip && skip[(y >> 3) * bw + (x >> 3)]) continue;
      const i = (y0 + y) * this.w + x0 + x, s = (y * w + x) * CHANNELS, i3 = i * 3;
      const c0 = this.count[i], c1 = c0 + n, k = n / c1;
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

  /** The average light, without the background, as plain numbers. */
  mean(): Float32Array {
    const out = new Float32Array(this.light.length);
    for (let i = 0; i < this.count.length; i++) { const k = 1 / Math.max(1, this.count[i]); out[i * 3] = this.light[i * 3] * k; out[i * 3 + 1] = this.light[i * 3 + 1] * k; out[i * 3 + 2] = this.light[i * 3 + 2] * k; }
    return out;
  }

  /** Puts the background behind the light. */
  compose(light: Float32Array): Float32Array {
    const p = this.plate;
    if (!p) return light;
    for (let i = 0; i < light.length; i++) light[i] += p[i] * this.back[i] * (1 / 65535);
    return light;
  }

  /** How far a block of 8 × 8 pixels is from settled (relative noise; the background is taken into account). */
  noise(bx: number, by: number): number {
    let e = 0, n = 0;
    const x1 = Math.min(this.w, bx * 8 + 8), y1 = Math.min(this.h, by * 8 + 8);
    for (let y = by * 8; y < y1; y++) for (let x = bx * 8; x < x1; x++) {
      const i = y * this.w + x, c = this.count[i], hc = this.halfCount[i];
      if (!c || !hc) return Infinity;
      const a = (0.2126 * this.light[i * 3] + 0.7152 * this.light[i * 3 + 1] + 0.0722 * this.light[i * 3 + 2]) / c, b = this.half[i] / hc;
      e += Math.abs(a - b); n += a + (this.plate ? (this.back[i * 3 + 1] / 65535) * this.plate[i * 3 + 1] : 0);
    }
    return e / Math.sqrt(Math.max(1e-6, n) * (x1 - bx * 8) * (y1 - by * 8) * 0.25 + 1e-9) / 1;
  }
}

/** Exposure that puts the picture's typical brightness at a pleasant middle grey. weight: centre counts more. */
export function meter(rgb: Float32Array, w: number, h: number): number {
  let s = 0, n = 0;
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 40000)));
  const vals: number[] = [];
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
    const i = (y * w + x) * 3, l = 0.2126 * rgb[i] + 0.7152 * rgb[i + 1] + 0.0722 * rgb[i + 2];
    if (l > 1e-6) vals.push(Math.log2(l));
  }
  vals.sort((a, b) => a - b);
  // The darkest and the brightest parts (deep shadow, the sun in a window) do not decide.
  for (let i = Math.floor(vals.length * 0.08); i < vals.length * 0.92; i++) { s += vals[i]; n++; }
  return n ? 0.2 / 2 ** (s / n) : 1;
}

/** Separable box blur of one channel (three passes ≈ a soft round blur). */
function blur(a: Float32Array, w: number, h: number, r: number): Float32Array<ArrayBuffer> {
  let src = a as Float32Array<ArrayBuffer>, dst = new Float32Array(a.length);
  const pass = (n: number, m: number, at: (i: number, j: number) => number) => {
    for (let j = 0; j < m; j++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += src[at(Math.max(0, Math.min(n - 1, i)), j)];
      for (let i = 0; i < n; i++) { dst[at(i, j)] = s / (2 * r + 1); s += src[at(Math.min(n - 1, i + r + 1), j)] - src[at(Math.max(0, i - r), j)]; }
    }
    const t = src === a ? new Float32Array(a.length) : src; src = dst; dst = t;
  };
  for (let k = 0; k < 2; k++) { pass(w, h, (i, j) => j * w + i); pass(h, w, (i, j) => i * w + j); }
  return src;
}

/** Prepared once per picture: the local brightness (edge-preserving) and the glow, both at a reduced size. */
export interface Aids { w: number; h: number; k: number; gainA: Float32Array; gainB: Float32Array; glow: Float32Array[]; mid: number }
export function prepare(rgb: Float32Array, W: number, H: number, exposure: number): Aids {
  const k = Math.max(1, Math.ceil(Math.max(W, H) / 640)), w = Math.ceil(W / k), h = Math.ceil(H / k);
  const L = new Float32Array(w * h), g = [new Float32Array(w * h), new Float32Array(w * h), new Float32Array(w * h)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, gg = 0, b = 0, n = 0;
    for (let j = y * k; j < Math.min(H, y * k + k); j++) for (let i = x * k; i < Math.min(W, x * k + k); i++) { const q = (j * W + i) * 3; r += rgb[q]; gg += rgb[q + 1]; b += rgb[q + 2]; n++; }
    r = (r / n) * exposure; gg = (gg / n) * exposure; b = (b / n) * exposure;
    const l = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
    L[y * w + x] = Math.log2(Math.max(1e-4, l));
    const m = Math.max(r, gg, b), over = m > 2.4 ? Math.min(1, (m - 2.4) / 4) * Math.min(1, 14 / m) : 0;
    g[0][y * w + x] = r * over; g[1][y * w + x] = gg * over; g[2][y * w + x] = b * over;
  }
  // Guided filter of the log brightness by itself: smooth inside surfaces, sharp at window frames.
  const r = Math.max(2, Math.round(Math.max(w, h) / 26)), eps = 0.6;
  const mean = blur(L, w, h, r), sq = blur(L.map((v) => v * v), w, h, r), A = new Float32Array(w * h), B = new Float32Array(w * h);
  for (let i = 0; i < A.length; i++) { const v = Math.max(0, sq[i] - mean[i] * mean[i]); A[i] = v / (v + eps); B[i] = mean[i] * (1 - A[i]); }
  const small = Math.max(1, Math.round(w / 170)), wide = Math.max(2, Math.round(w / 36));
  const glow = g.map((c) => { const a = blur(c, w, h, small), b = blur(c, w, h, wide); return a.map((v, i) => v * 0.6 + b[i] * 0.4); });
  return { w, h, k, gainA: blur(A, w, h, r), gainB: blur(B, w, h, r), glow, mid: Math.log2(0.2) };
}

const LUT = 4096;
let srgb: Uint8ClampedArray | null = null;
/** Display values of 0…1 linear light. */
function srgbTable(): Uint8ClampedArray {
  if (!srgb) { srgb = new Uint8ClampedArray(LUT + 1); for (let i = 0; i <= LUT; i++) { const c = (i / LUT) ** 2; srgb[i] = 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055); } }
  return srgb;
}

/**
 * Linear light to display colours for a part of the picture (rows y0 … y0 + h − 1 of `rgb`, which is W wide), as the
 * live view does it: exposure, the filmic curve, then the project's colour settings.
 */
export function develop(rgb: Float32Array, W: number, H: number, y0: number, h: number, d: Develop, aids: Aids | null, out: Uint8ClampedArray, x0 = 0, w = W) {
  srgbTable();
  const g = d.grade, ex = d.exposure / 0.6;
  const enc = (c: number) => { c = c < 0 ? 0 : c > 1 ? 1 : c; return srgb![Math.round(Math.sqrt(c) * LUT)] / 255; };
  const useLocal = aids && d.balance > 0, useGlow = aids && d.glow > 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const gy = y + y0, gx = x + x0, i = (gy * W + gx) * 3, o = (y * w + x) * 4;
    let r = rgb[i], gr = rgb[i + 1], b = rgb[i + 2];
    if (aids && (useLocal || useGlow)) {
      const fx = Math.max(0, Math.min(aids.w - 1.001, (gx + 0.5) / aids.k - 0.5)), fy = Math.max(0, Math.min(aids.h - 1.001, (gy + 0.5) / aids.k - 0.5));
      const ax = fx | 0, ay = fy | 0, tx = fx - ax, ty = fy - ay, q = ay * aids.w + ax, q1 = ax + 1 < aids.w ? 1 : 0, q2 = ay + 1 < aids.h ? aids.w : 0;
      const at = (t: Float32Array) => (t[q] * (1 - tx) + t[q + q1] * tx) * (1 - ty) + (t[q + q2] * (1 - tx) + t[q + q2 + q1] * tx) * ty;
      if (useLocal) {
        const l = Math.log2(Math.max(1e-4, (0.2126 * r + 0.7152 * gr + 0.0722 * b) * d.exposure));
        const base = at(aids.gainA) * l + at(aids.gainB), over = base - aids.mid;
        // Bright areas come down more than dark ones come up, as a photographer would do.
        const gain = 2 ** (-(over > 0 ? over * 0.62 : over * 0.28) * d.balance);
        r *= gain; gr *= gain; b *= gain;
      }
      if (useGlow) { const k = (d.glow * 0.35) / d.exposure; r += at(aids.glow[0]) * k; gr += at(aids.glow[1]) * k; b += at(aids.glow[2]) * k; }
    }
    r *= ex; gr *= ex; b *= ex;
    // The filmic curve of the live view (ACES, as in three.js).
    const a0 = 0.59719 * r + 0.35458 * gr + 0.04823 * b, a1 = 0.076 * r + 0.90834 * gr + 0.01566 * b, a2 = 0.0284 * r + 0.13383 * gr + 0.83777 * b;
    const f0 = (a0 * (a0 + 0.0245786) - 0.000090537) / (a0 * (0.983729 * a0 + 0.432951) + 0.238081);
    const f1 = (a1 * (a1 + 0.0245786) - 0.000090537) / (a1 * (0.983729 * a1 + 0.432951) + 0.238081);
    const f2 = (a2 * (a2 + 0.0245786) - 0.000090537) / (a2 * (0.983729 * a2 + 0.432951) + 0.238081);
    let R = enc(1.60475 * f0 - 0.53108 * f1 - 0.07367 * f2), G = enc(-0.10208 * f0 + 1.10813 * f1 - 0.00605 * f2), B = enc(-0.00327 * f0 - 0.07276 * f1 + 1.07602 * f2);
    // Colour settings of the project (the same steps as the live view's last pass).
    const br = g.brightness * 0.25;
    R = (R + br - 0.5) * (1 + g.contrast) + 0.5; G = (G + br - 0.5) * (1 + g.contrast) + 0.5; B = (B + br - 0.5) * (1 + g.contrast) + 0.5;
    const l = 0.2126 * R + 0.7152 * G + 0.0722 * B, s = 1 + g.saturation;
    R = (l + (R - l) * s) * (1 + g.warmth * 0.08); G = (l + (G - l) * s) * (1 + g.warmth * 0.01); B = (l + (B - l) * s) * (1 - g.warmth * 0.09);
    if (g.vignette > 0) {
      const dx = ((gx + 0.5) / W - 0.5) * (W / H), dy = (gy + 0.5) / H - 0.5, t = Math.max(0, Math.min(1, (Math.hypot(dx, dy) * 1.25 - 0.35) / 0.7)), v = 1 - g.vignette * t * t * (3 - 2 * t);
      R *= v; G *= v; B *= v;
    }
    out[o] = R * 255; out[o + 1] = G * 255; out[o + 2] = B * 255; out[o + 3] = 255;
  }
}
