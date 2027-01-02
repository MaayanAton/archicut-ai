// 6.1: measuring in the garden of a house: the measurements that were put there, which are kept among those of the house
// as a drawing of their own, and how far the house stands from every side of its plot.

import type { Vec2 } from '../geometry/vec';
import { lineIndex, type NamedLine } from '../measure/anchor';
import { type DrawnMeasure, type Looked, type Measure, measureGeo, resolveMeasure } from '../measure/model';
import { ring } from '../measure/shapes';
import type { SnapGeo } from '../measure/snap';
import { elementLines, siteLook, siteSnap } from '../site/measures';
import { add, closestOnSegment, dist, dot, mul, norm, perpL, sub } from '../site/poly';
import { buildSiteModel, type SiteModel } from '../site/section';
import type { SiteElement } from '../site/types';
import { buildingLook, planLines, planSnap, shownMeasurePts } from './measures';
import type { BuildingModel } from './model';
import { groundFloor } from './render/outside';
import { type BuildingData, YARD } from './types';
import { yardSite } from './yard';

/** The garden as it is measured: what lies in it, its plot, and the walls of the house on the ground. */
export interface YardPlan { d: BuildingData; m: BuildingModel; site: SiteModel; ground: string | null; walls: Vec2[][] }

const sites: { of: unknown[]; site: SiteModel }[] = [];
/** made: the garden that was made by itself. */
export function yardPlan(d: BuildingData, m: BuildingModel, made: SiteElement[]): YardPlan {
  const of = [d.lot, d.yard, made, d.groundLevel, !!d.around?.garden], ground = groundFloor(d)?.id ?? null;
  let hit = sites.find((s) => s.of.every((x, i) => x === of[i]));
  if (!hit) { sites.unshift((hit = { of, site: buildSiteModel(yardSite(d, made)) })); sites.length = Math.min(sites.length, 3); }
  return { d, m, site: hit.site, ground, walls: (m.levels.find((l) => l.level.id === ground)?.gross ?? []).filter((w) => w.length > 2) };
}

/** What measurements of the garden refer to: its own things, or parts of the house. */
export function yardLook(y: YardPlan): (x: Measure) => Looked | null {
  const own = siteLook(y.site, y.d.units ?? 'm'), house = buildingLook(y.d, y.m);
  return (x) => own(x) ?? (y.ground ? house({ ...x, levelId: y.ground }) : null);
}
/** The edges that measured points stay on: those of the garden, then those of the house. */
export const yardLines = (y: YardPlan, house = true): NamedLine[] => [...elementLines(y.site.items), ...(house && y.ground ? planLines(y.d, y.m, y.ground).filter((l) => l.id !== 'lot') : [])];
/**
 * more: outlines of what stands beside the plot. A bed or a path that ends just before a wall is not caught there: the
 * wall is what is meant.
 */
export function yardSnap(y: YardPlan, more: Vec2[][]): SnapGeo {
  const a = siteSnap(y.site, undefined, more), b = y.ground ? planSnap(y.d, y.m, y.ground) : { corners: [], edges: [] };
  const walls = y.walls.flatMap(ring), at = (p: Vec2) => walls.some(([q, r]) => { const d = closestOnSegment(p, q, r).d; return d > 1 && d < 120; });
  return { corners: [...a.corners.filter((p) => !at(p)), ...b.corners], edges: [...a.edges.filter(([p, q]) => !(at(p) && at(q))), ...b.edges] };
}

let drawn: { d: BuildingData['measures']; u: BuildingData['units']; m: BuildingModel; site: SiteModel; list: DrawnMeasure[] } | null = null;
/** The measurements of the garden as they are now. */
export function yardMeasures(y: YardPlan): DrawnMeasure[] {
  const { d, m, site } = y, mine = d.measures?.filter((x) => !x.sectionId && x.levelId === YARD) ?? [];
  if (!mine.length) return [];
  if (drawn && drawn.d === d.measures && drawn.u === d.units && drawn.m === m && drawn.site === site) return drawn.list;
  const own = new Set(site.items.map((i) => i.e.id)), on = mine.flatMap((x) => (x.on ?? []).flatMap((a) => a ?? []));
  const lines = on.length ? lineIndex(yardLines(y, on.some(([id]) => !own.has(id)))) : () => undefined, look = yardLook(y);
  const list = mine.map((x) => { const r = resolveMeasure(x, lines); return { m: r, geo: measureGeo(r, { units: d.units ?? 'm', look }) }; });
  drawn = { d: d.measures, u: d.units, m, site, list };
  return list;
}

/** The shortest straight line from every side of a plot to the walls of the house, where the house stands across from it. */
export function setbacks(lot: Vec2[], walls: Vec2[][]): { a: Vec2; b: Vec2 }[] {
  const pts = walls.flat(), edges = walls.flatMap(ring);
  return lot.length < 3 ? [] : ring(lot).flatMap(([a, b]) => {
    const L = dist(a, b), u = norm(sub(b, a)), n = perpL(u), at = (p: Vec2) => dot(sub(p, a), u), far = (p: Vec2) => dot(sub(p, a), n);
    const across = pts.filter((p) => at(p) >= 0 && at(p) <= L).sort((p, q) => Math.abs(far(p)) - Math.abs(far(q))), near = across[0];
    if (L < 1500 || !near || Math.abs(far(near)) < 20) return [];
    // A wall that runs along the side is measured from its middle.
    const same = across.filter((p) => Math.abs(far(p) - far(near)) < 2), mid = mul(same.reduce((s, p) => add(s, p), { x: 0, y: 0 }), 1 / same.length);
    const p = edges.some(([q, r]) => closestOnSegment(mid, q, r).d < 2) ? mid : near;
    return [{ a: add(a, mul(u, at(p))), b: p }];
  });
}

/** What of the dimensions of the garden is shown now: the measurements, and the distances from the sides of the plot. */
export const plotDims = (y: YardPlan) => (y.d.measureView?.plot && !y.d.measureView.hide ? setbacks(y.d.lot, y.walls) : []);
/** Points of the shown measurements, for the box of a drawing. */
export const yardPts = (y: YardPlan): Vec2[] => shownMeasurePts(yardMeasures(y));
