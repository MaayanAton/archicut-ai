// 6.1: measuring on sections and elevations, of buildings and of sites: the corners and edges that are seen, the sides
// of every element by name, and its sizes. Also the boxes around outlines, for lengths and widths.

import { type Vec2, v2 } from '../geometry/vec';
import { add, dist, dot, mul, norm, perpL, pointInPoly, sub } from '../site/poly';
import type { NamedLine } from './anchor';
import { innerPoint, type Looked } from './model';
import type { SnapGeo } from './snap';

interface Pt { s: number; z: number }
/** What a section shows of an element: a polygon, or a line on a curved surface. */
export interface Shape { id: string; role: string; poly: Pt[]; /** A piece of a curved surface: it has no corners of its own. */ smooth?: boolean; line?: boolean; /** Its real corners and edges, when it joins others. */ corners?: Pt[]; lines?: Pt[][] }
/** ground: the level of the ground line, or the line itself where the ground is not level. */
export interface Drawing { cut: Shape[]; beyond: Shape[]; ground: number | Pt[]; sMin: number; sMax: number }

/** The edges of a closed outline. */
export const ring = (pts: Vec2[]): [Vec2, Vec2][] => pts.map((p, i) => [p, pts[(i + 1) % pts.length]]);

/** The rectangle around points along a direction: its corners (counter-clockwise) and its two sizes. */
export function boxAlong(pts: Vec2[], u: Vec2): Vec2[] {
  const n = perpL(u), us = pts.map((p) => dot(p, u)), ns = pts.map((p) => dot(p, n));
  const u0 = Math.min(...us), u1 = Math.max(...us), n0 = Math.min(...ns), n1 = Math.max(...ns);
  const P = (a: number, b: number) => v2(u.x * a + n.x * b, u.y * a + n.y * b);
  return [P(u0, n0), P(u1, n0), P(u1, n1), P(u0, n1)];
}

/** Direction of the longest edge of an outline. */
export function mainDir(pts: Vec2[]): Vec2 {
  let best = v2(1, 0), L = 0;
  for (const [a, b] of ring(pts)) { const l = dist(a, b); if (l > L + 1) { L = l; best = norm(sub(b, a)); } }
  return best;
}

function groundLine(res: Drawing): [Vec2, Vec2][] {
  const g = res.ground;
  return typeof g === 'number' ? [[v2(res.sMin - 3000, g), v2(res.sMax + 3000, g)]] : g.slice(1).map((q, i) => [v2(g[i].s, g[i].z), v2(q.s, q.z)]);
}

/** Corners and edges of a section or an elevation, without those that nearer parts hide. */
export function sectionSnap(res: Drawing): SnapGeo {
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
  for (const e of groundLine(res)) { edges.push(e); ei.push(shapes.length); }
  const polys = shapes.map((c) => c.poly.map((q) => v2(q.s, q.z)));
  const covers = (c: Shape) => !c.line && c.role !== 'glass' && c.role !== 'railing' && c.role !== 'screen' && c.role !== 'surface';
  /** Covered all around by shapes that are drawn later (a seam between two of them hides too). */
  const hidden = (p: Vec2, i: number) => [v2(3, 3), v2(-3, 3), v2(3, -3), v2(-3, -3)].every((o) => {
    const q = add(p, o);
    for (let j = i + 1; j < shapes.length; j++) { const b = boxes[j]; if (q.x > b.s0 && q.x < b.s1 && q.y > b.z0 && q.y < b.z1 && covers(shapes[j]) && pointInPoly(q, polys[j])) return true; }
    return false;
  });
  return { corners, edges, hiddenCorner: (i) => hidden(corners[i], ci[i]), hiddenEdge: (i, p) => ei[i] < shapes.length && hidden(p, ei[i]) };
}

/** The top, bottom and sides of every element a section shows, by name. */
export function sectionLines(res: Drawing): NamedLine[] {
  const box = new Map<string, { s0: number; s1: number; z0: number; z1: number }>();
  for (const c of [...res.cut, ...res.beyond]) {
    if (c.role === 'earth') continue;
    const b = box.get(c.id) ?? { s0: Infinity, s1: -Infinity, z0: Infinity, z1: -Infinity };
    for (const q of c.poly) { b.s0 = Math.min(b.s0, q.s); b.s1 = Math.max(b.s1, q.s); b.z0 = Math.min(b.z0, q.z); b.z1 = Math.max(b.z1, q.z); }
    box.set(c.id, b);
  }
  const out: NamedLine[] = [];
  for (const [id, b] of box) out.push(
    { id, k: 's0', a: v2(b.s0, b.z0), b: v2(b.s0, b.z1) }, { id, k: 's1', a: v2(b.s1, b.z0), b: v2(b.s1, b.z1) },
    { id, k: 'z0', a: v2(b.s0, b.z0), b: v2(b.s1, b.z0) }, { id, k: 'z1', a: v2(b.s0, b.z1), b: v2(b.s1, b.z1) },
  );
  if (typeof res.ground === 'number') out.push(...groundLine(res).map(([a, b]) => ({ id: 'ground', k: 'z', a, b })));
  return out;
}

/** How far an element reaches in a section: what is cut of it, and what is seen of it beyond the plane. */
export function reachIn(res: Drawing, id: string): { s0: number; s1: number; z0: number; z1: number } | null {
  let s0 = Infinity, s1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const c of [...res.cut, ...res.beyond]) if (c.id === id) for (const q of c.poly) { s0 = Math.min(s0, q.s); s1 = Math.max(s1, q.s); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); }
  return s1 > s0 && z1 > z0 ? { s0, s1, z0, z1 } : null;
}

/** Where an item's label stands: in the middle of a wide item, beside a narrow one (away from its dimension lines). */
export function labelSpot(l: Looked): Vec2 {
  const o = l.outline, c = innerPoint(o), xs = o.map((p) => p.x), ys = o.map((p) => p.y);
  if (o.length !== 4) return c;
  const a = dist(o[0], o[1]), b = dist(o[1], o[2]), thin = Math.min(a, b);
  if (thin >= 700 && Math.max(...xs) - Math.min(...xs) >= 900 && Math.max(...ys) - Math.min(...ys) >= 700) return c;
  // The dimension lines run along sides 0-1 and 1-2; the label goes beyond the opposite long side.
  const u = a >= b ? norm(sub(o[1], o[0])) : norm(sub(o[2], o[1]));
  return add(c, mul(perpL(u), thin / 2 + 420));
}
