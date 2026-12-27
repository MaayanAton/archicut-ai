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

const MODELS: Record<string, Model> = { ...LIVING, ...KITCHEN_BATH, ...OUTDOOR, ...SPA };

/** Kinds with a hand-made model. */
export const DETAILED_KINDS = new Set(Object.keys(MODELS));

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

const cache = new Map<string, THREE.Group>();

/** The detailed group of a furniture item, or null when the plain solid must be used (e.g. a worktop with a sink cut). */
export function detailGroup(f: Furniture, solid: BSolid, levelZ: number, o: { wind: boolean; texKey: string; fresh?: boolean }): THREE.Group | null {
  const item = furn(f.kind);
  if (item.kind === 'unknown') return null;
  // Parts cut by another item (a sink in a worktop) exist only in the solid: keep the solid for those.
  const cut = solid.prims.some((p) => p.t === 'prism' && p.holes?.length) && !itemParts(f).some((p) => p.t === 'poly' && p.holes?.length);
  if (cut || HOLE_SENSITIVE.has(f.kind) && cut) return null;
  const key = `${JSON.stringify(f)}|${levelZ}|${o.wind}|${o.texKey}`;
  const hit = o.fresh ? undefined : cache.get(key);
  if (hit) return hit;
  const m = itemMats(f);
  const b = new Builder(matRepeat);
  const model = MODELS[f.kind];
  if (model) model({ w: f.w, d: f.d, h: f.h, m, b, seed: hash(f.id), opt: optOf(f), wind: o.wind });
  else if (item.family === 'curtain' || f.kind === 'curtain' || f.kind.startsWith('curtain-')) clothParts(itemParts(f), m, b, o.wind);
  else softParts(itemParts(f), m, b);
  const g = b.build(f.id);
  g.rotation.z = (f.rot * Math.PI) / 180;
  g.position.set(f.p.x, f.p.y, levelZ + f.elev);
  g.updateMatrixWorld(true);
  g.userData = { id: f.id, type: 'furniture', levelId: f.levelId, detail: true };
  if (o.fresh) return g;
  if (cache.size > 1500) { for (const [k, v] of cache) { cache.delete(k); v.traverse((x) => (x as THREE.Mesh).geometry?.dispose()); if (cache.size < 1000) break; } }
  cache.set(key, g);
  return g;
}

export function clearDetailCache() { for (const g of cache.values()) g.traverse((x) => (x as THREE.Mesh).geometry?.dispose()); cache.clear(); }
