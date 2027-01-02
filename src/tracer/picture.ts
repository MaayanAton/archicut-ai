// 6.1: a rendered picture as light (not yet colours for a screen), and its "development" into a photo: exposure measured
// from the picture itself, a gentle balance between a dim room and a bright view outside, glow around lamps, the same
// film curve as the live view, and the project's colour settings. The light is kept, so all of these can be changed
// after the picture was rendered, at once.

import type { Film } from './film';
import { halfTable, toHalf } from './half';

export interface Grade { brightness: number; contrast: number; saturation: number; warmth: number; vignette: number }
export interface Develop {
  /** Multiplies the light before the film curve. */
  exposure: number;
  grade: Grade;
  /** 0 = as measured, 1 = strong: how much bright windows and dark corners are evened out. */
  balance: number;
  /** Glow around very bright spots, 0…1. */
  glow: number;
  /** How much of the light's own tint (a low sun, warm lamps) is taken out, as a camera's white balance does, 0…1. */
  white: number;
}

/** Linear light of a picture, as half floats (3 per pixel). */
export class Picture {
  readonly w: number; readonly h: number;
  readonly px: Uint16Array;
  constructor(w: number, h: number) { this.w = w; this.h = h; this.px = new Uint16Array(w * h * 3); }

  /** Writes a part. m: border of the given part that is left out; step: numbers per pixel in it (the first three count). */
  put(x0: number, y0: number, w: number, h: number, rgb: Float32Array, m = { l: 0, t: 0, r: 0, b: 0 }, step = 3) {
    for (let y = m.t; y < h - m.b; y++) for (let x = m.l; x < w - m.r; x++) {
      const o = ((y0 + y) * this.w + x0 + x) * 3, i = (y * w + x) * step;
      this.px[o] = toHalf(rgb[i]); this.px[o + 1] = toHalf(rgb[i + 1]); this.px[o + 2] = toHalf(rgb[i + 2]);
    }
  }

  /** A smaller copy (k × k pixels become one). */
  smaller(k: number): Picture {
    if (k <= 1) return this;
    const H = halfTable(), w = Math.max(1, Math.floor(this.w / k)), h = Math.max(1, Math.floor(this.h / k)), out = new Picture(w, h), n = 1 / (k * k);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0;
      for (let j = 0; j < k; j++) { let i = ((y * k + j) * this.w + x * k) * 3; for (let q = 0; q < k; q++, i += 3) { r += H[this.px[i]]; g += H[this.px[i + 1]]; b += H[this.px[i + 2]]; } }
      const o = (y * w + x) * 3;
      out.px[o] = toHalf(r * n); out.px[o + 1] = toHalf(g * n); out.px[o + 2] = toHalf(b * n);
    }
    return out;
  }
}

/** Exposure that puts the picture's typical brightness at a pleasant middle grey. */
export function meter(p: Picture): number {
  const H = halfTable(), step = Math.max(1, Math.floor(Math.sqrt((p.w * p.h) / 40000)));
  const vals: number[] = [];
  for (let y = 0; y < p.h; y += step) for (let x = 0; x < p.w; x += step) {
    const i = (y * p.w + x) * 3, l = 0.2126 * H[p.px[i]] + 0.7152 * H[p.px[i + 1]] + 0.0722 * H[p.px[i + 2]];
    if (l > 1e-6) vals.push(Math.log2(l));
  }
  vals.sort((a, b) => a - b);
  // The darkest and the brightest parts (deep shadow, the sun in a window) do not decide.
  let s = 0, n = 0;
  for (let i = Math.floor(vals.length * 0.08); i < vals.length * 0.92; i++) { s += vals[i]; n++; }
  return n ? 0.2 / 2 ** (s / n) : 1;
}

/** The tint of the light: from blue to orange (0 = plain daylight, above 0 = warm), and from magenta to green (above 0 = green: what a lawn throws into a room). */
export type Cast = readonly [warm: number, green: number];
const PLAIN: Cast = [0, 0];
/** Of a green tint twice as much is taken out as of a warm or a cool one: people like the warmth of lamps, but not green ceilings. */
export const greenShare = (white: number) => Math.min(1, white * 2);

/** The tint of the light in a picture: of what arrives at the surfaces, not of their own colours, so a beige room under daylight counts as neutral. */
export function castOf(p: Picture, film: Film, exposure: number): Cast {
  const H = halfTable();
  let s = 0, t = 0, n = 0;
  for (let i = 0; i < p.w * p.h; i++) {
    const o = i * 3, ar = film.alb[o] / 65535, ag = film.alb[o + 1] / 65535, ab = film.alb[o + 2] / 65535;
    if (film.back[o + 1] > 2000 || Math.min(ar, ag, ab) < 0.05) continue;
    const r = H[p.px[o]], g = H[p.px[o + 1]], b = H[p.px[o + 2]], l = (0.2126 * r + 0.7152 * g + 0.0722 * b) * exposure;
    if (l < 0.01 || Math.min(r, g, b) <= 0) continue;
    // Bright spots do not count more than a well lit wall.
    const w = Math.min(l, 0.4);
    const lr = Math.log(r / ar), lg = Math.log(g / ag), lb = Math.log(b / ab);
    s += w * Math.max(-2, Math.min(2, (lr - lb) / 2)); t += w * Math.max(-1, Math.min(1, lg - (lr + lb) / 2)); n += w;
  }
  return n > 0 ? [Math.max(-0.6, Math.min(1, s / n)), Math.max(-0.4, Math.min(0.4, t / n))] : PLAIN;
}

/** Separable box blur of one channel (two rounds: soft enough, and as fast for a wide blur as for a small one). */
function blur(a: Float32Array, w: number, h: number, r: number): Float32Array<ArrayBuffer> {
  let src = new Float32Array(a), dst = new Float32Array(a.length);
  const k = 1 / (2 * r + 1);
  for (let round = 0; round < 2; round++) {
    for (let y = 0; y < h; y++) {
      const o = y * w;
      let s = 0;
      for (let i = -r; i <= r; i++) s += src[o + Math.max(0, Math.min(w - 1, i))];
      for (let x = 0; x < w; x++) { dst[o + x] = s * k; s += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)]; }
    }
    [src, dst] = [dst, src];
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += src[Math.max(0, Math.min(h - 1, i)) * w + x];
      for (let y = 0; y < h; y++) { dst[y * w + x] = s * k; s += src[Math.min(h - 1, y + r + 1) * w + x] - src[Math.max(0, y - r) * w + x]; }
    }
    [src, dst] = [dst, src];
  }
  return src;
}

/** Prepared once per picture, at a reduced size and its measured exposure: the local brightness (which keeps edges) and the glow. */
export interface Aids { w: number; h: number; exposure: number; /** The tint of the light (see castOf). */ cast: Cast; gainA: Float32Array; gainB: Float32Array; glow: Float32Array[] }

const MID = Math.log2(0.2);

export function prepare(pic: Picture, exposure: number, cast: Cast = PLAIN): Aids {
  const H = halfTable(), k = Math.max(1, Math.ceil(Math.max(pic.w, pic.h) / 640)), w = Math.ceil(pic.w / k), h = Math.ceil(pic.h / k);
  const L = new Float32Array(w * h), g = [new Float32Array(w * h), new Float32Array(w * h), new Float32Array(w * h)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, gg = 0, b = 0, n = 0;
    for (let j = y * k; j < Math.min(pic.h, y * k + k); j++) for (let i = x * k; i < Math.min(pic.w, x * k + k); i++) { const q = (j * pic.w + i) * 3; r += H[pic.px[q]]; gg += H[pic.px[q + 1]]; b += H[pic.px[q + 2]]; n++; }
    r = (r / n) * exposure; gg = (gg / n) * exposure; b = (b / n) * exposure;
    L[y * w + x] = Math.log2(Math.max(1e-4, 0.2126 * r + 0.7152 * gg + 0.0722 * b));
    const m = Math.max(r, gg, b), over = m > 2.4 ? Math.min(1, (m - 2.4) / 4) * Math.min(1, 14 / m) : 0;
    g[0][y * w + x] = r * over; g[1][y * w + x] = gg * over; g[2][y * w + x] = b * over;
  }
  // Guided filter of the log brightness by itself: smooth inside surfaces, sharp at window frames.
  const r = Math.max(2, Math.round(Math.max(w, h) / 26)), eps = 0.6;
  const mean = blur(L, w, h, r), sq = blur(L.map((v) => v * v), w, h, r), A = new Float32Array(w * h), B = new Float32Array(w * h);
  for (let i = 0; i < A.length; i++) { const v = Math.max(0, sq[i] - mean[i] * mean[i]); A[i] = v / (v + eps); B[i] = mean[i] * (1 - A[i]); }
  const near = Math.max(1, Math.round(w / 170)), wide = Math.max(2, Math.round(w / 36));
  const glow = g.map((c) => { const a = blur(c, w, h, near), b = blur(c, w, h, wide); return a.map((v, i) => v * 0.6 + b[i] * 0.4); });
  return { w, h, exposure, cast, gainA: blur(A, w, h, r), gainB: blur(B, w, h, r), glow };
}

const LUT = 4096;
let srgb: Float32Array | null = null;
/** Display values (0…1) of linear light, by the root of the light. */
function srgbTable(): Float32Array {
  if (!srgb) { srgb = new Float32Array(LUT + 2); for (let i = 0; i < LUT + 2; i++) { const c = (i / LUT) ** 2; srgb[i] = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; } }
  return srgb;
}

/**
 * Light to display colours for the part x0, y0, w × h of a picture, written to `out` (RGBA) as the live view does it:
 * exposure, the filmic curve, then the project's colour settings. dither: a grain of half a grey level, which keeps
 * smooth skies free of steps.
 */
export function develop(pic: Picture, x0: number, y0: number, w: number, h: number, d: Develop, aids: Aids | null, out: Uint8ClampedArray, dither = true) {
  const T = srgbTable(), H = halfTable(), W = pic.w, HH = pic.h;
  const g = d.grade, [warm, green] = aids?.cast ?? PLAIN, wr = Math.exp(-warm * d.white), wg = Math.exp(-green * greenShare(d.white)), wb = 1 / wr, ex = d.exposure / 0.6 / (0.2126 * wr + 0.7152 * wg + 0.0722 * wb);
  const enc = (c: number) => { const v = Math.sqrt(c < 0 ? 0 : c > 1 ? 1 : c) * LUT, i = v | 0; return T[i] + (T[i + 1] - T[i]) * (v - i); };
  const useLocal = !!aids && d.balance > 0, useGlow = !!aids && d.glow > 0;
  const aw = aids?.w ?? 1, ah = aids?.h ?? 1, gA = aids?.gainA, gB = aids?.gainB, glow = aids?.glow, ax0 = aids?.exposure ?? 1;
  let seed = 0x9e3779b9 ^ (x0 * 73856093) ^ (y0 * 19349663);
  for (let y = 0; y < h; y++) {
    const gy = y + y0, fy = Math.max(0, Math.min(ah - 1.001, ((gy + 0.5) / HH) * ah - 0.5)), ay = fy | 0, ty = fy - ay, q2 = ay + 1 < ah ? aw : 0;
    for (let x = 0; x < w; x++) {
      const gx = x + x0, i = (gy * W + gx) * 3, o = (y * w + x) * 4;
      let r = H[pic.px[i]], gr = H[pic.px[i + 1]], b = H[pic.px[i + 2]];
      if (useLocal || useGlow) {
        const fx = Math.max(0, Math.min(aw - 1.001, ((gx + 0.5) / W) * aw - 0.5)), ax = fx | 0, tx = fx - ax, q = ay * aw + ax, q1 = ax + 1 < aw ? 1 : 0;
        const k00 = (1 - tx) * (1 - ty), k10 = tx * (1 - ty), k01 = (1 - tx) * ty, k11 = tx * ty;
        if (useLocal) {
          const l = Math.log2(Math.max(1e-4, (0.2126 * r + 0.7152 * gr + 0.0722 * b) * ax0));
          const base = (gA![q] * k00 + gA![q + q1] * k10 + gA![q + q2] * k01 + gA![q + q2 + q1] * k11) * l + gB![q] * k00 + gB![q + q1] * k10 + gB![q + q2] * k01 + gB![q + q2 + q1] * k11;
          // Bright areas come down more than dark ones come up, as a photographer would do.
          const over = base - MID, gain = 2 ** (-(over > 0 ? over * 0.62 : over * 0.28) * d.balance);
          r *= gain; gr *= gain; b *= gain;
        }
        if (useGlow) {
          const k = (d.glow * 0.35) / ax0, G0 = glow![0], G1 = glow![1], G2 = glow![2];
          r += (G0[q] * k00 + G0[q + q1] * k10 + G0[q + q2] * k01 + G0[q + q2 + q1] * k11) * k;
          gr += (G1[q] * k00 + G1[q + q1] * k10 + G1[q + q2] * k01 + G1[q + q2 + q1] * k11) * k;
          b += (G2[q] * k00 + G2[q + q1] * k10 + G2[q + q2] * k01 + G2[q + q2 + q1] * k11) * k;
        }
      }
      r *= ex * wr; gr *= ex * wg; b *= ex * wb;
      // The filmic curve of the live view (ACES, as in three.js).
      const a0 = 0.59719 * r + 0.35458 * gr + 0.04823 * b, a1 = 0.076 * r + 0.90834 * gr + 0.01566 * b, a2 = 0.0284 * r + 0.13383 * gr + 0.83777 * b;
      const f0 = (a0 * (a0 + 0.0245786) - 0.000090537) / (a0 * (0.983729 * a0 + 0.432951) + 0.238081);
      const f1 = (a1 * (a1 + 0.0245786) - 0.000090537) / (a1 * (0.983729 * a1 + 0.432951) + 0.238081);
      const f2 = (a2 * (a2 + 0.0245786) - 0.000090537) / (a2 * (0.983729 * a2 + 0.432951) + 0.238081);
      let R = enc(1.60475 * f0 - 0.53108 * f1 - 0.07367 * f2), G = enc(-0.10208 * f0 + 1.10813 * f1 - 0.00605 * f2), B = enc(-0.00327 * f0 - 0.07276 * f1 + 1.07602 * f2);
      // Colour settings of the project (the same steps as the live view's last pass).
      const br = g.brightness * 0.25, ct = 1 + g.contrast;
      R = (R + br - 0.5) * ct + 0.5; G = (G + br - 0.5) * ct + 0.5; B = (B + br - 0.5) * ct + 0.5;
      const l = 0.2126 * R + 0.7152 * G + 0.0722 * B, s = 1 + g.saturation;
      R = (l + (R - l) * s) * (1 + g.warmth * 0.08); G = (l + (G - l) * s) * (1 + g.warmth * 0.01); B = (l + (B - l) * s) * (1 - g.warmth * 0.09);
      if (g.vignette > 0) {
        const dx = ((gx + 0.5) / W - 0.5) * (W / HH), dy = (gy + 0.5) / HH - 0.5, t = Math.max(0, Math.min(1, (Math.sqrt(dx * dx + dy * dy) * 1.25 - 0.35) / 0.7)), v = 1 - g.vignette * t * t * (3 - 2 * t);
        R *= v; G *= v; B *= v;
      }
      let n = 0;
      if (dither) { seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5; n = ((seed >>> 8) / 16777216 - 0.5) * 0.9; }
      out[o] = R * 255 + n; out[o + 1] = G * 255 + n; out[o + 2] = B * 255 + n; out[o + 3] = 255;
    }
  }
}
