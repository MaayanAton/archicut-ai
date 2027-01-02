// 6.1: makes the picture of one finish: reads the sheets it needs, composes them, and packs the result for the graphics
// card, or draws a small sample of it for the panels. This is the work of the surface worker; the page does it by itself
// only where workers are not allowed.

import { drawTexture, repeatMM, type TexSpec } from '../materials/texture';
import { compose, enc, LIN, newSheet, type Picture, type Pixels, type Recipe, type RGB, type Sheet } from './compose';
import { Packer, type Level } from './pack';
import { LEAF_GAIN, leafLevels } from '../render6/plants/sheet';
import { CELLS } from '../render6/plants/cards';
import { SHEETS, sheetPath, type SheetId } from './sheets';

/** A small picture for the panels: the finish as on a sample card, lit from the upper left. */
export interface Card {
  /** Size, px, and what it shows, mm. */
  w: number; h: number; mw: number; mh: number;
  /** Colour over a grey picture (see Recipe.tint). */
  tint: RGB | null;
  /** 0..1: how much it shines; 0 keeps the light even, so that cards can stand side by side as one surface. */
  shine: number; metal: number;
}

export interface Job {
  id: number;
  recipe: Recipe;
  /** What the pattern drawings need: for printed pictures, and when the sheets could not come. */
  spec: TexSpec;
  w: number; h: number;
  /** For the graphics card: packed (BC7, BC5) or plain. */
  packed: boolean;
  card?: Card;
  /** The sheets could not come: the pattern is drawn by code, as before 6.1. */
  bare?: boolean;
}
export interface Done { id: number; levels: Level[]; gain: number; card: Blob | null }

/** The files of the library that a recipe is made of. */
export function sheetFiles(r: Recipe): string[] {
  const out = new Set<string>();
  for (const l of [r.a, r.gap?.look]) if (l?.sheet) { out.add(sheetPath(l.sheet)); if (!r.flat && l.relief && SHEETS[l.sheet].top) out.add(sheetPath(l.sheet, true)); }
  return [...out];
}

/** The buffers of a result, which move to the page without being copied. */
export const transfers = (d: Done): Transferable[] => d.levels.flatMap((l) => (l.slope ? [l.col.buffer, l.slope.buffer] : [l.col.buffer])) as Transferable[];

/** Decoded sheets that are kept: a few, because each takes about ten megabytes. */
const KEEP = 6;
type Canvas = OffscreenCanvas | HTMLCanvasElement;
const canvas = (w: number, h: number): Canvas => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }));
const pen = (c: Canvas) => c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;

async function decode(file: ArrayBuffer, size?: number): Promise<Pixels> {
  const b = await createImageBitmap(new Blob([file], { type: 'image/webp' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', ...(size ? { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' as const } : {}) }), g = pen(canvas(b.width, b.height));
  g.drawImage(b, 0, 0);
  const d = g.getImageData(0, 0, b.width, b.height);
  b.close();
  return { w: d.width, h: d.height, data: d.data };
}

/** The pattern of a finish drawn by code over a whole picture (w × h pixels, which show mw × mh mm). */
function drawn(s: TexSpec, w: number, h: number, mw: number, mh: number): Pixels {
  const rep = repeatMM(s), nx = Math.max(1, Math.round(mw / rep.w)), ny = Math.max(1, Math.round(mh / rep.h)), one = canvas(8, 8), all = canvas(w, h), g = pen(all);
  drawTexture(one, s, Math.max(rep.w, rep.h) * Math.max(w / nx / rep.w, h / ny / rep.h));
  g.imageSmoothingQuality = 'high';
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = Math.round((i * w) / nx), y = Math.round((j * h) / ny); g.drawImage(one, x, y, Math.round(((i + 1) * w) / nx) - x, Math.round(((j + 1) * h) / ny) - y); }
  return { w, h, data: g.getImageData(0, 0, w, h).data };
}

/** The same finish without its sheets. */
function bare(j: Job): Job {
  const r = j.recipe, grey = r.tint ? { color: r.a.c1, color2: r.a.c1 } : {};
  return {
    ...j, spec: { ...j.spec, ...grey },
    recipe: { ...r, cut: { k: 'whole' }, a: { dye: 'print', c1: r.a.c1, c2: r.a.c2, k: [1, 1, 1], relief: 0.5, rough: r.a.rough, uneven: 0, zoom: 1 }, gap: null, edge: { w: 0, drop: 0, ragged: 0, dark: 0 }, form: undefined },
  };
}

function lit(p: Picture, r: Recipe, c: Card): Pixels {
  const out = new Uint8ClampedArray(c.w * c.h * 4), t = c.tint ?? [1, 1, 1], g = p.gain / 127, L = [-0.42, 0.5, 0.76], Q = 2;
  for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) {
    let R = 0, G = 0, B = 0;
    for (let q = 0; q < Q * Q; q++) {
      const a = (x + ((q % Q) + 0.5) / Q) / c.w, b = (y + (Math.floor(q / Q) + 0.5) / Q) / c.h, i = Math.floor((((a * c.mw) / r.w) % 1) * p.w), k = Math.floor((((b * c.mh) / r.h) % 1) * p.h), o = (p.h - 1 - k) * p.w + i;
      let nx = 0, ny = 0; if (p.slope) { nx = (p.slope[o * 2] - 128) * g; ny = (p.slope[o * 2 + 1] - 128) * g; }
      const n = 1 / Math.sqrt(1 + nx * nx + ny * ny), d = Math.max(0, (nx * L[0] + ny * L[1] + L[2]) * n) / L[2];
      // A soft light box seen in shiny surfaces, across the card.
      const s = c.shine ? ((a + b) * 0.5 - 0.3 + (nx - ny) * 0.4) / 0.17 : 9, box = c.shine * Math.exp(-s * s), f = c.metal ? (0.62 + 0.5 * d) * (0.72 + 0.9 * box) : 0.4 + 0.6 * d, w = c.metal ? 0 : box * 0.22;
      R += LIN[p.col[o * 4]] * t[0] * f + w; G += LIN[p.col[o * 4 + 1]] * t[1] * f + w; B += LIN[p.col[o * 4 + 2]] * t[2] * f + w;
    }
    const o = (y * c.w + x) * 4, f = 1 / (Q * Q); out[o] = enc(R * f); out[o + 1] = enc(G * f); out[o + 2] = enc(B * f); out[o + 3] = 255;
  }
  return { w: c.w, h: c.h, data: out };
}

export class Painter {
  /** Files that were given, by their path in the library. */
  readonly files = new Map<string, ArrayBuffer>();
  private sheets = new Map<SheetId, Sheet>();
  private packer: Packer | null = null;

  private async sheet(id: SheetId, heights: boolean): Promise<Sheet> {
    let s = this.sheets.get(id);
    this.sheets.delete(id);
    if (!s || (heights && !s.hgt)) {
      const file = (h: boolean) => { const f = this.files.get(sheetPath(id, h)); if (!f) throw new Error(`no ${sheetPath(id, h)}`); return decode(f); };
      const [col, hgt] = await Promise.all([s?.col ?? file(false), heights ? file(true) : null]);
      s = newSheet(id, col, hgt);
    }
    if (this.sheets.size >= KEEP) this.sheets.delete(this.sheets.keys().next().value as SheetId);
    this.sheets.set(id, s);
    return s;
  }

  /** The sheet of leaves of the plants: colour with outline, and slopes; size: its side, px. */
  async leaves(col: ArrayBuffer, nor: ArrayBuffer, size: number, packed: boolean): Promise<Done> {
    const [c, n] = await Promise.all([decode(col, size), decode(nor, size)]), l = leafLevels(c.data, n.data, c.w, CELLS);
    if (packed) this.packer ??= await Packer.create();
    return { id: 0, levels: l.map((x) => (packed ? this.packer!.one(x.col, x.slope, x.n, x.n) : { w: x.n, h: x.n, col: x.col, slope: x.slope })), gain: LEAF_GAIN, card: null };
  }

  async paint(j0: Job): Promise<Done> {
    const j = j0.bare ? bare(j0) : j0, r = j.recipe, got = new Map<SheetId, Sheet>();
    for (const l of [r.a, r.gap?.look]) if (l?.sheet) got.set(l.sheet, await this.sheet(l.sheet, !r.flat && !!l.relief && !!SHEETS[l.sheet].top));
    const p = compose(r, j.w, j.h, (id) => got.get(id)!, r.a.dye === 'print' ? drawn(j.spec, j.w, j.h, r.w, r.h) : undefined);
    if (j.card) {
      const s = lit(p, r, j.card), c = canvas(s.w, s.h);
      pen(c).putImageData(new ImageData(s.data as Uint8ClampedArray<ArrayBuffer>, s.w, s.h), 0, 0);
      const card = 'convertToBlob' in c ? await c.convertToBlob({ type: 'image/webp', quality: 0.92 }) : await new Promise<Blob | null>((ok) => { c.toBlob(ok, 'image/webp', 0.92); });
      return { id: j.id, levels: [], gain: p.gain, card };
    }
    this.packer ??= await Packer.create();
    return { id: j.id, levels: this.packer.levels(p.col, p.slope, p.w, p.h, p.gain, j.packed), gain: p.gain, card: null };
  }
}
