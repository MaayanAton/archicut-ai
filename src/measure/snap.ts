// 6.1: snapping for measurements: corners first, then the foot of a perpendicular, then edges, then straight lines from
// the first point. What nearer parts of a section hide is not snapped to. On small things, where a corner is always near,
// a straight line or a middle that the pointer is right on comes before the corner.

import { type Vec2, v2 } from '../geometry/vec';
import { closestOnSegment, dist, dot, norm, sub } from '../site/poly';

export interface SnapGeo {
  corners: Vec2[];
  edges: [Vec2, Vec2][];
  /** For sections: is this point of the i-th corner / edge covered by something nearer? */
  hiddenCorner?: (i: number) => boolean;
  hiddenEdge?: (i: number, p: Vec2) => boolean;
}

export type SnapAt = 'corner' | 'mid' | 'perp' | 'edge' | 'axis' | 'grid' | null;

const nearestVisible = <T extends { d: number }>(list: T[], hidden: (x: T) => boolean): T | null => {
  list.sort((a, b) => a.d - b.d);
  for (const x of list.slice(0, 40)) if (!hidden(x)) return x;
  return null;
};

/** The point meant by a pointer at w. from: the previous point (straight lines and perpendiculars start there). */
export function measureSnap(g: SnapGeo, w: Vec2, tol: number, o: { from?: Vec2 | null; extra?: Vec2[]; grid?: number | null } = {}): { p: Vec2; at: SnapAt } {
  const corners: { p: Vec2; d: number; i: number }[] = [];
  g.corners.forEach((p, i) => { const d = dist(p, w); if (d < tol) corners.push({ p, d, i }); });
  for (const p of o.extra ?? []) { const d = dist(p, w); if (d < tol) corners.push({ p, d, i: -1 }); }
  const c = nearestVisible(corners, (x) => x.i >= 0 && !!g.hiddenCorner?.(x.i)), from = o.from ?? null;
  const side = onEdge(g, w, tol, from);
  if (c && !(side && side.at !== 'edge' && c.d > tol * 0.35 && dist(side.p, w) < c.d * 0.4)) return { p: c.p, at: 'corner' };
  if (side) return side;
  if (from) {
    if (Math.abs(w.y - from.y) < tol && Math.abs(w.x - from.x) > tol) return { p: v2(o.grid ? from.x + Math.round((w.x - from.x) / o.grid) * o.grid : w.x, from.y), at: 'axis' };
    if (Math.abs(w.x - from.x) < tol && Math.abs(w.y - from.y) > tol) return { p: v2(from.x, o.grid ? from.y + Math.round((w.y - from.y) / o.grid) * o.grid : w.y), at: 'axis' };
  }
  if (o.grid) return { p: v2(Math.round(w.x / o.grid) * o.grid, Math.round(w.y / o.grid) * o.grid), at: 'grid' };
  return { p: w, at: null };
}

/** On an edge near the pointer: the foot of the perpendicular from the first point, its middle, or the nearest point. */
function onEdge(g: SnapGeo, w: Vec2, tol: number, from: Vec2 | null): { p: Vec2; at: SnapAt } | null {
  const near: { q: Vec2; d: number; i: number }[] = [];
  g.edges.forEach(([a, b], i) => { const r = closestOnSegment(w, a, b); if (r.d < tol) near.push({ q: r.q, d: r.d, i }); });
  const e = nearestVisible(near, (x) => !!g.hiddenEdge?.(x.i, x.q));
  if (!e) return null;
  const [a, b] = g.edges[e.i], u = norm(sub(b, a));
  if (from) {
    const t = dot(sub(from, a), u), foot = v2(a.x + u.x * t, a.y + u.y * t);
    if (t >= -1 && t <= dist(a, b) + 1 && dist(foot, from) > 1 && dist(foot, w) < tol * 1.8) return { p: foot, at: 'perp' };
    // A straight (0°, 90°) line from the first point that meets the edge near the pointer.
    for (const ax of [v2(1, 0), v2(0, 1)]) {
      const den = ax.x * u.y - ax.y * u.x;
      if (Math.abs(den) < 1e-6) continue;
      const k = ((a.x - from.x) * u.y - (a.y - from.y) * u.x) / den, q = v2(from.x + ax.x * k, from.y + ax.y * k);
      if (dist(q, w) < tol * 1.5 && closestOnSegment(q, a, b).d < 1) return { p: q, at: 'axis' };
    }
  }
  const mid = v2((a.x + b.x) / 2, (a.y + b.y) / 2);
  if (dist(mid, w) < tol * 0.8) return { p: mid, at: 'mid' };
  return { p: e.q, at: 'edge' };
}
