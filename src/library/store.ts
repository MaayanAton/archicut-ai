// 6.1: brings the detailed models when they are needed and keeps them. On the site each model is a small file of its own;
// in the offline file all of them are inside the page. Until a model is here (or if it cannot come, with no network),
// its item is drawn from its blocks, and the view is told when the real shape has arrived.

import LibraryWorker from './worker?worker&inline';
import { decode, type Done, type Pics, type Shape } from './decode';
import { designById } from './designs';

/** Size of the pictures: up to 256 px for the lightest view, up to 512 px for the ordinary one, or as they are in the file. */
export type Look = 'low' | 'view' | 'full';
const MAX: Record<Look, number> = { low: 256, view: 512, full: 4096 };
const BEST: Look[] = ['full', 'view', 'low'];

let shown: Look = 'view';
/** What the working view shows now (it follows the quality level). */
export function setViewLook(l: Look) { shown = l; }
export const viewLook = (): Look => shown;

export interface Model { id: string; shape: Shape; pics: Partial<Record<Look, Pics>> }

const models = new Map<string, Model>();
const files = new Map<string, Promise<ArrayBuffer>>();
const coming = new Map<string, Promise<Model>>();
const failed = new Map<string, number>();
const listeners = new Set<(id: string) => void>();
/** Called with the id of every model that has arrived for the view, or could not come. */
export function onModel(fn: (id: string) => void): () => void { listeners.add(fn); return () => { listeners.delete(fn); }; }

/** A file of the library kept inside the page (offline file). */
function inPage(name: string): Uint8Array | null {
  const t = typeof document === 'undefined' ? null : document.getElementById(`lib:${name}`)?.textContent;
  if (!t) return null;
  const s = atob(t), b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
}
async function file(id: string): Promise<ArrayBuffer> {
  const own = inPage(`models/${id}.acm`);
  if (own) return own.buffer as ArrayBuffer;
  const r = await fetch(`${import.meta.env.BASE_URL}library/models/${id}.acm`);
  if (!r.ok) throw new Error(`model ${id}: ${r.status}`);
  return r.arrayBuffer();
}

// ---------------------------------------------------------------- unpacking, in a worker

let worker: Worker | null | undefined;
const waiting = new Map<string, { ok(d: Done): void; no(e: Error): void }[]>();
function theWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    const w = new LibraryWorker();
    w.onmessage = (e: MessageEvent<Done & { error?: string }>) => {
      const k = `${e.data.id}|${e.data.max}`, l = waiting.get(k)?.shift();
      if (e.data.error) l?.no(new Error(e.data.error)); else l?.ok(e.data);
    };
    // A worker that cannot start (strict settings): the page does the work itself.
    w.onerror = () => { worker = null; w.terminate(); for (const [k, l] of [...waiting]) { waiting.delete(k); for (const x of l) x.no(new Error('no worker')); } };
    worker = w;
  } catch { worker = null; }
  return worker;
}
async function unpack(id: string, buf: ArrayBuffer, max: number): Promise<Done> {
  const w = theWorker();
  if (!w) return decode({ id, file: buf, max });
  try {
    return await new Promise<Done>((ok, no) => {
      const k = `${id}|${max}`, l = waiting.get(k) ?? [];
      l.push({ ok, no }); waiting.set(k, l);
      w.postMessage({ id, file: buf, max });
    });
  } catch (e) { if (worker) throw e; return decode({ id, file: buf, max }); }
}

/** Brings a model with its pictures at a size. */
export function loadModel(id: string, look: Look): Promise<Model> {
  const have = models.get(id);
  if (have?.pics[look]) return Promise.resolve(have);
  const key = `${id}|${look}`, on = coming.get(key);
  if (on) return on;
  const p = (async () => {
    let f = files.get(id);
    if (!f) { f = file(id); files.set(id, f); f.catch(() => files.delete(id)); }
    const d = await unpack(id, await f, MAX[look]), m = models.get(id) ?? { id, shape: d.shape, pics: {} };
    m.pics[look] = d.pics;
    models.set(id, m);
    failed.delete(id);
    return m;
  })();
  coming.set(key, p);
  p.then(() => { coming.delete(key); if (look === shown) for (const fn of listeners) fn(id); }, () => { coming.delete(key); failed.set(id, Date.now()); for (const fn of listeners) fn(id); });
  return p;
}

/**
 * The model if it is here. Pictures of the wanted size are asked for when they are missing (again after a while, when they
 * could not come); until then the ones that are here serve.
 */
export function modelNow(id: string, look: Look): { m: Model; look: Look } | null {
  const m = models.get(id);
  if (m?.pics[look]) return { m, look };
  if (designById(id) && Date.now() - (failed.get(id) ?? 0) > 15_000) void loadModel(id, look).catch(() => { /* drawn from its blocks */ });
  const have = m && BEST.find((l) => m.pics[l]);
  return have ? { m, look: have } : null;
}

/** Brings all of these; true when nothing is missing. */
export async function loadModels(ids: Iterable<string>, look: Look): Promise<boolean> {
  const r = await Promise.allSettled([...new Set(ids)].filter((id) => designById(id)).map((id) => loadModel(id, look)));
  return r.every((x) => x.status === 'fulfilled');
}

/** How many of these models are still on their way to the view, and how many could not come. */
export function modelsLeft(ids: Iterable<string>): { coming: number; failed: number } {
  let c = 0, f = 0;
  for (const id of ids) if (!models.get(id)?.pics[shown]) { if (coming.has(`${id}|${shown}`)) c++; else if (failed.has(id)) f++; }
  return { coming: c, failed: f };
}
/** Models that could not come may be asked for again at once (the network is back). */
export function retryModels() { failed.clear(); }

/** Lets go of pictures of other sizes than the view's (after a final render, or when the level changed). */
export function forgetLooks() { for (const m of models.values()) if (m.pics[shown]) for (const l of BEST) if (l !== shown) delete m.pics[l]; }

/** Lets go of models that are not in use, once there are many; returns them. */
export function forgetModels(keep: Set<string>, most = 60): Model[] {
  const out: Model[] = [];
  if (models.size > most) for (const [id, m] of [...models]) if (!keep.has(id)) { models.delete(id); files.delete(id); out.push(m); }
  return out;
}
