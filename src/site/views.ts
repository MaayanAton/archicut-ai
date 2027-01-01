// 6.1: what of a site is worth a look, and from where it is seen best: for the walk, the tour and the camera around a
// house and through a park. No drawing here.
// Millimetres; z is the height of what is looked at.

import type { Vec2 } from '../geometry/vec';
import type { Place, WalkWorld } from '../building/walk';
import { lib } from './library';
import { centroid } from './poly';
import type { SiteModel } from './section';

/** Something that is worth a look: where, how much, and at what height. */
export interface Sight { p: Vec2; worth: number; z: number }
export interface View { place: Place; look: [number, number, number] }

/** Height of the eyes while a place is looked for, mm. */
export const EYE = 1600;
export const eyesAt = (p: Place): Place => ({ ...p, z: p.z + EYE });

/** What stands in a site: furniture, water, play equipment, structures, trees. (z: over the ground there.) */
export function thingsOf(model: SiteModel): Sight[] {
  return model.items.flatMap(({ e, s }): Sight[] => {
    const L = lib(e.kind), g = e.geom, tree = e.kind.startsWith('tree-') || e.kind === 'palm';
    if (s.car || /^(bollard|lamp|bin|gate|fence|wall|railing|curb|string)/.test(e.kind) || !(['furniture', 'leisure', 'play', 'water', 'built'].includes(L.category) || tree || /^(veg-bed|rock)/.test(e.kind))) return [];
    if (g.type === 'point') return [{ p: g.p, worth: tree ? 0.35 : Math.min(3, 0.8 + ((e.params.w ?? 1000) * (e.params.d ?? 1000)) / 4e6), z: 600 }];
    return g.type === 'area' ? [{ p: centroid(g.pts), worth: 1.5, z: 100 }] : [];
  });
}

/** The crown of a tree as an upright drum; below it one sees past. */
export interface Crown { c: Vec2; r: number; lo: number; hi: number }
export function crownsOf(model: SiteModel, c: Vec2 | null = null, far = 60000): Crown[] {
  return model.items.flatMap(({ e }) => {
    if (e.geom.type !== 'point' || lib(e.kind).category !== 'plants' || (c && Math.hypot(e.geom.p.x - c.x, e.geom.p.y - c.y) > far)) return [];
    const q = { ...lib(e.kind).params, ...e.params }, g = model.terrain.z(e.geom.p);
    return q.trunkH > 800 ? [{ c: e.geom.p, r: q.dia * 0.42, lo: g + q.trunkH * 0.9, hi: g + q.h }] : [];
  });
}
/** How much of a line of sight lies in crowns, mm. */
export function throughCrowns(a: Place, b: Place, list: Crown[]): number {
  const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
  let sum = 0;
  for (const { c, r, lo, hi } of list) {
    const s = ((c.x - a.x) * dx + (c.y - a.y) * dy) / l, q = Math.abs((c.x - a.x) * dy - (c.y - a.y) * dx) / l, z = a.z + ((b.z - a.z) * s) / l;
    if (q < r && s > -r && s < l + r && z > lo && z < hi) sum += Math.min(l, s + Math.sqrt(r * r - q * q)) - Math.max(0, s - Math.sqrt(r * r - q * q));
  }
  return sum;
}

/**
 * Of some places the ones from which most of the things lie in sight at once, if possible with what belongs behind them
 * (home: its direction from a place). Every further view shows other things.
 */
export function viewsOver(w: WalkWorld, places: Place[], things: Sight[], o: { home?: (p: Place) => number | null; most?: number; apart?: number; aim?: number } = {}): View[] {
  const { home, most = 2, apart = 6000, aim } = o;
  const seenFrom = places.flatMap((place) => {
    const seen = things.flatMap((q, i) => {
      const l = Math.hypot(q.p.x - place.x, q.p.y - place.y);
      if (l < 1800 || l > 20000) return [];
      // (What one looks at does not hide itself.)
      const k = Math.max(0, 1 - 900 / l), cover = w.hidden(eyesAt(place), { x: place.x + (q.p.x - place.x) * k, y: place.y + (q.p.y - place.y) * k, z: place.z + EYE + (q.z - place.z - EYE) * k });
      return cover > 5 ? [] : [{ i, a: Math.atan2(q.p.y - place.y, q.p.x - place.x), worth: (q.worth * Math.min(1, l / 3500) * Math.min(1, 9000 / l)) / (1 + cover) }];
    });
    return seen.length ? [{ place, seen }] : [];
  });
  const views: View[] = [], used = new Set<number>();
  for (let n = 0; n < most; n++) {
    let best: { place: Place; a: number; got: number[] } | null = null, high = 0;
    for (const { place, seen } of seenFrom) {
      if (views.some((v) => Math.hypot(v.place.x - place.x, v.place.y - place.y) < apart)) continue;
      const back = home?.(place) ?? null;
      for (let k = 0; k < 16; k++) {
        const a = (k * Math.PI) / 8, off = (b: number) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
        let mark = back === null ? 0 : Math.max(0, 1 - off(back)) * 1.1;
        const got: number[] = [];
        for (const s of seen) if (off(s.a) < 0.62) { mark += s.worth * (1 - 0.35 * (off(s.a) / 0.62)) * (used.has(s.i) ? 0.1 : 1); if (!used.has(s.i)) got.push(s.i); }
        if (got.length && mark > high) { high = mark; best = { place, a, got }; }
      }
    }
    if (!best || (n && best.got.length < 2)) break;
    for (const i of best.got) used.add(i);
    views.push({ place: best.place, look: [best.place.x + Math.cos(best.a) * 7000, best.place.y + Math.sin(best.a) * 7000, (aim ?? best.place.z) + 900] });
  }
  return views;
}
