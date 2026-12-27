// 6.1: measurements stay attached to what they measure. A measured point remembers the edges it sits on (two at most,
// such as the faces of two walls that meet at a corner). When the plan changes, the point is found again on the same
// edges, so a dimension never shows an old number.

import { type Vec2, v2 } from '../geometry/vec';
import { closestOnSegment, dot, norm, sub } from '../site/poly';

/** An edge of an element: the element's id, and the edge's name in it. */
export type Anchor = [id: string, edge: string];
export interface NamedLine { id: string; k: string; a: Vec2; b: Vec2 }

/** The edges a point sits on: the first one, and one that crosses it. The order of the lines is their importance. */
export function anchorsFor(p: Vec2, lines: NamedLine[], tol = 0.6): Anchor[] {
  let first: NamedLine | null = null;
  for (const l of lines) {
    if (closestOnSegment(p, l.a, l.b).d > tol) continue;
    if (!first) { first = l; continue; }
    const u = norm(sub(first.b, first.a)), w = norm(sub(l.b, l.a));
    if (Math.abs(u.x * w.y - u.y * w.x) > 0.1) return [[first.id, first.k], [l.id, l.k]];
  }
  return first ? [[first.id, first.k]] : [];
}

export type LineOf = (id: string, k: string) => NamedLine | undefined;
export const lineIndex = (lines: NamedLine[]): LineOf => {
  const m = new Map(lines.map((l) => [`${l.id}|${l.k}`, l]));
  return (id, k) => m.get(`${id}|${k}`);
};

/** Where an attached point is now. Edges that no longer exist are ignored. */
export function resolvePoint(p: Vec2, on: Anchor[] | null | undefined, line: LineOf): Vec2 {
  if (!on?.length) return p;
  const ls = on.map(([id, k]) => line(id, k)).filter((l) => l !== undefined);
  if (!ls.length) return p;
  const l = ls[0], u = norm(sub(l.b, l.a));
  if (ls.length > 1) {
    const m = ls[1], w = norm(sub(m.b, m.a)), den = u.x * w.y - u.y * w.x;
    if (Math.abs(den) > 0.05) {
      const t = ((m.a.x - l.a.x) * w.y - (m.a.y - l.a.y) * w.x) / den;
      return near(p, v2(l.a.x + u.x * t, l.a.y + u.y * t));
    }
  }
  const t = dot(sub(p, l.a), u);
  return near(p, v2(l.a.x + u.x * t, l.a.y + u.y * t));
}

/** Keeps the stored point when the new one is the same (no 3199.9999999). */
const near = (p: Vec2, q: Vec2): Vec2 => (Math.abs(p.x - q.x) < 1e-3 && Math.abs(p.y - q.y) < 1e-3 ? p : q);
