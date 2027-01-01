// 6.1: measuring in a site: what can be snapped to in its plan, its sections and its elevations, the sizes of its surfaces
// and items, the edges that measured points stay on, and the measurements as they are now.

import { union } from '../geometry/polybool';
import { type Vec2, v2 } from '../geometry/vec';
import { lineIndex, type NamedLine } from '../measure/anchor';
import { type DrawnMeasure, type Looked, type Measure, measureGeo, measurePts, resolveMeasure } from '../measure/model';
import { boxAlong, type Drawing, mainDir, reachIn, ring, sectionLines, type Shape } from '../measure/shapes';
import type { SnapGeo } from '../measure/snap';
import { houseForm } from '../town/form';
import type { House } from '../town/house';
import { measures } from './edit';
import { lib, prm } from './library';
import { elementOutline, elementPath, pointSize } from './outline';
import { add, dist, dot, localToWorld, mul, norm, perpL, pointInPoly, polylineLength, sub } from './poly';
import { baseLevel, type ElementSolids, primTop } from './prims';
import type { SectionResult, SiteModel } from './section';
import type { SiteData, SiteElement } from './types';
import { fmtArea, fmtLenU, fmtLevel, type Units } from './units';

type Item = SiteModel['items'][number];
/** What an element is called in lists of measurements. */
export const elementTitle = (e: SiteElement) => e.name?.trim() || lib(e.kind).label;

// ---------------------------------------------------------------- what an element looks like from above

const houseWalls = new WeakMap<object, Vec2[]>();
/** The outline of the walls of a house where they stand on the ground, around its own middle. */
function wallsOf(h: House): Vec2[] {
  const f = houseForm(h.style, h.size), hit = houseWalls.get(f);
  if (hit) return hit;
  const low = f.blocks.filter((b) => b.z0 < 600).map((b) => [v2(b.x0, b.y0), v2(b.x1, b.y0), v2(b.x1, b.y1), v2(b.x0, b.y1)]);
  const all = union(low).map((r) => r.outer).sort((a, b) => polylineLength(b, true) - polylineLength(a, true)), out = all[0] ?? [];
  houseWalls.set(f, out);
  return out;
}

/** The footprint that is measured: the walls of a house, or the outline of anything else. */
function footprintOf(e: SiteElement, s?: ElementSolids): Vec2[] {
  const g = e.geom;
  if (s?.house && g.type === 'point') { const w = wallsOf(s.house.house); if (w.length > 2) return w.map((q) => localToWorld(g.p, g.rot, q)); }
  return elementOutline(e);
}
const roundItem = (e: SiteElement) => e.geom.type === 'point' && pointSize(e).round;
const isCurved = (e: SiteElement) => (e.geom.type === 'line' || e.geom.type === 'area') && e.geom.curved;

/** The real corners of a line whose curves are made of short pieces. */
function corners(pts: Vec2[], closed: boolean): Vec2[] {
  const n = pts.length;
  return pts.filter((p, i) => {
    if (!closed && (i === 0 || i === n - 1)) return true;
    const a = norm(sub(p, pts[(i + n - 1) % n])), b = norm(sub(pts[(i + 1) % n], p));
    return dot(a, b) < 0.975;
  });
}

/** Corners and edges of everything that a site's plan shows. more: outlines of what stands beside it. */
export function siteSnap(model: SiteModel, d?: Pick<SiteData, 'terrain'>, more: Vec2[][] = []): SnapGeo {
  const out: SnapGeo = { corners: [], edges: [] };
  const line = (pts: Vec2[], closed: boolean) => {
    if (pts.length < 2) return;
    out.corners.push(...corners(pts, closed));
    for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) out.edges.push([pts[i], pts[(i + 1) % pts.length]]);
  };
  for (const { e, s } of model.items) {
    const g = e.geom, net = model.terrain.streets?.streets.get(e.id);
    if (g.type === 'dim') { out.corners.push(g.a, g.b); continue; }
    if (e.kind === 'text') continue;
    if (net) { for (const k of net.kerbs) line(k.pts, k.closed); for (const k of net.outer) line(k.pts, k.closed); if (g.type === 'line') line(elementPath(e), false); continue; }
    if (roundItem(e)) { out.corners.push((g as { p: Vec2 }).p); for (const q of ring(elementOutline(e))) out.edges.push(q); continue; }
    line(footprintOf(e, s), elementOutline(e).length > 2);
  }
  for (const p of more) line(p, true);
  for (const h of d?.terrain.points ?? []) out.corners.push(h.p);
  return out;
}

/** The straight edges of elements by name. Points on curves, and on kerbs that the network bends, stay where they were put. */
export function elementLines(items: { e: SiteElement; s?: ElementSolids }[]): NamedLine[] {
  const out: NamedLine[] = [];
  for (const { e, s } of items) {
    const g = e.geom, id = e.id;
    if (g.type === 'dim' || e.kind === 'text' || isCurved(e)) continue;
    const poly = (pts: Vec2[], k: string) => ring(pts).forEach(([a, b], i) => { if (dist(a, b) > 1) out.push({ id, k: `${k}${i}`, a, b }); });
    if (roundItem(e)) {
      // Its middle: two lines that cross there.
      const c = (g as { p: Vec2 }).p, r = pointSize(e).w / 2;
      out.push({ id, k: 'x', a: v2(c.x - r, c.y), b: v2(c.x + r, c.y) }, { id, k: 'y', a: v2(c.x, c.y - r), b: v2(c.x, c.y + r) });
    } else if (e.kind === 'road' && g.type === 'line') {
      const w = prm(e, 'width') / 2, far = w + prm(e, 'sidewalk');
      for (let i = 0; i + 1 < g.pts.length; i++) {
        const a = g.pts[i], b = g.pts[i + 1], n = perpL(norm(sub(b, a)));
        for (const [k, t] of [['m', 0], ['L', w], ['R', -w], ['l', far], ['r', -far]] as const) out.push({ id, k: `${k}${i}`, a: add(a, mul(n, t)), b: add(b, mul(n, t)) });
      }
    } else if (g.type === 'line' && prm(e, 'width') <= 0) g.pts.slice(1).forEach((b, i) => out.push({ id, k: `p${i}`, a: g.pts[i], b }));
    else poly(footprintOf(e, s), 'e');
  }
  return out;
}

/** Is a point inside something that stands up (to put a new dimension line on the free side)? */
export function siteSolid(model: SiteModel): (p: Vec2) => boolean {
  let list: Vec2[][] | null = null;
  return (p) => (list ??= model.items.filter(({ e, s }) => s.house || ['wall', 'building', 'massing', 'hedge', 'fence'].includes(e.kind)).map(({ e, s }) => footprintOf(e, s))).some((q) => q.length > 2 && pointInPoly(p, q));
}

// ---------------------------------------------------------------- sizes

/** How high an element stands over the ground, mm (0: it lies on it). */
function heightOf({ e, s }: Item, model: SiteModel): number {
  if (!s.house && lib(e.kind).fields.some((f) => f.key === 'h')) return prm(e, 'h');
  const tops = s.prims.filter((p) => p.role !== 'void' && p.role !== 'water').map((p) => primTop(p));
  return tops.length ? Math.max(0, Math.max(...tops) - baseLevel(e, model.terrain)) : 0;
}

function lookPlan(model: SiteModel, x: Measure, U: Units): Looked | null {
  const it = model.items.find((i) => i.e.id === x.ref);
  if (!it) return null;
  const { e, s } = it, g = e.geom, pts = footprintOf(e, s), title = elementTitle(e), len = (mm: number) => fmtLenU(mm, U);
  if (pts.length < 2 || g.type === 'dim') return null;
  const size = measures(e), whole = { label: 'היקף', text: len(polylineLength(pts, true)) }, area = size.area === undefined ? [] : [{ label: 'שטח', text: fmtArea(size.area) }];
  if (x.kind === 'room') {
    if (!area.length || pts.length < 3) return null;
    return { outline: pts, sides: [], title, facts: [...area, ...(g.type === 'line' ? [{ label: 'אורך', text: len(size.length!) }] : []), whole] };
  }
  const h = heightOf(it, model), deep = lib(e.kind).fields.some((f) => f.key === 'depth') ? prm(e, 'depth') : 0;
  const facts = [...(h > 20 ? [{ label: 'גובה', text: len(h) }] : []), ...(deep > 0 ? [{ label: 'עומק', text: len(deep) }] : [])];
  if (roundItem(e)) {
    const c = (g as { p: Vec2 }).p, r = pointSize(e).w / 2;
    return { outline: pts, sides: [{ a: v2(c.x - r, c.y - r), b: v2(c.x + r, c.y - r), label: 'קוטר' }], title, facts };
  }
  if (g.type === 'line') {
    const path = elementPath(e), n = path.length, wide = prm(e, 'width') > 0 && pts.length > 2, along = { label: 'אורך', text: len(size.length!) };
    // A width that is too narrow for a line of its own is said in words.
    const two = n === 2 && wide, drawn = two && prm(e, 'width') >= 400, thin = wide && !drawn ? [{ label: 'רוחב', text: len(prm(e, 'width')) }] : [];
    if (two) return { outline: pts, sides: [{ a: pts[0], b: pts[1], label: 'אורך' }, ...(drawn ? [{ a: pts[1], b: pts[2], label: 'רוחב' }] : [])], title, facts: [...thin, ...facts, ...area] };
    // A longer line: the length of every straight piece, or only the whole of a curved one.
    const sides = isCurved(e) || n > 13 ? [] : path.slice(1).map((b, i) => (wide ? { a: pts[i], b: pts[i + 1] } : { a: path[i], b })).map((q, i) => ({ ...q, label: `קטע ${i + 1}` }));
    return { outline: wide ? pts : [...path, ...[...path].reverse()], sides, title, facts: [along, ...thin, ...facts, ...area] };
  }
  const b = boxAlong(pts, g.type === 'point' ? norm(sub(localToWorld(v2(0, 0), g.rot, v2(1, 0)), v2(0, 0))) : mainDir(pts));
  return { outline: pts, sides: [{ a: b[0], b: b[1], label: g.type === 'point' ? 'רוחב' : 'אורך' }, { a: b[1], b: b[2], label: g.type === 'point' ? 'עומק' : 'רוחב' }], title, facts: g.type === 'area' ? [...area, ...facts, whole] : facts };
}

function lookSection(model: SiteModel, res: SectionResult, x: Measure): Looked | null {
  const r = x.ref ? reachIn(drawingOf(res), x.ref) : null, e = model.items.find((i) => i.e.id === x.ref)?.e;
  if (!r || !e) return null;
  const { s0, s1, z0, z1 } = r, b = [v2(s0, z0), v2(s1, z0), v2(s1, z1), v2(s0, z1)];
  return { outline: b, sides: [{ a: b[0], b: b[1], label: 'רוחב' }, { a: b[1], b: b[2], label: 'גובה' }], title: elementTitle(e), facts: [{ label: 'מפלס עליון', text: fmtLevel(z1) }, { label: 'מפלס תחתון', text: fmtLevel(z0) }] };
}

/** Looks up what measurements of surfaces and items refer to. */
export const siteLook = (model: SiteModel, units: Units, res?: SectionResult | null) => (x: Measure): Looked | null => (x.sectionId ? (res ? lookSection(model, res, x) : null) : lookPlan(model, x, units));

// ---------------------------------------------------------------- sections and elevations

const drawings = new WeakMap<SectionResult, Drawing>();
/** A section of a site as the measuring tools see it: tree crowns with the points of their outline, surfaces as lines. */
export function drawingOf(r: SectionResult): Drawing {
  const hit = drawings.get(r);
  if (hit) return hit;
  const g = r.ground, level = g.every((q) => Math.abs(q.z - g[0].z) < 1);
  const shape = (c: SectionResult['cut'][number]): Shape => {
    if (c.poly) return { id: c.id, role: c.role, poly: c.poly };
    const q = c.ell!, at = (a: number) => ({ s: q.cs + q.rs * Math.cos(a), z: q.cz + q.rz * Math.sin(a) });
    return { id: c.id, role: c.role, poly: Array.from({ length: 24 }, (_, i) => at((i * Math.PI) / 12)), corners: [0, 1, 2, 3].map((i) => at((i * Math.PI) / 2)), lines: [] };
  };
  // The earth is drawn over what lies under it.
  const low = Math.min(r.zMin, ...g.map((q) => q.z)) - 9000;
  const earth: Shape = { id: '~earth', role: 'earth', poly: [...g, { s: g[g.length - 1].s, z: low }, { s: g[0].s, z: low }], corners: [], lines: [] };
  const tops: Shape[] = r.surfaces.map((f) => ({ id: f.id, role: 'surface', poly: f.top, corners: [f.top[0], f.top[f.top.length - 1]], lines: [f.top] }));
  const out: Drawing = { beyond: [...r.beyond.map(shape), earth], cut: [...tops, ...r.cut.map(shape)], ground: level ? g[0].z : g, sMin: g[0].s, sMax: g[g.length - 1].s };
  drawings.set(r, out);
  return out;
}

// ---------------------------------------------------------------- the measurements as they are now

type Measured = Pick<SiteData, 'measures' | 'units'>;
let drawn: { d: SiteData['measures']; u: Units | undefined; m: SiteModel; list: DrawnMeasure[] } | null = null;

/** The measurements of the plan. */
export function siteMeasures(d: Measured, m: SiteModel): DrawnMeasure[] {
  if (!d.measures?.length) return [];
  if (drawn && drawn.d === d.measures && drawn.u === d.units && drawn.m === m) return drawn.list;
  const mine = d.measures.filter((x) => !x.sectionId), ids = new Set(mine.flatMap((x) => (x.on ?? []).flatMap((a) => (a ?? []).map(([id]) => id))));
  const lines = ids.size ? lineIndex(elementLines(m.items.filter((i) => ids.has(i.e.id)))) : () => undefined, units = d.units ?? 'm', look = siteLook(m, units);
  const list = mine.map((x) => { const r = resolveMeasure(x, lines); return { m: r, geo: measureGeo(r, { units, look, level: m.terrain.z }) }; });
  drawn = { d: d.measures, u: d.units, m, list };
  return list;
}

/** The measurements of a section or an elevation. */
export function siteSectionMeasures(d: Measured, m: SiteModel, res: SectionResult, sectionId: string): DrawnMeasure[] {
  const mine = (d.measures ?? []).filter((x) => x.sectionId === sectionId);
  if (!mine.length) return [];
  const lines = mine.some((x) => x.on) ? lineIndex(sectionLines(drawingOf(res))) : () => undefined, units = d.units ?? 'm', look = siteLook(m, units, res);
  return mine.map((x) => { const r = resolveMeasure(x, lines); return { m: r, geo: measureGeo(r, { units, vertical: true, look }) }; });
}

/** Points of the shown measurements, for the box of a drawing. */
export const shownPts = (list: DrawnMeasure[]): Vec2[] => list.flatMap((x) => (x.geo && !x.m.hidden ? measurePts(x.geo) : []));
