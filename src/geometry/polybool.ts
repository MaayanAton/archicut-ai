// Boolean operations on plan polygons (6.1): cutting one floor finish out of another, skylights out of a roof, a sunken
// tub out of a floor. Built on polygon-clipping (MIT). Coordinates are millimetres, rounded to 1/100 mm first so that
// edges that were drawn on the same line stay on it.

import * as clip from 'polygon-clipping';
import { type Vec2, v2 } from './vec';

/** A region: its outline (counter-clockwise) and its holes. */
export interface Region { outer: Vec2[]; holes: Vec2[][] }

type Ring = [number, number][];
const api = ((clip as unknown as { default?: typeof clip }).default ?? clip) as typeof clip;
const r2 = (x: number) => Math.round(x * 100) / 100;
const ring = (p: Vec2[]): Ring => p.map((q) => [r2(q.x), r2(q.y)]);

function area2(p: Vec2[]) {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const q = p[i], r = p[(i + 1) % p.length]; a += q.x * r.y - r.x * q.y; }
  return a;
}

function toRegions(m: Ring[][]): Region[] {
  const out: Region[] = [];
  for (const poly of m) {
    const rings = poly.map((r) => r.slice(0, -1).map(([x, y]) => v2(x, y))).filter((r) => r.length >= 3 && Math.abs(area2(r)) > 200);
    if (!rings.length) continue;
    const [outer, ...holes] = rings;
    out.push({ outer: area2(outer) < 0 ? outer.reverse() : outer, holes });
  }
  return out;
}

/** poly minus the cutters. On a degenerate input the polygon is returned uncut rather than lost. */
export function difference(poly: Vec2[], cutters: Vec2[][]): Region[] {
  const cut = cutters.filter((c) => c.length >= 3 && Math.abs(area2(c)) > 2);
  if (poly.length < 3) return [];
  if (!cut.length) return [{ outer: poly, holes: [] }];
  try {
    return toRegions(api.difference([ring(poly)], ...cut.map((c) => [ring(c)])) as Ring[][]);
  } catch { return [{ outer: poly, holes: [] }]; }
}

export function intersection(a: Vec2[], b: Vec2[]): Region[] {
  if (a.length < 3 || b.length < 3) return [];
  try { return toRegions(api.intersection([ring(a)], [ring(b)]) as Ring[][]); } catch { return []; }
}

export function union(polys: Vec2[][]): Region[] {
  const p = polys.filter((q) => q.length >= 3 && Math.abs(area2(q)) > 2);
  if (!p.length) return [];
  try { return toRegions(api.union([ring(p[0])], ...p.slice(1).map((q) => [ring(q)])) as Ring[][]); } catch { return p.map((outer) => ({ outer, holes: [] })); }
}

/** Do the bounding boxes of two polygons overlap? */
export function boxesMeet(a: Vec2[], b: Vec2[]): boolean {
  const f = (p: Vec2[]) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of p) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); } return [x0, y0, x1, y1]; };
  const p = f(a), q = f(b);
  return p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3];
}
