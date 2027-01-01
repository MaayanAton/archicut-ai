// 6.1: what stands between the camera and the house. A house in a street is hidden behind the houses and trees across
// it as soon as one looks at it from the side, or the camera itself stands in a neighbour's living room. In the views
// from outside such things are left out of the picture until the camera has passed them.

import * as THREE from 'three';
import { type Vec2, v2 } from '../geometry/vec';
import { clipHalfPlane, convexHull, pointInPoly } from '../site/poly';

/** Something that can be in the way: its outline from above (convex, counter-clockwise), a circle around it, and its height. */
export interface Tall { hull: Vec2[]; c: Vec2; r: number; top: number }

/** What the camera sees of the house, from above; and how high the lines of sight to its foot run at a distance. */
export interface Sight { hull: Vec2[]; u: Vec2; at: (s: number) => number }

/** As much of the house (from the ground, mm) may be covered: garden walls and low hedges may stay. */
const FOOT = 1000;
/** A shadow that reaches less than this over the edge of a garden or a park does not count, mm. */
const EDGE = 3000;
/** A garden or a park (convex, counter-clockwise) without its edge. */
export const inside = (h: Vec2[]): Vec2[] => h.reduce((part, a, i) => {
  const b = h[(i + 1) % h.length], L = Math.hypot(b.x - a.x, b.y - a.y), n = v2((a.y - b.y) / (L || 1), (b.x - a.x) / (L || 1));
  return L < 1e-6 || part.length < 3 ? part : clipHalfPlane(part, v2(a.x + n.x * EDGE, a.y + n.y * EDGE), n);
}, h);

/** The lines of sight from a camera to the house (box), which stands on the ground. Null: nothing can be in the way. */
export function sightOf(cam: THREE.Camera, box: THREE.Box3, ground: number): Sight | null {
  if (box.isEmpty()) return null;
  const corners = [v2(box.min.x, box.min.y), v2(box.max.x, box.min.y), v2(box.max.x, box.max.y), v2(box.min.x, box.max.y)], m = v2((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2);
  const look = cam.getWorldDirection(new THREE.Vector3()), foot = ground + FOOT, along = (u: Vec2) => (p: Vec2) => p.x * u.x + p.y * u.y;
  if ((cam as THREE.OrthographicCamera).isOrthographicCamera) {
    const flat = Math.hypot(look.x, look.y);
    if (flat < 0.05) return null;
    const u = v2(look.x / flat, look.y / flat), s = along(u), near = Math.min(...corners.map(s)), far = 1e6;
    return { hull: convexHull([...corners, ...corners.map((c) => v2(c.x - u.x * far, c.y - u.y * far))]), u, at: (x) => foot + Math.max(0, near - x) * (-look.z / flat) };
  }
  const p = cam.position, d = Math.hypot(m.x - p.x, m.y - p.y);
  // Over the house or in it, or looking somewhere else.
  if ((p.x > box.min.x && p.x < box.max.x && p.y > box.min.y && p.y < box.max.y) || d < 1 || look.x * (m.x - p.x) + look.y * (m.y - p.y) + look.z * ((box.min.z + box.max.z) / 2 - p.z) <= 0) return null;
  const u = v2((m.x - p.x) / d, (m.y - p.y) / d), s = along(u), from = s(v2(p.x, p.y)), way = Math.max(1, Math.min(...corners.map(s)) - from);
  return { hull: convexHull([v2(p.x, p.y), ...corners]), u, at: (x) => p.z + (foot - p.z) * Math.min(1, Math.max(0, x - from) / way) };
}

/** Does the camera (at p) stand in it: in a room of a neighbour, in the crown of a tree? */
export const holds = (t: Tall, p: THREE.Vector3): boolean => p.z < t.top && Math.hypot(p.x - t.c.x, p.y - t.c.y) < t.r && pointInPoly(p, t.hull);

/**
 * Does its shadow fall on the project (onto: convex outlines from above)? to: towards the sun or the moon. When it does
 * not, something that is left out of a picture takes its shadow with it: nobody could tell where that came from.
 */
export function shades(t: Tall, to: THREE.Vector3, ground: number, onto: Vec2[][]): boolean {
  const far = Math.max(0, t.top - ground) / Math.max(0.02, to.z), sx = -to.x * far, sy = -to.y * far, fall = convexHull([...t.hull, ...t.hull.map((p) => v2(p.x + sx, p.y + sy))]), n = fall.length;
  return onto.some((o) => {
    let part = o;
    for (let i = 0; i < n && part.length > 2; i++) { const a = fall[i], b = fall[(i + 1) % n]; part = clipHalfPlane(part, a, v2(a.y - b.y, b.x - a.x)); }
    return part.length > 2;
  });
}

/** Does it cover a part of the house? */
export function covers(w: Sight, t: Tall): boolean {
  const n = w.hull.length;
  let part = t.hull;
  for (let i = 0; i < n; i++) {
    const a = w.hull[i], b = w.hull[(i + 1) % n], L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1e-6) continue;
    const nx = -(b.y - a.y) / L, ny = (b.x - a.x) / L, d = (t.c.x - a.x) * nx + (t.c.y - a.y) * ny;
    if (d < -t.r) return false;
    if (d < t.r) { part = clipHalfPlane(part, a, v2(nx, ny)); if (part.length < 3) return false; }
  }
  // Its part that is nearest to the house is where the lines of sight are lowest.
  return t.top > w.at(Math.max(...part.map((p) => p.x * w.u.x + p.y * w.u.y)));
}
