// 6.1: measuring a building: what can be snapped to in a plan or a section, the sizes of a room or an item, and the
// automatic dimensions (chains along the outside walls, the inside of every room).

import { type Vec2, v2 } from '../geometry/vec';
import { lineIndex, type NamedLine } from '../measure/anchor';
import { type Looked, type Measure, type MeasureGeo, measureGeo, measurePts, resolveMeasure } from '../measure/model';
import type { SnapGeo } from '../measure/snap';
import { add, dist, dot, mul, norm, perpL, pointInPoly, polyArea, polylineLength, signedArea, sub } from '../site/poly';
import { dimText, fmtArea, fmtLenU, fmtLevel } from '../site/units';
import { EL_LABELS, findEl } from './edit';
import { furn } from './furniture';
import { columnOutline, furnitureOutline, inState, levelOf, shownEl, type BuildingModel, type LevelModel } from './model';
import { openingDef } from './openings';
import { roofFrame, roofGeom } from './roofs';
import type { BSectionResult, SShape } from './section';
import { goingOf, radiusOf, stairGeom } from './stairs';
import type { Beam, BuildingData, Column, FloorZone, Furniture, Opening, Roof, Slab, Stair } from './types';

const ring = (pts: Vec2[]): [Vec2, Vec2][] => pts.map((p, i) => [p, pts[(i + 1) % pts.length]]);

/** The rectangle around points along a direction: its corners (counter-clockwise) and its two sizes. */
function boxAlong(pts: Vec2[], u: Vec2): Vec2[] {
  const n = perpL(u), us = pts.map((p) => dot(p, u)), ns = pts.map((p) => dot(p, n));
  const u0 = Math.min(...us), u1 = Math.max(...us), n0 = Math.min(...ns), n1 = Math.max(...ns);
  const P = (a: number, b: number) => v2(u.x * a + n.x * b, u.y * a + n.y * b);
  return [P(u0, n0), P(u1, n0), P(u1, n1), P(u0, n1)];
}

/** Direction of the longest edge of an outline. */
function mainDir(pts: Vec2[]): Vec2 {
  let best = v2(1, 0), L = 0;
  for (const [a, b] of ring(pts)) { const l = dist(a, b); if (l > L + 1) { L = l; best = norm(sub(b, a)); } }
  return best;
}

/** What an element is called in lists of measurements. */
const elName = (f: NonNullable<ReturnType<typeof findEl>>) => (f.type === 'opening' ? openingDef((f.el as Opening).kind).label : f.type === 'furniture' ? (f.el as Furniture).name || furn((f.el as Furniture).kind).label : EL_LABELS[f.type]);

/** Sizes of a measured room or item in a plan. */
function lookPlan(d: BuildingData, m: BuildingModel, x: Measure): Looked | null {
  const lm = m.levels.find((l) => l.level.id === x.levelId), U = d.units ?? 'm';
  if (!lm || !x.ref) return null;
  const len = (mm: number) => fmtLenU(mm, U), sides2 = (q: Vec2[], a: string, b: string) => [{ a: q[0], b: q[1], label: a }, { a: q[1], b: q[2], label: b }];
  const room = lm.rooms.find((r) => r.room.id === x.ref);
  if (room) {
    if (!room.net) return null;
    const b = boxAlong(room.net, mainDir(room.net));
    return { outline: room.net, sides: sides2(b, 'אורך', 'רוחב'), title: room.room.name, facts: [
      { label: 'שטח', text: fmtArea(room.area) }, { label: 'היקף', text: len(room.perimeter) },
      { label: 'מידות', text: `${dimText(dist(b[0], b[1]), U)} × ${dimText(dist(b[1], b[2]), U)}` }, { label: 'גובה תקרה', text: len(lm.level.ceilingHeight) },
    ] };
  }
  const f = findEl(d, x.ref);
  if (!f) return null;
  switch (f.type) {
    case 'wall': {
      const wm = lm.walls.find((w) => w.w.id === x.ref);
      if (!wm) return null;
      const b = boxAlong(wm.outline, norm(sub(wm.w.b, wm.w.a)));
      return { outline: b, sides: [{ a: b[0], b: b[1], label: 'אורך' }, { a: b[1], b: b[2], label: 'עובי' }], title: EL_LABELS.wall, facts: [{ label: 'גובה', text: len(wm.height) }] };
    }
    case 'opening': {
      const o = f.el as Opening;
      for (const wm of lm.walls) for (const om of wm.openings) if (om.o.id === o.id) {
        const t = wm.w.thickness / 2, P = (s: number, k: number) => add(add(wm.w.a, mul(om.u, s)), mul(om.n, k));
        const b = [P(om.s0, -t), P(om.s1, -t), P(om.s1, t), P(om.s0, t)];
        return { outline: b, sides: [{ a: b[0], b: b[1], label: 'רוחב' }], title: elName(f), facts: [{ label: 'גובה', text: len(o.height) }, ...(o.sill > 0 ? [{ label: 'גובה סף', text: len(o.sill) }] : [])] };
      }
      return null;
    }
    case 'furniture': {
      const e = f.el as Furniture, b = furnitureOutline(e);
      return { outline: b, sides: sides2(b, 'רוחב', 'עומק'), title: elName(f), facts: [{ label: 'גובה', text: len(e.h) }, ...(e.elev > 0 ? [{ label: 'מהרצפה', text: len(e.elev) }] : [])] };
    }
    case 'stair': {
      const s = f.el as Stair, g = stairGeom(s);
      if (!g.outline.length) return null;
      const r = (s.rot * Math.PI) / 180;
      const facts = [{ label: 'גובה', text: len(s.rise) }, { label: 'מדרגות', text: String(s.risers) }, { label: 'גובה מדרגה', text: len(g.riser) }];
      if (s.form) facts.push({ label: 'רוחב מהלך', text: len(s.width) }, { label: 'שלח בקו ההליכה', text: len(goingOf(s)) });
      if (s.form === 'spiral' && g.centre) {
        // 6.1: a round stair is measured by its diameter.
        const c = g.centre, R = radiusOf(s) + s.width, u = v2(Math.cos(r) * R, Math.sin(r) * R), n = perpL(u);
        return { outline: Array.from({ length: 48 }, (_, i) => v2(c.x + R * Math.cos((i * Math.PI) / 24), c.y + R * Math.sin((i * Math.PI) / 24))), sides: [{ a: sub(sub(c, u), n), b: sub(add(c, u), n), label: 'קוטר' }], title: EL_LABELS.stair, facts };
      }
      const b = boxAlong(g.treads.flatMap((t) => t.poly), v2(Math.cos(r), Math.sin(r)));
      return { outline: b, sides: sides2(b, 'אורך', 'רוחב'), title: EL_LABELS.stair, facts };
    }
    case 'column': {
      const c = f.el as Column, b = c.round ? boxAlong([v2(c.p.x - c.w / 2, c.p.y - c.w / 2), v2(c.p.x + c.w / 2, c.p.y + c.w / 2)], v2(1, 0)) : columnOutline(c);
      return { outline: b, sides: sides2(b, c.round ? 'קוטר' : 'רוחב', 'עומק').slice(0, c.round ? 1 : 2), title: EL_LABELS.column, facts: [{ label: 'גובה', text: len(c.height ?? lm.level.ceilingHeight) }] };
    }
    case 'beam': {
      const e = f.el as Beam, u = norm(sub(e.b, e.a)), n = mul(perpL(u), e.w / 2), b = [sub(e.a, n), sub(e.b, n), add(e.b, n), add(e.a, n)];
      return { outline: b, sides: sides2(b, 'אורך', 'רוחב'), title: EL_LABELS.beam, facts: [{ label: 'גובה', text: len(e.h) }] };
    }
    case 'slab': case 'floorZone': {
      const e = f.el as Slab | FloorZone;
      if (e.pts.length < 3) return null;
      const b = boxAlong(e.pts, mainDir(e.pts));
      return { outline: e.pts, sides: sides2(b, 'אורך', 'רוחב'), title: EL_LABELS[f.type], facts: [{ label: 'שטח', text: fmtArea(polyArea(e.pts)) }, { label: 'היקף', text: len(polylineLength(e.pts, true)) }] };
    }
    case 'roof': {
      const r = f.el as Roof;
      if (r.pts.length < 3) return null;
      const fr = roofFrame(r.pts), z = levelOf(d, r.levelId).elevation, g = roofGeom(r, z);
      const b = boxAlong(g.outline.length ? g.outline : r.pts, fr.u);
      return { outline: b, sides: sides2(b, 'אורך', 'רוחב'), title: EL_LABELS.roof, facts: [{ label: 'גובה מהרצפה', text: len(g.top - z) }, { label: 'גובה הגג', text: len(g.top - z - r.base) }] };
    }
    default: return null;
  }
}

/** Sizes of an item as a section or an elevation shows it. */
function lookSection(d: BuildingData, res: BSectionResult, x: Measure): Looked | null {
  if (!x.ref) return null;
  const f = findEl(d, x.ref);
  let s0 = Infinity, s1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  // Cut parts give the exact size at the plane; without them, what is seen beyond it.
  const mine = (l: SShape[]) => l.filter((c) => c.id === x.ref);
  const cut = mine(res.cut), all = cut.length ? [...cut, ...mine(res.beyond)] : mine(res.beyond);
  for (const c of all) for (const q of c.poly) { s0 = Math.min(s0, q.s); s1 = Math.max(s1, q.s); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); }
  if (!(s1 > s0) || !(z1 > z0)) return null;
  const b = [v2(s0, z0), v2(s1, z0), v2(s1, z1), v2(s0, z1)];
  return { outline: b, sides: [{ a: b[0], b: b[1], label: 'רוחב' }, { a: b[1], b: b[2], label: 'גובה' }], title: f ? elName(f) : 'רצפה / תקרה', facts: [{ label: 'מפלס עליון', text: fmtLevel(z1) }, { label: 'מפלס תחתון', text: fmtLevel(z0) }] };
}

/** Looks up what measurements of rooms and items refer to. */
export const buildingLook = (d: BuildingData, m: BuildingModel, res?: BSectionResult | null) => (x: Measure): Looked | null => (x.sectionId ? (res ? lookSection(d, res, x) : null) : lookPlan(d, m, x));

/** Corners and edges of everything drawn on a level's plan. */
export function planSnap(d: BuildingData, m: BuildingModel, levelId: string): SnapGeo {
  const lm = m.levels.find((l) => l.level.id === levelId);
  const corners: Vec2[] = [], edges: [Vec2, Vec2][] = [];
  const poly = (pts: Vec2[]) => { corners.push(...pts); edges.push(...ring(pts)); };
  if (!lm) return { corners, edges };
  const vis = <T extends { levelId: string; hidden?: boolean; layer?: string }>(x: T) => x.levelId === levelId && shownEl(d, x) && (!('phase' in x) || inState((x as unknown as { phase: Opening['phase'] }).phase, m.state, d.renovation));
  for (const wm of lm.walls) {
    poly(wm.outline);
    const t = wm.w.thickness / 2;
    for (const om of wm.openings) for (const s of [om.s0, om.s1]) {
      const a = add(add(wm.w.a, mul(om.u, s)), mul(om.n, -t)), b = add(add(wm.w.a, mul(om.u, s)), mul(om.n, t));
      corners.push(a, b); edges.push([a, b]);
    }
  }
  for (const g of lm.gross) poly(g);
  for (const r of lm.rooms) if (r.net) poly(r.net);
  for (const s of d.slabs.filter(vis)) if (s.pts.length >= 3) poly(s.pts);
  for (const z of (d.floorZones ?? []).filter(vis)) if (z.pts.length >= 3) poly(z.pts);
  for (const s of d.stairs.filter(vis)) { const g = stairGeom(s); for (const t of g.treads) poly(t.poly); }
  for (const f of d.furniture.filter(vis)) poly(furnitureOutline(f));
  for (const c of d.columns.filter(vis)) poly(columnOutline(c));
  for (const b of d.beams.filter(vis)) { const n = mul(perpL(norm(sub(b.b, b.a))), b.w / 2); poly([sub(b.a, n), sub(b.b, n), add(b.b, n), add(b.a, n)]); }
  for (const r of lm.roofs) if (r.g.outline.length && r.g.outline.length <= 12) poly(r.g.outline);
  if (d.lot.length >= 3) poly(d.lot);
  return { corners, edges };
}

/** Is a point of a plan inside a wall? */
export const inWall = (m: BuildingModel, levelId: string) => { const lm = m.levels.find((l) => l.level.id === levelId); return (p: Vec2) => !!lm?.walls.some((w) => pointInPoly(p, w.outline)); };

/** Corners and edges of a section or an elevation, without those that nearer parts hide. */
export function sectionSnap(res: BSectionResult): SnapGeo {
  const shapes = [...res.beyond, ...res.cut], corners: Vec2[] = [], edges: [Vec2, Vec2][] = [], ci: number[] = [], ei: number[] = [];
  const boxes = shapes.map((c) => ({ s0: Math.min(...c.poly.map((q) => q.s)), s1: Math.max(...c.poly.map((q) => q.s)), z0: Math.min(...c.poly.map((q) => q.z)), z1: Math.max(...c.poly.map((q) => q.z)) }));
  shapes.forEach((c, i) => {
    if (c.smooth) return;
    const pts = c.poly.map((q) => v2(q.s, q.z));
    if (c.line) { edges.push([pts[0], pts[1]]); ei.push(i); corners.push(pts[0], pts[1]); ci.push(i, i); return; }
    for (const p of c.corners ? c.corners.map((q) => v2(q.s, q.z)) : pts) { corners.push(p); ci.push(i); }
    const es = c.lines ? c.lines.flatMap((l) => l.slice(1).map((q, j): [Vec2, Vec2] => [v2(l[j].s, l[j].z), v2(q.s, q.z)])) : ring(pts);
    for (const e of es) { edges.push(e); ei.push(i); }
  });
  // The ground line.
  edges.push([v2(res.sMin - 3000, res.ground), v2(res.sMax + 3000, res.ground)]); ei.push(shapes.length);
  const polys = shapes.map((c) => c.poly.map((q) => v2(q.s, q.z)));
  const covers = (c: SShape) => !c.line && c.role !== 'glass' && c.role !== 'railing' && c.role !== 'screen';
  /** Covered all around by shapes that are drawn later (a seam between two of them hides too). */
  const hidden = (p: Vec2, i: number) => [v2(3, 3), v2(-3, 3), v2(3, -3), v2(-3, -3)].every((o) => {
    const q = add(p, o);
    for (let j = i + 1; j < shapes.length; j++) { const b = boxes[j]; if (q.x > b.s0 && q.x < b.s1 && q.y > b.z0 && q.y < b.z1 && covers(shapes[j]) && pointInPoly(q, polys[j])) return true; }
    return false;
  });
  return { corners, edges, hiddenCorner: (i) => hidden(corners[i], ci[i]), hiddenEdge: (i, p) => ei[i] < shapes.length && hidden(p, ei[i]) };
}

// ---------------------------------------------------------------- edges that measured points stay on

/** The straight edges of a level's elements by name, the more important ones first (walls, openings, structure, items). */
export function planLines(d: BuildingData, m: BuildingModel, levelId: string): NamedLine[] {
  const lm = m.levels.find((l) => l.level.id === levelId), out: NamedLine[] = [];
  if (!lm) return out;
  const vis = <T extends { levelId: string }>(x: T) => x.levelId === levelId;
  const poly = (id: string, pts: Vec2[], k = '') => ring(pts).forEach(([a, b], i) => { if (dist(a, b) > 1) out.push({ id, k: `${k}${i}`, a, b }); });
  for (const wm of lm.walls) {
    const w = wm.w, u = norm(sub(w.b, w.a)), n = perpL(u), t = w.thickness / 2, P = (s: number, k: number) => add(add(w.a, mul(u, s)), mul(n, k));
    for (const [k, side] of [['L', t], ['R', -t]] as const) {
      const on = wm.outline.map((p) => sub(p, w.a)).filter((q) => Math.abs(dot(q, n) - side) < 1).map((q) => dot(q, u));
      if (on.length > 1) out.push({ id: w.id, k, a: P(Math.min(...on), side), b: P(Math.max(...on), side) });
    }
    out.push({ id: w.id, k: 'a', a: P(0, -t), b: P(0, t) }, { id: w.id, k: 'b', a: P(wm.length, -t), b: P(wm.length, t) });
    for (const om of wm.openings) for (const [k, s] of [['s0', om.s0], ['s1', om.s1]] as const) out.push({ id: om.o.id, k, a: P(s, -t), b: P(s, t) });
  }
  for (const c of d.columns.filter(vis)) poly(c.id, columnOutline(c));
  for (const b of d.beams.filter(vis)) { const n = mul(perpL(norm(sub(b.b, b.a))), b.w / 2); poly(b.id, [sub(b.a, n), sub(b.b, n), add(b.b, n), add(b.a, n)]); }
  for (const s of d.stairs.filter(vis)) stairGeom(s).treads.forEach((t, i) => poly(s.id, t.poly, `${i}.`));
  for (const s of d.slabs.filter(vis)) poly(s.id, s.pts);
  for (const f of d.furniture.filter(vis)) poly(f.id, furnitureOutline(f));
  for (const r of lm.roofs) if (r.g.outline.length <= 12) poly(r.id, r.g.outline);
  for (const z of (d.floorZones ?? []).filter(vis)) poly(z.id, z.pts);
  if (d.lot.length >= 3) poly('lot', d.lot);
  return out;
}

/** The top, bottom and sides of every element a section shows, by name. */
export function sectionLines(res: BSectionResult): NamedLine[] {
  const box = new Map<string, { s0: number; s1: number; z0: number; z1: number }>();
  for (const c of [...res.cut, ...res.beyond]) {
    const b = box.get(c.id) ?? { s0: Infinity, s1: -Infinity, z0: Infinity, z1: -Infinity };
    for (const q of c.poly) { b.s0 = Math.min(b.s0, q.s); b.s1 = Math.max(b.s1, q.s); b.z0 = Math.min(b.z0, q.z); b.z1 = Math.max(b.z1, q.z); }
    box.set(c.id, b);
  }
  const out: NamedLine[] = [];
  for (const [id, b] of box) out.push(
    { id, k: 's0', a: v2(b.s0, b.z0), b: v2(b.s0, b.z1) }, { id, k: 's1', a: v2(b.s1, b.z0), b: v2(b.s1, b.z1) },
    { id, k: 'z0', a: v2(b.s0, b.z0), b: v2(b.s1, b.z0) }, { id, k: 'z1', a: v2(b.s0, b.z1), b: v2(b.s1, b.z1) },
  );
  out.push({ id: 'ground', k: 'z', a: v2(res.sMin - 3000, res.ground), b: v2(res.sMax + 3000, res.ground) });
  return out;
}

/** A measurement as it is now: its points on their edges, and what to draw. geo is null when its item was deleted. */
export interface DrawnMeasure { m: Measure; geo: MeasureGeo | null }

let drawn: { d: BuildingData; m: BuildingModel; levels: Map<string, DrawnMeasure[]> } | null = null;

/** The measurements of a level's plan. */
export function levelMeasures(d: BuildingData, m: BuildingModel, levelId: string): DrawnMeasure[] {
  if (!d.measures?.length) return [];
  if (!drawn || drawn.d !== d || drawn.m !== m) drawn = { d, m, levels: new Map() };
  const have = drawn.levels.get(levelId);
  if (have) return have;
  const mine = d.measures.filter((x) => !x.sectionId && x.levelId === levelId);
  const lines = mine.some((x) => x.on) ? lineIndex(planLines(d, m, levelId)) : () => undefined, look = buildingLook(d, m);
  const out = mine.map((x) => { const r = resolveMeasure(x, lines); return { m: r, geo: measureGeo(r, { units: d.units ?? 'm', look }) }; });
  drawn.levels.set(levelId, out);
  return out;
}

/** The measurements of a section or an elevation. */
export function sectionMeasures(d: BuildingData, m: BuildingModel, res: BSectionResult, sectionId: string): DrawnMeasure[] {
  const mine = (d.measures ?? []).filter((x) => x.sectionId === sectionId);
  if (!mine.length) return [];
  const lines = mine.some((x) => x.on) ? lineIndex(sectionLines(res)) : () => undefined, look = buildingLook(d, m, res);
  return mine.map((x) => { const r = resolveMeasure(x, lines); return { m: r, geo: measureGeo(r, { units: d.units ?? 'm', vertical: true, look }) }; });
}

/** Writes the present places of measured points into the data: before measurements themselves are moved or copied. */
export function bakeMeasures(d: BuildingData, m: BuildingModel): BuildingData {
  if (!d.measures?.some((x) => x.on && !x.sectionId)) return d;
  const now = new Map(m.levels.flatMap((l) => levelMeasures(d, m, l.level.id)).map((x) => [x.m.id, x.m]));
  return { ...d, measures: d.measures.map((x) => now.get(x.id) ?? x) };
}

/** Points of the shown measurements, for the box of a drawing. */
export const shownMeasurePts = (list: DrawnMeasure[]): Vec2[] => list.flatMap((x) => (x.geo && !x.m.hidden ? measurePts(x.geo) : []));

// ---------------------------------------------------------------- automatic dimensions

/** A dimension drawn by the app: from a to b, moved to the left of a→b by off (mm) and row (paper mm). */
export interface AutoDim { a: Vec2; b: Vec2; off: number; row: number }

/** An outline without points in the middle of straight edges and without tiny edges. */
function straight(pts: Vec2[]): Vec2[] {
  let p = pts.filter((q, i) => dist(q, pts[(i + 1) % pts.length]) > 1);
  for (let again = true; again && p.length > 3;) {
    again = false;
    for (let i = 0; i < p.length; i++) {
      const a = p[(i + p.length - 1) % p.length], b = p[i], c = p[(i + 1) % p.length], u = norm(sub(b, a)), w = norm(sub(c, b));
      if (Math.abs(u.x * w.y - u.y * w.x) < 0.004 && dot(u, w) > 0) { p = p.filter((_, k) => k !== i); again = true; break; }
    }
  }
  return p;
}
const ccw = (pts: Vec2[]) => straight(signedArea(pts) >= 0 ? pts : [...pts].reverse());

/**
 * Dimension chains outside the building, a set for every direction its walls face: every corner and opening, then the
 * corners, then the whole length. Recessed walls are included where nothing stands in front of them.
 */
export function chainDims(d: BuildingData, lm: LevelModel): AutoDim[] {
  const groups = new Map<number, { u: Vec2; edges: { a: Vec2; b: Vec2 }[] }>();
  for (const g of lm.gross) for (const [a, b] of ring(ccw(g))) {
    if (dist(a, b) < 50) continue;
    const u = norm(sub(b, a)), key = ((Math.round((Math.atan2(u.y, u.x) * 360) / Math.PI) % 720) + 720) % 720;
    const at = groups.get(key) ?? { u, edges: [] };
    at.edges.push({ a, b });
    groups.set(key, at);
  }
  // What sticks out of the walls: the lines are drawn outside it.
  const around = [...lm.gross.flat(), ...d.slabs.filter((s) => s.levelId === lm.level.id && s.kind !== 'void').flatMap((s) => s.pts), ...lm.roofs.flatMap((r) => r.g.outline)];
  const out: AutoDim[] = [];
  for (const { u, edges } of groups.values()) {
    const n = v2(u.y, -u.x); // outwards
    const list = edges.map((e) => ({ s0: dot(e.a, u), s1: dot(e.b, u), h: dot(e.a, n) })).sort((p, q) => q.h - p.h);
    const h0 = list[0].h, far = Math.max(...around.map((p) => dot(p, n)));
    const seen: [number, number][] = [], corners: number[] = [], jambs: number[] = [];
    for (const e of list) {
      let parts: [number, number][] = [[e.s0, e.s1]];
      for (const [c0, c1] of seen) parts = parts.flatMap(([p, q]): [number, number][] => (c1 <= p + 1 || c0 >= q - 1 ? [[p, q]] : [...(c0 > p + 1 ? [[p, c0] as [number, number]] : []), ...(c1 < q - 1 ? [[c1, q] as [number, number]] : [])]));
      for (const [p, q] of parts) {
        corners.push(p, q);
        for (const wm of lm.walls) for (const om of wm.openings) {
          if (Math.abs(om.u.x * u.y - om.u.y * u.x) > 0.01) continue;
          const c = add(wm.w.a, mul(om.u, (om.s0 + om.s1) / 2)), s = dot(c, u), w = (om.s1 - om.s0) / 2;
          if (Math.abs(dot(c, n) + wm.w.thickness / 2 - e.h) < 20 && s > p && s < q) jambs.push(Math.max(p, s - w), Math.min(q, s + w));
        }
      }
      seen.push(...parts);
    }
    const uniq = (xs: number[]) => xs.sort((p, q) => p - q).filter((x, i, l) => i === 0 || x - l[i - 1] > 1);
    const cs = uniq(corners), all = uniq([...corners, ...jambs]);
    if (cs[cs.length - 1] - cs[0] < 300) continue;
    const P = (s: number) => add(mul(u, s), mul(n, h0)), off = -(far - h0);
    const covered = (p: number, q: number) => seen.some(([a, b]) => (p + q) / 2 > a && (p + q) / 2 < b);
    let row = 0;
    const chain = (xs: number[]) => { row -= 6; for (let i = 0; i + 1 < xs.length; i++) if (covered(xs[i], xs[i + 1])) out.push({ a: P(xs[i]), b: P(xs[i + 1]), off, row }); };
    if (all.length > cs.length) chain(all);
    if (cs.length > 2) chain(cs);
    row -= 6;
    out.push({ a: P(cs[0]), b: P(cs[cs.length - 1]), off, row });
  }
  return out;
}

/** The inside of every room: length and width of a rectangle, or every side of another shape. */
export function roomDims(lm: LevelModel): AutoDim[] {
  const out: AutoDim[] = [];
  for (const r of lm.rooms) {
    if (!r.net) continue;
    const es = ring(ccw(r.net));
    const rect = es.length === 4 && es.every(([a, b], i) => { const [c, e] = es[(i + 1) % 4]; return Math.abs(dot(norm(sub(b, a)), norm(sub(e, c)))) < 0.01; });
    let pick = es.filter(([a, b]) => dist(a, b) > 350);
    // One side of each direction is enough for a rectangle: the lower one and the one to its right.
    if (rect) { const low = es.reduce((k, e, i) => (e[0].y + e[1].y < es[k][0].y + es[k][1].y - 1 ? i : k), 0); pick = [es[low], es[(low + 1) % 4]]; }
    for (const [a, b] of pick) out.push({ a, b, off: 0, row: 3.5 });
  }
  return out;
}

/** The dimensions a project asks the app to draw on a level. */
export function autoDims(d: BuildingData, m: BuildingModel, levelId: string): AutoDim[] {
  const v = d.measureView, lm = m.levels.find((l) => l.level.id === levelId);
  if (!v || v.hide || !lm) return [];
  return [...(v.chain ? chainDims(d, lm) : []), ...(v.rooms ? roomDims(lm) : [])];
}

/** Paper mm that the automatic dimensions need around the building. */
export const autoDimRoom = (dims: AutoDim[]) => { const r = dims.reduce((k, x) => Math.max(k, -x.row), 0); return r ? r + 5 : 0; };
