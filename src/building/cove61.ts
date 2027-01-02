// Version 6.1: hidden light in ceilings. The ceiling comes down along the walls, or a panel hangs in the middle of the
// room, and strips of light behind its edge shine up at the ceiling above. All of it follows the outline of the room,
// whatever its shape. Like every ceiling design it is for illustration only.

import { type Vec2, v2 } from '../geometry/vec';
import { difference } from '../geometry/polybool';
import { add, dist, dot, mul, norm, pointInPoly, polyArea, signedArea, sub } from '../site/poly';
import type { CeilingCove, CeilingDesign } from './types';

/** Thickness of the board, width of the channel behind the edge, width and height of the edge that hides the light, mm. */
const BOARD = 20, CHANNEL = 120, LIP = 15, EDGE = 60;
/** Limits of what can be chosen, mm: how far from the walls the edge is, and how far the ceiling comes down. */
export const COVE_LIMITS = { band: [200, 2000], depth: [100, 500] } as const;
export const NEW_COVE: Record<CeilingCove['kind'], CeilingCove> = {
  border: { kind: 'border', band: 450, depth: 180, on: true, dim: 0.7, temp: 'warm' },
  island: { kind: 'island', band: 550, depth: 180, on: true, dim: 0.7, temp: 'warm' },
};
/** Most strips of one room (more sides are drawn, the longest of them give the light), and the shortest one, mm. */
const STRIPS = 10, SHORT = 250;

/** One board: its outline with holes, from z0 to z1 (relative to the underside of the ceiling above). */
export interface CovePiece { poly: Vec2[]; holes: Vec2[][]; z0: number; z1: number }
export interface CoveShape {
  /** How far from the walls the edge really is: less than asked for in a small room. */
  band: number;
  pieces: CovePiece[];
  /** The edges that one sees from below. */
  edges: Vec2[][];
  /** The strips of light, and their height below the ceiling above (negative). */
  strips: { a: Vec2; b: Vec2 }[]; z: number;
}

/** The parts of a room that are at least t away from all of its sides, with sharp corners. */
export function inset(net: Vec2[], t: number): Vec2[][] {
  const n = net.length;
  if (n < 3) return [];
  const way = signedArea(net) > 0 ? 1 : -1, dirs = net.map((a, i) => norm(sub(net[(i + 1) % n], a)));
  // How much further the band along a side goes at a corner that points into the room.
  const more = dirs.map((d, i) => { const p = dirs[(i + n - 1) % n], turn = Math.atan2(p.x * d.y - p.y * d.x, dot(p, d)) * way; return turn < -0.01 ? Math.min(3 * t, t * Math.tan(-turn / 2)) : 0; });
  const bands = net.map((a, i) => {
    const b = net[(i + 1) % n], d = dirs[i], q = v2(-d.y * way, d.x * way), a1 = add(a, mul(d, -more[i])), b1 = add(b, mul(d, more[(i + 1) % n]));
    return [add(a1, mul(q, -5)), add(b1, mul(q, -5)), add(b1, mul(q, t)), add(a1, mul(q, t))];
  });
  return difference(net, bands).map((r) => r.outer).filter((r) => polyArea(r) > 1e4);
}

/** A closed line without corners that hardly turn it: rounded walls get a few long strips instead of many short ones. */
function fewer(p: Vec2[], tol: number): Vec2[] {
  const off = (q: Vec2, a: Vec2, b: Vec2) => { const l = dist(a, b); return l < 1 ? dist(q, a) : Math.abs((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x)) / l; };
  const go = (i: number, j: number): Vec2[] => {
    let best = -1, far = tol;
    for (let k = i + 1; k < j; k++) { const d = off(p[k], p[i], p[j % p.length]); if (d > far) { far = d; best = k; } }
    return best < 0 ? [p[i]] : [...go(i, best), ...go(best, j)];
  };
  let half = 0;
  for (let k = 1; k < p.length; k++) if (dist(p[k], p[0]) > dist(p[half], p[0])) half = k;
  return [...go(0, half), ...go(half, p.length)];
}

const cache = new Map<string, CoveShape | null>();

/** The boards and the light of a room (null: the room is too small for it). */
export function coveShape(net: Vec2[], c: CeilingCove): CoveShape | null {
  const key = `${c.kind}|${c.band}|${c.depth}|${net.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}`, had = cache.get(key);
  if (had !== undefined) return had;
  if (cache.size > 200) cache.clear();
  const s = build(net, c);
  cache.set(key, s);
  return s;
}

function build(net: Vec2[], c: CeilingCove): CoveShape | null {
  const whole = polyArea(net), island = c.kind === 'island', area = (r: Vec2[][]) => r.reduce((a, q) => a + polyArea(q), 0);
  // In a small room the edge comes closer to the walls: at least a sixth of the ceiling stays high, or is a panel.
  let band = c.band, edge = inset(net, band);
  while (area(edge) < whole / 6 && band > 160) { band = Math.max(160, band * 0.85); edge = inset(net, band); }
  if (area(edge) < whole / 6) return null;
  const pieces: CovePiece[] = [], top = -c.depth, cut = (outer: Vec2[][], inner: Vec2[][], z0: number, z1: number) => {
    for (const poly of outer) pieces.push({ poly, holes: inner.filter((q) => pointInPoly(q[0], poly)), z0, z1 });
  };
  const box = inset(net, island ? band + CHANNEL : band - CHANNEL), lip = inset(net, island ? band + LIP : band - LIP), led = inset(net, island ? band + CHANNEL - 25 : band - CHANNEL + 25);
  if (island) { cut(edge, [], top, top + BOARD); cut(edge, lip, top + BOARD, top + EDGE); cut(box, [], top + BOARD, 0); }
  else { cut([net], edge, top, top + BOARD); cut(lip, edge, top + BOARD, top + EDGE); cut([net], box, top + BOARD, 0); }
  const sides = led.map((r) => fewer(r, 40)).flatMap((r) => r.map((a, i) => ({ a, b: r[(i + 1) % r.length] }))).filter((s) => dist(s.a, s.b) >= SHORT);
  return { band, pieces, edges: edge, strips: sides.sort((x, y) => dist(y.a, y.b) - dist(x.a, x.b)).slice(0, STRIPS), z: top + EDGE };
}

/** The underside of a ceiling design, without what is lowered for light, mm below the ceiling of the level. */
export const ceilingBase = (cd: CeilingDesign) => (cd.drop > 0 ? cd.drop + 40 : 8);

/** The underside of a room's ceiling design at a point, mm below the ceiling of the level (0: no design). */
export function ceilingDown(cd: CeilingDesign | undefined, net: Vec2[], p: Vec2): number {
  if (!cd) return 0;
  const base = ceilingBase(cd), s = cd.cove && coveShape(net, cd.cove);
  if (!s) return base;
  const inside = s.edges.some((e) => pointInPoly(p, e));
  return base + (inside === (cd.cove!.kind === 'island') ? cd.cove!.depth : 0);
}
