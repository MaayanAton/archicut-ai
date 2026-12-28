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
  return out;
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
