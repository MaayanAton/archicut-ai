// Sections and elevations of a building, computed from the model's real solids.
//
// A section is a vertical plane through the plan line a→b. Every solid the plane cuts is returned as its exact cut
// shape (walls with their openings, slabs with their holes, stairs, roofs, furniture). Everything seen beyond the
// plane, up to the chosen depth, is returned as its silhouette, sorted far to near so nearer solids hide farther ones.
// An elevation cuts nothing and shows everything beyond the line.
// Section coordinates: s = horizontal distance along the drawing (to the viewer's right), z = level. mm.

import { type Vec2, v2 } from '../geometry/vec';
import { clipHalfPlane, convexHull, dot, lerp, mul, norm, perpL, segmentInsideIntervals, sub } from '../site/poly';
import { linAt, type Lin } from '../site/prims';
import { resolveFinish } from '../materials/finish';
import { roofKind, TILE } from '../materials/roofTile';
import { boxesMeet } from '../geometry/polybool';
import { joinFlat } from './flatFaces';
import { sunkHole, sunkOutline } from './sunken';
import type { BldSection, BuildingData } from './types';
import { sortedLevels, type BPrim, type BRole, type BuildingModel, type SolidType } from './model';

export interface SPt { s: number; z: number }
export interface SShape {
  id: string; type: SolidType; role: BRole; color: string; poly: SPt[]; depth: number;
  /** 6.1: a piece of a curved surface: drawn without its own edges. */
  smooth?: boolean;
  /** 6.1: an edge of a curved surface (its outline, a crease): poly has two points. */
  line?: boolean;
  /** 6.1: openings in it (the frame of a roof window seen from the front). */
  holes?: SPt[][];
  /** 6.1: a face parallel to the drawing. */
  flat?: boolean;
  /** 6.1: when it joins other pieces in the same plane: the edges to draw (not those between the pieces) and its real corners. */
  lines?: SPt[][];
  corners?: SPt[];
  /** 6.1: the tiles of a sloped roof that looks at the viewer. */
  tiles?: TileLines;
}
/** 6.1: lines along the courses of roof tiles and lines up the slope, each with its pieces, and the distance between two of them as drawn, mm. */
export interface TileLines { across: [SPt, SPt][][]; up: [SPt, SPt][][]; da: number; du: number }

export interface BSectionResult {
  L: number;
  cut: SShape[];
  beyond: SShape[];
  levels: { z: number; name: string }[];
  /** Heights of openings the plane passes through. */
  openings: { s: number; z0: number; z1: number }[];
  ground: number;
  /** 6.1: where the cut passes through a sunken pool or tub: the earth is open there, down to z. */
  pits: { s0: number; s1: number; z: number }[];
  zMin: number;
  zMax: number;
  sMin: number;
  sMax: number;
  cutIds: string[];
}

interface Frame { a: Vec2; L: number; u: Vec2; n: Vec2; side: 1 | -1 }

const frameOf = (sec: BldSection): Frame => {
  const L = Math.hypot(sec.b.x - sec.a.x, sec.b.y - sec.a.y);
  const u = norm(sub(sec.b, sec.a));
  return { a: sec.a, L, u, n: mul(perpL(u), sec.side), side: sec.side };
};
const sOf = (f: Frame, p: Vec2) => { const along = dot(sub(p, f.a), f.u); return f.side === 1 ? along : f.L - along; };
const dOf = (f: Frame, p: Vec2) => dot(sub(p, f.a), f.n);
const sAtT = (f: Frame, t: number) => (f.side === 1 ? t * f.L : (1 - t) * f.L);

/** Parts of a→b inside the polygon and outside all its holes. */
function insideWithHoles(a: Vec2, b: Vec2, poly: Vec2[], holes: Vec2[][] = []): [number, number][] {
  let iv = segmentInsideIntervals(a, b, poly);
  for (const h of holes) {
    const hi = segmentInsideIntervals(a, b, h);
    const next: [number, number][] = [];
    for (const [s0, s1] of iv) {
      let cur: [number, number][] = [[s0, s1]];
      for (const [h0, h1] of hi) cur = cur.flatMap(([x0, x1]) => {
        if (h1 <= x0 || h0 >= x1) return [[x0, x1] as [number, number]];
        const o: [number, number][] = [];
        if (h0 > x0) o.push([x0, h0]);
        if (h1 < x1) o.push([h1, x1]);
        return o;
      });
      next.push(...cur);
    }
    iv = next;
  }
  return iv.filter(([x0, x1]) => x1 - x0 > 1e-9);
}

function cutPrim(f: Frame, pr: BPrim): SPt[][] {
  const end = v2(f.a.x + f.u.x * f.L, f.a.y + f.u.y * f.L);
  if (pr.t === 'prism') {
    return insideWithHoles(f.a, end, pr.poly, pr.holes).map(([t0, t1]) => {
      const P0 = lerp(f.a, end, t0), P1 = lerp(f.a, end, t1);
      const s0 = sAtT(f, t0), s1 = sAtT(f, t1);
      return [{ s: s0, z: linAt(pr.z0, P0) }, { s: s1, z: linAt(pr.z0, P1) }, { s: s1, z: linAt(pr.z1, P1) }, { s: s0, z: linAt(pr.z1, P0) }];
    });
  }
  const dc = dOf(f, pr.c), along = dot(sub(pr.c, f.a), f.u);
  if (Math.abs(dc) >= pr.r || along < -pr.r || along > f.L + pr.r) return [];
  const w = Math.sqrt(pr.r * pr.r - dc * dc), sc = sOf(f, pr.c);
  const a = Math.max(0, sc - w), b = Math.min(f.L, sc + w);
  if (b <= a) return [];
  return [[{ s: a, z: pr.z0 }, { s: b, z: pr.z0 }, { s: b, z: pr.z1 }, { s: a, z: pr.z1 }]];
}

function clipS(poly: Vec2[], L: number): Vec2[] {
  let p = clipHalfPlane(poly, v2(0, 0), v2(1, 0));
  if (p.length) p = clipHalfPlane(p, v2(L, 0), v2(-1, 0));
  return p;
}

function beyondPrim(f: Frame, pr: BPrim, depth: number, from: number): { poly: SPt[]; depth: number; flat?: boolean } | null {
  if (pr.t === 'prism') {
    let poly = clipHalfPlane(pr.poly, v2(f.a.x + f.n.x * from, f.a.y + f.n.y * from), f.n);
    if (poly.length) poly = clipHalfPlane(poly, v2(f.a.x + f.n.x * depth, f.a.y + f.n.y * depth), mul(f.n, -1));
    if (poly.length < 3) return null;
    const pts: Vec2[] = [];
    for (const q of poly) { const s = sOf(f, q); pts.push(v2(s, linAt(pr.z0, q)), v2(s, linAt(pr.z1, q))); }
    const hull = clipS(convexHull(pts), f.L);
    if (hull.length < 3) return null;
    // How much of it is a face that looks straight at the viewer. A wall that only touches that plane with the corner
    // of its joint is behind the wall whose face lies in it.
    const near = Math.min(...poly.map((q) => dOf(f, q))), at = poly.filter((q) => dOf(f, q) < near + 1).map((q) => sOf(f, q)), all = poly.map((q) => sOf(f, q));
    const front = Math.max(...at) - Math.min(...at), wide = Math.max(...all) - Math.min(...all);
    return { poly: hull.map((q) => ({ s: q.x, z: q.y })), depth: pr.role === 'wall' && front < 1 ? near + 0.02 : near, flat: front >= Math.max(1, wide / 2) };
  }
  const dc = dOf(f, pr.c);
  if (dc + pr.r <= from || dc - pr.r > depth) return null;
  const sc = sOf(f, pr.c);
  const hull = clipS([v2(sc - pr.r, pr.z0), v2(sc + pr.r, pr.z0), v2(sc + pr.r, pr.z1), v2(sc - pr.r, pr.z1)], f.L);
  if (hull.length < 3) return null;
  return { poly: hull.map((q) => ({ s: q.x, z: q.y })), depth: Math.max(0, dc - pr.r) };
}

type Prism = Extract<BPrim, { t: 'prism' }>;

/** 6.1: the tiles of one slope of a roof, in whole numbers as in the 3D view. `prims` are all pieces of that roof. */
function tileLines(f: Frame, prims: BPrim[], pr: BPrim, depth: number, from: number): TileLines | null {
  if (pr.t !== 'prism' || pr.role !== 'roof' || pr.smooth || pr.on || !pr.tex) return null;
  const kind = roofKind(pr.tex.material), T = pr.z1, t = Math.hypot(T.cx, T.cy);
  if (!kind || t < 0.05 || T.cx * f.n.x + T.cy * f.n.y < 0.1 * t) return null;
  const E = v2(T.cx / t, T.cy / t), U = v2(E.y, -E.x), cos = 1 / Math.hypot(1, t), { tw, th } = resolveFinish(pr.tex).spec;
  const slope = prims.flatMap((p) => (p.t === 'prism' && p.role === 'roof' && !p.on && Math.hypot(p.z1.cx - T.cx, p.z1.cy - T.cy) < 1e-3 && Math.abs(linAt(p.z1, p.poly[0]) - linAt(T, p.poly[0])) < 3 ? p.poly : []));
  const us = slope.map((p) => dot(p, U)), es = slope.map((p) => dot(p, E)), u0 = Math.min(...us), e0 = Math.min(...es), wide = Math.max(...us) - u0, long = Math.max(...es) - e0;
  const nu = Math.max(1, Math.round(wide / tw)), ne = Math.max(1, Math.round(long / cos / th)), du = wide / nu, de = long / ne;
  let poly = clipHalfPlane(pr.poly, v2(f.a.x + f.n.x * from, f.a.y + f.n.y * from), f.n);
  if (poly.length) poly = clipHalfPlane(poly, v2(f.a.x + f.n.x * depth, f.a.y + f.n.y * depth), mul(f.n, -1));
  if (poly.length < 3 || nu + ne > 1500) return null;
  const at = (u: number, e: number) => v2(U.x * u + E.x * e, U.y * u + E.y * e), seen = (p: Vec2): SPt => ({ s: Math.max(0, Math.min(f.L, sOf(f, p))), z: linAt(T, p) });
  const line = (a: Vec2, b: Vec2) => segmentInsideIntervals(a, b, poly).map(([p, q]): [SPt, SPt] => [seen(v2(a.x + (b.x - a.x) * p, a.y + (b.y - a.y) * p)), seen(v2(a.x + (b.x - a.x) * q, a.y + (b.y - a.y) * q))]);
  // Tiles laid in bond are drawn by their courses only, metal sheets by their seams only.
  const across = kind === 'seam' ? [] : Array.from({ length: ne - 1 }, (_, i) => line(at(u0 - 1, e0 + (i + 1) * de), at(u0 + wide + 1, e0 + (i + 1) * de)));
  const up = TILE[kind].half ? [] : Array.from({ length: nu - 1 }, (_, i) => line(at(u0 + (i + 1) * du, e0 - 1), at(u0 + (i + 1) * du, e0 + long + 1)));
  return { across, up, da: de * t, du: du * Math.abs(dot(U, f.u)) };
}
/** How a piece set into a sloped face is seen: from outside or from below, and the depth of that face. */
interface Seat { from: 'outside' | 'below'; depth: number }

/** 6.1: windows and bars set into a sloped face are drawn right after that face, else its near edge would hide them.
 *  A face seen edge-on (and a flat roof) needs nothing: what stands above it shows by itself. */
function seatOf(f: Frame, prims: BPrim[], pr: Prism, depth: number, from: number): Seat | null {
  const { T, id } = pr.on!, g = T.cx * f.n.x + T.cy * f.n.y;
  if (Math.abs(g) < 0.02) return null;
  const mine = prims.filter((p): p is Prism => p.t === 'prism' && p.on?.id === id).flatMap((p) => p.poly);
  let near = Infinity;
  for (const p of prims) if (p.t === 'prism' && !p.on && (p.role === 'roof' || p.role === 'glass') && boxesMeet(p.poly, mine)) { const b = beyondPrim(f, p, depth, from); if (b) near = Math.min(near, b.depth); }
  return Number.isFinite(near) ? { from: g > 0 ? 'outside' : 'below', depth: near - 0.02 } : null;
}

/** The visible part of such a piece: what stands above the face, or its opening in the under side. */
function seatedPrim(pr: Prism, from: Seat['from']): Prism | null {
  const { T, U } = pr.on!, along = (l: Lin) => Math.hypot(l.cx - T.cx, l.cy - T.cy) < 1e-6;
  if (from === 'outside') return { ...pr, z0: along(pr.z0) && pr.z0.c < T.c ? T : pr.z0, ...(pr.role === 'finish' ? { holes: undefined } : {}) };
  if (!U) return pr;
  if (pr.role === 'frame' || (pr.role === 'glass' && !pr.smooth && !along(pr.z0))) return null;
  return { ...pr, z0: U, z1: U, holes: undefined };
}

/**
 * 6.1: the edges that a curved surface shows from the side: where it turns away from the viewer, where it ends and
 * where it is creased. Its many small faces show no edges of their own. An edge is drawn just after the faces it
 * belongs to, so nearer faces hide it like everything else.
 */
function curveEdges(f: Frame, prims: BPrim[], depth: number, from: number, seats: Map<string, Seat | null>): { role: BRole; color: string; poly: SPt[]; depth: number; line: true }[] {
  interface E { p: Vec2; q: Vec2; zp: number; zq: number; n: number; faces: { x: number; y: number; z: number; d: number }[]; role: BRole; color: string }
  const edges = new Map<string, E>();
  const k = (p: Vec2, z: number) => `${Math.round(p.x * 2)},${Math.round(p.y * 2)},${Math.round(z * 2)}`;
  for (const pr of prims) {
    if (pr.t !== 'prism' || !pr.smooth || pr.role === 'frame' || pr.poly.length < 3) continue;
    const seat = pr.on ? seats.get(pr.on.id) : null;
    if (seat?.from === 'below' || (seat && pr.role !== 'glass')) continue;
    const near = seat ? seat.depth : Math.min(...pr.poly.map((q) => dOf(f, q)));
    if (near > depth || Math.max(...pr.poly.map((q) => dOf(f, q))) < from) continue;
    for (const [face, l] of pr.open === 'sheet' ? [[1, pr.z1] as const] : [[1, pr.z1] as const, [-1, pr.z0] as const]) {
      const len = Math.hypot(l.cx, l.cy, 1), nn = { x: (-l.cx / len) * face, y: (-l.cy / len) * face, z: face / len, d: near };
      pr.poly.forEach((p, i) => {
        const q = pr.poly[(i + 1) % pr.poly.length], zp = linAt(l, p), zq = linAt(l, q), a = `${face}${k(p, zp)}`, b = `${face}${k(q, zq)}`;
        if (a === b) return;
        const key = a < b ? `${a}|${b}` : `${b}|${a}`, e = edges.get(key);
        if (e) { e.n++; e.faces.push(nn); } else edges.set(key, { p, q, zp, zq, n: 1, faces: [nn], role: pr.role, color: pr.color });
      });
    }
  }
  const out: { role: BRole; color: string; poly: SPt[]; depth: number; line: true }[] = [];
  /** Lines that fall on one another (both ends of a vault, seen along it): only the nearest is kept. */
  const seen = new Map<string, number>();
  for (const e of edges.values()) {
    const [a, b] = e.faces;
    const turn = b ? (a.x * f.n.x + a.y * f.n.y) * (b.x * f.n.x + b.y * f.n.y) < -1e-9 : true;
    const crease = b ? a.x * b.x + a.y * b.y + a.z * b.z < 0.82 : true;
    if (!turn && !crease) continue;
    const d = Math.min(dOf(f, e.p), dOf(f, e.q));
    if (d < from || d > depth) continue;
    const ln = { role: e.role, color: e.color, poly: [{ s: sOf(f, e.p), z: e.zp }, { s: sOf(f, e.q), z: e.zq }], depth: Math.min(...e.faces.map((x) => x.d)) - 0.01, line: true as const };
    const ends = ln.poly.map((q) => `${Math.round(q.s)},${Math.round(q.z)}`).sort(), same = seen.get(ends.join('|'));
    if (ends[0] === ends[1]) continue;
    if (same === undefined) { seen.set(ends.join('|'), out.length); out.push(ln); } else if (ln.depth < out[same].depth) out[same] = ln;
  }
  return out;
}

/** 4.0: a wall with designed faces shows, in elevations, the colour of the face that looks at the viewer. */
function faceColor(pr: BPrim, f: Frame): string {
  if (pr.role === 'roof' && pr.tex && roofKind(pr.tex.material)) return pr.tex.color;
  if (pr.t !== 'prism' || !pr.sideTex || !pr.side) return pr.color;
  const k = dot(pr.sideTex.n, f.n);
  return k < -0.3 ? pr.side.L : k > 0.3 ? pr.side.R : pr.color;
}

export function computeBSection(d: BuildingData, m: BuildingModel, sec: BldSection): BSectionResult | null {
  const f = frameOf(sec);
  if (f.L < 1) return null;
  const depth = Math.max(0, sec.depth);
  const cut: SShape[] = [], beyond: SShape[] = [];
  const cutIds = new Set<string>();
  const isSection = sec.mode === 'section';
  for (const so of m.solids) {
    if (!sec.showFurniture && so.type === 'furniture') continue;
    if (so.type === 'room') continue; // floor finishes are part of the slab line
    const seats = new Map<string, Seat | null>();
    for (const pr of so.prims) {
      if (isSection) {
        const cs = cutPrim(f, pr);
        for (const poly of cs) cut.push({ id: so.id, type: so.type, role: pr.role, color: pr.color, poly, depth: 0, flat: true, ...(pr.t === 'prism' && pr.smooth ? { smooth: true } : {}) });
        if (cs.length) cutIds.add(so.id);
      }
      // Beyond: what lies behind the plane (for a section, starting just behind the cut).
      let seat: Seat | null = null, q: BPrim | null = pr;
      if (pr.t === 'prism' && pr.on) {
        if (!seats.has(pr.on.id)) seats.set(pr.on.id, seatOf(f, so.prims, pr, depth, isSection ? 0.5 : -1e9));
        seat = seats.get(pr.on.id)!;
        if (seat) q = seatedPrim(pr, seat.from);
      }
      const b = q && beyondPrim(f, q, depth, isSection ? 0.5 : -1e9);
      if (!b || !q) continue;
      const holes = seat && q.t === 'prism' && q.holes ? { holes: q.holes.map((h) => h.map((x) => ({ s: sOf(f, x), z: linAt((q as Prism).z1, x) }))) } : {};
      const tiles = so.type === 'roof' ? tileLines(f, so.prims, pr, depth, isSection ? 0.5 : -1e9) : null;
      beyond.push({ id: so.id, type: so.type, role: pr.role, color: faceColor(pr, f), poly: b.poly, ...(tiles ? { tiles } : {}), depth: seat ? seat.depth : b.depth, ...(pr.t === 'prism' && pr.smooth && !(seat && pr.role !== 'glass') ? { smooth: true } : {}), ...(b.flat && !seat ? { flat: true } : {}), ...holes });
    }
    if (so.prims.some((p) => p.t === 'prism' && p.smooth)) beyond.push(...curveEdges(f, so.prims, depth, isSection ? 0.5 : -1e9, seats).map((e) => ({ id: so.id, type: so.type, ...e })));
  }
  // Far to near. Pieces at the same depth keep the order of the model (a tub is drawn over the floor it is set into).
  const step = (c: SShape) => Math.round(c.depth * 50);
  beyond.sort((p, q) => step(q) - step(p));
  joinFlat(beyond, (c) => `${c.type}|${c.role}|${c.color}`);
  joinFlat(cut, (c) => `${c.type}|${c.role}`);
  // Openings the plane passes through: heights for the dimensions.
  const end = v2(f.a.x + f.u.x * f.L, f.a.y + f.u.y * f.L);
  const openings: BSectionResult['openings'] = [];
  if (isSection) for (const lm of m.levels) for (const wm of lm.walls) for (const om of wm.openings) {
    const t = wm.w.thickness;
    const A = wm.w.a;
    const rect = [0, 1, 2, 3].map((i) => v2(A.x + om.u.x * (i === 0 || i === 3 ? om.s0 : om.s1) + om.n.x * (i < 2 ? -t / 2 : t / 2), A.y + om.u.y * (i === 0 || i === 3 ? om.s0 : om.s1) + om.n.y * (i < 2 ? -t / 2 : t / 2)));
    const iv = segmentInsideIntervals(f.a, end, rect);
    if (!iv.length) continue;
    const s = (sAtT(f, iv[0][0]) + sAtT(f, iv[0][1])) / 2;
    const z0 = lm.level.elevation + om.o.sill;
    openings.push({ s, z0, z1: z0 + om.o.height });
  }
  const pits: BSectionResult['pits'] = [];
  if (isSection && sec.showFurniture) for (const fu of d.furniture) {
    if (!cutIds.has(fu.id) || fu.elev >= 100) continue;
    const o = sunkOutline(fu), lv = d.levels.find((l) => l.id === fu.levelId);
    if (!o || !lv) continue;
    const z = lv.elevation + fu.elev - sunkHole(fu)!.depth;
    if (z < d.groundLevel) for (const [t0, t1] of segmentInsideIntervals(f.a, end, o)) { const p = sAtT(f, t0), q = sAtT(f, t1); pits.push({ s0: Math.min(p, q), s1: Math.max(p, q), z }); }
  }
  const all = [...cut, ...beyond];
  let zMin = d.groundLevel, zMax = d.groundLevel + 1000, sMin = f.L, sMax = 0;
  for (const c of all) for (const q of c.poly) { zMin = Math.min(zMin, q.z); zMax = Math.max(zMax, q.z); sMin = Math.min(sMin, q.s); sMax = Math.max(sMax, q.s); }
  if (sMax < sMin) { sMin = 0; sMax = f.L; }
  const levels = sortedLevels(d).map((l) => ({ z: l.elevation, name: l.name }));
  return { L: f.L, cut, beyond, levels, openings, ground: d.groundLevel, pits, zMin, zMax, sMin, sMax, cutIds: [...cutIds] };
}

/** Section letter for a new section: A, B, C... skipping letters already used. */
export function nextBSectionLabel(list: BldSection[]) {
  const used = new Set(list.map((s) => s.label));
  for (const c of 'ABCDEFGHJKLMNPQRSTUVWXYZ') if (!used.has(c)) return c;
  return `S${list.length + 1}`;
}

/** Elevation line for a side of the building: outside the plan bounds, looking at the building. */
export function elevationLine(box: { minX: number; minY: number; maxX: number; maxY: number }, dir: 'south' | 'north' | 'east' | 'west'): { a: Vec2; b: Vec2; side: 1 | -1 } {
  const m = 3000;
  const { minX, minY, maxX, maxY } = box;
  // side 1 = looking to the left of a→b.
  if (dir === 'south') return { a: v2(minX - m, minY - m), b: v2(maxX + m, minY - m), side: 1 };
  if (dir === 'north') return { a: v2(maxX + m, maxY + m), b: v2(minX - m, maxY + m), side: 1 };
  if (dir === 'east') return { a: v2(maxX + m, minY - m), b: v2(maxX + m, maxY + m), side: 1 };
  return { a: v2(minX - m, maxY + m), b: v2(minX - m, minY - m), side: 1 };
}
