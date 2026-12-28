// 6.1: the streets of a plan as one network. Streets that meet make a junction: their carriageways join, the kerb turns
// the corner in an arc, the sidewalks end at the kerb, the lane lines stop before the junction, and at a crossing (or
// where a car enters a plot) the kerb is lowered with a ramp. The plan, the sections and the 3D view all draw from this.
//
// Plan geometry in millimetres. Heights are relative to the ground: the sidewalks lie level with it and the carriageway
// `drop` below it (the height of the kerb).

import { type Vec2, v2 } from '../geometry/vec';
import { type Region, subtractOf, union, unionOf, withoutHoles } from '../geometry/polybool';
import { prm } from './library';
import { elementPath } from './outline';
import { add, clipHalfPlane, closestOnSegment, cross, dist, lerp, mul, norm, offsetPath, perpL, pointInPoly, polylineLength, ribbon, segCross, signedArea, sub } from './poly';
import type { SiteElement } from './types';

/** Width of a kerb stone, and of a parking bay along the kerb. */
export const KERB = 150;
export const BAY = 2200;
const BAY_L = 5700;
/** Ends that are drawn this close to another street are joined to it. */
const SNAP = 1000;
/** How deep a ramp cuts into the sidewalk, and the width of its sloping sides. */
const RAMP_D = 1200, RAMP_F = 450;

export interface StreetIn {
  id: string; path: Vec2[]; width: number; walk: number; curb: number; lanes: number;
  /** Parking along the kerb: 0 none, 1 right of the street's direction, 2 left of it, 3 both sides. */
  park?: number;
}
export interface RoundIn { id: string; c: Vec2; r: number; island: number; walk: number; curb: number }
/** A paved street without kerbs (a lane): it ends at the kerb of the streets it meets. */
export interface LaneIn { id: string; path: Vec2[]; width: number }
export interface CrossIn { id: string; c: Vec2; rot: number; w: number; d: number }
/** A lowered kerb (the way of a car into a plot), at the kerb nearest to c. */
export interface RampIn { id: string; c: Vec2; w: number }
export interface StreetsIn { streets: StreetIn[]; rounds?: RoundIn[]; lanes?: LaneIn[]; crossings?: CrossIn[]; ramps?: RampIn[] }

/** Kerb stones along the edge of the carriageway, which is on the left; top = height of the stone above the ground. */
export interface Kerb { pts: Vec2[]; top: number[]; closed: boolean }
/** A sloping piece of sidewalk behind a lowered kerb: flat faces with a height at each corner. */
export interface Ramp { faces: { p: Vec2[]; h: number[] }[]; outline: Vec2[] }
/** A marked place to park along the kerb: its centre, the direction of the street there (degrees) and the side. */
export interface Bay { p: Vec2; rot: number; side: 'right' | 'left' }
export interface Street {
  id: string;
  drop: number;
  /** Polygons without holes; the parts of all streets together cover the network once. */
  carriage: Vec2[][];
  walks: Vec2[][];
  kerbs: Kerb[];
  ramps: Ramp[];
  /** White paint on the carriageway. */
  marks: Vec2[][];
  /** The outer edges of the sidewalks, for the lines of the plan. */
  outer: { pts: Vec2[]; closed: boolean }[];
  /** The middle of a roundabout. */
  island: Vec2[] | null;
  bays: Bay[];
}
export interface StreetNet {
  streets: Map<string, Street>;
  /** The paving of each lane, without what the streets cover, and its ramps down to the carriageway. */
  lanes: Map<string, { paving: Vec2[][]; ramps: Ramp[] }>;
  /** Crossings on a street, turned and stretched from kerb to kerb. */
  crossings: Map<string, { c: Vec2; rot: number; w: number; d: number }>;
  /** Junctions and crossings, where no one may park: centre and reach. */
  noParking: { c: Vec2; r: number }[];
}

// ------------------------------------------------------------------ along a path

interface On { q: Vec2; s: number; d: number }
/** The point of a path nearest to p, and its distance along the path. */
export function nearestOn(path: Vec2[], p: Vec2): On {
  let best: On = { q: path[0], s: 0, d: Infinity }, s = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const h = closestOnSegment(p, path[i], path[i + 1]), l = dist(path[i], path[i + 1]);
    if (h.d < best.d) best = { q: h.q, s: s + h.t * l, d: h.d };
    s += l;
  }
  return best;
}

/** Point and direction of a path at a distance along it. */
export function alongPath(path: Vec2[], s: number): { q: Vec2; u: Vec2 } {
  let left = Math.max(0, s);
  for (let i = 0; i + 1 < path.length; i++) {
    const l = dist(path[i], path[i + 1]);
    if (left <= l || i + 2 === path.length) return { q: l > 0 ? lerp(path[i], path[i + 1], Math.min(1, left / l)) : path[i], u: norm(sub(path[i + 1], path[i])) };
    left -= l;
  }
  return { q: path[0], u: v2(1, 0) };
}

/** The piece of a path from s0 to s1 (backwards when s1 < s0). */
export function pathPart(path: Vec2[], s0: number, s1: number): Vec2[] {
  if (s1 < s0) return pathPart(path, s1, s0).reverse();
  const out = [alongPath(path, s0).q];
  let s = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    s += dist(path[i], path[i + 1]);
    if (s > s0 + 0.5 && s < s1 - 0.5) out.push(path[i + 1]);
  }
  out.push(alongPath(path, s1).q);
  return out;
}

/** The strip of a street between two distances along it and two distances from its middle line. */
export function strip(path: Vec2[], s0: number, s1: number, o0: number, o1: number): Vec2[] {
  const p = pathPart(path, s0, s1);
  return [...offsetPath(p, o0), ...offsetPath(p, o1).reverse()];
}

/** Where two paths cross. */
function meetings(a: Vec2[], b: Vec2[]): { p: Vec2; sa: number; sb: number }[] {
  const out: { p: Vec2; sa: number; sb: number }[] = [];
  let sa = 0;
  for (let i = 0; i + 1 < a.length; i++) {
    const la = dist(a[i], a[i + 1]);
    let sb = 0;
    for (let j = 0; j + 1 < b.length; j++) {
      const lb = dist(b[j], b[j + 1]), t = segCross(a[i], a[i + 1], b[j], b[j + 1]);
      if (t !== null) {
        const p = lerp(a[i], a[i + 1], t);
        if (!out.some((o) => dist(o.p, p) < 500)) out.push({ p, sa: sa + t * la, sb: sb + dist(b[j], p) });
      }
      sb += lb;
    }
    sa += la;
  }
  return out;
}

const tidy = (pts: Vec2[]) => pts.filter((p, i) => i === 0 || dist(p, pts[i - 1]) > 1);

function circle(c: Vec2, r: number): Vec2[] {
  const n = Math.max(24, Math.min(96, Math.round(r / 150)));
  return Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return v2(c.x + r * Math.cos(a), c.y + r * Math.sin(a)); });
}

const inRegion = (p: Vec2, r: Region) => pointInPoly(p, r.outer) && !r.holes.some((h) => pointInPoly(p, h));

// ------------------------------------------------------------------ junctions

interface Way extends StreetIn { L: number }
interface Arm { way: number; dir: 1 | -1; s: number; len: number; ang: number; /** Distance from the junction where the corner ends. */ stop: number }
interface Node { p: Vec2; arms: Arm[]; round?: number }

/** Joins the end of a path to the streets near it: carried on to their middle line, or cut off where it ran past it. */
function joinEnd(path: Vec2[], others: { path: Vec2[]; reach: number }[], rounds: RoundIn[]): Vec2[] {
  const n = path.length, E = path[n - 1], u = norm(sub(E, path[n - 2]));
  for (const r of rounds) {
    const d = dist(E, r.c);
    if (d > r.r + r.walk + SNAP) continue;
    let k = n - 1;
    while (k > 0 && dist(path[k], r.c) < r.r) k--;
    return tidy([...path.slice(0, k + 1), r.c]);
  }
  let best: { p: Vec2; d: number; cut: number | null } | null = null;
  const L = polylineLength(path);
  for (const o of others) {
    const end = [o.path[0], o.path[o.path.length - 1]].find((q) => dist(q, E) <= SNAP);
    if (end) { if (!best || dist(end, E) < best.d) best = { p: end, d: dist(end, E), cut: null }; continue; }
    if (nearestOn(o.path, E).d > o.reach + SNAP) continue;
    // Ran past the middle line: the end is cut off there.
    const back = meetings(path, o.path).filter((m) => L - m.sa < 2 * o.reach + SNAP).sort((a, b) => b.sa - a.sa)[0];
    if (back) { const d = L - back.sa; if (!best || d < best.d) best = { p: back.p, d, cut: back.sa }; continue; }
    const on = meetings([E, add(E, mul(u, 2 * o.reach + 2 * SNAP))], o.path)[0];
    if (!on) continue;
    const dir = alongPath(o.path, on.sb).u;
    if (Math.abs(cross(u, dir)) < 0.26) continue; // nearly parallel: they run side by side
    if (!best || on.sa < best.d) best = { p: on.p, d: on.sa, cut: null };
  }
  if (!best) return path;
  return tidy(best.cut !== null ? pathPart(path, 0, best.cut) : [...path.slice(0, -1), best.p]);
}

/** The corner between two arms (b to the left of a): the piece that rounds it off, or null when there is no room. */
function corner(node: Vec2, a: { path: Vec2[]; half: number }, b: { path: Vec2[]; half: number }, angle: number, walk: number): { patch: Vec2[]; sa: number; sb: number } | null {
  const sin = Math.sin(angle / 2);
  // As wide an arc as leaves the sidewalk its width at the corner.
  let r = Math.max(1000, Math.min(6000, walk > 300 ? (walk / sin - 1200) / (1 / sin - 1) : 3000));
  for (let k = 0; k < 4; k++, r *= 0.6) {
    const oa = offsetPath(a.path, a.half + r), ob = offsetPath(b.path, -(b.half + r));
    const m = meetings(oa, ob).sort((p, q) => dist(p.p, node) - dist(q.p, node))[0];
    if (!m) continue;
    const C = m.p, ta = nearestOn(offsetPath(a.path, a.half), C), tb = nearestOn(offsetPath(b.path, -b.half), C);
    if (Math.abs(ta.d - r) > 30 || Math.abs(tb.d - r) > 30) continue; // past the end of an arm
    const a0 = Math.atan2(ta.q.y - C.y, ta.q.x - C.x);
    let da = Math.atan2(tb.q.y - C.y, tb.q.x - C.x) - a0;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    const n = Math.max(6, Math.ceil(Math.abs(da) / 0.1));
    const qa = nearestOn(a.path, C), qb = nearestOn(b.path, C);
    const arc = Array.from({ length: n - 1 }, (_, i) => { const t = a0 + (da * (i + 1)) / n; return v2(C.x + r * Math.cos(t), C.y + r * Math.sin(t)); });
    return { patch: [ta.q, ...arc, tb.q, qb.q, node, qa.q], sa: qa.s, sb: qb.s };
  }
  return null;
}

/** The corner between a street running out of a roundabout and its ring; left = the street's left side. */
function ringCorner(path: Vec2[], half: number, c: Vec2, R: number, walk: number, left: boolean): { patch: Vec2[]; s: number } | null {
  for (let r = Math.max(1500, Math.min(8000, walk > 300 ? walk * 2.2 : 4000)), k = 0; k < 4; k++, r *= 0.6) {
    const side = left ? 1 : -1, line = offsetPath(path, side * (half + r));
    // Where the line at that distance leaves the circle around the ring.
    let C: Vec2 | null = null;
    for (let i = 0; i + 1 < line.length && !C; i++) {
      const p = line[i], d = sub(line[i + 1], p), f = sub(p, c), A = d.x * d.x + d.y * d.y, B = 2 * (f.x * d.x + f.y * d.y), K = f.x * f.x + f.y * f.y - (R + r) ** 2, D = B * B - 4 * A * K;
      if (D < 0 || A < 1) continue;
      const t = (-B + Math.sqrt(D)) / (2 * A);
      if (t >= 0 && t <= 1) C = lerp(p, line[i + 1], t);
    }
    if (!C) continue;
    const tb = nearestOn(offsetPath(path, side * half), C);
    if (Math.abs(tb.d - r) > 30) continue;
    const q = add(c, mul(norm(sub(C, c)), R)), a0 = Math.atan2(q.y - C.y, q.x - C.x);
    let da = Math.atan2(tb.q.y - C.y, tb.q.x - C.x) - a0;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    const n = Math.max(6, Math.ceil(Math.abs(da) / 0.1)), on = nearestOn(path, C);
    const arc = Array.from({ length: n - 1 }, (_, i) => { const t = a0 + (da * (i + 1)) / n; return v2(C.x + r * Math.cos(t), C.y + r * Math.sin(t)); });
    return { patch: [q, ...arc, tb.q, on.q, add(c, mul(norm(sub(q, c)), R * 0.8))], s: on.s };
  }
  return null;
}

// ------------------------------------------------------------------ kerbs

interface Chain { pts: Vec2[]; closed: boolean; owner: string }

/** Pieces of the outline of a region that pass a test, each with its owner. The region is on the left. */
function chains(regions: Region[], owner: (mid: Vec2, out: Vec2) => string | null): Chain[] {
  const out: Chain[] = [];
  for (const r of regions) for (const [i, raw] of [r.outer, ...r.holes].entries()) {
    // Without the hair-thin sides that joining areas leaves behind.
    const p = ((signedArea(raw) > 0) === (i === 0) ? raw : [...raw].reverse()).filter((q, k, all) => dist(q, all[(k + 1) % all.length]) > 1), n = p.length;
    if (n < 3) continue;
    const own = p.map((a, k) => { const b = p[(k + 1) % n], l = dist(a, b); return owner(lerp(a, b, 0.5), v2((b.y - a.y) / l, -(b.x - a.x) / l)); });
    if (own.every((o) => o !== null && o === own[0])) {
      // All around: it starts in the middle of the longest side, so that the joint is on a straight piece.
      let k0 = 0, best = -1;
      for (let k = 0; k < n; k++) { const l = dist(p[k], p[(k + 1) % n]); if (l > best) { best = l; k0 = k; } }
      const m = lerp(p[k0], p[(k0 + 1) % n], 0.5);
      out.push({ pts: tidy([m, ...Array.from({ length: n }, (_, k) => p[(k0 + 1 + k) % n]), m]), closed: true, owner: own[0]! });
      continue;
    }
    const start = own.findIndex((o, k) => o !== own[(k - 1 + n) % n]);
    if (start < 0) continue;
    for (let k = 0; k < n;) {
      const at = (start + k) % n, o = own[at];
      let m = 1;
      while (k + m < n && own[(at + m) % n] === o) m++;
      if (o !== null) {
        const pts = tidy(Array.from({ length: m + 1 }, (_, q) => p[(at + q) % n]));
        if (pts.length > 1) out.push({ pts, closed: false, owner: o });
      }
      k += m;
    }
  }
  return out;
}

interface Low { s: number; w: number; lane: string | null }

/** Where the ground is lower than a site's own because of a street: its lowered kerb stones and the ramps behind them. */
export function lowered(net: StreetNet): Vec2[][] {
  const out = [...net.streets.values(), ...net.lanes.values()].flatMap((s) => s.ramps.map((r) => r.outline));
  for (const s of net.streets.values()) for (const k of s.kerbs) {
    const back = offsetPath(k.pts, -KERB);
    for (let i = 0; i + 1 < k.pts.length; i++) if (Math.min(k.top[i], k.top[i + 1]) < -1) out.push([k.pts[i], k.pts[i + 1], back[i + 1], back[i]]);
  }
  return out;
}

/** The kerb with its lowered places: the stones' heights along the chain, and the ramps behind them. */
function kerbOf(c: Chain, lows: Low[], drop: number, depth: number): { kerb: Kerb; ramps: { ramp: Ramp; lane: string | null }[] } {
  const L = polylineLength(c.pts), low = -(drop - 20);
  const spans = lows.map((l) => ({ a: Math.max(0, l.s - l.w / 2), b: Math.min(L, l.s + l.w / 2), lane: l.lane })).filter((s) => s.b - s.a > 300).sort((x, y) => x.a - y.a);
  // Two that touch become one.
  const joined: typeof spans = [];
  for (const s of spans) { const last = joined[joined.length - 1]; if (last && s.a - last.b < 2 * RAMP_F) { last.b = Math.max(last.b, s.b); last.lane ??= s.lane; } else joined.push({ ...s }); }
  const height = (s: number) => {
    let h = 0;
    for (const j of joined) h = Math.min(h, s <= j.a - RAMP_F || s >= j.b + RAMP_F ? 0 : s < j.a ? low * (1 - (j.a - s) / RAMP_F) : s > j.b ? low * (1 - (s - j.b) / RAMP_F) : low);
    return h;
  };
  const at: number[] = [];
  let s = 0;
  for (let i = 0; i < c.pts.length; i++) { if (i) s += dist(c.pts[i - 1], c.pts[i]); at.push(s); }
  for (const j of joined) at.push(j.a - RAMP_F, j.a, j.b, j.b + RAMP_F);
  const stops = [...new Set(at.map((x) => Math.round(Math.max(0, Math.min(L, x)) * 100) / 100))].sort((x, y) => x - y).filter((x, i, a) => i === 0 || x - a[i - 1] > 0.5);
  const kerb: Kerb = { pts: stops.map((x) => alongPath(c.pts, x).q), top: stops.map(height), closed: c.closed };
  const ramps = joined.map((j) => {
    const a = Math.max(0, j.a - RAMP_F), b = Math.min(L, j.b + RAMP_F), mid = pathPart(c.pts, j.a, j.b);
    const near = offsetPath(mid, -KERB), far = offsetPath(mid, -(KERB + depth));
    const side = (x: number, y: number) => offsetPath(pathPart(c.pts, x, y), -KERB);
    const faces: Ramp['faces'] = [];
    for (let i = 0; i + 1 < near.length; i++) faces.push({ p: [near[i], far[i], far[i + 1], near[i + 1]], h: [low, 0, 0, low] });
    const left = j.a - a > 1 ? side(a, j.a)[0] : null, right = b - j.b > 1 ? side(j.b, b).at(-1)! : null;
    if (left) faces.push({ p: [left, far[0], near[0]], h: [0, 0, low] });
    if (right) faces.push({ p: [near[near.length - 1], far[far.length - 1], right], h: [low, 0, 0] });
    return { ramp: { faces, outline: [...(left ? [left] : []), ...near, ...(right ? [right] : []), ...[...far].reverse()] }, lane: j.lane };
  });
  return { kerb, ramps };
}

// ------------------------------------------------------------------ the network

/** Free pieces of [0, L] outside the blocked ones. */
function free(L: number, blocked: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  let s = 0;
  for (const [a, b] of [...blocked].sort((x, y) => x[0] - y[0])) { if (a > s) out.push([s, Math.min(a, L)]); s = Math.max(s, b); if (s >= L) break; }
  if (s < L) out.push([s, L]);
  return out;
}

export function streetNet(inp: StreetsIn): StreetNet {
  const rounds = (inp.rounds ?? []).filter((r) => r.r > 1000);
  const given = inp.streets.map((s) => ({ ...s, path: tidy(s.path) })).filter((s) => s.path.length > 1 && s.width > 0);
  const net: StreetNet = { streets: new Map(), lanes: new Map(), crossings: new Map(), noParking: [] };
  const lanes = (inp.lanes ?? []).map((l) => ({ ...l, path: tidy(l.path) })).filter((l) => l.path.length > 1 && l.width > 0);
  if (!given.length && !rounds.length) {
    for (const l of lanes) net.lanes.set(l.id, { paving: union([ribbon(l.path, l.width)]).flatMap(withoutHoles), ramps: [] });
    return net;
  }

  // Ends near another street are joined to it; an end near the end of an earlier street moves there.
  const joined = (path: Vec2[], self: number, lane = false) => {
    const others = given.flatMap((o, j) => (j === self ? [] : [{ path: o.path, reach: o.width / 2 + o.walk, late: !lane && j > self }]));
    const both = (p: Vec2[]) => joinEnd(p, others.filter((o) => !o.late || !nearEnds(o.path, p[p.length - 1])), rounds);
    return both(both(path).reverse()).reverse();
  };
  const nearEnds = (path: Vec2[], p: Vec2) => dist(path[0], p) <= SNAP || dist(path[path.length - 1], p) <= SNAP;
  const ways: Way[] = given.map((s, i) => { const path = joined([...s.path], i); return { ...s, path, L: polylineLength(path) }; });

  // ---- junctions ----
  const nodes: Node[] = rounds.map((r, i) => ({ p: r.c, arms: [], round: i }));
  const join = (p: Vec2, way: number, s: number): Node => {
    let node = nodes.find((n) => dist(n.p, p) < (n.round === undefined ? 2000 : rounds[n.round].r));
    if (!node) nodes.push(node = { p, arms: [] });
    if (node.arms.some((a) => a.way === way && Math.abs(a.s - s) < 3000)) return node;
    const w = ways[way];
    for (const dir of [1, -1] as const) {
      const len = dir === 1 ? w.L - s : s;
      if (len < 1000) continue;
      const q = alongPath(w.path, s + dir * Math.min(len, 5000)).q;
      node.arms.push({ way, dir, s, len, ang: Math.atan2(q.y - node.p.y, q.x - node.p.x), stop: 0 });
    }
    return node;
  };
  ways.forEach((a, i) => {
    for (const r of rounds) for (const s of [0, a.L]) if (dist(alongPath(a.path, s).q, r.c) < 1) join(r.c, i, s);
    for (let j = i + 1; j < ways.length; j++) {
      const b = ways[j], met = meetings(a.path, b.path);
      // An end that was joined to the other street lies on its line, but rounding can put it a hair beside it.
      for (const [p, q, flip] of [[a, b, false], [b, a, true]] as const) for (const s of [0, p.L]) {
        const e = alongPath(p.path, s).q, on = nearestOn(q.path, e);
        if (on.d < 1 && !met.some((m) => dist(m.p, e) < 500)) met.push(flip ? { p: e, sa: on.s, sb: s } : { p: e, sa: s, sb: on.s });
      }
      for (const m of met) { join(m.p, i, m.sa); join(m.p, j, m.sb); }
    }
    // A street that ends where it began.
    if (a.L > 10000 && dist(a.path[0], a.path[a.path.length - 1]) < 1) { join(a.path[0], i, 0); join(a.path[0], i, a.L); }
  });

  /** The strip of a street. Where it ends at another one it stops at that one's middle line, whatever the angle. */
  const body = (w: Way, i: number, width: number): Vec2[][] => {
    const cuts = nodes.flatMap((n) => {
      const mine = n.arms.filter((a) => a.way === i), over = n.arms.find((a) => a.way !== i && n.arms.some((b) => b !== a && b.way === a.way));
      if (mine.length !== 1 || !over || n.round !== undefined) return [];
      const u = alongPath(ways[over.way].path, over.s).u, m = perpL(u), at = v2(Math.cos(mine[0].ang), Math.sin(mine[0].ang)), side = m.x * at.x + m.y * at.y < 0 ? mul(m, -1) : m;
      return [{ start: mine[0].dir === 1, p: n.p, side }];
    });
    const near = Math.min(w.L / 2, width * 1.5), a = cuts.some((c) => c.start) ? near : 0, b = cuts.some((c) => !c.start) ? w.L - near : w.L;
    return [
      ...(b - a > 1 ? [ribbon(pathPart(w.path, a, b), width)] : []),
      ...cuts.map((c) => clipHalfPlane(ribbon(c.start ? pathPart(w.path, 0, near) : pathPart(w.path, w.L - near, w.L), width), c.p, c.side)),
    ].filter((q) => q.length > 2);
  };
  const patches: Vec2[][][] = ways.map((w, i) => body(w, i, w.width));
  const discs: Vec2[][][] = ways.map(() => []);
  const armPath = (a: Arm) => { const w = ways[a.way], far = Math.min(a.len, 60000); return pathPart(w.path, a.s, a.s + a.dir * far); };
  for (const node of nodes) {
    const arms = node.arms.sort((a, b) => a.ang - b.ang);
    if (node.round !== undefined) {
      const r = rounds[node.round];
      for (const a of arms) {
        const w = ways[a.way], path = armPath(a);
        a.stop = r.r + 500;
        for (const left of [true, false]) {
          const c = ringCorner(path, w.width / 2, r.c, r.r, Math.min(w.walk, r.walk), left);
          if (c) { patches[a.way].push(c.patch); a.stop = Math.max(a.stop, c.s); }
        }
      }
      continue;
    }
    if (arms.length < 2) continue;
    // Two ends that carry straight on: one street in two pieces, not a junction.
    const on = arms.length === 2 && Math.abs(arms[1].ang - arms[0].ang - Math.PI) < 0.35;
    for (let k = 0; k < arms.length && !on; k++) {
      const a = arms[k], b = arms[(k + 1) % arms.length], wa = ways[a.way], wb = ways[b.way];
      let gap = b.ang - a.ang;
      if (gap <= 0) gap += 2 * Math.PI;
      for (const [x, y] of [[a, wb], [b, wa]] as const) x.stop = Math.max(x.stop, Math.min(x.len, a.way === b.way ? 0 : y.width / 2 + 500));
      if (gap < 0.2 || gap > 2.94) continue;
      const c = corner(node.p, { path: armPath(a), half: wa.width / 2 }, { path: armPath(b), half: wb.width / 2 }, gap, Math.min(wa.walk, wb.walk));
      if (!c) continue;
      const to = Math.max(a.way, b.way);
      patches[to].push(c.patch);
      a.stop = Math.max(a.stop, c.sa); b.stop = Math.max(b.stop, c.sb);
    }
    // Where streets end into each other, a round piece closes the outer side of the bend.
    const w0 = Math.min(...arms.map((a) => ways[a.way].width / 2)), full = Math.min(...arms.map((a) => ways[a.way].width / 2 + ways[a.way].walk));
    const first = Math.min(...arms.map((a) => a.way));
    const passes = arms.some((a) => arms.some((b) => b !== a && b.way === a.way && Math.abs(a.s - b.s) < 1));
    if (!passes) { patches[first].push(circle(node.p, w0)); discs[first].push(circle(node.p, full)); }
  }

  // ---- how far the carriageway lies below the ground: the same in all streets that are connected ----
  const group = ways.map((_, i) => i), rootOf = (i: number): number => (group[i] === i ? i : (group[i] = rootOf(group[i])));
  for (const n of nodes) for (const a of n.arms) group[rootOf(a.way)] = rootOf(n.arms[0].way);
  const own = (walk: number, curb: number) => (walk > 0 ? Math.max(0, curb) : 0);
  const deep = new Map<number, number>();
  ways.forEach((w, i) => deep.set(rootOf(i), Math.max(deep.get(rootOf(i)) ?? 0, own(w.walk, w.curb))));
  nodes.forEach((n) => { if (n.round !== undefined && n.arms.length) { const k = rootOf(n.arms[0].way), r = rounds[n.round]; deep.set(k, Math.max(deep.get(k) ?? 0, own(1, r.curb))); } });
  const dropOf = (i: number) => deep.get(rootOf(i)) ?? 0;
  const roundDrop = rounds.map((r, i) => { const n = nodes[i]; return n.arms.length ? dropOf(n.arms[0].way) : own(1, r.curb); });

  // ---- areas ----
  interface Item { id: string; road: Region[]; full: Region[]; drop: number; walk: number; edge: (p: Vec2) => number }
  const islands: Region[] = rounds.filter((r) => r.island > 500).map((r) => ({ outer: circle(r.c, r.island), holes: [] }));
  const items: Item[] = [
    ...rounds.map((r, i): Item => ({
      id: r.id, drop: roundDrop[i], walk: r.walk, edge: (p) => Math.abs(dist(p, r.c) - r.r),
      road: subtractOf([{ outer: circle(r.c, r.r), holes: [] }], islands),
      full: [{ outer: circle(r.c, r.r + Math.max(r.walk, roundDrop[i] > 0 ? KERB : 0)), holes: [] }],
    })),
    ...ways.map((w, i): Item => ({
      id: w.id, drop: dropOf(i), walk: w.walk, edge: (p) => Math.abs(nearestOn(w.path, p).d - w.width / 2),
      road: subtractOf(union(patches[i]), islands),
      full: union([...body(w, i, w.width + 2 * Math.max(w.walk, dropOf(i) > 0 ? KERB : 0)), ...discs[i]]),
    })),
  ];
  const all = unionOf(items.flatMap((t) => t.road));
  const nearestItem = (p: Vec2, ok: (t: Item) => boolean) => { let best: Item | null = null, d = Infinity; for (const t of items) if (ok(t)) { const e = t.edge(p); if (e < d) { d = e; best = t; } } return best; };
  const islandAt = (p: Vec2) => rounds.find((r) => r.island > 500 && dist(p, r.c) < r.island);

  // ---- crossings and other places where the kerb is lowered ----
  const kerbChains = chains(all, (mid, o) => {
    const q = add(mid, mul(o, KERB / 2)), isl = islandAt(q);
    if (isl) return isl.id;
    if (!items.some((t) => t.drop > 0 && t.full.some((r) => inRegion(q, r)))) return null;
    return nearestItem(mid, (t) => t.drop > 0)?.id ?? null;
  });
  const lows: Low[][] = kerbChains.map(() => []);
  const lower = (p: Vec2, w: number, reach: number, lane: string | null) => {
    let k = -1, on: On | null = null;
    kerbChains.forEach((c, i) => { if (islandAt(c.pts[0]) || rounds.some((r) => Math.abs(dist(c.pts[0], r.c) - r.island) < 1)) return; const h = nearestOn(c.pts, p); if (h.d <= reach && (!on || h.d < on.d)) { k = i; on = h; } });
    if (k >= 0) lows[k].push({ s: on!.s, w, lane });
    return on as On | null;
  };
  const onWay: { s: number; d: number }[][] = ways.map(() => []);
  for (const c of inp.crossings ?? []) {
    let k = -1, on: On | null = null;
    ways.forEach((w, i) => { const h = nearestOn(w.path, c.c); if (h.d <= w.width / 2 && (!on || h.d < on.d)) { k = i; on = h; } });
    if (k < 0) continue;
    const w = ways[k], h = on as unknown as On, n = perpL(alongPath(w.path, h.s).u);
    net.crossings.set(c.id, { c: h.q, rot: (Math.atan2(n.y, n.x) * 180) / Math.PI, w: w.width, d: c.d });
    onWay[k].push({ s: h.s, d: c.d });
    net.noParking.push({ c: h.q, r: w.width / 2 + 5000 });
    if (dropOf(k) > 0) for (const e of [1, -1]) lower(add(h.q, mul(n, (e * w.width) / 2)), c.d, 600, null);
  }
  const drives: Vec2[] = [];
  for (const r of inp.ramps ?? []) { const on = lower(r.c, r.w, 6000, null); if (on) drives.push(on.q); }
  const lanePaths = lanes.map((l) => joined([...l.path], -1, true));
  lanes.forEach((l, i) => kerbChains.forEach((c, k) => { for (const m of meetings(lanePaths[i], c.pts)) lows[k].push({ s: m.sb, w: l.width, lane: l.id }); }));

  /** Lane lines, stop lines and parking bays of one street. */
  function paintOf(w: Way, i: number): { marks: Vec2[][]; bays: Bay[] } {
    const marks: Vec2[][] = [], bays: Bay[] = [];
    const arms = nodes.flatMap((n) => n.arms.filter((a) => a.way === i).map((a) => ({ a, n })));
    const shut = arms.map(({ a }): [number, number] => (a.dir === 1 ? [a.s - 1, a.s + a.stop] : [a.s - a.stop, a.s + 1]));
    const zebra = onWay[i].map((c): [number, number] => [c.s - c.d / 2 - 1500, c.s + c.d / 2 + 1500]);
    const park = Math.round(w.park ?? 0), lo = -w.width / 2 + (park & 1 ? BAY : 0), hi = w.width / 2 - (park & 2 ? BAY : 0);
    const lanesN = Math.max(1, Math.round(w.lanes));
    for (let k = 1; k < lanesN && hi - lo > 3000; k++) {
      const o = lo + ((hi - lo) * k) / lanesN, solid = lanesN >= 4 && k === lanesN / 2;
      for (const [a, b] of free(w.L, [...shut, ...zebra])) {
        if (solid) { if (b - a > 200) marks.push(strip(w.path, a, b, o + 60, o - 60)); continue; }
        for (let s = a + 500; s + 500 < b; s += 9000) marks.push(strip(w.path, s, Math.min(s + 3000, b), o + 60, o - 60));
      }
    }
    // A stop line on the street that ends at another one, across the half that drives towards it.
    for (const { a, n } of arms) {
      const ends = n.arms.filter((x) => x.way === i).length === 1, through = n.round !== undefined || n.arms.some((x) => x.way !== i && n.arms.some((y) => y !== x && y.way === x.way));
      if (!ends || !through || a.len < a.stop + 3000) continue;
      let s = a.stop + 300;
      for (const c of onWay[i]) { const d = Math.abs(c.s - a.s); if (d > a.stop - 2000 && d < a.stop + 9000) s = Math.max(s, d + c.d / 2 + 1000); }
      if (s + 400 > a.len) continue;
      const mid = (lo + hi) / 2, one = lanesN < 2;
      // Driving on the right: seen from the junction, the cars that come towards it are on the left of the street.
      const [o0, o1] = a.dir === 1 ? [hi - 200, one ? lo + 200 : mid + 100] : [lo + 200, one ? hi - 200 : mid - 100];
      marks.push(strip(w.path, a.dir === 1 ? a.s + s : a.s - s - 400, a.dir === 1 ? a.s + s + 400 : a.s - s, o0, o1));
    }
    for (const [bit, side] of [[1, -1], [2, 1]] as const) {
      if (!(park & bit) || w.width < BAY + 2500) continue;
      const block: [number, number][] = [[-1, 500], [w.L - 500, w.L + 1], ...arms.map(({ a }): [number, number] => (a.dir === 1 ? [a.s - 1, a.s + a.stop + 5000] : [a.s - a.stop - 5000, a.s + 1])), ...onWay[i].map((c): [number, number] => [c.s - c.d / 2 - 5000, c.s + c.d / 2 + 5000])];
      for (const q of drives) { const on = nearestOn(w.path, q); if (on.d < w.width / 2 + 200 && Math.sign(cross(alongPath(w.path, on.s).u, sub(q, on.q))) === side) block.push([on.s - 2600, on.s + 2600]); }
      const edge = side * (w.width / 2), line = side * (w.width / 2 - BAY);
      for (const [a, b] of free(w.L, block)) {
        const n = Math.floor((b - a) / BAY_L);
        if (n < 1) continue;
        const s0 = a + (b - a - n * BAY_L) / 2;
        marks.push(strip(w.path, s0, s0 + n * BAY_L, line + 50, line - 50));
        for (let k = 0; k <= n; k++) marks.push(strip(w.path, s0 + k * BAY_L - 50, s0 + k * BAY_L + 50, edge - side * 60, line));
        for (let k = 0; k < n; k++) {
          const at = alongPath(w.path, s0 + (k + 0.5) * BAY_L);
          bays.push({ p: add(at.q, mul(perpL(at.u), side * (w.width / 2 - BAY / 2))), rot: (Math.atan2(at.u.y, at.u.x) * 180) / Math.PI, side: side === 1 ? 'left' : 'right' });
        }
      }
    }
    return { marks, bays };
  }

  // ---- the streets, each with its own share ----
  const laneAreas = lanes.map((l, i) => union([ribbon(lanePaths[i], l.width)]));
  const strips: Region[] = [], rampAreas: Region[] = [];
  const kerbs = new Map<string, Kerb[]>(), ramps = new Map<string, Ramp[]>(), laneRamps = new Map<string, Ramp[]>();
  const put = <T,>(m: Map<string, T[]>, id: string, x: T) => { if (!m.has(id)) m.set(id, []); m.get(id)!.push(x); };
  kerbChains.forEach((c, i) => {
    const it = items.find((t) => t.id === c.owner)!;
    const k = kerbOf(c, lows[i], it.drop, Math.max(500, Math.min(RAMP_D, it.walk - KERB - 300)));
    put(kerbs, c.owner, k.kerb);
    const L = polylineLength(c.pts);
    for (const [a, b] of c.closed ? [[0, L / 2], [L / 2, L]] : [[0, L]]) strips.push({ outer: strip(c.pts, a, b, 0, -KERB), holes: [] });
    for (const r of k.ramps) { rampAreas.push({ outer: r.ramp.outline, holes: [] }); if (r.lane) put(laneRamps, r.lane, r.ramp); else put(ramps, c.owner, r.ramp); }
  });
  const outer = chains(unionOf(items.flatMap((t) => t.full)), (p) => {
    let best = items[0], d = Infinity;
    for (const t of items) { const e = Math.abs(t.edge(p) - Math.max(t.walk, t.drop > 0 ? KERB : 0)); if (e < d) { d = e; best = t; } }
    return best.id;
  });
  const before: Region[] = [], beforeRoad: Region[] = [];
  const cutWalk = [...all, ...islands, ...strips, ...rampAreas, ...laneAreas.flat()];
  items.forEach((t, i) => {
    const w = i >= rounds.length ? ways[i - rounds.length] : null;
    net.streets.set(t.id, {
      id: t.id, drop: t.drop,
      carriage: subtractOf(t.road, beforeRoad).flatMap(withoutHoles),
      walks: t.walk > 0 ? subtractOf(t.full, [...cutWalk, ...before]).flatMap(withoutHoles) : [],
      kerbs: kerbs.get(t.id) ?? [], ramps: ramps.get(t.id) ?? [],
      outer: outer.filter((c) => c.owner === t.id).map((c) => ({ pts: c.pts, closed: c.closed })),
      island: w ? null : rounds[i].island > 500 ? circle(rounds[i].c, rounds[i].island) : null,
      ...(w ? paintOf(w, i - rounds.length) : { marks: [], bays: [] }),
    });
    beforeRoad.push(...t.road);
    if (t.walk > 0) before.push(...t.full);
  });
  lanes.forEach((l, i) => net.lanes.set(l.id, { paving: subtractOf(laneAreas[i], [...all, ...strips, ...rampAreas, ...laneAreas.slice(0, i).flat()]).flatMap(withoutHoles), ramps: laneRamps.get(l.id) ?? [] }));
  for (const n of nodes) if (n.arms.some((a) => a.stop > 0)) net.noParking.push({ c: n.p, r: Math.max(0, ...n.arms.map((a) => a.stop)) + 8000 });
  return net;
}

// ------------------------------------------------------------------ from the elements of a site

const KINDS = new Set(['road', 'roundabout', 'street-shared', 'crosswalk', 'curb-ramp']);
/** Elements that take part in the network of streets. */
export const isStreet = (kind: string) => KINDS.has(kind);

const kept: { key: string; net: StreetNet }[] = [];
/** The network of the streets among these elements; null when there is none. The last few are kept. */
export function streetsOf(all: SiteElement[]): StreetNet | null {
  const els = all.filter((e) => isStreet(e.kind));
  if (!els.some((e) => e.kind === 'road' || e.kind === 'roundabout' || e.kind === 'street-shared')) return null;
  const key = JSON.stringify(els.map((e) => [e.id, e.kind, e.geom, e.params]));
  const old = kept.find((k) => k.key === key);
  if (old) return old.net;
  const at = (e: SiteElement) => (e.geom.type === 'point' ? e.geom : { p: v2(0, 0), rot: 0 });
  const of = (kind: string, geom: SiteElement['geom']['type']) => els.filter((e) => e.kind === kind && e.geom.type === geom);
  const net = streetNet({
    streets: of('road', 'line').map((e) => ({ id: e.id, path: elementPath(e), width: prm(e, 'width'), walk: prm(e, 'sidewalk'), curb: prm(e, 'curbH'), lanes: prm(e, 'lanes'), park: prm(e, 'park') })),
    rounds: of('roundabout', 'point').map((e) => ({ id: e.id, c: at(e).p, r: prm(e, 'dia') / 2, island: prm(e, 'island') / 2, walk: prm(e, 'sidewalk'), curb: prm(e, 'curbH') })),
    lanes: of('street-shared', 'line').map((e) => ({ id: e.id, path: elementPath(e), width: prm(e, 'width') })),
    crossings: of('crosswalk', 'point').map((e) => ({ id: e.id, c: at(e).p, rot: at(e).rot, w: prm(e, 'w'), d: prm(e, 'd') })),
    ramps: of('curb-ramp', 'point').map((e) => ({ id: e.id, c: at(e).p, w: prm(e, 'w') })),
  });
  kept.unshift({ key, net });
  if (kept.length > 4) kept.pop();
  return net;
}

/** Shortest way from a point to lines, and the direction of the nearest piece (degrees). */
function toLines(p: Vec2, lines: { pts: Vec2[]; closed: boolean }[]): { d: number; dir: number } {
  let d = Infinity, dir = 0;
  for (const { pts, closed } of lines) for (let i = 0; i + (closed ? 0 : 1) < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], h = closestOnSegment(p, a, b);
    if (h.d < d) { d = h.d; dir = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI; }
  }
  return { d, dir };
}
/** The sidewalk under a point: how far its kerb and its outer edge are, and which way it runs (degrees); null where there is none. */
export function sidewalkAt(net: StreetNet, p: Vec2): { kerb: number; edge: number; dir: number } | null {
  const all = [...net.streets.values()];
  if (!all.some((s) => s.walks.some((w) => pointInPoly(p, w)))) return null;
  const k = toLines(p, all.flatMap((s) => s.kerbs)), o = toLines(p, all.flatMap((s) => s.outer));
  return { kerb: k.d, edge: o.d, dir: k.d < Infinity ? k.dir : o.dir };
}
/** Room for something to stand on a sidewalk (a tree, a lamp): not at its edge, not on a lowered kerb and not at a crossing. */
export function freeToStand(net: StreetNet, p: Vec2, toKerb: number, clear: number): boolean {
  const w = sidewalkAt(net, p);
  if (!w || w.kerb < toKerb) return false;
  const near = (poly: Vec2[]) => pointInPoly(p, poly) || toLines(p, [{ pts: poly, closed: true }]).d < clear;
  for (const s of net.streets.values()) if (s.ramps.some((r) => near(r.outline))) return false;
  for (const l of net.lanes.values()) if (l.paving.some(near) || l.ramps.some((r) => near(r.outline))) return false;
  return true;
}
