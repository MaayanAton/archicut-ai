// 6.1: the walk through a house together with what lies around it: its garden, the street and the neighbourhood.

import { type Vec2, v2 } from '../geometry/vec';
import { joinParts, siteParts } from '../site/walk';
import type { SiteModel } from '../site/section';
import type { BuildingModel } from './model';
import type { Outside } from './outside';
import type { BuildingData } from './types';
import { type Box, buildingParts, walkWorld, type WalkParts, WalkWorld } from './walk';

/** The neighbourhood stays the same while the house changes. */
const sites = new WeakMap<SiteModel, WalkParts>();
function partsOf(m: SiteModel): WalkParts { let p = sites.get(m); if (!p) sites.set(m, p = siteParts(m)); return p; }

const grow = (b: Box, by: number): Box => [b[0] - by, b[1] - by, b[2] + by, b[3] + by];
const join = (a: Box, b: Box): Box => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
function boxOf(lists: Iterable<Vec2[]>): Box | null {
  const b: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const l of lists) for (const p of l) { b[0] = Math.min(b[0], p.x); b[1] = Math.min(b[1], p.y); b[2] = Math.max(b[2], p.x); b[3] = Math.max(b[3], p.y); }
  return b[0] <= b[2] ? b : null;
}
const sizeOf = (b: Box) => (b[2] - b[0]) * (b[3] - b[1]);
/** So much ground has a fine net of ways (100 mm), mm². */
const FINE = 3.2e9;

const kept = new WeakMap<BuildingModel, { out: Outside; w: WalkWorld }>();
/** The world of a house with its surroundings (null: the house and bare ground). */
export function houseWorld(d: BuildingData, m: BuildingModel, out: Outside | null): WalkWorld {
  if (!out || (!out.own && !out.around)) return walkWorld(d, m);
  const hit = kept.get(m);
  if (hit?.out === out) return hit.w;
  const own = buildingParts(d, m), near = [out.own, out.around?.model].flatMap((x) => (x ? [partsOf(x)] : [])), house = boxOf([...own.dug, ...own.floors.map((f) => f.poly)]) ?? [0, 0, 0, 0], lot = boxOf([out.lot]) ?? house;
  // As far as the neighbourhood reaches; a little beyond the plot where there is none.
  const wide = out.around ? boxOf(near.flatMap((p) => [...p.dug, ...p.areas.map((a) => a.poly)])) : null;
  const all = join(join(grow(house, 16000), grow(lot, 6000)), wide ? grow(wide, 2500) : house), plot = join(grow(lot, 9000), grow(house, 9000));
  const w = new WalkWorld(joinParts(own, ...near), { all, fine: sizeOf(plot) <= FINE ? plot : grow(house, 12000) });
  kept.set(m, { out, w });
  return w;
}

/** Is this place on the plot of the house? */
export const onPlot = (out: Outside, p: Vec2) => { let on = false; const l = out.lot; for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const a = l[i], b = l[j]; if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) on = !on; } return on; };
export const middleOf = (pts: Vec2[]) => v2(pts.reduce((s, p) => s + p.x, 0) / (pts.length || 1), pts.reduce((s, p) => s + p.y, 0) / (pts.length || 1));
