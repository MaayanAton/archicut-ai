// 6.1: composes the picture of a finish from the surface sheets: planks, tiles, bricks and stones, each cut from another
// place of the sheet, with joints, rounded edges, relief and roughness. Everything is measured in millimetres and works
// on plain arrays, so the same code runs in a worker, for the small previews and in the tests.

import { TILE, tileForm, type RoofKind } from '../materials/roofTile';
import { SHEETS, type SheetId } from './sheets';

export type RGB = [number, number, number];

/** How the light and dark of a sheet become the colours of a finish. */
export type Dye =
  /** The photograph, moved to the colour of the finish. */
  | 'tint'
  /** Marble: ground in colour 1, veins in colour 2. */
  | 'vein'
  /** Granite, quartz, rubber: dark grains in colour 2, the rest in colour 1, some lighter. */
  | 'grain'
  /** Terrazzo: chips of colour 2 and its relatives in a ground of colour 1. */
  | 'chips'
  /** Flowers of colour 2 over leaves of colour 1. */
  | 'bloom'
  /** A picture drawn by code (wallpapers, decorated tiles), as it is. */
  | 'print'
  | 'flat';

export interface Look {
  sheet?: SheetId;
  dye: Dye;
  c1: string; c2: string;
  /** Strength of the light and dark of the sheet per colour channel (1 = as photographed; below 0 turns them round). */
  k: RGB;
  /** Relief: mm from its darkest to its lightest places; for sheets with a height picture, a factor of their heights. */
  relief: number;
  rough: number;
  /** How much rougher (+) or smoother (-) the dark places are. */
  uneven: number;
  /** Size of the sheet's picture against its real size; along its length it may be drawn out a little more (wood). */
  zoom: number; stretch?: number;
  /** Two shifted copies in soft patches, so that no repeat shows on large areas. */
  blend?: boolean;
  /** Soft light and dark patches (part of the brightness). */
  cloud?: number;
  /** Only the light and dark of the sheet counts, not its shades of colour (concrete, glazed tiles). */
  mono?: boolean;
  /** The natural colours of the photograph, moved as far as colour 1 is from this one (lawn, leaves). */
  from?: string;
}

/** How a surface is cut into pieces. Sizes in mm. */
export type Cut =
  | { k: 'whole' }
  | { k: 'planks'; tw: number; th: number; lay: 'straight' | 'staggered' | 'herringbone' | 'chevron' | 'basket'; n: number }
  | { k: 'tiles'; tw: number; th: number; half: boolean }
  | { k: 'hex'; r: number }
  | { k: 'stones'; tw: number; th: number }
  | { k: 'triangles'; tw: number; th: number }
  | { k: 'islands'; tw: number; th: number }
  | { k: 'steps'; tw: number; th: number }
  | { k: 'slats'; tw: number };

export interface Recipe {
  /** What one picture shows, mm. */
  w: number; h: number;
  /** Pixels per mm that suit the working view. */
  dx: number; dy: number;
  cut: Cut;
  a: Look;
  /** What shows between the pieces: a joint of one colour, or another look (grass between stones). */
  gap: { w: number; color: string; depth: number; rough: number; look?: Look } | null;
  /** Rounded edges: width and drop, mm; ragged edges, mm; darker towards the edge (0..1). */
  edge: { w: number; drop: number; ragged: number; dark: number };
  /** Differences between the pieces: brightness and warmth. */
  tone: number; warm: number;
  /** Raised or sunk form inside every piece. */
  form?: 'panel' | 'wave' | 'cast' | RoofKind;
  /** No relief at all. */
  flat: boolean;
  /** The colour is given by the material (the picture is grey), so that one picture serves every colour. */
  tint: string | null;
  seed: number;
}

/** A decoded sheet: colours (sRGB, 4 bytes per pixel) and heights (first of 4 bytes), rows from the top. */
export interface Pixels { w: number; h: number; data: Uint8Array | Uint8ClampedArray }
export interface Sheet { id: SheetId; col: Pixels; hgt: Pixels | null; small: Pixels[]; smallH: Pixels[] }
export const newSheet = (id: SheetId, col: Pixels, hgt: Pixels | null): Sheet => ({ id, col, hgt, small: [col], smallH: hgt ? [hgt] : [] });

/** One picture, rows from the bottom (as the graphics card reads them): colour and roughness, slopes (127 = `gain`). */
export interface Picture { w: number; h: number; col: Uint8Array; slope: Uint8Array | null; gain: number }

// ------------------------------------------------------------------ colours and numbers

export const LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) { const v = i / 255; LIN[i] = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }
const ENC = new Uint8Array(4097);
for (let i = 0; i <= 4096; i++) { const v = i / 4096; ENC[i] = Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); }
export const enc = (v: number) => ENC[v <= 0 ? 0 : v >= 1 ? 4096 : (v * 4096 + 0.5) | 0];
const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const sat = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const step = (a: number, b: number, v: number) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mod = (a: number, n: number) => ((a % n) + n) % n;

export function linear(hex: string): RGB {
  const h = /^#?([0-9a-f]{6})$/i.exec(hex)?.[1] ?? '999999';
  return [LIN[parseInt(h.slice(0, 2), 16)], LIN[parseInt(h.slice(2, 4), 16)], LIN[parseInt(h.slice(4, 6), 16)]];
}
/** Colour of ground on which something grows: the sheet's own green, moved as far as the chosen colour is from the usual one. */
export function grown(L: Look): RGB {
  const c = linear(L.c1), a = linear(L.from ?? L.c1), nat = SHEETS[L.dye === 'bloom' ? 'leaves' : L.sheet!].mean;
  return c.map((v, i) => Math.min(0.9, (nat[i] * 1.2 * v) / Math.max(0.004, a[i]))) as RGB;
}
/** 0..1, always the same for the same three numbers. */
export function hash(a: number, b: number, c = 0): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h = Math.imul(h ^ (h >>> 16), 1911520717);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Soft noise (0..1) with nx × ny cells over the picture, going on at its edges; read row by row. */
class Soft {
  private g: Float32Array; private ix: Int32Array; private fx: Float32Array;
  private nx: number; private ny: number; private W: number;
  constructor(nx: number, ny: number, W: number, seed: number) {
    this.nx = nx = Math.max(1, Math.round(nx)); this.ny = ny = Math.max(1, Math.round(ny)); this.W = W;
    this.g = new Float32Array(nx * ny); for (let i = 0; i < nx * ny; i++) this.g[i] = hash(i % nx, Math.floor(i / nx), seed);
    this.ix = new Int32Array(W); this.fx = new Float32Array(W);
    for (let i = 0; i < W; i++) { const x = ((i + 0.5) / W) * nx, k = Math.floor(x), f = x - k; this.ix[i] = k % nx; this.fx[i] = f * f * (3 - 2 * f); }
  }
  /** Values of the row at v (0..1) into out: all of it, or `n` places from `from` on (going round at the end). */
  row(v: number, out: Float32Array, from = 0, n = this.W) {
    const { g, nx, ny, ix, fx } = this, y = mod(v, 1) * ny, k = Math.floor(y) % ny, f0 = y - Math.floor(y), f = f0 * f0 * (3 - 2 * f0);
    const a = k * nx, b = ((k + 1) % ny) * nx;
    for (let j = 0, i = from % this.W; j < n; j++, i = i + 1 === this.W ? 0 : i + 1) {
      const p = ix[i], q = p + 1 === nx ? 0 : p + 1, t = fx[i];
      const u = g[a + p] + (g[a + q] - g[a + p]) * t, w = g[b + p] + (g[b + q] - g[b + p]) * t;
      out[j] = u + (w - u) * f;
    }
  }
}

// ------------------------------------------------------------------ sheets at the wanted size

function halve(p: Pixels): Pixels {
  const w = Math.max(1, p.w >> 1), h = Math.max(1, p.h >> 1), d = new Uint8Array(w * h * 4), s = p.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = (y * 2 * p.w + x * 2) * 4, b = a + 4, c = a + p.w * 4, e = c + 4, o = (y * w + x) * 4;
    d[o] = ENC[((LIN[s[a]] + LIN[s[b]] + LIN[s[c]] + LIN[s[e]]) * 1024) | 0]; d[o + 1] = ENC[((LIN[s[a + 1]] + LIN[s[b + 1]] + LIN[s[c + 1]] + LIN[s[e + 1]]) * 1024) | 0];
    d[o + 2] = ENC[((LIN[s[a + 2]] + LIN[s[b + 2]] + LIN[s[c + 2]] + LIN[s[e + 2]]) * 1024) | 0]; d[o + 3] = 255;
  }
  return { w, h, data: d };
}
/** The smallest stored copy that still has all the detail of W × H pixels. */
function near(list: Pixels[], W: number, H: number): Pixels {
  for (let i = 0; ; i++) {
    const p = list[i];
    if (p.w < 2 * W || p.h < 2 * H || p.w < 8 || p.h < 8) return p;
    if (!list[i + 1]) list.push(halve(p));
  }
}

/** Weights that turn n values into m (a soft average when it gets smaller, a smooth line when it gets larger). */
function taps(n: number, m: number, mirror: boolean): { at: Int32Array; w: Float32Array; t: number } {
  const r = n / m, big = r <= 1, R = big ? 2 : r * 1.5, t = Math.ceil(R * 2) + 1, at = new Int32Array(m * t), w = new Float32Array(m * t);
  const cubic = (x: number) => { x = Math.abs(x); return x < 1 ? 1.5 * x * x * x - 2.5 * x * x + 1 : x < 2 ? -0.5 * x * x * x + 2.5 * x * x - 4 * x + 2 : 0; };
  for (let i = 0; i < m; i++) {
    const c = (i + 0.5) * r - 0.5, a = Math.ceil(c - R); let s = 0;
    for (let k = 0; k < t; k++) {
      const j = a + k, d = j - c, q = big ? cubic(d) : Math.max(0, 1 - Math.abs(d) / R) ;
      w[i * t + k] = q; s += q;
      let p = mirror ? mod(j, 2 * n) : mod(j, n); if (p >= n) p = 2 * n - 1 - p;
      at[i * t + k] = p;
    }
    for (let k = 0; k < t; k++) w[i * t + k] /= s;
  }
  return { at, w, t };
}
/** A picture at another size: `ch` channels as light (or, with `plain`, as numbers 0..1). */
function resize(p: Pixels, W: number, H: number, ch: 1 | 3, mx: boolean, my: boolean, plain: boolean): Float32Array {
  const X = taps(p.w, W, mx), Y = taps(p.h, H, my), mid = new Float32Array(W * p.h * ch), out = new Float32Array(W * H * ch), s = p.data;
  const T = plain ? null : LIN;
  for (let y = 0; y < p.h; y++) {
    const row = y * p.w * 4;
    for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0;
      for (let k = x * X.t, e = k + X.t; k < e; k++) {
        const w = X.w[k]; if (w === 0) continue;
        const o = row + X.at[k] * 4;
        if (ch === 1) r += w * (T ? T[s[o]] : s[o] / 255); else { r += w * (T ? T[s[o]] : s[o] / 255); g += w * (T ? T[s[o + 1]] : s[o + 1] / 255); b += w * (T ? T[s[o + 2]] : s[o + 2] / 255); }
      }
      const o = (y * W + x) * ch; mid[o] = r; if (ch === 3) { mid[o + 1] = g; mid[o + 2] = b; }
    }
  }
  const n = W * ch;
  for (let y = 0; y < H; y++) for (let k = y * Y.t, e = k + Y.t; k < e; k++) {
    const w = Y.w[k]; if (w === 0) continue;
    const a = Y.at[k] * n, o = y * n; for (let x = 0; x < n; x++) out[o + x] += w * mid[a + x];
  }
  return out;
}

/** Takes the slow changes out of a field (what is left is its fine relief): minus the average over ± r. */
function fine(f: Float32Array, w: number, h: number, r: number) {
  const a = new Float32Array(f.length), sum = new Float32Array(w), qx = Math.min(r, (w - 1) >> 1), qy = Math.min(r, (h - 1) >> 1), kx = 1 / (2 * qx + 1), ky = 1 / (2 * qy + 1);
  for (let y = 0, o = 0; y < h; y++, o += w) {
    let s = 0; for (let i = -qx; i <= qx; i++) s += f[o + (i < 0 ? i + w : i)];
    for (let i = 0; i < w; i++) { a[o + i] = s * kx; const p = i + qx + 1, q = i - qx; s += f[o + (p >= w ? p - w : p)] - f[o + (q < 0 ? q + w : q)]; }
  }
  for (let j = -qy; j <= qy; j++) { const o = (j < 0 ? j + h : j) * w; for (let i = 0; i < w; i++) sum[i] += a[o + i]; }
  for (let y = 0, o = 0; y < h; y++, o += w) {
    const p = ((y + qy + 1) % h) * w, q = ((y - qy + h) % h) * w;
    for (let i = 0; i < w; i++) { f[o + i] -= sum[i] * ky; sum[i] += a[p + i] - a[q + i]; }
  }
}

// ------------------------------------------------------------------ colours of a finish on a sheet

/** A sheet in the colours of a finish, at the density of the picture: light, roughness (0..255) and height (mm). */
interface Dyed { w: number; h: number; mx: boolean; my: boolean; rgb: Float32Array; rough: Uint8Array; hgt: Float32Array | null }

function chips(s: Pixels, c1: RGB, c2: RGB): Pixels {
  const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], W: RGB = [0.85, 0.84, 0.8];
  const pal = ([c2, mix(c2, W, 0.35), mix(linear('#b98463'), c1, 0.3), linear('#8b9094'), mix(c1, W, 0.6), mix(c2, [0.05, 0.05, 0.05], 0.4), mix(c1, c2, 0.5)] as RGB[]).map((c) => mix(c, c1, 0.22));
  const d = new Uint8Array(s.w * s.h * 4);
  for (let i = 0; i < s.w * s.h; i++) {
    const m = s.data[i * 4] / 255, g = s.data[i * 4 + 1], c = pal[Math.floor(g / 37) % 7], v = 0.85 + ((g % 37) / 36) * 0.3;
    for (let k = 0; k < 3; k++) d[i * 4 + k] = enc(c1[k] + (c[k] * v - c1[k]) * m); d[i * 4 + 3] = 255;
  }
  return { w: s.w, h: s.h, data: d };
}

/** W × H: size of the whole sheet in pixels of the picture. */
function dyed(L: Look, sheet: Sheet | null, W: number, H: number, relief: boolean): Dyed {
  const c1 = linear(L.c1), c2 = linear(L.c2), base = Math.round(sat(L.rough) * 255);
  if (!sheet || L.dye === 'flat') return { w: 1, h: 1, mx: false, my: false, rgb: new Float32Array(c1), rough: new Uint8Array([base]), hgt: null };
  const I = SHEETS[sheet.id], mx = !!I.mirror?.includes('x'), my = !!I.mirror?.includes('y');
  let src = near(sheet.small, W, H);
  if (L.dye === 'chips') src = chips(sheet.col, c1, c2);
  const plain = L.dye === 'grain', rgb = resize(src, W, H, 3, mx, my, plain), n = W * H, rough = new Uint8Array(n).fill(base);
  const m: RGB = [0, 0, 0]; for (let i = 0; i < n; i++) { m[0] += rgb[i * 3]; m[1] += rgb[i * 3 + 1]; m[2] += rgb[i * 3 + 2]; } m[0] /= n; m[1] /= n; m[2] /= n;
  const ml = lum(m[0], m[1], m[2]) || 1e-4, span = Math.max(0.05, (I.hi - I.lo) / (lum(I.mean[0], I.mean[1], I.mean[2]) || 1));
  const H1 = relief && L.relief && (!sheet.hgt || L.dye === 'print') ? new Float32Array(n) : null;
  if (H1 || L.uneven) for (let i = 0; i < n; i++) {
    const v = (lum(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]) / ml - 1) / span;
    if (H1) H1[i] = (v < -1 ? -1 : v > 1 ? 1 : v) * L.relief;
    if (L.uneven) { const q = L.rough - L.uneven * (v < -1 ? -1 : v > 1 ? 1 : v); rough[i] = Math.round(sat(q < 0.04 ? 0.04 : q) * 255); }
  }
  let hgt: Float32Array | null = H1;
  if (H1) fine(H1, W, H, Math.max(3, Math.round((W / (I.mm[0] * L.zoom)) * 9)));
  else if (relief && sheet.hgt && L.relief) { const q = resize(near(sheet.smallH, W, H), W, H, 1, mx, my, true), t = (I.top ?? 1) * L.relief * L.zoom; for (let i = 0; i < n; i++) q[i] *= t; hgt = q; }

  if (L.mono) for (let i = 0; i < n * 3; i += 3) { const l = lum(rgb[i], rgb[i + 1], rgb[i + 2]) / ml; rgb[i] = l * m[0]; rgb[i + 1] = l * m[1]; rgb[i + 2] = l * m[2]; }
  if (L.from) c1.splice(0, 3, ...grown(L));
  if (L.dye === 'tint') {
    // Per channel: colour × (light of the sheet / its average) ^ k, from a table, and then the average put right.
    const N = 1024, tab = [0, 1, 2].map((c) => { const t = new Float32Array(N + 1); for (let i = 0; i <= N; i++) { const v = Math.max(0.002, (i / N) ** 2); t[i] = Math.min(6, Math.pow(v / Math.max(0.002, m[c]), L.k[c])); } return t; });
    const s: RGB = [0, 0, 0];
    for (let i = 0; i < n * 3; i += 3) for (let c = 0; c < 3; c++) { const v = rgb[i + c], q = tab[c][v <= 0 ? 0 : v >= 1 ? N : (Math.sqrt(v) * N + 0.5) | 0]; rgb[i + c] = q; s[c] += q; }
    for (let c = 0; c < 3; c++) { const f = (c1[c] * n) / s[c]; for (let i = c; i < n * 3; i += 3) rgb[i] = rgb[i] * f; }
  } else if (L.dye === 'vein') {
    const M = lum(I.mean[0], I.mean[1], I.mean[2]) / ml, dark = I.mid < 0.6 * M * ml, lo = I.lo / M, hi = I.hi / M, mid = I.mid / M;
    const a = dark ? mid * 0.9 : mid + (hi - mid) * 0.45, b = dark ? Math.min(1, mid + (hi - mid) * 0.75) : lo - (mid - lo) * 0.35, k = L.k[0];
    for (let i = 0; i < n * 3; i += 3) {
      const r = rgb[i], g = rgb[i + 1], q = rgb[i + 2], l = lum(r, g, q), t = Math.pow(sat((l - a) / (b - a)), k), w = l > 0.004 ? 0.45 : 0;
      for (let c = 0; c < 3; c++) {
        const v = c === 0 ? r : c === 1 ? g : q, tone = w ? 1 + w * (Math.min(1.5, Math.max(0.6, v / l / (m[c] / ml))) - 1) : 1;
        rgb[i + c] = (c1[c] + (c2[c] - c1[c]) * t) * tone;
      }
    }
  } else if (L.dye === 'grain') {
    const up = c1.map((v) => v + (0.75 - v) * (v > 0.3 ? 0.55 : 0.16));
    for (let i = 0; i < n * 3; i += 3) {
      const v = sat(0.5 + (rgb[i] - 0.5) * L.k[0]);
      for (let c = 0; c < 3; c++) rgb[i + c] = v < 0.5 ? c2[c] + (c1[c] - c2[c]) * v * 2 : c1[c] + (up[c] - c1[c]) * (v * 2 - 1);
    }
  } else if (L.dye === 'bloom') {
    let leaf = 0, k = 0; for (let i = 0; i < n * 3; i += 3) if (rgb[i] < rgb[i + 1] * 1.1) { leaf += rgb[i + 1]; k++; }
    leaf = leaf / Math.max(1, k) || 0.1;
    for (let i = 0; i < n * 3; i += 3) {
      const r = rgb[i], g = rgb[i + 1], b = rgb[i + 2], f = step(0.35, 0.7, (r - g) / (r + 0.02)), y = r > 0.35 && g > r * 0.35 && b < g * 0.5 ? 1 - f : 0, q = Math.min(2.4, g / leaf);
      for (let c = 0; c < 3; c++) rgb[i + c] = y ? (c === 2 ? 0.08 : c ? 0.42 : 0.62) * Math.min(1.2, r / 0.6) * y + c1[c] * q * (1 - y) : c1[c] * q * (1 - f) + c2[c] * Math.min(1.35, r / 0.72) * f;
    }
  }
  return { w: W, h: H, mx, my, rgb, rough, hgt };
}

// ------------------------------------------------------------------ pieces

/** A piece: inside where nx·x + ny·y ≤ c for every edge. mm, y down (as the plan's pictures are drawn). */
interface Piece { e: number[]; x0: number; y0: number; x1: number; y1: number; rect: boolean; dir: number; id: number }

const rect = (x0: number, y0: number, x1: number, y1: number, dir: number, id: number): Piece => ({ e: [1, 0, x1, -1, 0, -x0, 0, 1, y1, 0, -1, -y0], x0, y0, x1, y1, rect: true, dir, id });
function poly(pts: number[][], dir: number, id: number): Piece {
  const e: number[] = []; let area = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; });
  const s = area < 0 ? -1 : 1;
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = (s * (q[1] - p[1])) / l, ny = (-s * (q[0] - p[0])) / l; e.push(nx, ny, nx * p[0] + ny * p[1]); });
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { e, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), rect: false, dir, id };
}

/** Points of the irregular stones: one in every cell of tw/4 × th/4, moved at random. */
function stones(w: number, h: number, cw: number, ch: number): Piece[] {
  const nx = Math.round(w / cw), ny = Math.round(h / ch), out: Piece[] = [], at = (i: number, j: number) => { const a = mod(i, nx), b = mod(j, ny); return [(i + 0.2 + hash(a, b, 1) * 0.6) * cw, (j + 0.2 + hash(a, b, 2) * 0.6) * ch]; };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const p = at(i, j); let ring = [[p[0] - 2 * cw, p[1] - 2 * ch], [p[0] + 2 * cw, p[1] - 2 * ch], [p[0] + 2 * cw, p[1] + 2 * ch], [p[0] - 2 * cw, p[1] + 2 * ch]];
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
      if (!a && !b) continue;
      // Cut the ring by the middle line towards the neighbour.
      const q = at(i + a, j + b), dx = q[0] - p[0], dy = q[1] - p[1], c = (q[0] * q[0] + q[1] * q[1] - p[0] * p[0] - p[1] * p[1]) / 2, next: number[][] = [];
      ring.forEach((u, k) => { const v = ring[(k + 1) % ring.length], du = u[0] * dx + u[1] * dy - c, dv = v[0] * dx + v[1] * dy - c; if (du <= 0) next.push(u); if (du * dv < 0) { const t = du / (du - dv); next.push([u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t]); } });
      ring = next;
    }
    out.push(poly(ring.filter((u, k) => { const v = ring[(k + 1) % ring.length]; return Math.hypot(u[0] - v[0], u[1] - v[1]) > 0.5; }), hash(i, j, 3) < 0.5 ? 0 : 90, j * nx + i));
  }
  return out;
}

export function pieces(cut: Cut, w: number, h: number): Piece[] {
  const out: Piece[] = [];
  switch (cut.k) {
    case 'whole': return [];
    case 'planks': {
      const { tw, th, n } = cut;
      if (cut.lay === 'herringbone') {
        // Lying planks at [k, k+n) × [k, k+1), standing ones at [k+n, k+n+1) × [k-n+1, k+1), repeated by (1, 1) and (n, -n).
        const X = Math.round(w / th), Y = Math.round(h / th);
        for (let b = -Math.ceil((X + Y) / n); b <= Math.ceil((X + Y) / n); b++) for (let k = -X - Y; k <= X + Y; k++) {
          const hx = k + b * n, hy = k - b * n, vx = hx + n, vy = hy - n + 1;
          if (hx >= 0 && hx < X && hy >= 0 && hy < Y) out.push(rect(hx * th, hy * th, (hx + n) * th, (hy + 1) * th, 0, hy * X + hx));
          if (vx >= 0 && vx < X && vy >= 0 && vy < Y) out.push(rect(vx * th, vy * th, (vx + 1) * th, (vy + n) * th, 90, X * Y + vy * X + vx));
        }
        return out;
      }
      if (cut.lay === 'basket') {
        const s = n * th, X = Math.round(w / s), Y = Math.round(h / s);
        for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) for (let i = 0; i < n; i++) {
          if ((x + y) % 2 === 0) out.push(rect(x * s, y * s + i * th, (x + 1) * s, y * s + (i + 1) * th, 0, (y * X + x) * n + i));
          else out.push(rect(x * s + i * th, y * s, x * s + (i + 1) * th, (y + 1) * s, 90, (y * X + x) * n + i));
        }
        return out;
      }
      if (cut.lay === 'chevron') {
        const C = tw * Math.SQRT1_2, P = th / Math.SQRT1_2, X = Math.round(w / C), Y = Math.round(h / P);
        for (let x = 0; x < X; x++) for (let y = 0; y < Y; y++) {
          const d = x % 2 === 0 ? 1 : -1, x0 = x * C, y0 = y * P, a = d === 1 ? 0 : C, b = d === 1 ? C : 0;
          out.push(poly([[x0, y0 + a], [x0 + C, y0 + b], [x0 + C, y0 + b + P], [x0, y0 + a + P]], d * 45, x * Y + y));
        }
        return out;
      }
      const R = Math.round(h / th), N = Math.max(1, Math.round(w / tw)), off = cut.lay === 'staggered' ? [0, 0.4, 0.75, 0.2, 0.6] : [0, 0.5];
      for (let r = 0; r < R; r++) for (let i = 0; i < N; i++) { const x = (i + off[r % off.length]) * tw; out.push(rect(x, r * th, x + tw, (r + 1) * th, 0, r * N + i)); }
      return out;
    }
    case 'tiles': {
      const { tw, th } = cut, X = Math.round(w / tw), Y = Math.round(h / th);
      for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) { const a = (x + (cut.half && y % 2 ? 0.5 : 0)) * tw; out.push(rect(a, y * th, a + tw, (y + 1) * th, 0, y * X + x)); }
      return out;
    }
    case 'hex': {
      const R = cut.r, X = Math.round(w / (1.5 * R)), Y = Math.round(h / (Math.sqrt(3) * R));
      for (let x = 0; x < X; x++) for (let y = 0; y < Y; y++) { const cx = x * 1.5 * R, cy = (y + (x % 2) / 2) * Math.sqrt(3) * R; out.push(poly([0, 1, 2, 3, 4, 5].map((k) => [cx + R * Math.cos((k * Math.PI) / 3), cy + R * Math.sin((k * Math.PI) / 3)]), 0, y * X + x)); }
      return out;
    }
    case 'stones': return stones(w, h, cut.tw / 4, cut.th / 4);
    case 'triangles': {
      const a = cut.tw / 2, b = cut.th / 2, X = Math.round(w / a), Y = Math.round(h / b);
      for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) {
        const u = x * a, v = y * b, id = (y * X + x) * 4;
        // The colour of a triangle is in its number: even = colour 1, odd = colour 2.
        if ((x + y) % 2 === 0) out.push(poly([[u, v], [u + a, v], [u, v + b]], 0, id), poly([[u + a, v], [u + a, v + b], [u, v + b]], 0, id + 1));
        else out.push(poly([[u, v], [u + a, v], [u + a, v + b]], 0, id + 1), poly([[u, v], [u + a, v + b], [u, v + b]], 0, id + 2));
      }
      return out;
    }
    case 'islands': {
      const a = cut.tw / 3, b = cut.th / 3, X = Math.round(w / a), Y = Math.round(h / b);
      for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) out.push(rect((x + 0.18) * a, (y + 0.18) * b, (x + 0.82) * a, (y + 0.82) * b, 0, y * X + x));
      return out;
    }
    case 'steps': {
      const X = Math.round(w / cut.tw), Y = Math.round(h / cut.th);
      for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) {
        const cx = (x + 0.5) * cut.tw, cy = (y + 0.5) * cut.th, pts: number[][] = [], N = 11, t0 = 0.3;
        for (let k = 0; k < N; k++) { const t = ((k + 0.35 * hash(k, x, y + 5)) / N) * 2 * Math.PI, r = 0.93 + 0.12 * hash(k, y, x + 9), px = Math.cos(t) * 0.3 * cut.tw * r, py = Math.sin(t) * 0.24 * cut.th * r; pts.push([cx + px * Math.cos(t0) - py * Math.sin(t0), cy + px * Math.sin(t0) + py * Math.cos(t0)]); }
        out.push(poly(pts, 0, y * X + x));
      }
      return out;
    }
    case 'slats': {
      const X = Math.round(w / cut.tw);
      for (let x = 0; x < X; x++) out.push(rect((x + 0.12) * cut.tw, 0, (x + 0.88) * cut.tw, h, 90, x));
      return out;
    }
  }
}

// ------------------------------------------------------------------ the picture

/** Height inside a formed piece at d mm from its edge (u, v: place in the piece, 0..1). */
function formed(form: Recipe['form'], d: number, size: number, u: number): number {
  if (form === 'panel') {
    // A frame, a rounded moulding and a field that lies a little lower.
    const m = size * 0.12, t = (d - m) / Math.max(6, size * 0.022);
    return (d < 3 ? -3 * (1 - d / 3) ** 2 : 0) + (Math.abs(t) < 1 ? 7 * Math.cos((t * Math.PI) / 2) : 0) - (t > 0 ? 2.5 * step(0, 1, t) : 0);
  }
  if (form === 'wave') return 9 * Math.sin(u * 4 * Math.PI);
  return 0;
}

/**
 * Composes the picture of a recipe at W × H pixels. `get` gives the decoded sheets; `print` is the picture drawn by code
 * (W × H, rows from the top) for recipes that use one.
 */
export function compose(r: Recipe, W: number, H: number, get: (id: SheetId) => Sheet, print?: Pixels): Picture {
  const Dx = W / r.w, Dy = H / r.h, D0 = Math.sqrt(Dx * Dy), P = pieces(r.cut, r.w, r.h), relief = !r.flat;
  // One dyed sheet for every direction in which the pieces lie.
  const cache = new Map<string, Dyed>();
  const dye = (L: Look, dir: number, fit: boolean): Dyed => {
    const key = `${L === r.a ? 'a' : 'b'}${dir % 90 ? 'd' : dir}`, hit = cache.get(key); if (hit) return hit;
    let d: Dyed;
    if (L.dye === 'print' && print) d = dyed(L, { id: 'roller', col: print, hgt: null, small: [print], smallH: [] }, W, H, relief);
    else if (!L.sheet) d = dyed(L, null, 1, 1, relief);
    else {
      const I = SHEETS[L.sheet], mm = [I.mm[0] * L.zoom * (L.stretch ?? 1), I.mm[1] * L.zoom], q = dir % 90 ? [D0, D0] : dir ? [Dy, Dx] : [Dx, Dy];
      let w = Math.max(1, Math.round(mm[0] * q[0])), h = Math.max(1, Math.round(mm[1] * q[1]));
      // A surface in one piece: the sheet goes a whole number of times into the picture.
      if (fit) { const mx = I.mirror?.includes('x') ? 2 : 1, my = I.mirror?.includes('y') ? 2 : 1; w = Math.max(1, Math.round(W / Math.max(1, Math.round(r.w / (mm[0] * mx))) / mx)); h = Math.max(1, Math.round(H / Math.max(1, Math.round(r.h / (mm[1] * my))) / my)); }
      d = dyed(L, get(L.sheet), w, h, relief);
    }
    cache.set(key, d); return d;
  };
  const col = new Uint8Array(W * H * 4), S = relief ? new Int16Array(W * H * 2) : null;
  const B = Math.min(H, 256), rows = B + 2, rgb = new Float32Array(W * rows * 3), cov = new Float32Array(W * rows), hgt = new Float32Array(W * rows), rgh = new Float32Array(W * rows);
  const tile = r.form && r.form in TILE ? (r.form as RoofKind) : null;
  const g = r.gap, gw = (g?.w ?? 0) / 2, joint = g ? linear(g.color) : [0, 0, 0], E = r.edge;
  const cell = (mm: number) => [Math.max(1, Math.round(r.w / mm)), Math.max(1, Math.round(r.h / mm))];
  const nA = cell(650), nB = cell(90), nC = cell(420), nD = cell(16), nE = cell(5);
  const patch = new Soft(nA[0], nA[1], W, 5), patch2 = new Soft(nB[0], nB[1], W, 6), cloud = new Soft(nC[0], nC[1], W, 7), rag1 = new Soft(Math.min(nD[0], W >> 1), Math.min(nD[1], H >> 1), W, 8), rag2 = new Soft(Math.min(nE[0], W >> 1), Math.min(nE[1], H >> 1), W, 9);
  const n1 = new Float32Array(W), n2 = new Float32Array(W), DX = new Float32Array(W + 4), CX = new Float32Array(W + 4), IX = new Int32Array(W + 4);

  /** Index into a sheet of n pixels that repeats or goes on mirrored. */
  const at = (i: number, n: number, mirror: boolean) => { if (!mirror) return mod(i, n); const k = mod(i, 2 * n); return k < n ? k : 2 * n - 1 - k; };

  /**
   * Where a piece of `len` pixels starts in a sheet of n pixels. On a mirrored sheet it stays inside the picture; a
   * longer piece folds over near its end, where it shows least.
   */
  const place = (n: number, len: number, mirror: boolean, t: number, dir: number) => {
    if (!mirror || len > 1.3 * n) return Math.floor(t * n * 2);
    const l = Math.min(n, Math.ceil(len) + 2), s = Math.floor(t * (n - l + 1)); return dir < 0 ? s + l - 1 : s;
  };

  /** The whole picture in one look (surfaces without pieces, and what grows between stones); keeps what is already there. */
  const fill = (L: Look, row0: number, depth: number) => {
    const d = dye(L, 0, true), ox = L.blend ? Math.round(d.w * 0.41) : 0, oy = L.blend ? Math.round(d.h * 0.63) : 0;
    for (let y = 0; y < rows; y++) {
      const j = mod(row0 + y, H), v = (j + 0.5) / H, a = at(j, d.h, d.my) * d.w, b = at(j + oy, d.h, d.my) * d.w;
      if (L.blend) { patch.row(v, n1); patch2.row(v, n2); for (let i = 0; i < W; i++) n1[i] = step(0.42, 0.58, n1[i] * 0.72 + n2[i] * 0.28); }
      if (L.cloud) { cloud.row(v, n2); for (let i = 0; i < W; i++) n2[i] = 1 + (n2[i] - 0.5) * 2 * L.cloud; }
      for (let i = 0, o = y * W; i < W; i++, o++) {
        const c = 1 - cov[o]; if (c <= 0) continue;
        const p = a + at(i, d.w, d.mx), f = L.cloud ? n2[i] * c : c; let x = d.rgb[p * 3], z = d.rgb[p * 3 + 1], u = d.rgb[p * 3 + 2], q = d.rough[p], t = d.hgt ? d.hgt[p] : 0;
        if (L.blend) { const s = b + at(i + ox, d.w, d.mx), w = n1[i]; x += (d.rgb[s * 3] - x) * w; z += (d.rgb[s * 3 + 1] - z) * w; u += (d.rgb[s * 3 + 2] - u) * w; q += (d.rough[s] - q) * w; if (d.hgt) t += (d.hgt[s] - t) * w; }
        rgb[o * 3] += x * f; rgb[o * 3 + 1] += z * f; rgb[o * 3 + 2] += u * f; rgh[o] += q * c; hgt[o] += (t - depth) * c; cov[o] = 1;
      }
    }
  };

  for (let j0 = 0; j0 < H; j0 += B) {
    const row0 = j0 - 1; rgb.fill(0); cov.fill(0); hgt.fill(0); rgh.fill(0);
    if (r.cut.k === 'whole') fill(r.a, row0, 0);
    else {
      for (const p of P) {
        const L = r.a, d = dye(L, p.dir, L.dye === 'print'), q = p.id + r.seed * 7919, two = r.cut.k === 'triangles' && p.id % 2 === 1;
        // Its own place in the sheet, turned round or mirrored at random, and its own tone.
        const print1 = L.dye === 'print', fx = !print1 && hash(q, 13) < 0.5 ? -1 : 1, fy = !print1 && hash(q, 14) < 0.5 ? -1 : 1, along = p.dir === 90 ? [(p.y1 - p.y0) * Dy, (p.x1 - p.x0) * Dx] : p.dir ? [(p.x1 - p.x0) * D0 * 2, (p.y1 - p.y0) * D0] : [(p.x1 - p.x0) * Dx, (p.y1 - p.y0) * Dy];
        const ox = print1 ? 0 : place(d.w, along[0], d.mx, hash(q, 11), fx), oy = print1 ? 0 : place(d.h, along[1], d.my, hash(q, 12), fy);
        const e = (hash(q, 15) + hash(q, 16) + hash(q, 17) - 1.5) / 1.5, wm = (hash(q, 18) - 0.5) * 2 * r.warm, t0 = Math.exp(e * 1.6 * r.tone);
        const tr = t0 * (1 + wm) , tg = t0, tb = t0 * (1 - wm), size = Math.min(p.x1 - p.x0, p.y1 - p.y0), k2 = two ? linear(L.c2).map((v, i) => v / Math.max(0.004, linear(L.c1)[i])) : null;
        const m = r.edge.ragged + 1.5 / Math.min(Dx, Dy);
        for (let wy = -1; wy <= 1; wy++) {
          const Y0 = p.y0 + wy * r.h, Y1 = p.y1 + wy * r.h, ja = Math.max(row0, Math.floor((Y0 - m) * Dy)), jb = Math.min(row0 + rows - 1, Math.ceil((Y1 + m) * Dy)); if (ja > jb) continue;
          for (let wx = -1; wx <= 1; wx++) {
            const X0 = p.x0 + wx * r.w, X1 = p.x1 + wx * r.w, ia = Math.max(0, Math.floor((X0 - m) * Dx)), ib = Math.min(W - 1, Math.ceil((X1 + m) * Dx)); if (ia > ib) continue;
            const turned = p.dir === 90, slant = p.dir % 90 !== 0, i0 = Math.round(X0 * Dx), k0 = Math.round(Y0 * Dy), ca = Math.SQRT1_2, sa = p.dir > 0 ? Math.SQRT1_2 : -Math.SQRT1_2;
            for (let i = ia; i <= ib; i++) {
              const x = (i + 0.5) / Dx; DX[i] = Math.min(x - X0, X1 - x); CX[i] = sat((DX[i] - gw) * Dx + 0.5);
              IX[i] = print1 ? i : turned ? at((i - i0) * fy + oy, d.h, d.my) * d.w : at((i - i0) * fx + ox, d.w, d.mx);
            }
            for (let j = ja; j <= jb; j++) {
              const y = (j + 0.5) / Dy, o0 = (j - row0) * W, dy = Math.min(y - Y0, Y1 - y), cy = sat((dy - gw) * Dy + 0.5); if (p.rect && !E.ragged && cy <= 0) continue;
              const J = print1 ? mod(j, H) * W : turned ? at((j - k0) * fx + ox, d.w, d.mx) : at((j - k0) * fy + oy, d.h, d.my) * d.w;
              let i1 = ia, i2 = ib;
              if (!p.rect) {
                // The part of this row inside the piece.
                const yy = y - wy * r.h, mm = m + 1 / D0; let a = -1e9, b = 1e9;
                for (let k = 0; k < p.e.length; k += 3) { const nx = p.e[k], v = p.e[k + 2] + mm - p.e[k + 1] * yy; if (nx > 1e-6) b = Math.min(b, v / nx); else if (nx < -1e-6) a = Math.max(a, v / nx); else if (v < 0) b = -1e9; }
                i1 = Math.max(ia, Math.floor((a + wx * r.w) * Dx - 0.5)); i2 = Math.min(ib, Math.ceil((b + wx * r.w) * Dx)); if (i1 > i2) continue;
              }
              if (E.ragged) { rag1.row(mod(j + 37 * p.id, H) / H, n1, i1 + 53 * p.id, i2 - i1 + 1); rag2.row(mod(j + 91 * p.id, H) / H, n2, i1 + 29 * p.id, i2 - i1 + 1); }
              for (let i = i1; i <= i2; i++) {
                let c: number, z: number;
                if (p.rect) {
                  const dx = DX[i]; z = (dx < dy ? dx : dy) - gw;
                  if (E.ragged) {
                    // Broken corners and edges.
                    const R = E.ragged * 2.2, a = R - (dx - gw), b = R - (dy - gw); if (a > 0 && b > 0) z = R - Math.sqrt(a * a + b * b);
                    z -= (n1[i - i1] * 0.7 + n2[i - i1] * 0.3) * E.ragged; c = sat(z * D0 + 0.5);
                  } else c = CX[i] * cy;
                } else {
                  const x = (i + 0.5) / Dx - wx * r.w, yy = y - wy * r.h; let a = 1e9; c = 1;
                  for (let k = 0; k < p.e.length; k += 3) {
                    const u = p.e[k + 2] - p.e[k] * x - p.e[k + 1] * yy - gw;
                    if (E.ragged) { const s = E.ragged * 3, w = Math.max(0, s - Math.abs(a - u)) / s; a = Math.min(a, u) - (a < 1e8 ? w * w * s * 0.25 : 0); }
                    else { const w = sat(u * (Math.abs(p.e[k]) * Dx + Math.abs(p.e[k + 1]) * Dy) + 0.5); if (w < c) c = w; if (u < a) a = u; }
                  }
                  z = a; if (E.ragged) { z -= (n1[i - i1] * 0.7 + n2[i - i1] * 0.3) * E.ragged; c = sat(z * D0 + 0.5); }
                }
                if (c <= 0) continue;
                const o = o0 + i; let R0: number, G0: number, B0: number, q0: number, h0: number;
                if (slant) {
                  const x = i - i0, v = j - k0, su = (x * ca * (D0 / Dx) + v * sa * (D0 / Dy)) * fx + ox, sv = (-x * sa * (D0 / Dx) + v * ca * (D0 / Dy)) * fy + oy, a = Math.floor(su), b = Math.floor(sv), f = su - a, k = sv - b;
                  const a0 = at(a, d.w, d.mx), a1 = at(a + 1, d.w, d.mx), b0 = at(b, d.h, d.my) * d.w, b1 = at(b + 1, d.h, d.my) * d.w, w0 = (1 - f) * (1 - k), w1 = f * (1 - k), w2 = (1 - f) * k, w3 = f * k, q1 = b0 + a0, q2 = b0 + a1, q3 = b1 + a0, q4 = b1 + a1, T = d.rgb;
                  R0 = T[q1 * 3] * w0 + T[q2 * 3] * w1 + T[q3 * 3] * w2 + T[q4 * 3] * w3; G0 = T[q1 * 3 + 1] * w0 + T[q2 * 3 + 1] * w1 + T[q3 * 3 + 1] * w2 + T[q4 * 3 + 1] * w3; B0 = T[q1 * 3 + 2] * w0 + T[q2 * 3 + 2] * w1 + T[q3 * 3 + 2] * w2 + T[q4 * 3 + 2] * w3;
                  q0 = d.rough[q1]; h0 = d.hgt ? d.hgt[q1] * w0 + d.hgt[q2] * w1 + d.hgt[q3] * w2 + d.hgt[q4] * w3 : 0;
                } else { const q = J + IX[i]; R0 = d.rgb[q * 3]; G0 = d.rgb[q * 3 + 1]; B0 = d.rgb[q * 3 + 2]; q0 = d.rough[q]; h0 = d.hgt ? d.hgt[q] : 0; }
                let f = c;
                if (z < E.w) { const s = z > 0 ? 1 - z / E.w : 1; h0 -= E.drop * s * s; f *= 1 - E.dark * s * s; }
                if (r.form === 'cast') {
                  // Holes left by the ties of the formwork.
                  const x = (i + 0.5) / Dx - X0, v = y - Y0, w = X1 - X0, h = Y1 - Y0, a = Math.min(Math.abs(x - w * 0.2), Math.abs(x - w * 0.8)), b = Math.min(Math.abs(v - h * 0.25), Math.abs(v - h * 0.75)), t = sat((15 - Math.hypot(a, b)) / 4);
                  if (t) { h0 -= 9 * t; f *= 1 - 0.45 * t; }
                } else if (tile) {
                  const t = tileForm(tile, ((i + 0.5) / Dx - X0) / (X1 - X0), (Y1 - y) / (Y1 - Y0), Y1 - Y0); h0 += t.h; f *= t.light;
                } else if (r.form) h0 += formed(r.form, z + gw, size, ((i + 0.5) / Dx - X0) / (X1 - X0));
                rgb[o * 3] += R0 * tr * f * (k2 ? k2[0] : 1); rgb[o * 3 + 1] += G0 * tg * f * (k2 ? k2[1] : 1); rgb[o * 3 + 2] += B0 * tb * f * (k2 ? k2[2] : 1);
                rgh[o] += q0 * c; hgt[o] += h0 * c; cov[o] += c;
              }
            }
          }
        }
      }
      // What shows between the pieces.
      if (g?.look) fill(g.look, row0, g.depth);
      else {
        const q = (g?.rough ?? 0.9) * 255, dp = g?.depth ?? 0;
        for (let y = 0; y < rows; y++) { const j = mod(row0 + y, H); for (let i = 0, o = y * W; i < W; i++, o++) {
          const c = 1 - cov[o]; if (c <= 0.002) continue;
          const n = hash(i, j, 3), f = c * (0.86 + 0.28 * n); rgb[o * 3] += joint[0] * f; rgb[o * 3 + 1] += joint[1] * f; rgb[o * 3 + 2] += joint[2] * f; rgh[o] += q * c; hgt[o] += (n * 0.25 - dp) * c;
        } }
      }
    }
    // Into the picture, from the bottom row up; slopes from the heights of the neighbours.
    for (let y = 0; y < Math.min(B, H - j0); y++) {
      const out = (H - 1 - (j0 + y)) * W, o0 = (y + 1) * W;
      for (let i = 0; i < W; i++) {
        const o = o0 + i, c = (out + i) * 4; col[c] = enc(rgb[o * 3]); col[c + 1] = enc(rgb[o * 3 + 1]); col[c + 2] = enc(rgb[o * 3 + 2]); col[c + 3] = rgh[o] + 0.5;
        if (S) {
          const u = (hgt[o0 + (i ? i - 1 : W - 1)] - hgt[o0 + (i + 1 === W ? 0 : i + 1)]) * Dx * 0.5, v = (hgt[o + W] - hgt[o - W]) * Dy * 0.5, s = (out + i) * 2;
          S[s] = u > 3.9 ? 31948 : u < -3.9 ? -31948 : u * 8192; S[s + 1] = v > 3.9 ? 31948 : v < -3.9 ? -31948 : v * 8192;
        }
      }
    }
  }
  if (!S) return { w: W, h: H, col, slope: null, gain: 0 };
  // The range of slopes that almost all places need gets the 127 steps.
  const his = new Uint32Array(513); for (let i = 0; i < S.length; i++) { const v = S[i] < 0 ? -S[i] : S[i]; his[v >> 6]++; }
  let top = 512, left = S.length * 0.003; while (top > 0 && (left -= his[top]) > 0) top--;
  const gain = Math.min(2, Math.max(0.02, ((top + 1) * 64) / 8192)), k = 127 / (gain * 8192), slope = new Uint8Array(S.length);
  for (let i = 0; i < S.length; i++) { const v = S[i] * k; slope[i] = v > 127 ? 255 : v < -127 ? 1 : 128.5 + v; }
  return { w: W, h: H, col, slope, gain };
}
