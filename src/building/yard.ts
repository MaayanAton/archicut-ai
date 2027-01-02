// 6.1: the garden of a house, drawn by hand (the tab "פיתוח שטח"). It is worked on as a small site project on the level
// ground of the house, so every tool of the site module works in it; what is kept is the plain list `yard` of the
// building, and its plot. The first change to a garden that was made by itself turns it into the owner's.

import { boxesMeet, difference, type Region, union } from '../geometry/polybool';
import type { Vec2 } from '../geometry/vec';
import { makeElement } from '../site/library';
import { orderOf } from '../site/order';
import { elementOutline } from '../site/outline';
import { polyArea } from '../site/poly';
import type { SiteData, SiteElement } from '../site/types';
import { levelSite } from './outside';
import type { BuildingData } from './types';

/** The plot of the house, as an element of its garden. */
export const PLOT_ID = '~plot';
const NONE: SiteElement[] = [];

/** What stands in the garden now: what was drawn by hand, or else the garden that was made by itself (`made`). */
export const gardenShown = (d: BuildingData, made: SiteElement[]): SiteElement[] => (d.yard?.length ? d.yard : d.around?.garden ? made : NONE);

/** The garden as a site: the plot when one was drawn, and what stands in it, on the ground and in the grid of the house. */
export function yardSite(d: BuildingData, made: SiteElement[]): SiteData {
  const plot = d.lot.length >= 3 ? [makeElement('lot', { type: 'area', pts: d.lot, curved: false }, PLOT_ID)] : NONE;
  return { ...levelSite([...plot, ...gardenShown(d, made)], d.groundLevel, d.north), grid: d.grid };
}

/** The building after a change to its garden. */
export function editYard(d: BuildingData, made: SiteElement[], fn: (s: SiteData) => SiteData): BuildingData {
  const was = yardSite(d, made), now = fn(was);
  let next = now.grid === was.grid ? d : { ...d, grid: { ...d.grid, ...now.grid } };
  if (now.elements === was.elements) return next;
  // A plot line is the plot of the house: the last one drawn counts, and its removal leaves the house without one.
  const plots = now.elements.filter((e) => e.kind === 'lot'), plot = plots.find((e) => e.id !== PLOT_ID) ?? plots[0], before = was.elements.find((e) => e.id === PLOT_ID);
  if (plot !== before) next = { ...next, lot: plot?.geom.type === 'area' ? plot.geom.pts : [] };
  const yard = now.elements.filter((e) => e.kind !== 'lot'), shown = gardenShown(d, made);
  return yard.length === shown.length && yard.every((e, i) => e === shown[i]) ? next : ownYard(next, yard);
}

/** The building with these elements as its own garden (none: an empty plot). */
function ownYard(d: BuildingData, yard: SiteElement[]): BuildingData {
  const { yard: _was, ...rest } = d;
  void _was;
  return { ...rest, ...(yard.length ? { yard } : {}), ...(d.around?.garden ? { around: { ...d.around, garden: false } } : {}) };
}

const areaOf = (list: Region[]) => list.reduce((a, r) => a + polyArea(r.outer) - r.holes.reduce((b, h) => b + polyArea(h), 0), 0);
/**
 * How much of each area and path of a garden is seen from above, mm²: a lawn does not count where the house stands on
 * it, or a path or a bed lies over it. covered: the ground under the house.
 */
export function seenAreas(d: SiteData, covered: Vec2[][]): Map<string, number> {
  const list = d.elements.filter((e) => e.kind !== 'lot' && (e.geom.type === 'area' || (e.geom.type === 'line' && e.kind === 'path'))).map((e) => ({ id: e.id, order: orderOf(e), poly: elementOutline(e) })).filter((x) => x.poly.length > 2);
  list.sort((a, b) => a.order - b.order);
  return new Map(list.map((x, i) => [x.id, areaOf(difference(x.poly, [...list.slice(i + 1).map((y) => y.poly), ...covered].filter((q) => q.length > 2 && boxesMeet(x.poly, q))))]));
}
/** The ground that the walls of the house stand on, mm². */
export const footprint = (walls: Vec2[][]): number => areaOf(union(walls.filter((w) => w.length > 2)));
