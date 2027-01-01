// 6.1: the pictures of the finishes in the 3D views. A finish shows its average colour at once, a light picture of it a
// moment later, and then the full one. They are composed by one to three workers, which are sent home when there is
// nothing to do, and kept packed as the graphics card reads them: a floor of a million pixels takes under 3 MB.
//
// The pictures are swapped inside the same texture objects, so every material that shows them follows by itself.

import * as THREE from 'three';
import SurfaceWorker from './worker?worker&inline';
import { libraryFile } from '../library/file';
import type { Resolved } from '../materials/finish';
import type { TexSpec } from '../materials/texture';
import { enc, grown, type Recipe } from './compose';
import type { Sample } from './card';
import { Painter, sheetFiles, type Done, type Job } from './paint';
import { recipeKey, recipeOf, sizeOf } from './recipes';

/** How fine the pictures of the working view are (it follows the quality level). */
export type Detail = 'low' | 'mid' | 'high' | 'ultra';
/** Times the usual density, the most pixels of one picture, and the most memory of all of them, bytes. */
const SIZE: Record<Detail, { fine: number; max: number; bytes: number; sharp: number }> = {
  low: { fine: 0.5, max: 2 ** 18, bytes: 64e6, sharp: 2 }, mid: { fine: 1, max: 2 ** 20, bytes: 144e6, sharp: 4 },
  high: { fine: 1.5, max: 2 ** 21, bytes: 288e6, sharp: 8 }, ultra: { fine: 2, max: 2 ** 22, bytes: 512e6, sharp: 12 },
};
/** The first light picture has a sixteenth of the pixels, and none is smaller than this. */
const QUICK = 2 ** 16;

const now = () => performance.now();
const page = typeof document !== 'undefined';

// ------------------------------------------------------------------ what the graphics card can read

let packs: boolean | undefined;
/** The card reads BC7 and BC5 pictures (every computer of the last ten years; most phones do not). */
export function packed(): boolean {
  if (packs !== undefined) return packs;
  if (!page) return (packs = true);
  const g = document.createElement('canvas').getContext('webgl2');
  packs = !!g?.getExtension('EXT_texture_compression_bptc') && !!g.getExtension('EXT_texture_compression_rgtc');
  g?.getExtension('WEBGL_lose_context')?.loseContext();
  return packs;
}
/** For tests: use pictures that are not packed, as on a card that cannot read them. */
export function packSurfaces(on: boolean) { packs = on; }

// ------------------------------------------------------------------ surfaces

/** One block of 4 × 4 equal pixels (BC7, mode 6). */
function block(c: number[]): Uint8Array {
  const b = new Uint8Array(16);
  let at = 7;
  const put = (v: number, n: number) => { for (let i = 0; i < n; i++, at++) if ((v >> i) & 1) b[at >> 3] |= 1 << (at & 7); };
  b[0] = 64;
  for (const v of c) { put(v >> 1, 7); put(v >> 1, 7); }
  put(1, 1); put(1, 1);
  return b;
}
const LEVEL = [128, 128, 0, 0, 0, 0, 0, 0];

type Mip = { data: Uint8Array<ArrayBuffer>; width: number; height: number };
function texture(srgb: boolean, pack: boolean): THREE.Texture {
  const t = pack ? new THREE.CompressedTexture([], 4, 4, srgb ? THREE.RGBA_BPTC_Format : THREE.RED_GREEN_RGTC2_Format) : new THREE.DataTexture(null, 4, 4, srgb ? THREE.RGBAFormat : THREE.RGFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return t;
}
/** Another picture in the same texture. */
function show(t: THREE.Texture, mips: Mip[]) {
  t.dispose();
  t.mipmaps = mips as unknown as THREE.Texture['mipmaps'];
  t.image = { data: mips[0].data, width: mips[0].width, height: mips[0].height };
  t.anisotropy = SIZE[detail].sharp;
  t.needsUpdate = true;
}

export class Surface {
  readonly recipe: Recipe;
  readonly spec: TexSpec;
  readonly map: THREE.Texture;
  /** Slopes of the relief; null for a surface without any. */
  readonly slope: THREE.Texture | null;
  /** The slope that the full value of the picture stands for (a uniform that its materials share). */
  readonly gain = { value: 0 };
  /** Pixels of the picture that is shown (0: only the average colour) and of the one that was asked for. */
  have = 0; asked = 0;
  /** When it was last drawn, and the memory it takes. */
  used = now(); bytes = 0;
  /** Drawn by code, because its sheets could not come; when they may be asked for again. */
  again = 0;
  levels: Done['levels'] | null = null;
  readonly pack = packed();

  constructor(recipe: Recipe, spec: TexSpec) {
    this.recipe = recipe; this.spec = spec;
    this.map = texture(true, this.pack);
    this.slope = recipe.flat ? null : texture(false, this.pack);
    this.rest();
  }

  /** Back to the average colour. */
  rest() {
    const hex = (h: string) => { const v = parseInt(/^#?([0-9a-f]{6})$/i.exec(h)?.[1] ?? '999999', 16); return [v >> 16, (v >> 8) & 255, v & 255]; };
    const l = this.recipe.a, k = l.dye === 'grain' ? 0.3 : l.dye === 'chips' || l.dye === 'print' ? 0.2 : l.dye === 'vein' ? 0.1 : 0, a = l.from ? grown(l).map(enc) : hex(l.c1), b = l.from ? a : hex(l.c2);
    const c = [...a.map((v, i) => Math.round(v + (b[i] - v) * k)), Math.round(l.rough * 255)], sizes = [4, 2, 1];
    show(this.map, sizes.map((n) => ({ data: this.pack ? block(c) : new Uint8Array(n * n * 4).map((_, i) => c[i & 3]), width: n, height: n })) as Mip[]);
    if (this.slope) show(this.slope, sizes.map((n) => ({ data: this.pack ? new Uint8Array([...LEVEL, ...LEVEL]) : new Uint8Array(n * n * 2).fill(128), width: n, height: n })) as Mip[]);
    this.levels = null; this.have = this.asked = this.bytes = 0;
  }

  put(d: Done) {
    const l = d.levels;
    show(this.map, l.map((x) => ({ data: x.col as Uint8Array<ArrayBuffer>, width: x.w, height: x.h })));
    if (this.slope && l[0].slope) show(this.slope, l.map((x) => ({ data: x.slope as Uint8Array<ArrayBuffer>, width: x.w, height: x.h })));
    this.gain.value = d.gain;
    this.levels = l; this.have = l[0].w * l[0].h;
    this.bytes = l.reduce((n, x) => n + x.col.length + (x.slope?.length ?? 0), 0);
  }

  /** It is being drawn now: brings its picture back if it was let go, or in the size of the new quality level. */
  touch() {
    this.used = now();
    if (this.asked !== wanted(this) || (this.again && this.used > this.again)) ask(this);
  }
}

const surfaces = new Map<string, Surface>();
let detail: Detail = 'mid';

/** The size of a surface's picture in the working view, px. */
const viewSize = (s: Surface) => sizeOf(s.recipe, SIZE[detail].fine, SIZE[detail].max / (s.pack ? 1 : 2));
const sizes = new WeakMap<Surface, { d: Detail; n: number }>();
function wanted(s: Surface): number {
  let k = sizes.get(s);
  if (!k || k.d !== detail) { const [w, h] = viewSize(s); k = { d: detail, n: w * h }; sizes.set(s, k); }
  return k.n;
}

export function setSurfaceDetail(d: Detail) { detail = d; }

/** Repeat of a finish that has a recipe; the surface itself is made only when it is shown. */
export function surfaceOf(r: Resolved, recipe = recipeOf(r)): Surface | null {
  if (!recipe) return null;
  const print = recipe.a.dye === 'print', key = recipeKey(recipe) + (print ? JSON.stringify(r.spec) : '');
  let s = surfaces.get(key);
  if (!s) { s = new Surface(recipe, r.spec); surfaces.set(key, s); ask(s); }
  return s;
}

/** Surfaces on their way: how many pictures each still waits for. */
const coming = new Map<Surface, number>();
const landed = new Map<Surface, { d: Done; full: boolean; bare: boolean }>();
const listeners = new Set<() => void>();
/** Called when pictures have arrived and the view should be drawn again. */
export function onSurfaces(fn: () => void): () => void { listeners.add(fn); return () => { listeners.delete(fn); }; }

function ask(s: Surface) {
  const n = wanted(s);
  s.asked = n; s.again = 0;
  if (!page || s.have === n) return;
  const [w, h] = viewSize(s), get = (w: number, h: number, rank: number, full: boolean) => {
    coming.set(s, (coming.get(s) ?? 0) + 1);
    void work({ recipe: s.recipe, spec: s.spec, w, h, packed: s.pack }, rank, () => now() - s.used < 6000).then((d) => {
      // A picture that is no longer the wanted one is not shown over a better one.
      if (d && s.asked === n && (full || s.have < w * h)) { landed.set(s, { d, full, bare: d.bare }); timer ||= setTimeout(land, 90); }
      if (!d && s.asked === n) s.asked = 0;
    }, () => { if (s.asked === n) s.again = now() + 20000; }).finally(() => { const k = coming.get(s)! - 1; if (k) coming.set(s, k); else coming.delete(s); settle(); });
  };
  if (!s.have && n > QUICK * 2) { const k = Math.min(8, Math.max(2, 2 ** Math.floor(Math.log2(n / QUICK) / 2))); get(Math.max(32, w / k), Math.max(32, h / k), 0, false); }
  get(w, h, 2, true);
}

/** Pictures are shown in small groups: each group is one more frame to draw. */
let timer: ReturnType<typeof setTimeout> | 0 = 0;
function land() {
  timer = 0;
  let n = 0;
  for (const [s, x] of landed) {
    landed.delete(s);
    s.put(x.d);
    if (x.bare) s.again = now() + 20000;
    if (++n === 10) break;
  }
  trim();
  for (const fn of listeners) fn();
  if (landed.size) timer = setTimeout(land, 60); else settle();
}

/** Lets go of the pictures that were not drawn for longest, when all of them take too much memory. */
function trim() {
  let sum = 0, last = 0;
  for (const s of surfaces.values()) { sum += s.bytes; last = Math.max(last, s.used); }
  const most = SIZE[detail].bytes;
  if (sum <= most) return;
  for (const s of [...surfaces.values()].filter((x) => x.bytes && last - x.used > 20000).sort((a, b) => a.used - b.used)) {
    if (sum <= most * 0.75) return;
    sum -= s.bytes;
    s.rest();
  }
}

let calm: (() => void)[] = [], others = 0;
/** Another picture that the views wait for and show like that of a surface (the leaves of plants). */
export function alsoAwait(p: Promise<unknown>) { others++; void p.finally(() => { others--; for (const fn of listeners) fn(); settle(); }); }
function settle() { if (!coming.size && !landed.size && !others) { const l = calm; calm = []; for (const f of l) f(); } }
/** How many surfaces do not show their full picture yet. */
export const surfacesLeft = () => new Set([...coming.keys(), ...landed.keys()]).size + others;
/** Resolves when every picture that was asked for is shown (before a still picture is taken), or after `most` ms. */
export const surfacesHere = (most = 25000): Promise<void> => new Promise((ok) => { if (!surfacesLeft()) { ok(); return; } const t = setTimeout(ok, most); calm.push(() => { clearTimeout(t); ok(); }); });
/** Asks for the full pictures of every surface in these objects, and waits for them. */
export async function surfacesOf(roots: Iterable<THREE.Object3D>): Promise<void> {
  for (const r of roots) r.traverse((o) => { const m = (o as THREE.Mesh).material; for (const x of Array.isArray(m) ? m : m ? [m] : []) (x as { surface?: Surface | null }).surface?.touch(); });
  await surfacesHere();
}
/** Draws a still picture, and draws it again until every surface in it shows its full picture. */
export async function drawnFully<T>(draw: () => T, tries = 5): Promise<T> {
  let out = draw();
  for (; tries && surfacesLeft(); tries--) { await surfacesHere(); out = draw(); }
  return out;
}
export const surfaceStats = () => ({ surfaces: surfaces.size, left: surfacesLeft(), shown: [...surfaces.values()].filter((s) => s.have).length, bytes: [...surfaces.values()].reduce((n, s) => n + s.bytes, 0), hands: hands.length, packed: packed() });

/**
 * The picture of a surface for a final render that shows `density` pixels per mm of it where it is nearest: packed, and
 * not kept. A picture of the view that is as fine as that serves too.
 */
export async function finalPicture(s: Surface, density: number): Promise<Done | null> {
  const r = s.recipe, [w, h] = sizeOf(r, Math.max(0.12, Math.min(2.5, (density * 1.2) / Math.sqrt(r.dx * r.dy))), 2 ** 22);
  if (s.pack && s.levels && !s.again) { const at = s.levels.findIndex((l, i) => l.w >= w && l.h >= h && !((s.levels![i + 1]?.w ?? 0) >= w && (s.levels![i + 1]?.h ?? 0) >= h)); if (at >= 0) return { id: 0, levels: s.levels.slice(at), gain: s.gain.value, card: null }; }
  return work({ recipe: r, spec: s.spec, w, h, packed: true }, 0);
}

// ------------------------------------------------------------------ samples for the panels

const cards = new Map<string, string | null>();
const cardListeners = new Set<() => void>();
export function onCards(fn: () => void): () => void { cardListeners.add(fn); return () => { cardListeners.delete(fn); }; }
let telling = 0 as ReturnType<typeof setTimeout> | 0;
/** The address of a sample picture; null while it is being made (onCards tells when it has come). */
export function cardUrl(q: Sample): string | null {
  const { key, r, recipe, card: c } = q, hit = cards.get(key);
  if (hit !== undefined) return hit;
  if (!page) return null;
  if (cards.size > 1200) for (const [k, u] of [...cards].slice(0, 400)) { cards.delete(k); if (u) URL.revokeObjectURL(u); }
  cards.set(key, null);
  // Two samples of the surface for every pixel of the card.
  const dx = (c.w * 2) / c.mw, dy = (c.h * 2) / c.mh, w = Math.max(16, Math.min(2048, Math.round(recipe.w * dx))), h = Math.max(16, Math.min(2048, Math.round(recipe.h * dy)));
  void work({ recipe, spec: r.spec, w, h, packed: false, card: c }, 1).then((d) => {
    if (!d?.card || d.bare) { cards.delete(key); if (!d?.card) return; }
    cards.set(key, URL.createObjectURL(d.card));
    if (d.bare) setTimeout(() => cards.delete(key), 20000);
    telling ||= setTimeout(() => { telling = 0; for (const fn of cardListeners) fn(); }, 40);
  }, () => { cards.delete(key); });
  return null;
}

// ------------------------------------------------------------------ the work

interface Task { job: Job; files: string[]; rank: number; live?: () => boolean; ok(d: (Done & { bare: boolean }) | null): void; no(e: Error): void }
interface Hand { w: Worker; sent: Set<string>; task: Task | null }

const files = new Map<string, Promise<ArrayBuffer>>();
const queue: Task[] = [];
const hands: Hand[] = [];
let ids = 0, home: ReturnType<typeof setTimeout> | undefined, alone: Painter | null = null, busy = false;
/** The most workers: some of the processor is left for the page and the graphics driver. */
const most = () => { const n = navigator.hardwareConcurrency || 4, m = (navigator as { deviceMemory?: number }).deviceMemory ?? 8; return n >= 8 && m > 4 ? 3 : n >= 4 ? 2 : 1; };

function file(name: string): Promise<ArrayBuffer> {
  let f = files.get(name);
  if (!f) { f = libraryFile(name); files.set(name, f); f.catch(() => files.delete(name)); }
  return f;
}

/** rank: 0 first. live: false when nobody needs the result any more (it is then given up: null). */
async function work(job: Omit<Job, 'id' | 'bare'>, rank: number, live?: () => boolean): Promise<(Done & { bare: boolean }) | null> {
  const need = sheetFiles(job.recipe);
  let bare = false;
  try { await Promise.all(need.map(file)); } catch { bare = true; }
  return new Promise((ok, no) => { queue.push({ job: { ...job, id: ++ids, bare }, files: bare ? [] : need, rank, live, ok, no }); pump(); });
}

/** The next task for a worker: by rank; the newest of the view's, the oldest of the panels'; rather with sheets it already has. */
function next(h: Hand | null): Task | null {
  let best = -1, score = Infinity;
  queue.forEach((t, i) => { const v = t.rank * 1e9 + (h && t.files.every((f) => h.sent.has(f)) ? 0 : 1e8) + (t.rank === 1 ? i : queue.length - i); if (v < score) { score = v; best = i; } });
  return best < 0 ? null : queue.splice(best, 1)[0];
}

function hire(): Hand | null {
  if (alone) return null;
  try {
    const h: Hand = { w: new SurfaceWorker(), sent: new Set(), task: null };
    h.w.onmessage = (e: MessageEvent<Done & { error?: string }>) => {
      const t = h.task;
      h.task = null;
      if (t) { if (e.data.error) t.no(new Error(e.data.error)); else t.ok({ ...e.data, bare: !!t.job.bare }); }
      pump();
    };
    // Workers are not allowed here: the page does the work by itself.
    h.w.onerror = () => { alone ??= new Painter(); hands.splice(hands.indexOf(h), 1); h.w.terminate(); if (h.task) queue.push(h.task); pump(); };
    hands.push(h);
    return h;
  } catch { alone = new Painter(); return null; }
}

async function byItself() {
  if (busy) return;
  busy = true;
  for (let t = next(null); t; t = next(null)) {
    try {
      for (const f of t.files) alone!.files.set(f, await file(f));
      t.ok({ ...(await alone!.paint(t.job)), bare: !!t.job.bare });
    } catch (e) { t.no(e as Error); }
    await new Promise((r) => { setTimeout(r, 0); });
  }
  busy = false;
}

function pump() {
  clearTimeout(home);
  while (queue.length && !alone) {
    const h = hands.find((x) => !x.task) ?? (hands.length < most() ? hire() : null);
    if (!h) break;
    const t = next(h)!;
    if (t.live && !t.live()) { t.ok(null); continue; }
    h.task = t;
    void (async () => {
      for (const f of t.files) if (!h.sent.has(f)) { h.sent.add(f); h.w.postMessage({ file: f, data: await file(f) }); }
      h.w.postMessage({ job: t.job });
    })();
  }
  if (alone && queue.length) void byItself();
  // Nothing to do: the workers and the files are let go, and with them their memory.
  if (!queue.length && !hands.some((h) => h.task)) home = setTimeout(() => { for (const h of hands.splice(0)) h.w.terminate(); files.clear(); }, 12000);
}
