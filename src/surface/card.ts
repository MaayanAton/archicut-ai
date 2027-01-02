// 6.1: sample pictures of finishes for the panels: a lit piece of the same surface that the 3D view shows. They are made
// in the background; until one is ready the panel shows the pattern that was drawn by code.

import { resolveFinish, type FinishLike, type Resolved } from '../materials/finish';
import { repeatMM } from '../materials/texture';
import type { Recipe } from './compose';
import type { Card } from './paint';
import { recipeKey, recipeOf, tintOf } from './recipes';

/** One picture to be made, and the key it is kept by. */
export interface Sample { key: string; r: Resolved; recipe: Recipe; card: Card }

/** The width of whole materials that tells what they are, mm: the weave of a cloth, the grain of wood, veins of marble. */
const WHOLE: Partial<Record<string, number>> = { fabric: 70, curtain: 80, metal: 140, furnwood: 380, wood: 380, stone: 900, slab: 900, counter: 700, outdoor: 1100, plant: 700, cladding: 700, paint: 420 };
/** What a sample shows, mm: a few pieces of the material, or enough of its grain. */
export function spanOf(r: Resolved, recipe: Recipe): number {
  const c = recipe.cut;
  if (recipe.a.dye === 'print') { const w = repeatMM(r.spec).w; return Math.max(w, Math.min(700, w * 2)); }
  if (c.k === 'whole') return WHOLE[r.def.cat] ?? 500;
  if (c.k === 'slats') return c.tw * 9;
  const s = c.k === 'hex' ? c.r * 1.7 : Math.sqrt(c.tw * c.th);
  return s * (1.6 + 2 * Math.max(0, Math.min(1, (400 - s) / 350)));
}

/** Materials without a picture of their own (lacquer, polished metal): an even colour, so that they get the same light. */
const even = (r: Resolved): Recipe => ({
  w: 100, h: 100, dx: 1, dy: 1, cut: { k: 'whole' }, a: { dye: 'flat', c1: r.spec.color, c2: r.spec.color, k: [1, 1, 1], relief: 0, rough: r.rough, uneven: 0, zoom: 1 },
  gap: null, edge: { w: 0, drop: 0, ragged: 0, dark: 0 }, tone: 0, warm: 0, flat: true, tint: null, seed: 1,
});

const sample = (r: Resolved, recipe: Recipe, card: Card): Sample => ({ key: `${recipeKey(recipe)}|${recipe.tint ?? ''}|${JSON.stringify(card)}${recipe.a.dye === 'print' ? JSON.stringify(r.spec) : ''}`, r, recipe, card });

/** The sample card of a finish, px × px; null for pictures of the user, glass and water. */
export function sampleOf(f: FinishLike, px = 112): Sample | null {
  const r = resolveFinish(f);
  if (r.img || r.def.cat === 'glass' || r.def.cat === 'water' || r.opacity < 0.75) return null;
  const recipe = recipeOf(r) ?? even(r), mm = spanOf(r, recipe);
  return sample(r, recipe, { w: px, h: px, mw: mm, mh: mm, tint: recipe.tint ? tintOf(recipe.tint) : null, shine: Math.max(0, 1 - r.rough / 0.55), metal: r.metal > 0.5 ? 1 : 0 });
}

/** One whole repeat of a finish in even light, to fill areas with, at about `k` pixels per mm; null as above and for plain colours. */
export function tileOf(f: FinishLike, k: number): Sample | null {
  const r = resolveFinish(f), recipe = r.img || r.def.cat === 'glass' || r.def.cat === 'water' ? null : recipeOf(r);
  if (!recipe) return null;
  const size = (mm: number) => 2 ** Math.max(4, Math.min(10, Math.ceil(Math.log2(mm * k))));
  return sample(r, recipe, { w: size(recipe.w), h: size(recipe.h), mw: recipe.w, mh: recipe.h, tint: recipe.tint ? tintOf(recipe.tint) : null, shine: 0, metal: 0 });
}
