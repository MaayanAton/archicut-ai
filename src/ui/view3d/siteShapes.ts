// 6.1: a site in small, for the map of a walk: streets, lawns, paving, water, buildings, trees and everything else, one
// path for each of them, however many there are.

import { type Vec2, v2 } from '../../geometry/vec';
import { lib } from '../../site/library';
import { elementOutline } from '../../site/outline';
import { convexHull } from '../../site/poly';
import type { SiteModel } from '../../site/section';

export type MapClass = 'green' | 'pave' | 'road' | 'water' | 'thing' | 'line' | 'block' | 'tree';
/** In the order in which they are drawn. */
const ORDER: MapClass[] = ['green', 'pave', 'road', 'water', 'thing', 'line', 'block', 'tree'];
/** x0, y0, x1, y1 of the plan. */
export type MapBox = [number, number, number, number];

const path = (p: Vec2[]) => `M${p.map((q) => `${Math.round(q.x)} ${Math.round(-q.y)}`).join('L')}Z`;
const disc = (c: Vec2, r: number) => path(Array.from({ length: 10 }, (_, i) => v2(c.x + r * Math.cos(i * 0.6283), c.y + r * Math.sin(i * 0.6283))));
export const boxOf = (lists: Vec2[][]): MapBox => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const l of lists) for (const p of l) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); } return [x0, y0, x1, y1]; };

const kept = new WeakMap<SiteModel, { cls: MapClass; d: string }[]>();
export function siteShapes(m: SiteModel): { cls: MapClass; d: string }[] {
  const hit = kept.get(m);
  if (hit) return hit;
  const all: Record<MapClass, string[]> = { green: [], pave: [], road: [], water: [], thing: [], line: [], block: [], tree: [] }, put = (c: MapClass, p: Vec2[]) => { if (p.length > 2) all[c].push(path(p)); };
  for (const d of m.terrain.dug) put('road', d.poly);
  for (const { e, s } of m.items) {
    const L = lib(e.kind);
    if (L.category === 'site' || L.category === 'annot' || L.layer === 'zones' || e.kind === 'road' || e.kind === 'roundabout' || e.kind === 'crosswalk') continue;
    if (s.house) { put('block', convexHull(elementOutline(e))); continue; }
    if (/^(pond|pool|pool-kids|water-channel)$/.test(e.kind) || (L.layer === 'water' && e.geom.type !== 'area')) { put('water', elementOutline(e)); continue; }
    if (e.geom.type === 'point' && L.category === 'plants') { const r = (e.params.dia ?? L.params.dia ?? 0) / 2; if (r > 300) all.tree.push(disc(e.geom.p, r * 0.9)); continue; }
    if (s.surfaces.length && !s.prims.length) { for (const x of s.surfaces) put(/^(lawn|ground-(synthetic|cover|flowerbed)|planting|bed)$/.test(e.kind) ? 'green' : 'pave', x.poly); continue; }
    if (L.category === 'built') { put(e.geom.type === 'line' ? 'line' : e.geom.type === 'area' ? (e.kind === 'deck' ? 'pave' : 'block') : 'thing', elementOutline(e)); continue; }
    if (e.kind === 'hedge') { put('tree', elementOutline(e)); continue; }
    if (e.geom.type !== 'dim') put('thing', elementOutline(e));
  }
  const out = ORDER.flatMap((cls) => (all[cls].length ? [{ cls, d: all[cls].join('') }] : []));
  kept.set(m, out);
  return out;
}
