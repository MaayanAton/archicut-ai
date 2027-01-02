// 6.1: the bed linen of the library: a pillow and two duvets, made once with a cloth simulation
// (scripts/library/cloth) and kept as grids of points. Brought when a bed is shown for the first time.

import { alsoAwait } from '../surface/store';
import { libraryFile } from './file';
import { announce } from './store';

/** A piece of cloth: n[0] × n[1] points, mm. */
export interface Sheet {
  n: [number, number];
  /** Distance between two points along the cloth, mm. */
  step: [number, number];
  /** Its first row, counted in the whole piece. */
  from: number;
  /** The lower layer of the piece (its outside looks the other way). */
  back: boolean;
  p: Float32Array;
}
export type ClothId = 'pillow' | 'duvet' | 'single';
export type Linen = Record<ClothId, Sheet[]>;

/** The mattress the duvets were laid on: half its width; its foot is y = 0, its top z = 0. */
export const SIM: Record<'duvet' | 'single', { half: number }> = { duvet: { half: 800 }, single: { half: 450 } };
export const SIM_FOLD = 1420, SIM_DROP = 262;

export async function readLinen(file: ArrayBuffer): Promise<Linen> {
  const b = await new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer(), len = new DataView(b).getUint32(0, true);
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, len))) as { unit: number; sheets: { id: ClothId; n: [number, number]; step: [number, number]; from: number; back?: true; at: number; size: number }[] };
  const base = 4 + len + (len % 2), out: Linen = { pillow: [], duvet: [], single: [] };
  for (const s of h.sheets) {
    const [w, hh] = s.n, N = w * hh, q = new Int16Array(b, base + s.at, N * 3), p = new Float32Array(N * 3);
    for (let k = 0; k < 3; k++) for (let j = 0, first = 0; j < hh; j++) for (let i = 0, v = first; i < w; i++) {
      v += q[k * N + j * w + i]; if (!i) first = v;
      p[(j * w + i) * 3 + k] = v * h.unit;
    }
    out[s.id].push({ n: s.n, step: s.step, from: s.from, back: !!s.back, p });
  }
  for (const id of ['duvet', 'single'] as const) if (out[id].length === 2) turnBack(out[id][0], out[id][1]);
  return out;
}

/** Where a duvet is turned back its layers cut through each other here and there in the simulation. What lies under the
 *  turned-back part is not seen: it is taken down, smoothly from the hem on. Then the turned-back part is laid on it. */
export function turnBack(top: Sheet, flap: Sheet): void {
  const [w, h] = top.n, fh = flap.n[1], t = top.p, f = flap.p, DEEP = 23, SOFT = 70, GAP = 11, NEAR = 50, normal = new Float32Array(t.length);
  const normals = () => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const a = (j * w + Math.max(0, i - 1)) * 3, b = (j * w + Math.min(w - 1, i + 1)) * 3, c = (Math.max(0, j - 1) * w + i) * 3, d = (Math.min(h - 1, j + 1) * w + i) * 3, o = (j * w + i) * 3;
      const ax = t[b] - t[a], ay = t[b + 1] - t[a + 1], az = t[b + 2] - t[a + 2], bx = t[d] - t[c], by = t[d + 1] - t[c + 1], bz = t[d + 2] - t[c + 2];
      const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.hypot(x, y, z) || 1;
      normal[o] = x / l; normal[o + 1] = y / l; normal[o + 2] = z / l;
    }
  };
  normals();
  const turn = new Int16Array(w), nose = new Float32Array(w).fill(-1e9), end = nose.slice();
  for (let i = 0; i < w; i++) for (let j = 0; j < fh; j++) end[i] = Math.max(end[i], f[(j * w + i) * 3 + 1]);
  for (let i = 0; i < w; i++) nose[i] = Math.min(end[Math.max(0, i - 2)], end[Math.max(0, i - 1)], end[i], end[Math.min(w - 1, i + 1)], end[Math.min(w - 1, i + 2)]) - 16;
  for (let i = 0; i < w; i++) {
    for (let j = 1; j < h; j++) if (t[(j * w + i) * 3 + 1] > t[(turn[i] * w + i) * 3 + 1]) turn[i] = j;
    turn[i] = Math.max(6, turn[i] - 1);
    const hem = f[((fh - 1) * w + i) * 3 + 1];
    for (let j = 0; j < h; j++) {
      const o = (j * w + i) * 3, r = Math.min(j, turn[i]), q = (r * w + i) * 3, d = (Math.min(j, turn[i] - 4) * w + i) * 3, u = Math.min(1, Math.max(0, (t[q + 1] - hem) / SOFT)), by = DEEP * u * u * (3 - 2 * u);
      // Past the turn the cover is rolled up inside the fold.
      if (j > r) { t[o] = t[q]; t[o + 1] = t[q + 1]; t[o + 2] = t[q + 2]; continue; }
      t[o] -= normal[d] * by; t[o + 1] = Math.min(nose[i], t[o + 1] - normal[d + 1] * by * 0.3); t[o + 2] -= normal[d + 2] * by;
    }
  }
  normals();
  for (let i = 0; i < w; i++) {
    let out = 0;
    for (let j = 1; j < fh; j++) if (f[(j * w + i) * 3 + 1] > f[(out * w + i) * 3 + 1]) out = j;
    for (let j = out + 1; j < fh; j++) {
      const o = (j * w + i) * 3;
      for (let again = 0; again < 3; again++) {
        let worst = 0, n = -1;
        for (let c = Math.max(0, i - 5); c <= Math.min(w - 1, i + 5); c++) for (let r = Math.max(0, turn[c] - 16); r < turn[c]; r++) {
          const q = (r * w + c) * 3, x = f[o] - t[q], y = f[o + 1] - t[q + 1], z = f[o + 2] - t[q + 2];
          if (x * x + y * y + z * z > NEAR * NEAR) continue;
          const less = GAP + 9 * Math.abs(normal[q]) - (x * normal[q] + y * normal[q + 1] + z * normal[q + 2]);
          if (less > worst && less < 80) { worst = less; n = q; }
        }
        if (n < 0) break;
        f[o] += normal[n] * worst; f[o + 1] += normal[n + 1] * worst * 0.3; f[o + 2] += normal[n + 2] * worst;
      }
    }
  }
}

let linen: Linen | null = null, coming: Promise<void> | null = null, failed = 0;
/** The linen, if it is here; otherwise it is asked for, and the view is told when it has come (like the models). */
export function linenNow(): Linen | null {
  if (!linen && !coming && Date.now() - failed > 15_000) alsoAwait(linenReady());
  return linen;
}
export function linenReady(): Promise<void> {
  if (linen) return Promise.resolve();
  return (coming ??= libraryFile('cloth/bed.clo').then(readLinen).then((l) => { linen = l; announce('linen'); }, () => { failed = Date.now(); }).finally(() => { coming = null; }));
}
