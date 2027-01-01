// 6.1: a neighbourhood around a site project: a park, a garden or a compound stands among houses, streets and trees with
// one tick. It is kept as a few numbers (`around`, the same as for a house) and made with the same code
// (building/outside.ts); the elements of the project stay its own. Who wants to change the neighbours by hand turns them
// into ordinary elements.

import { neighbours, type Outside, townOf, WATER_VIEWS } from '../building/outside';
import { type Vec2, v2 } from '../geometry/vec';
import { lib } from './library';
import { elementOutline } from './outline';
import { closestOnSegment, pointInPoly } from './poly';
import type { SiteModel } from './section';
import type { SiteData, SiteElement } from './types';

const isDrawn = (e: SiteElement) => { const L = lib(e.kind); return L.category !== 'annot' && L.layer !== 'zones' && e.kind !== 'lot'; };
const toEdge = (p: Vec2, ring: Vec2[]) => ring.reduce((m, a, i) => Math.min(m, closestOnSegment(p, a, ring[(i + 1) % ring.length]).d), Infinity);
/** What reaches over the edge of the plot by less than this (a crown, a step) does not make it larger, mm. */
const OVER = 1500;

/** The plot that the neighbours stand around: the only plot of the project; or a rectangle around its plots and around what was drawn outside them. */
export function sitePlot(model: SiteModel): Vec2[] {
  const lots = model.items.filter((i) => i.e.kind === 'lot').map((i) => elementOutline(i.e)).filter((l) => l.length >= 3), drawn = model.items.filter((i) => isDrawn(i.e));
  const out = drawn.flatMap(({ e }) => { const o = e.geom.type === 'point' && lib(e.kind).category === 'plants' ? [e.geom.p] : elementOutline(e); return o.some((p) => !lots.some((l) => pointInPoly(p, l)) && Math.min(Infinity, ...lots.map((l) => toEdge(p, l))) > OVER) ? o : []; });
  if (lots.length === 1 && !out.length) return lots[0];
  const d = model.terrain.domain, all = [...lots.flat(), ...out, ...(lots.length ? [] : [v2(d.minX, d.minY), v2(d.maxX, d.maxY)])], M = 1000;
  const x0 = Math.floor(Math.min(...all.map((p) => p.x)) / M) * M, y0 = Math.floor(Math.min(...all.map((p) => p.y)) / M) * M, x1 = Math.ceil(Math.max(...all.map((p) => p.x)) / M) * M, y1 = Math.ceil(Math.max(...all.map((p) => p.y)) / M) * M;
  return [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)];
}

let last: { key: string; o: SiteOutside } | null = null;
/** What lies around a site, as the views of a house know it. ground: how high the neighbours and their street lie, mm. */
export type SiteOutside = Outside & { around: NonNullable<Outside['around']>; ground: number };
/** The neighbourhood around a site, or null: none was asked for. The same neighbourhood is the same object. */
export function siteOutside(d: SiteData, model: SiteModel): SiteOutside | null {
  const a = d.around;
  if (!a?.on) return null;
  const lot = sitePlot(model), place = { lot, house: lot, open: WATER_VIEWS.includes(d.viz?.landscape ?? '') ? [d.viz?.viewDir ?? -90] : [] };
  // The street is as high as the site where they meet; where the site is higher or lower along its edge stands a low wall (three.ts).
  const { o, rot, w } = neighbours(place, a).plot, t = (rot * Math.PI) / 180, zs = [-0.3, 0, 0.3].map((k) => model.terrain.z(v2(o.x + k * w * Math.cos(t), o.y + k * w * Math.sin(t))));
  const ground = Math.round(zs.reduce((s, z) => s + z, 0) / zs.length / 10) * 10, around = townOf(place, a, ground), key = JSON.stringify([around.made.plot.lot, ground]);
  if (last && last.key === key && last.o.around === around) return last.o;
  const ring = around.made.plot.lot, xs = ring.map((p) => p.x), ys = ring.map((p) => p.y), c = v2((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2);
  last = { key, o: { around, garden: [], yard: [], own: null, lot: ring, covered: [], house: { c, r: Math.max(...ring.map((p) => Math.hypot(p.x - c.x, p.y - c.y))) }, site: true, ground } };
  return last.o;
}

/** The project with its neighbours as elements that can be changed like all others; they lie under what was there. */
export function keepNeighbours(d: SiteData, o: SiteOutside, newId: () => string): SiteData {
  return { ...d, elements: [...o.around.made.elements.map((e): SiteElement => ({ ...e, id: newId() })), ...d.elements], around: { ...d.around!, on: false } };
}
