// 6.0: detailed 3D models of furniture for the high-quality views. A model is chosen per kind (hand-made models of
// the most common items) or built from the item's own parts with softened edges (every other item). The model is
// placed exactly like the item (position, rotation, height above the floor), so it matches the plan and sections.

import * as THREE from 'three';
import type { Furniture } from '../../building/types';
import type { BSolid } from '../../building/model';
import { furn, itemLights, itemParts, optOf } from '../../building/furniture';
import { Builder } from './kit';
import { itemMats, matRepeat } from './mats';
import { clothParts, softParts } from './generic';
import { LIVING, type Model } from './living';
import { APPLIANCES61 } from './appliances61';
import { BATH61, CUTTABLE_BATH } from './bath61';
import { HOME61 } from './home61';
import { CUTTABLE, KITCHEN61 } from './kitchen61';
import { OUTDOOR } from './outdoor';
import { SPA } from './spa';
import { GARDEN61 } from './garden61';
import { designOf } from '../../library/designs';
import { modelNow, viewLook } from '../../library/store';
import { designGroup } from './design';
import { linenNow } from '../../library/cloth';
import { LIGHTS, strips } from './lights61';
import { stays } from '../release';

const MODELS: Record<string, Model> = { ...LIVING, ...KITCHEN61, ...APPLIANCES61, ...BATH61, ...HOME61, ...OUTDOOR, ...SPA, ...GARDEN61, ...LIGHTS };

/** Kinds with a hand-made model. */
export const DETAILED_KINDS = new Set(Object.keys(MODELS));
/** Plants and parasols: drawn as they are at every quality (as in the site projects). */
export const GROWN = new Set(Object.keys(GARDEN61));
/** What is drawn with its own model at every quality: plants, and pictures (their plain blocks wear a wallpaper instead of the picture). */
export const ALWAYS = new Set([...GROWN, 'wall-art', 'poster', 'frame-table']);

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

const cache = new Map<string, THREE.Group>();

export interface DetailOpts {
  wind: boolean; texKey: string;
  /** New objects that are not kept (final render): the finest pictures. */
  fresh?: boolean;
  /** Only designs, and those with fewer triangles, and plants with fewer leaves (lowest quality). */
  simple?: boolean;
}

/** Puts a model where its item is. */
function place(g: THREE.Group, f: Furniture, levelZ: number): THREE.Group {
  g.rotation.z = (f.rot * Math.PI) / 180;
  g.position.set(f.p.x, f.p.y, levelZ + f.elev);
  g.updateMatrixWorld(true);
  g.userData = { id: f.id, type: 'furniture', levelId: f.levelId, detail: true };
  return g;
}
function kept(key: string, g: THREE.Group): THREE.Group {
  if (cache.size > 1500) { for (const [k, v] of cache) { cache.delete(k); drop(v); if (cache.size < 1000) break; } }
  cache.set(key, stays(g));
  return g;
}
/** The shapes of the designs are shared by all items that show them, so they stay. */
const drop = (g: THREE.Group) => g.traverse((x) => { if (!x.userData.shared) (x as THREE.Mesh).geometry?.dispose(); });

/** The holes that other items cut into an item's parts, in its own frame (its own holes are left out). */
function cutsOf(f: Furniture, solid: BSolid): [number, number][][] {
  if (!solid.prims.some((p) => p.t === 'prism' && p.holes?.length)) return [];
  const mid = (q: [number, number][]) => [q.reduce((a, v) => a + v[0], 0) / q.length, q.reduce((a, v) => a + v[1], 0) / q.length];
  const seen = itemParts(f).flatMap((p) => (p.t === 'poly' ? p.holes ?? [] : [])).map(mid), out: [number, number][][] = [], a = (-f.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  for (const p of solid.prims) for (const h of p.t === 'prism' ? p.holes ?? [] : []) {
    const q = h.map((v): [number, number] => { const x = v.x - f.p.x, y = v.y - f.p.y; return [Math.round((x * c - y * s) * 100) / 100, Math.round((x * s + y * c) * 100) / 100]; }), m = mid(q);
    if (seen.some((k) => Math.hypot(k[0] - m[0], k[1] - m[1]) < 5)) continue;
    seen.push(m); out.push(q);
  }
  return out;
}

/** Beds are drawn again when their linen has arrived. */
const linenOf = (kind: string) => (kind.startsWith('bed-') ? (linenNow() ? '|L' : '|l') : '');

/** The detailed group of a furniture item, or null when the plain solid must be used (e.g. a worktop with a sink cut). */
export function detailGroup(f: Furniture, solid: BSolid, levelZ: number, o: DetailOpts): THREE.Group | null {
  const item = furn(f.kind);
  if (item.kind === 'unknown') return null;
  const design = designOf(f), have = design && modelNow(design.id, o.fresh ? 'full' : viewLook());
  if (design && have) {
    const key = `D|${JSON.stringify(f)}|${levelZ}|${o.texKey}|${have.look}|${o.simple ? 1 : 0}${linenOf(f.kind)}`, hit = o.fresh ? undefined : cache.get(key);
    if (hit) return hit;
    const m = itemMats(f), shape = designGroup(f, design, have.m, { look: have.look, far: !!o.simple, fine: !!o.fresh }, m.lampOn), seen = item.light?.lights ? itemLights(f).filter((l) => l.bar) : [];
    if (seen.length) { const b = new Builder(matRepeat); strips(b, m, seen); shape.add(b.build(f.id)); }
    const g = place(shape, f, levelZ);
    return o.fresh ? g : kept(key, g);
  }
  if (o.simple && !ALWAYS.has(f.kind)) return null;
  // A worktop cut by another item (a sink set into it): models that can be cut are; for others the plain solid stays.
  const cuts = cutsOf(f, solid);
  if (cuts.length && !CUTTABLE.has(f.kind) && !CUTTABLE_BATH.includes(f.kind)) return null;
  const key = `${JSON.stringify(f)}|${levelZ}|${o.wind}|${o.texKey}${o.simple ? '|far' : ''}${cuts.length ? JSON.stringify(cuts) : ''}${linenOf(f.kind)}`;
  const hit = o.fresh ? undefined : cache.get(key);
  if (hit) return hit;
  const m = itemMats(f);
  const b = new Builder(matRepeat);
  const model = design ? undefined : MODELS[f.kind];
  if (model) { model({ w: f.w, d: f.d, h: f.h, m, b, seed: hash(f.id), opt: optOf(f), wind: o.wind, fine: !!o.fresh, far: !!o.simple, ...(cuts.length ? { cuts } : {}) }); if (item.light?.lights) strips(b, m, itemLights(f)); }
  else if (item.family === 'curtain' || f.kind === 'curtain' || f.kind.startsWith('curtain-')) clothParts(itemParts(f), m, b, o.wind);
  else softParts(itemParts(f), m, b);
  const g = place(b.build(f.id), f, levelZ);
  return o.fresh ? g : kept(key, g);
}

export function clearDetailCache() { for (const g of cache.values()) drop(g); cache.clear(); }
