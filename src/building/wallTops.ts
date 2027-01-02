// 6.1: walls under a pitched or a round roof go up to it, so that a room under the roof is closed from the next one and
// a section shows no gap above the walls. Before, every wall ended at the height of the eaves. Roofs of older projects
// keep that (Roof.walls is absent); for them only the thin gap along the eaves is closed, and only in the 3D view.

import { boxesMeet } from '../geometry/polybool';
import { v2, type Vec2 } from '../geometry/vec';
import { centroid, clipHalfPlane, polyArea, signedArea } from '../site/poly';
import { flat, linAt, type Lin } from '../site/prims';
import type { BPrim } from './model';
import type { RoofPrim } from './roofs';

type Prism = Extract<BPrim, { t: 'prism' }>;

/** The under side of a roof: flat pieces, each with its outline and its height. */
export interface Under { poly: Vec2[]; z: Lin }

export const undersideOf = (prims: RoofPrim[]): Under[] => prims.filter((p) => (p.part === 'roof' || p.part === 'glass') && !p.win && p.poly.length >= 3).map((p) => ({ poly: p.poly, z: p.z0 }));

/** The part of a polygon inside a convex one. */
function within(poly: Vec2[], by: Vec2[]): Vec2[] {
  const turn = signedArea(by) > 0 ? 1 : -1;
  let p = poly;
  for (let i = 0; i < by.length && p.length >= 3; i++) {
    const a = by[i], b = by[(i + 1) % by.length], x = b.x - a.x, y = b.y - a.y, len = Math.hypot(x, y);
    if (len > 1e-6) p = clipHalfPlane(p, a, v2((-y / len) * turn, (x / len) * turn));
  }
  return p;
}

/** The part of a polygon over which a sloped plane is higher than zero. */
function above(poly: Vec2[], l: Lin): Vec2[] {
  const k = l.cx * l.cx + l.cy * l.cy;
  if (k < 1e-12) return l.c > 0 ? poly : [];
  return clipHalfPlane(poly, v2((-l.c * l.cx) / k, (-l.c * l.cy) / k), v2(l.cx, l.cy));
}

/** Smaller pieces are left out, mm². */
const CRUMB = 200;

interface Up {
  /** Where the roof is higher than this above the wall, nothing is added. */
  most: number;
  /** Is there no storey over this place? */
  free: (p: Vec2) => boolean;
  /** Called with every added piece: its outline and its height above the wall. */
  on?: (poly: Vec2[], rise: Lin) => void;
}

/** A piece of a wall that ends at `top`, with what goes on above it as far as the roof. */
export function raisePiece(pr: BPrim, top: number, under: Under[], { most, free, on }: Up): BPrim[] {
  if (pr.t !== 'prism' || pr.z1.cx || pr.z1.cy || Math.abs(pr.z1.c - top) > 0.5) return [pr];
  const own = polyArea(pr.poly), over: Prism[] = [];
  for (const u of under) {
    if (!boxesMeet(pr.poly, u.poly)) continue;
    const rise = { ...u.z, c: u.z.c - top }, p = above(within(pr.poly, u.poly), { ...rise, c: rise.c - 0.5 });
    if (p.length < 3 || polyArea(p) < CRUMB || Math.max(...p.map((q) => linAt(rise, q))) > most || !free(centroid(p))) continue;
    on?.(p, rise);
    // All of it under one face of the roof: the piece itself ends there.
    if (Math.abs(polyArea(p) - own) < CRUMB) return [{ ...pr, z1: u.z }];
    over.push({ ...pr, poly: p, holes: undefined, z0: flat(top), z1: u.z });
  }
  return over.length ? [pr, ...over] : [pr];
}

/** The face of a wall that an added piece makes, mm² (its volume over the thickness of the wall). */
export const faceOf = (poly: Vec2[], rise: Lin, thickness: number) => (polyArea(poly) * linAt(rise, centroid(poly))) / Math.max(1, thickness);
