// 6.0: detailed 3D models of furniture for the high-quality views. A model is chosen per kind (hand-made models of
// the most common items) or built from the item's own parts with softened edges (every other item). The model is
// placed exactly like the item (position, rotation, height above the floor), so it matches the plan and sections.

import * as THREE from 'three';
import type { Furniture } from '../../building/types';
import type { BSolid } from '../../building/model';
import { furn, itemParts, optOf } from '../../building/furniture';
import { Builder } from './kit';
import { itemMats, matRepeat } from './mats';
import { clothParts, softParts } from './generic';
import { HOLE_SENSITIVE, LIVING, type Model } from './living';
import { KITCHEN_BATH } from './kitchenbath';
import { OUTDOOR } from './outdoor';
import { SPA } from './spa';
import { GARDEN61 } from './garden61';
import { designOf } from '../../library/designs';
import { modelNow, viewLook } from '../../library/store';
import { designGroup } from './design';

const MODELS: Record<string, Model> = { ...LIVING, ...KITCHEN_BATH, ...OUTDOOR, ...SPA, ...GARDEN61 };

/** Kinds with a hand-made model. */
export const DETAILED_KINDS = new Set(Object.keys(MODELS));

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

const cache = new Map<string, THREE.Group>();

export interface DetailOpts {
  wind: boolean; texKey: string;
  /** New objects that are not kept (final render): the finest pictures. */
  fresh?: boolean;
  /** Only designs, and those with fewer triangles (lowest quality). */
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
  cache.set(key, g);
  return g;
}
/** The shapes of the designs are shared by all items that show them, so they stay. */
const drop = (g: THREE.Group) => g.traverse((x) => { if (!x.userData.shared) (x as THREE.Mesh).geometry?.dispose(); });

/** The detailed group of a furniture item, or null when the plain solid must be used (e.g. a worktop with a sink cut). */
export function detailGroup(f: Furniture, solid: BSolid, levelZ: number, o: DetailOpts): THREE.Group | null {
  const item = furn(f.kind);
  if (item.kind === 'unknown') return null;
  const design = designOf(f), have = design && modelNow(design.id, o.fresh ? 'full' : viewLook());
  if (design && have) {
    const key = `D|${JSON.stringify(f)}|${levelZ}|${o.texKey}|${have.look}|${o.simple ? 1 : 0}`, hit = o.fresh ? undefined : cache.get(key);
    if (hit) return hit;
    const g = place(designGroup(f, design, have.m, { look: have.look, far: !!o.simple }, itemMats(f).lampOn), f, levelZ);
    return o.fresh ? g : kept(key, g);
  }
  if (o.simple) return null;
  // Parts cut by another item (a sink in a worktop) exist only in the solid: keep the solid for those.
  const cut = solid.prims.some((p) => p.t === 'prism' && p.holes?.length) && !itemParts(f).some((p) => p.t === 'poly' && p.holes?.length);
  if (cut || HOLE_SENSITIVE.has(f.kind) && cut) return null;
  const key = `${JSON.stringify(f)}|${levelZ}|${o.wind}|${o.texKey}`;
  const hit = o.fresh ? undefined : cache.get(key);
  if (hit) return hit;
  const m = itemMats(f);
  const b = new Builder(matRepeat);
  const model = design ? undefined : MODELS[f.kind];
  if (model) model({ w: f.w, d: f.d, h: f.h, m, b, seed: hash(f.id), opt: optOf(f), wind: o.wind, fine: !!o.fresh });
  else if (item.family === 'curtain' || f.kind === 'curtain' || f.kind.startsWith('curtain-')) clothParts(itemParts(f), m, b, o.wind);
  else softParts(itemParts(f), m, b);
  const g = place(b.build(f.id), f, levelZ);
  return o.fresh ? g : kept(key, g);
}

export function clearDetailCache() { for (const g of cache.values()) drop(g); cache.clear(); }
