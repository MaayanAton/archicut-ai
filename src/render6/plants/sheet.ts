// 6.1: smaller copies of the sheet of leaves for drawing with cut-out edges. Plain averages would make a tree thinner the
// further away it is; here every card keeps the share of its area that is covered, and empty places take the colour of
// the leaves beside them, so that no edge turns dark. Runs in a worker.

import { enc, LIN } from '../../surface/compose';

/** One size of the sheet: colour and outline (4 bytes per pixel) and the slopes of the leaves (2 bytes; 127 = GAIN). */
export interface LeafLevel { n: number; col: Uint8Array; slope: Uint8Array }
/** The slope that the full value stands for. */
export const LEAF_GAIN = 2;

/** col: n × n pixels, colour and opacity; nor: directions of the leaves in red and green (0.5 = straight up). */
export function leafLevels(col: Uint8Array | Uint8ClampedArray, nor: Uint8Array | Uint8ClampedArray, n: number, cells: number): LeafLevel[] {
  // Averages: colour times opacity, opacity, direction times opacity.
  type Mean = { n: number; v: Float32Array };
  const means: Mean[] = [];
  let m = n >> 1, v = new Float32Array(m * m * 6);
  for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) {
    const o = (y * m + x) * 6;
    for (let k = 0; k < 4; k++) {
      const p = ((y * 2 + (k >> 1)) * n + x * 2 + (k & 1)) * 4, a = col[p + 3] / 1020;
      v[o] += LIN[col[p]] * a; v[o + 1] += LIN[col[p + 1]] * a; v[o + 2] += LIN[col[p + 2]] * a; v[o + 3] += a;
      v[o + 4] += (nor[p] - 127.5) * a; v[o + 5] += (nor[p + 1] - 127.5) * a;
    }
  }
  means.push({ n: m, v });
  while (m > 1) {
    const from = v, w = m; m >>= 1; v = new Float32Array(m * m * 6);
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) for (let c = 0, o = (y * m + x) * 6, p = (y * 2 * w + x * 2) * 6, q = p + w * 6; c < 6; c++) v[o + c] = (from[p + c] + from[p + 6 + c] + from[q + c] + from[q + 6 + c]) / 4;
    means.push({ n: m, v });
  }
  // Colours of empty places, from the smallest size upwards.
  const full = means.map(() => null as unknown as Float32Array);
  for (let l = means.length - 1; l >= 0; l--) {
    const { n: w, v: s } = means[l], out = new Float32Array(w * w * 5), up = full[l + 1];
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 5, p = (y * w + x) * 6, a = s[p + 3], k = up ? Math.min(1, a * 6) : 1, u = up ? ((y >> 1) * (w >> 1) + (x >> 1)) * 5 : 0, d = 1 / Math.max(1e-5, a);
      for (let c = 0; c < 5; c++) out[o + c] = s[p + (c < 3 ? c : c + 1)] * d * k + (up ? up[u + c] * (1 - k) : 0);
    }
    full[l] = out;
  }
  const slope = (nx: number, ny: number): [number, number] => { const x = nx / 127.5, y = ny / 127.5, z = Math.sqrt(Math.max(0.12, 1 - x * x - y * y)), f = 127 / LEAF_GAIN / z; return [Math.max(1, Math.min(255, Math.round(128 + x * f))), Math.max(1, Math.min(255, Math.round(128 - y * f)))]; };
  const out: LeafLevel[] = [];
  // The share of every card that is covered.
  const share = new Float32Array(cells * cells), C = n / cells;
  { const c = new Uint8Array(n * n * 4), s = new Uint8Array(n * n * 2), up = full[0], w = n >> 1;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const p = (y * n + x) * 4, a = col[p + 3], k = Math.min(1, a / 40), u = ((y >> 1) * w + (x >> 1)) * 5;
      for (let i = 0; i < 3; i++) c[p + i] = k === 1 ? col[p + i] : enc(LIN[col[p + i]] * k + up[u + i] * (1 - k));
      c[p + 3] = a; if (a >= 128) share[((y / C) | 0) * cells + ((x / C) | 0)]++;
      const [sx, sy] = slope((nor[p] - 127.5) * k + up[u + 3] * (1 - k), (nor[p + 1] - 127.5) * k + up[u + 4] * (1 - k));
      s[p >> 1] = sx; s[(p >> 1) + 1] = sy;
    }
    out.push({ n, col: c, slope: s }); }
  const lift = new Float32Array(cells * cells).fill(1);
  for (let l = 0; l < means.length; l++) {
    const { n: w, v: s } = means[l], f = full[l], c = new Uint8Array(w * w * 4), q = new Uint8Array(w * w * 2), cw = w / cells;
    if (cw >= 8) for (let k = 0; k < cells * cells; k++) {
      const hist = new Float32Array(257), x0 = (k % cells) * cw, y0 = ((k / cells) | 0) * cw;
      for (let y = y0; y < y0 + cw; y++) for (let x = x0; x < x0 + cw; x++) hist[Math.min(256, Math.round(s[(y * w + x) * 6 + 3] * 256))]++;
      let sum = 0, t = 256; const want = (share[k] / (C * C)) * cw * cw;
      while (t > 24 && sum + hist[t] < want) sum += hist[t--];
      lift[k] = Math.max(1, Math.min(4, 128 / t));
    }
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, k = lift[Math.min(cells - 1, (y / cw) | 0) * cells + Math.min(cells - 1, (x / cw) | 0)];
      for (let j = 0; j < 3; j++) c[i * 4 + j] = enc(f[i * 5 + j]);
      c[i * 4 + 3] = Math.min(255, Math.round(s[i * 6 + 3] * k * 255));
      const [sx, sy] = slope(f[i * 5 + 3], f[i * 5 + 4]); q[i * 2] = sx; q[i * 2 + 1] = sy;
    }
    out.push({ n: w, col: c, slope: q });
  }
  return out;
}
