// 6.1: a model file as plain arrays: its shape, and its pictures at a wanted size. Runs in a worker (worker.ts), or on the
// page itself where workers are not allowed.

import { readPack, type Pack } from './pack';

export interface Pics {
  /** Colours, RGBA (sRGB). */
  color: { px: Uint8Array; w: number; h: number } | null;
  /** Direction x, direction y (as three.js expects them), roughness, 255. */
  relief: { px: Uint8Array; w: number; h: number } | null;
}
export type Shape = Omit<Pack, 'color' | 'relief' | 'colorSize' | 'reliefSize'>;

/** Pixels of a picture whose longest side (one of its `tall` parts) is at most `max` px. */
async function pixels(b: Blob, max: number, tall = 1): Promise<{ px: Uint8ClampedArray; w: number; h: number }> {
  const plain: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  let i = await createImageBitmap(b, plain);
  const k = Math.min(1, max / Math.max(i.width, i.height / tall)), w = Math.max(1, Math.round(i.width * k)), h = Math.max(1, Math.round((i.height / tall) * k)) * tall;
  if (k < 1) { i.close(); i = await createImageBitmap(b, { ...plain, resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }); }
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(i, 0, 0); i.close();
  return { px: g.getImageData(0, 0, w, h).data, w, h };
}

const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

export async function decodePics(p: Pack, max: number): Promise<Pics> {
  let color: Pics['color'] = null, relief: Pics['relief'] = null;
  if (p.color) {
    const { px, w, h } = await pixels(p.color, max), out = new Uint8Array(px.buffer as ArrayBuffer);
    // Gaps take the colour of the material, so that no dark line shows around what is left of the picture.
    if (p.cut) { const m = rgb(p.slots[0].c); for (let i = 0; i < out.length; i += 4) if (out[i + 3] < 24) { out[i] = m[0]; out[i + 1] = m[1]; out[i + 2] = m[2]; } }
    color = { px: out, w, h };
  }
  if (p.relief) {
    const { px, w, h: h3 } = await pixels(p.relief, max, 3), h = h3 / 3, n = w * h, out = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) { out[i * 4] = px[i * 4]; out[i * 4 + 1] = 255 - px[(n + i) * 4]; out[i * 4 + 2] = px[(2 * n + i) * 4]; out[i * 4 + 3] = 255; }
    relief = { px: out, w, h };
  }
  return { color, relief };
}

export interface Job { id: string; file: ArrayBuffer; max: number }
export interface Done { id: string; max: number; shape: Shape; pics: Pics }

export async function decode(j: Job): Promise<Done> {
  const p = await readPack(j.file), pics = await decodePics(p, j.max), { color: _c, relief: _r, colorSize: _s, reliefSize: _t, ...shape } = p;
  return { id: j.id, max: j.max, shape, pics };
}

/** The memory of a result that can be handed over instead of copied. */
export const transfers = (d: Done): ArrayBuffer[] => [d.shape.pos, d.shape.nrm, d.shape.uv, d.shape.index, d.pics.color?.px, d.pics.relief?.px].filter((x) => !!x).map((x) => x!.buffer as ArrayBuffer);
