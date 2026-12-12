// The building model: everything the plans, the 3D view, the sections, the tables and the sheets need, computed from
// the project data in one place. There is no separate decorative model: every view reads these solids.

import { type Vec2, v2 } from '../geometry/vec';
import { add, closestOnSegment, clipHalfPlane, dist, dot, mul, norm, perpL, pointInPoly, polyArea, polylineLength, rotatePt, segmentQuads, sub } from '../site/poly';
import { flat, linAlong, type Lin } from '../site/prims';
import type { BuildingData, Column, FloorFinish, Furniture, Level, Opening, Phase, Room, Slab, ViewState, Wall, WallZone } from './types';
import { effectiveZones } from './surfaces';
import { isRich, patternAnchor, richFinish, type FinishLike } from '../materials/finish';
import { mat } from '../materials/catalog';

/** Textures with a direction (wood grain, stone slabs), turned to follow the long side of furniture parts. */
const DIRECTIONAL = /^(woodgrain|slab-)/;
import { faceFrame, faceRange, holeAt, wallCells, zoneRects, type HoleSpan } from './wall4';
import { faceAt, faceNet, graphFaces, grossOutlines, wallGraph, wallOutlines, type Face } from './geom';
import { checkWallOpenings, openingDef, wallLength, type OpeningDef } from './openings';
import { stairGeom, type StairGeom } from './stairs';
import { roofGeom, type RoofGeom } from './roofs';
import { furn, itemParts, partColor, type Part } from './furniture';

export type BRole = 'wall' | 'slab' | 'ceiling' | 'roof' | 'stair' | 'furniture' | 'glass' | 'frame' | 'leaf' | 'column' | 'beam' | 'finish' | 'railing' | 'lamp' | 'screen';

/**
 * A solid piece. 4.0 adds optional texture fields: tex (a finish on all faces), sideTex (finishes of the two faces of
 * a wall, by the direction of their normal). Without them a piece keeps its plain 3.0 colour.
 */
export type BPrim =
  | { t: 'prism'; poly: Vec2[]; holes?: Vec2[][]; z0: Lin; z1: Lin; color: string; role: BRole; side?: { n: Vec2; L: string; R: string }; floor?: FloorFinish; tex?: FinishLike; sideTex?: { n: Vec2; L?: FinishLike; R?: FinishLike }; /** 5.0: direction of a wood grain or slab texture on the top, degrees (sides follow the long edge). */ grain?: number; /** 5.0: top / bottom face left out (bands of a curtain). */ open?: 'top' | 'bottom' | 'both'; /** 6.0: glass type of a glass piece. */ gt?: string }
  | { t: 'cyl'; c: Vec2; r: number; z0: number; z1: number; color: string; role: BRole; tex?: FinishLike };

/** A light of the 3D scene (4.0). decorative lights are drawn but do not light the scene. */
export interface SceneLight { id: string; levelId: string; x: number; y: number; z: number; color: string; power: number; type: 'point' | 'spot' | 'strip'; decorative: boolean }

export type SolidType = 'wall' | 'opening' | 'room' | 'slab' | 'ceiling' | 'stair' | 'roof' | 'furniture' | 'column' | 'beam';

export interface BSolid { id: string; type: SolidType; levelId: string; phase: Phase; prims: BPrim[] }

export interface OpeningModel { o: Opening; def: OpeningDef; wall: Wall; s0: number; s1: number; u: Vec2; n: Vec2 }

export interface WallModel { w: Wall; outline: Vec2[]; pieces: Vec2[][]; height: number; length: number; openings: OpeningModel[]; /** 5.0: zones as drawn (room zones at their room's current extents). */ zones: WallZone[] }

export interface RoomModel { room: Room; net: Vec2[] | null; area: number; perimeter: number; center: Vec2 }

export interface LevelModel {
  level: Level;
  walls: WallModel[];
  faces: Face[];
  rooms: RoomModel[];
  gross: Vec2[][];
  grossArea: number;
  netArea: number;
  stairs: { id: string; g: StairGeom }[];
  roofs: { id: string; g: RoofGeom }[];
}

export interface BuildingModel {
  levels: LevelModel[];
  solids: BSolid[];
  lights: SceneLight[];
  warnings: { id: string; msg: string }[];
  state: ViewState;
}

/** Is an element of this phase shown in this view state? Projects that are not renovations show everything. */
export function inState(phase: Phase, state: ViewState, renovation: boolean): boolean {
  if (!renovation) return true;
  // The demolition plan is the existing state with the parts to be removed marked; new work is not shown in it.
  if (state === 'existing' || state === 'demolition') return phase !== 'new';
  if (state === 'proposed') return phase !== 'demolish';
  return true;
}

/** The state used by solids (3D, sections): the existing building or the proposal. */
export const solidState = (s: ViewState): 'existing' | 'proposed' => (s === 'existing' || s === 'demolition' ? 'existing' : 'proposed');

export const roomInState = (r: Room, state: ViewState, renovation: boolean) =>
  !renovation || r.state === 'all' || r.state === (solidState(state) === 'existing' ? 'existing' : 'proposed');

export const wallHeight = (w: Wall, l: Level) => w.height ?? l.ceilingHeight;

export function levelOf(d: BuildingData, id: string): Level {
  return d.levels.find((l) => l.id === id) ?? d.levels[0];
}

/** Levels sorted from the lowest. */
export const sortedLevels = (d: BuildingData) => [...d.levels].sort((a, b) => a.elevation - b.elevation);

function wallFrame(w: Wall) { const u = norm(sub(w.b, w.a)); return { u, n: perpL(u) }; }

/** Pieces of a wall outline between s0 and s1 along its axis (s measured from a). */
function clipRange(poly: Vec2[], w: Wall, s0: number | null, s1: number | null): Vec2[] {
  const { u } = wallFrame(w);
  let p = poly;
  if (s0 !== null) p = clipHalfPlane(p, add(w.a, mul(u, s0)), u);
  if (s1 !== null && p.length) p = clipHalfPlane(p, add(w.a, mul(u, s1)), mul(u, -1));
  return p.length >= 3 ? p : [];
}

const rectPoly = (c: Vec2, u: Vec2, n: Vec2, s0: number, s1: number, t0: number, t1: number): Vec2[] => [
  add(c, add(mul(u, s0), mul(n, t0))), add(c, add(mul(u, s1), mul(n, t0))), add(c, add(mul(u, s1), mul(n, t1))), add(c, add(mul(u, s0), mul(n, t1))),
];

/** Heights (absolute) of a piece from s0 to s1 along u from c: flat when both ends agree, else linear along the piece. */
function zPair(c: Vec2, u: Vec2, s0: number, s1: number, a0: number, a1: number): Lin {
  return Math.abs(a0 - a1) < 0.01 ? flat(a0) : linAlong(add(c, mul(u, s0)), add(c, mul(u, s1)), a0, a1);
}

/** Is an element shown (not hidden, and its layer visible)? */
export function shownEl(d: BuildingData, x: { hidden?: boolean; layer?: string }): boolean {
  if (x.hidden) return false;
  if (!x.layer || !d.layers?.length) return true;
  const l = d.layers.find((q) => q.id === x.layer);
  return !l || l.visible;
}

/** Colour of a light from its temperature setting. */
export function lightColor(temp: string | undefined): string {
  if (!temp || temp === 'warm') return '#ffd7a8';
  if (temp === 'neutral') return '#fff1de';
  if (temp === 'cold') return '#e3ecff';
  return /^#[0-9a-f]{6}$/i.test(temp) ? temp : '#ffd7a8';
}

function openingSolids(om: OpeningModel, base: number, t: number): BPrim[] {
  const { o, def, wall, s0, s1, u, n } = om;
  const out: BPrim[] = [];
  const A = wall.a;
  const z0 = base + o.sill, z1 = base + o.sill + o.height;
  const variant = o.variant;
  // An arched passage or a niche is only a hole: no frame, no leaf.
  if (variant === 'passage' || variant === 'niche') return decoFrame(om, base, t, out);
  const fw = variant === 'protected' ? 90 : Math.max(20, Math.min(150, o.frameW ?? 50)); // frame width (6.0: per opening)
  // 6.0: glass pieces carry the opening's glass type (clear when not set).
  const gt = o.glassType && o.glassType !== 'clear' ? { gt: o.glassType } : {};
  const P = (poly: Vec2[], a: number, b: number, role: BRole, color: string) => out.push({ t: 'prism', poly, z0: flat(a), z1: flat(b), role, color, ...(role === 'glass' ? gt : {}) });
  const fd = Math.min(t, variant === 'protected' ? t : 80); // frame depth
  const leafColor = o.leaf ?? o.color, glassColor = o.glass ?? '#a9cde0';
  const curve = holeAt(o);
  if (curve) return curvedOpening(om, base, t, curve, fw, fd, out);
  // Frame: two jambs and a head (and a sill bar for windows).
  P(rectPoly(A, u, n, s0, s0 + fw, -fd / 2, fd / 2), z0, z1, 'frame', o.color);
  P(rectPoly(A, u, n, s1 - fw, s1, -fd / 2, fd / 2), z0, z1, 'frame', o.color);
  P(rectPoly(A, u, n, s0, s1, -fd / 2, fd / 2), z1 - fw, z1, 'frame', o.color);
  if (!def.door) P(rectPoly(A, u, n, s0, s1, -fd / 2, fd / 2), z0, z0 + fw, 'frame', o.color);
  const i0 = s0 + fw, i1 = s1 - fw, top = z1 - fw, bot = def.door ? z0 : z0 + fw;
  const side = o.side === 'L' ? 1 : -1;
  const leafT = variant === 'protected' ? 70 : 40;
  if (variant === 'barn') {
    // Barn door: one leaf hanging on the face, slid open beside the opening, and its rail above.
    const w = s1 - s0, open = o.hinge === 'start' ? -1 : 1;
    const a0 = open > 0 ? s1 - 60 : s0 - w + 60, a1 = a0 + w + 60;
    const off = (side * t) / 2;
    P(rectPoly(A, u, n, a0, a1, off + side * 15, off + side * 55), z0 + 10, z1 + 40, 'leaf', leafColor);
    P(rectPoly(A, u, n, Math.min(s0, a0) - 40, Math.max(s1, a1) + 40, off + side * 5, off + side * 25), z1 + 60, z1 + 110, 'frame', '#3a3f45');
    return decoFrame(om, base, t, out);
  }
  if (variant === 'pivot') {
    // Pivot door: the leaf turns about an axis near its middle, drawn at 90°.
    const m = i0 + (i1 - i0) * 0.35, len = i1 - i0;
    const c = add(A, mul(u, m));
    P([add(c, mul(n, -len * 0.35)), add(c, mul(n, len * 0.65)), add(add(c, mul(n, len * 0.65)), mul(u, leafT)), add(add(c, mul(n, -len * 0.35)), mul(u, leafT))], bot, top, def.glass ? 'glass' : 'leaf', def.glass ? glassColor : leafColor);
    return decoFrame(om, base, t, out);
  }
  if (def.style === 'swing' || def.style === 'swing2') {
    // Leaves shown open at 90°, towards the swing side, as drawn in the plan.
    const leaves: [number, number][] = def.style === 'swing2' ? [[i0, (i1 - i0) / 2], [i1, -(i1 - i0) / 2]] : o.hinge === 'start' ? [[i0, i1 - i0]] : [[i1, -(i1 - i0)]];
    for (const [h, len] of leaves) {
      const hinge = add(A, add(mul(u, h), mul(n, (side * t) / 2)));
      const dirU = Math.sign(len);
      const poly = [hinge, add(hinge, mul(n, side * Math.abs(len))), add(add(hinge, mul(n, side * Math.abs(len))), mul(u, dirU * leafT)), add(hinge, mul(u, dirU * leafT))];
      P(poly, bot, top, def.glass ? 'glass' : 'leaf', def.glass ? glassColor : leafColor);
    }
  } else if (def.style === 'sliding') {
    const mid = (i0 + i1) / 2;
    P(rectPoly(A, u, n, i0, mid + 40, -20, 20), bot, top, 'leaf', leafColor);
    P(rectPoly(A, u, n, mid - 40, i1, side * 25, side * 65), bot, top, 'leaf', leafColor);
  } else {
    // Windows: glass panes in the middle of the wall; sliding windows have two overlapping sashes.
    const nLeaves = Math.max(0, Math.min(8, Math.round(o.leaves ?? 0)));
    if (nLeaves >= 2 && (def.style === 'window-sliding' || o.fold)) {
      // 6.0: several leaves. Sliding: sashes on alternating tracks, each with its own stiles. Folding: panels in one
      // plane with a slight zig-zag and a stile at every fold.
      const W = i1 - i0, step = W / nLeaves, sw = Math.min(45, fw);
      for (let k = 0; k < nLeaves; k++) {
        const a = i0 + k * step, b = i0 + (k + 1) * step;
        const fold = !!o.fold;
        const off = fold ? (k % 2 ? 6 : -6) : (k % 2 ? 15 : -15);
        const ov = fold ? 0 : 25;
        const sa = Math.max(i0, a - (k > 0 ? ov : 0)), sb = Math.min(i1, b + (k < nLeaves - 1 ? ov : 0));
        P(rectPoly(A, u, n, sa + sw, sb - sw, off - 6, off + 6), bot + sw, top - sw, 'glass', glassColor);
        P(rectPoly(A, u, n, sa, sa + sw, off - 14, off + 14), bot, top, 'frame', o.color);
        P(rectPoly(A, u, n, sb - sw, sb, off - 14, off + 14), bot, top, 'frame', o.color);
        P(rectPoly(A, u, n, sa + sw, sb - sw, off - 14, off + 14), bot, bot + sw, 'frame', o.color);
        P(rectPoly(A, u, n, sa + sw, sb - sw, off - 14, off + 14), top - sw, top, 'frame', o.color);
      }
    } else if (def.style === 'window-sliding' && nLeaves !== 1) {
      const mid = (i0 + i1) / 2;
      P(rectPoly(A, u, n, i0, mid + 30, -22, -8), bot, top, 'glass', glassColor);
      P(rectPoly(A, u, n, mid - 30, i1, 8, 22), bot, top, 'glass', glassColor);
      P(rectPoly(A, u, n, mid - 25, mid + 25, -fd / 2, fd / 2), bot, top, 'frame', o.color);
    } else {
      P(rectPoly(A, u, n, i0, i1, -10, 10), bot, top, 'glass', glassColor);
      if (def.style === 'window') P(rectPoly(A, u, n, (i0 + i1) / 2 - 25, (i0 + i1) / 2 + 25, -fd / 2, fd / 2), bot, top, 'frame', o.color);
    }
    if (variant === 'grid' || (o.divV ?? 0) > 0 || (o.divH ?? 0) > 0) {
      // Decorative glazing bars: a grid of thin bars in the glass plane (6.0: or the number of divisions asked for).
      const nx = variant === 'grid' && !o.divV ? Math.max(1, Math.round((i1 - i0) / 450)) : Math.max(1, Math.round(o.divV ?? 0) + 1);
      const nz = variant === 'grid' && !o.divH ? Math.max(1, Math.round((top - bot) / 450)) : Math.max(1, Math.round(o.divH ?? 0) + 1);
      for (let k = 1; k < nx; k++) { const x = i0 + ((i1 - i0) * k) / nx; P(rectPoly(A, u, n, x - 12, x + 12, -14, 14), bot, top, 'frame', o.color); }
      for (let k = 1; k < nz; k++) { const z = bot + ((top - bot) * k) / nz; P(rectPoly(A, u, n, i0, i1, -14, 14), z - 12, z + 12, 'frame', o.color); }
    }
  }
  if (o.screen) screenSolids(om, t, i0, i1, bot, top, out);
  return decoFrame(om, base, t, out);
}

/**
 * 6.0: an insect screen in the outer part of the opening's reveal (the face opposite the door's swing, which is the
 * outside for openings drawn with the default side). Sliding and pleated screens close from the start of the opening,
 * a roller screen from the top; screenClosed is the part of the opening covered (default 1 = closed).
 */
function screenSolids(om: OpeningModel, t: number, i0: number, i1: number, bot: number, top: number, out: BPrim[]) {
  const { o, wall, u, n } = om;
  const A = wall.a;
  const side = o.side === 'L' ? -1 : 1;
  const d0 = side * (t / 2 - 30), d1 = side * (t / 2 - 24);
  const lo = Math.min(d0, d1), hi = Math.max(d0, d1);
  const k = Math.max(0, Math.min(1, o.screenClosed ?? 1));
  const P = (a: number, b: number, z0: number, z1: number, role: BRole, color: string, l = lo, h = hi) => { if (b - a > 1 && z1 - z0 > 1) out.push({ t: 'prism', poly: rectPoly(A, u, n, a, b, l, h), z0: flat(z0), z1: flat(z1), role, color }); };
  const frame = '#5b6066', mesh = '#2c3135';
  const fl = Math.min(lo, hi) - 8, fh = Math.max(lo, hi) + 8;
  if (o.screen === 'roller') {
    const zc = top - (top - bot) * k;
    P(i0, i1, top - 90, top, 'frame', frame, fl - 20, fh + 20);
    P(i0, i0 + 25, bot, top, 'frame', frame, fl, fh); P(i1 - 25, i1, bot, top, 'frame', frame, fl, fh);
    P(i0 + 25, i1 - 25, zc, top - 90, 'screen', mesh);
    P(i0 + 25, i1 - 25, zc - 30, zc, 'frame', frame, fl, fh);
    return;
  }
  // Fixed, sliding and pleated: a frame around the mesh, which covers the part k of the width.
  P(i0, i1, bot, bot + 25, 'frame', frame, fl, fh); P(i0, i1, top - 25, top, 'frame', frame, fl, fh);
  P(i0, i0 + 25, bot, top, 'frame', frame, fl, fh); P(i1 - 25, i1, bot, top, 'frame', frame, fl, fh);
  const e = o.screen === 'fixed' ? i1 - 25 : i0 + 25 + (i1 - i0 - 50) * k;
  P(i0 + 25, e, bot + 25, top - 25, 'screen', mesh);
  if (o.screen !== 'fixed' && k < 0.99) P(e, e + 30, bot + 25, top - 25, 'frame', frame, fl, fh);
}

/** Decorative frame (architrave) around an opening on both faces of the wall, for the 'deco' variant. */
function decoFrame(om: OpeningModel, base: number, t: number, out: BPrim[]): BPrim[] {
  const { o, wall, s0, s1, u, n } = om;
  if (o.variant !== 'deco') return out;
  const A = wall.a, fw = 120, pr = 25, col = o.color;
  const z0 = base + o.sill, z1 = base + o.sill + o.height;
  const curve = holeAt(o);
  for (const sg of [1, -1]) {
    const t0 = sg > 0 ? t / 2 : -t / 2 - pr, t1 = sg > 0 ? t / 2 + pr : -t / 2;
    if (!curve) {
      out.push({ t: 'prism', poly: rectPoly(A, u, n, s0 - fw, s0, t0, t1), z0: flat(z0), z1: flat(z1 + fw), color: col, role: 'frame' });
      out.push({ t: 'prism', poly: rectPoly(A, u, n, s1, s1 + fw, t0, t1), z0: flat(z0), z1: flat(z1 + fw), color: col, role: 'frame' });
      out.push({ t: 'prism', poly: rectPoly(A, u, n, s0, s1, t0, t1), z0: flat(z1), z1: flat(z1 + fw), color: col, role: 'frame' });
    } else {
      const spring = curve(-(s1 - s0) / 2)[1];
      out.push({ t: 'prism', poly: rectPoly(A, u, n, s0 - fw, s0, t0, t1), z0: flat(z0), z1: flat(spring), color: col, role: 'frame' });
      out.push({ t: 'prism', poly: rectPoly(A, u, n, s1, s1 + fw, t0, t1), z0: flat(z0), z1: flat(spring), color: col, role: 'frame' });
      // The band follows the curve, a little wider than the hole.
      const N = 20, a = (s1 - s0) / 2 + fw, c = (s0 + s1) / 2;
      const ext = { ...o, width: 2 * a, height: o.height + fw, sill: o.sill };
      const outer = holeAt(ext)!;
      for (let i = 0; i < N; i++) {
        const xa = -a + (2 * a * i) / N, xb = -a + (2 * a * (i + 1)) / N;
        const inA = Math.abs(xa) < (s1 - s0) / 2 ? curve(xa)[1] : spring, inB = Math.abs(xb) < (s1 - s0) / 2 ? curve(xb)[1] : spring;
        const ta = Math.max(inA + 1, outer(xa)[1]), tb = Math.max(inB + 1, outer(xb)[1]);
        out.push({ t: 'prism', poly: rectPoly(A, u, n, c + xa, c + xb, t0, t1), z0: zPair(A, u, c + xa, c + xb, base + inA, base + inB), z1: zPair(A, u, c + xa, c + xb, base + ta, base + tb), color: col, role: 'frame' });
      }
    }
  }
  return out;
}

/** Frame, glass and leaves of an arched, round or oval opening: slices that follow the curve of the hole. */
function curvedOpening(om: OpeningModel, base: number, t: number, curve: (x: number) => [number, number], fw: number, fd: number, out: BPrim[]): BPrim[] {
  const { o, def, wall, s0, s1, u, n } = om;
  const A = wall.a, c = (s0 + s1) / 2, N = 18;
  const leafColor = o.leaf ?? o.color, glassColor = o.glass ?? '#a9cde0';
  const roundish = o.shape === 'round' || o.shape === 'oval';
  const S = (sa: number, sb: number, ta: number, tb: number, ba: number, bb: number, za: number, zb: number, role: BRole, color: string) => {
    if (Math.max(za, zb) - Math.min(ba, bb) < 1) return;
    out.push({ t: 'prism', poly: rectPoly(A, u, n, sa, sb, ta, tb), z0: zPair(A, u, sa, sb, base + ba, base + bb), z1: zPair(A, u, sa, sb, base + za, base + zb), color, role, ...(role === 'glass' && o.glassType && o.glassType !== 'clear' ? { gt: o.glassType } : {}) });
  };
  const half = (s1 - s0) / 2;
  // The frame: a band inside the curve (and the jambs up to the springing line of an arch).
  for (let i = 0; i < N; i++) {
    const xa = -half + (2 * half * i) / N, xb = -half + (2 * half * (i + 1)) / N;
    const [ba, ta] = curve(xa), [bb, tb] = curve(xb);
    S(c + xa, c + xb, -fd / 2, fd / 2, ta - fw, tb - fw, ta, tb, 'frame', o.color);
    if (roundish || !def.door) S(c + xa, c + xb, -fd / 2, fd / 2, ba, bb, ba + fw, bb + fw, 'frame', o.color);
  }
  if (!roundish) {
    const spring = curve(-half)[1];
    S(s0, s0 + fw, -fd / 2, fd / 2, o.sill, o.sill, spring, spring, 'frame', o.color);
    S(s1 - fw, s1, -fd / 2, fd / 2, o.sill, o.sill, spring, spring, 'frame', o.color);
  }
  const inner = (x: number): [number, number] => { const [b, tp] = curve(x); return [def.door && !roundish ? b : b + fw, tp - fw]; };
  const i0 = s0 + fw, i1 = s1 - fw;
  const side = o.side === 'L' ? 1 : -1;
  if (def.door && !def.glass && (def.style === 'swing' || def.style === 'swing2')) {
    // Leaves open at 90°: the top of each leaf follows the curve of the part of the hole it closes.
    const leaves: [number, number][] = def.style === 'swing2' ? [[i0, (i1 - i0) / 2], [i1, -(i1 - i0) / 2]] : o.hinge === 'start' ? [[i0, i1 - i0]] : [[i1, -(i1 - i0)]];
    for (const [h, len] of leaves) {
      const hinge = add(A, add(mul(u, h), mul(n, (side * t) / 2)));
      const dirU = Math.sign(len), L = Math.abs(len), dn = mul(n, side), du = mul(u, dirU * 40);
      for (let i = 0; i < N; i++) {
        const da = (L * i) / N, db = (L * (i + 1)) / N;
        const xa = h + dirU * da - c, xb = h + dirU * db - c;
        const [ba, ta] = inner(Math.max(-half + fw, Math.min(half - fw, xa))), [bb, tb] = inner(Math.max(-half + fw, Math.min(half - fw, xb)));
        const pa = add(hinge, mul(dn, da)), pb = add(hinge, mul(dn, db));
        if (Math.max(ta, tb) - Math.min(ba, bb) < 1) continue;
        out.push({ t: 'prism', poly: [pa, pb, add(pb, du), add(pa, du)], z0: zPair(pa, dn, 0, db - da, base + ba, base + bb), z1: zPair(pa, dn, 0, db - da, base + ta, base + tb), color: leafColor, role: 'leaf' });
      }
    }
    return decoFrame(om, base, t, out);
  }
  // Glass (windows, glass doors) or a closed leaf (other doors) filling the hole.
  const glass = def.glass;
  for (let i = 0; i < N; i++) {
    const xa = -half + fw + ((2 * (half - fw)) * i) / N, xb = -half + fw + ((2 * (half - fw)) * (i + 1)) / N;
    const [ba, ta] = inner(xa), [bb, tb] = inner(xb);
    S(c + xa, c + xb, glass ? -10 : -20, glass ? 10 : 20, ba, bb, ta, tb, glass ? 'glass' : 'leaf', glass ? glassColor : leafColor);
  }
  if (o.variant === 'grid' && glass) {
    // Radial and horizontal bars of a fanlight-like grid.
    const spring = roundish ? o.sill + o.height / 2 : curve(-half)[1];
    for (const k of [-0.5, 0, 0.5]) { const x = k * (half - fw); const [b, tp] = inner(x); S(c + x - 12, c + x + 12, -14, 14, b, b, tp, tp, 'frame', o.color); }
    S(i0, i1, -14, 14, spring - 12, spring - 12, spring + 12, spring + 12, 'frame', o.color);
  }
  return decoFrame(om, base, t, out);
}

/**
 * 4.0 / 5.0: the finish of an item's part by its colour slot (1, 2, 3), when the slot has a material; otherwise the
 * item keeps its plain 3.0 colour (undefined). 5.0: the slot's full finish (gloss, size) when it was edited, and a
 * see-through fabric when the item has one. Exported for the detailed 3D models of 6.0.
 */
export function slotFinish(f: Furniture, c: Part['c'], color: string): FinishLike | undefined {
  if (typeof c !== 'number') return undefined;
  const item = furn(f.kind);
  const m = f.mats?.[c - 1];
  const fin = f.fins?.[c - 1];
  let t: FinishLike | undefined = m ? (fin && fin.material === m ? { ...fin, color, v: 4 } : richFinish(m, color)) : undefined;
  // The fabric's transparency (0..90 %) when it was set; otherwise the fabric material's own.
  const clear = f.opt?.clear;
  if (item.sheerSlot === c && typeof clear === 'number') t = { ...(t ?? richFinish('cu-cotton', color)), opacity: Math.max(0.1, Math.min(1, 1 - clear / 100)) };
  return t;
}

function furnitureSolids(f: Furniture, levelZ: number): BPrim[] {
  const item = furn(f.kind);
  const z = levelZ + f.elev;
  const out: BPrim[] = [];
  const T = (x: number, y: number) => rotatePt(v2(f.p.x + x, f.p.y + y), f.rot, f.p);
  const lampOn = !!item.light && (f.light?.on ?? true);
  const lampColor = lampOn ? lightColor(f.light?.temp) : '#d9d5cc';
  // 4.0: materials of the parts by slot (1, 2, 3). Without mats the item keeps its plain 3.0 colours.
  // 5.0: the slot's full finish (gloss, size) when it was edited, and a see-through fabric when the item has one.
  const texOf = (c: Part['c'], color: string): FinishLike | undefined => slotFinish(f, c, color);
  /** 5.0: wood grain and stone slabs run along the long side of each part (and turn with the item). */
  const grainOf = (p: Part, tex: FinishLike | undefined): { grain: number } | {} => {
    if (!tex || !DIRECTIONAL.test(mat(tex.material).pattern)) return {};
    let w = 0, d = 0;
    if (p.t === 'box' || p.t === 'slice') { w = p.x1 - p.x0; d = p.y1 - p.y0; }
    else if (p.t === 'poly') { const xs = p.pts.map((q) => q[0]), ys = p.pts.map((q) => q[1]); w = Math.max(...xs) - Math.min(...xs); d = Math.max(...ys) - Math.min(...ys); }
    return { grain: f.rot + (w >= d ? 0 : 90) };
  };
  for (const p of itemParts(f)) {
    const color = p.c === 'lamp' ? lampColor : partColor(p.c, f.color, f.color2, f.color3);
    const role: BRole = p.c === 'glass' ? 'glass' : p.c === 'lamp' && lampOn ? 'lamp' : 'furniture';
    const tex = texOf(p.c, color);
    const X = tex ? { tex, ...grainOf(p, tex) } : {};
    if (p.t === 'box') {
      if (p.x1 - p.x0 < 0.5 || p.y1 - p.y0 < 0.5 || p.z1 - p.z0 < 0.5) continue;
      out.push({ t: 'prism', poly: [T(p.x0, p.y0), T(p.x1, p.y0), T(p.x1, p.y1), T(p.x0, p.y1)], z0: flat(z + p.z0), z1: flat(z + p.z1), color, role, ...X });
    } else if (p.t === 'cyl') {
      if (p.r > 0 && p.z1 > p.z0) out.push({ t: 'cyl', c: T(p.cx, p.cy), r: p.r, z0: z + p.z0, z1: z + p.z1, color, role, ...X });
    } else if (p.t === 'slice') {
      if (p.x1 - p.x0 < 0.5 || p.y1 - p.y0 < 0.5 || Math.max(p.t0, p.t1) - Math.min(p.b0, p.b1) < 0.5) continue;
      const a = T(p.x0, 0), b = T(p.x1, 0);
      const lin = (za: number, zb: number) => (Math.abs(za - zb) < 0.01 ? flat(z + za) : linAlong(a, b, z + za, z + zb));
      out.push({ t: 'prism', poly: [T(p.x0, p.y0), T(p.x1, p.y0), T(p.x1, p.y1), T(p.x0, p.y1)], z0: lin(p.b0, p.b1), z1: lin(p.t0, p.t1), color, role, ...X });
    } else if (p.pts.length >= 3 && p.z1 - p.z0 > 0.5) {
      const holes = p.holes?.filter((h) => h.length >= 3).map((h) => h.map(([x, y]) => T(x, y)));
      out.push({ t: 'prism', poly: p.pts.map(([x, y]) => T(x, y)), ...(holes?.length ? { holes } : {}), ...(p.open ? { open: p.open } : {}), z0: flat(z + p.z0), z1: flat(z + p.z1), color, role, ...X });
    }
  }
  return out;
}

/**
 * 5.0: a sink item set on a worktop cuts its bowls out of the worktop (and the cabinet) under it, so its bowl is
 * seen in 3D and in sections whatever the worktop material. Only flat parts that hold the whole bowl outline and
 * reach the sink's height are cut; other items are left as they are.
 */
function cutWorktops(items: Furniture[], solids: BSolid[], levelZ: number) {
  const cutters = items.flatMap((f) => {
    const it = furn(f.kind);
    if (!it.cutout) return [];
    const c = it.cutout(f.w, f.d);
    const T = (x: number, y: number) => rotatePt(v2(f.p.x + x, f.p.y + y), f.rot, f.p);
    return [{ id: f.id, z: levelZ + f.elev, depth: c.depth, holes: c.holes.map((h) => h.map(([x, y]) => T(x, y))) }];
  });
  if (!cutters.length) return;
  for (const so of solids) {
    for (const cu of cutters) {
      if (so.id === cu.id) continue;
      so.prims = so.prims.map((pr) => {
        if (pr.t !== 'prism' || pr.z1.cx || pr.z1.cy || pr.z0.cx || pr.z0.cy) return pr;
        const top = pr.z1.c, bot = pr.z0.c;
        if (top < cu.z - cu.depth - 1 || top > cu.z + 2 || bot >= cu.z) return pr;
        const inside = cu.holes.filter((h) => h.every((q) => pointInPoly(q, pr.poly)) && !(pr.holes ?? []).some((e) => h.some((q) => pointInPoly(q, e))));
        return inside.length ? { ...pr, holes: [...(pr.holes ?? []), ...inside] } : pr;
      });
    }
  }
}

/** Plan outline of a furniture item (its footprint rectangle). */
export function furnitureOutline(f: Furniture): Vec2[] {
  return [v2(-f.w / 2, -f.d / 2), v2(f.w / 2, -f.d / 2), v2(f.w / 2, f.d / 2), v2(-f.w / 2, f.d / 2)].map((q) => rotatePt(v2(f.p.x + q.x, f.p.y + q.y), f.rot, f.p));
}

export function columnOutline(c: Column): Vec2[] {
  return [v2(-c.w / 2, -c.d / 2), v2(c.w / 2, -c.d / 2), v2(c.w / 2, c.d / 2), v2(-c.w / 2, c.d / 2)].map((q) => rotatePt(v2(c.p.x + q.x, c.p.y + q.y), c.rot, c.p));
}

/** Room polygon (net) from its seed and the walls, or the drawn polygon. */
function roomNet(room: Room, faces: Face[]): Vec2[] | null {
  if (room.mode === 'manual') return room.pts.length >= 3 ? room.pts : null;
  const f = faceAt(faces, room.seed);
  if (!f) return null;
  const net = faceNet(f);
  return net.length >= 3 ? net : null;
}

const levelSlabZ = (s: Slab, l: Level): [number, number] => {
  const top = l.elevation + s.top;
  if (s.kind === 'ceiling') return [top, top + s.thickness];
  return [top - s.thickness, top];
};

/** 4.0: a room's ceiling design: a finish layer (or a lowered ceiling) and decorative beams, inside the room. */
function ceilingPrims(net: Vec2[], cd: NonNullable<Room['ceiling']>, top: number): BPrim[] {
  const bottom = top - Math.max(0, cd.drop || 0);
  const tex = isRich(cd.finish) ? { tex: cd.finish } : {};
  const out: BPrim[] = [{ t: 'prism', poly: net, z0: flat(bottom - (cd.drop > 0 ? 40 : 8)), z1: flat(bottom), color: cd.finish.color, role: 'ceiling', ...tex }];
  const nb = Math.max(0, Math.min(40, Math.round(cd.beams || 0)));
  if (nb > 0 && cd.beamW > 0 && cd.beamH > 0) {
    const a = (cd.beamDir * Math.PI) / 180, dir = v2(Math.cos(a), Math.sin(a)), q = v2(-dir.y, dir.x);
    const ps = net.map((p) => dot(p, q));
    const lo = Math.min(...ps), hi = Math.max(...ps);
    for (let i = 1; i <= nb; i++) {
      const c = lo + ((hi - lo) * i) / (nb + 1);
      let poly = clipHalfPlane(net, mul(q, c - cd.beamW / 2), q);
      if (poly.length) poly = clipHalfPlane(poly, mul(q, c + cd.beamW / 2), mul(q, -1));
      if (poly.length >= 3) out.push({ t: 'prism', poly, z0: flat(bottom - (cd.drop > 0 ? 40 : 8) - cd.beamH), z1: flat(bottom - (cd.drop > 0 ? 40 : 8)), color: cd.beamColor, role: 'beam' });
    }
  }
  return out;
}

let cache: { d: BuildingData; state: ViewState; m: BuildingModel } | null = null;

export function buildModel(d: BuildingData, state: ViewState = 'proposed'): BuildingModel {
  if (cache && cache.d === d && cache.state === state) return cache.m;
  const solids: BSolid[] = [];
  const lights: SceneLight[] = [];
  const warnings: { id: string; msg: string }[] = [];
  const ren = d.renovation;
  const show = (ph: Phase) => inState(ph, state, ren);
  const sState = solidState(state);
  const solidShow = (ph: Phase) => inState(ph, sState, ren);
  const levels = sortedLevels(d);
  const levelModels: LevelModel[] = [];

  // Stair openings cut in the slab of the level they reach.
  const stairHoles = new Map<string, Vec2[][]>();
  for (const s of d.stairs) {
    if (!solidShow(s.phase) || !s.cutUpper) continue;
    const l = levelOf(d, s.levelId);
    const top = l.elevation + s.rise;
    const target = levels.find((x) => x.id !== l.id && Math.abs(x.elevation - top) < 30);
    if (!target) continue;
    const g = stairGeom(s);
    if (g.outline.length >= 3) { if (!stairHoles.has(target.id)) stairHoles.set(target.id, []); stairHoles.get(target.id)!.push(g.outline); }
  }

  for (const level of levels) {
    const L = level.id;
    const z = level.elevation;
    const wallsAll = d.walls.filter((w) => w.levelId === L && show(w.phase));
    const wallsSolid = wallsAll.filter((w) => solidShow(w.phase));
    const outlines = wallOutlines(wallsAll);
    // Room faces always use the solid state (existing building or proposal).
    const faces = graphFaces(wallGraph(wallsSolid));
    // 5.0: room outlines first: room zones of the walls follow them.
    const nets = new Map(d.rooms.filter((r) => r.levelId === L).map((r) => [r.id, roomNet(r, faces)]));
    const wms: WallModel[] = [];
    for (const w of wallsAll) {
      if (!shownEl(d, w)) continue;
      const outline = outlines.get(w.id);
      const length = wallLength(w);
      const h = wallHeight(w, level);
      if (!outline || length < 1) { warnings.push({ id: w.id, msg: 'קיר קצר מדי (פחות מ-1 מ״מ).' }); continue; }
      const { u, n } = wallFrame(w);
      const ops = d.openings.filter((o) => o.wallId === w.id && show(o.phase) && (w.phase !== 'demolish' || o.phase !== 'new') && shownEl(d, o));
      for (const p of checkWallOpenings(w, ops, h)) warnings.push({ id: p.id, msg: p.msg });
      const oms: OpeningModel[] = ops.map((o) => ({ o, def: openingDef(o.kind), wall: w, s0: Math.max(0, o.pos - o.width / 2), s1: Math.min(length, o.pos + o.width / 2), u, n })).filter((x) => x.s1 > x.s0).sort((a, b) => a.s0 - b.s0);
      // Plan pieces: the outline with the openings cut out.
      const pieces: Vec2[][] = [];
      let s = null as number | null;
      for (const om of oms) { const p = clipRange(outline, w, s, om.s0); if (p.length) pieces.push(p); s = om.s1; }
      { const p = clipRange(outline, w, s, null); if (p.length) pieces.push(p); }
      const zonesNow = effectiveZones(w, nets, outline);
      wms.push({ w, outline, pieces, height: h, length, openings: oms, zones: zonesNow });
      // Solids: full-height pieces between openings, parts below and above each opening.
      if (solidShow(w.phase)) {
        const solidOps = oms.filter((om) => solidShow(om.o.phase));
        const prims: BPrim[] = [];
        const side = { n, L: w.left.color, R: w.right.color };
        // 4.0: textured faces (finishes edited in 4.0). 3.0 finishes keep their plain colours.
        // A pattern moved by the user starts at the face's left edge (see patternAnchor); others keep the world anchor.
        const anchor = <F extends FinishLike>(f: F, side: 'L' | 'R'): F => (f.ox === undefined && f.oy === undefined ? f : { ...f, ...patternAnchor(f, faceFrame(outline, w, side).a0, z) });
        const sideTex = isRich(w.left) || isRich(w.right) ? { n, ...(isRich(w.left) ? { L: anchor(w.left, 'L') } : {}), ...(isRich(w.right) ? { R: anchor(w.right, 'R') } : {}) } : undefined;
        const holes: HoleSpan[] = solidOps.map((om) => ({ s0: om.s0, s1: om.s1, o: om.o }));
        for (const c of wallCells(h, holes, w.thickness)) {
          let poly = clipRange(outline, w, c.s0, c.s1);
          if (c.tr && poly.length) { poly = clipHalfPlane(poly, add(w.a, mul(n, c.tr[0])), n); if (poly.length) poly = clipHalfPlane(poly, add(w.a, mul(n, c.tr[1])), mul(n, -1)); }
          if (poly.length < 3) continue;
          const sa = c.s0 ?? 0, sb = c.s1 ?? length;
          prims.push({ t: 'prism', poly, z0: zPair(w.a, u, sa, sb, z + c.b0, z + c.b1), z1: zPair(w.a, u, sa, sb, z + c.t0, z + c.t1), color: w.core, role: 'wall', side, ...(sideTex ? { sideTex } : {}) });
        }
        // 4.0: partial finishes (zones): thin layers on the face, cut around the openings like the wall itself.
        const zones = zonesNow;
        zones.forEach((zn, zi) => {
          const face = faceRange(outline, w, zn.side);
          const k = zones.filter((q, j) => j < zi && q.side === zn.side).length;
          const a0 = w.thickness / 2, a1 = w.thickness / 2 + 4 + 2 * k;
          const tr: [number, number] = zn.side === 'L' ? [a0, a1] : [-a1, -a0];
          const fin: FinishLike = anchor({ ...zn.finish, v: 4 }, zn.side);
          for (const c of zoneRects(zn, face, h, holes, w.thickness)) {
            const sa = c.s0!, sb = c.s1!;
            prims.push({ t: 'prism', poly: rectPoly(w.a, u, n, sa, sb, tr[0], tr[1]), z0: zPair(w.a, u, sa, sb, z + c.b0, z + c.b1), z1: zPair(w.a, u, sa, sb, z + c.t0, z + c.t1), color: zn.finish.color, role: 'finish', tex: fin });
          }
        });
        solids.push({ id: w.id, type: 'wall', levelId: L, phase: w.phase, prims });
        for (const om of solidOps) solids.push({ id: om.o.id, type: 'opening', levelId: L, phase: om.o.phase, prims: openingSolids(om, z, w.thickness) });
      }
    }

    // Rooms
    const rms: RoomModel[] = [];
    for (const room of d.rooms.filter((r) => r.levelId === L && roomInState(r, state, ren) && shownEl(d, r))) {
      const net = nets.has(room.id) ? nets.get(room.id)! : roomNet(room, faces);
      if (!net) { warnings.push({ id: room.id, msg: `החדר "${room.name}" אינו סגור בקירות. סגרי את הקירות סביבו או שרטטי את גבולו ידנית.` }); rms.push({ room, net: null, area: 0, perimeter: 0, center: room.seed }); continue; }
      const area = polyArea(net);
      const center = labelPoint(net);
      rms.push({ room, net, area, perimeter: polylineLength(net, true), center });
      solids.push({ id: room.id, type: 'room', levelId: L, phase: 'existing', prims: [{ t: 'prism', poly: net, z0: flat(z), z1: flat(z + 6), color: room.floor.color, role: 'finish', floor: room.floor }] });
      if (room.ceiling) solids.push({ id: room.id, type: 'ceiling', levelId: L, phase: 'existing', prims: ceilingPrims(net, room.ceiling, z + level.ceilingHeight) });
    }
    // 4.0: floor zones, a little above the room's finish.
    for (const fz of (d.floorZones ?? []).filter((x) => x.levelId === L && shownEl(d, x) && x.pts.length >= 3)) {
      solids.push({ id: fz.id, type: 'room', levelId: L, phase: 'existing', prims: [{ t: 'prism', poly: fz.pts, z0: flat(z + 6), z1: flat(z + 9), color: fz.floor.color, role: 'finish', floor: fz.floor }] });
    }
    const gross = grossOutlines(faces);
    const grossArea = gross.reduce((a, p) => a + polyArea(p), 0);

    // Slabs: automatic floor from the outline, plus drawn slabs.
    const holes = [
      ...(stairHoles.get(L) ?? []),
      ...d.slabs.filter((s) => s.levelId === L && s.kind === 'void' && solidShow(s.phase) && s.pts.length >= 3).map((s) => s.pts),
    ];
    if (level.autoFloor) gross.forEach((g, i) => solids.push({ id: `auto-floor-${L}-${i}`, type: 'slab', levelId: L, phase: 'existing', prims: [{ t: 'prism', poly: g, holes: holesIn(holes, g), z0: flat(z - level.slabThickness), z1: flat(z), color: '#d9d6cf', role: 'slab' }] }));
    for (const s of d.slabs.filter((x) => x.levelId === L && x.kind !== 'void' && solidShow(x.phase) && x.pts.length >= 3 && shownEl(d, x))) {
      const [a, b] = levelSlabZ(s, level);
      const prims: BPrim[] = [{ t: 'prism', poly: s.pts, holes: s.kind === 'floor' ? holesIn(holes, s.pts) : undefined, z0: flat(a), z1: flat(b), color: s.color, role: s.kind === 'ceiling' ? 'ceiling' : 'slab' }];
      if (s.kind === 'balcony' && s.railing > 0) {
        const ring = [...s.pts, s.pts[0]];
        for (let i = 0; i + 1 < ring.length; i++) {
          const mid = v2((ring[i].x + ring[i + 1].x) / 2, (ring[i].y + ring[i + 1].y) / 2);
          if (wallsSolid.some((w) => closestOnSegment(mid, w.a, w.b).d < w.thickness / 2 + 60)) continue;
          for (const q of segmentQuads([ring[i], ring[i + 1]], 50)) prims.push({ t: 'prism', poly: q.quad, z0: flat(b), z1: flat(b + s.railing), color: '#a9cde0', role: 'railing' });
        }
      }
      solids.push({ id: s.id, type: s.kind === 'ceiling' ? 'ceiling' : 'slab', levelId: L, phase: s.phase, prims });
    }
    const roofsHere = d.roofs.filter((r) => r.levelId === L && solidShow(r.phase));
    if (level.autoCeiling && !roofsHere.length) {
      const top = z + level.ceilingHeight;
      const above = levels.some((x) => x.id !== L && x.elevation > z && Math.abs(x.elevation - x.slabThickness - top) < 30);
      if (!above) gross.forEach((g, i) => solids.push({ id: `auto-ceiling-${L}-${i}`, type: 'ceiling', levelId: L, phase: 'existing', prims: [{ t: 'prism', poly: g, z0: flat(top), z1: flat(top + level.slabThickness), color: '#e4e1da', role: 'ceiling' }] }));
    }

    // Stairs
    const sts: LevelModel['stairs'] = [];
    for (const s of d.stairs.filter((x) => x.levelId === L && show(x.phase) && shownEl(d, x))) {
      const g = stairGeom(s);
      sts.push({ id: s.id, g });
      for (const e of g.errors) warnings.push({ id: s.id, msg: `מדרגות: ${e}` });
      if (!solidShow(s.phase) || g.errors.length) continue;
      const waist = 180;
      solids.push({ id: s.id, type: 'stair', levelId: L, phase: s.phase, prims: g.treads.map((t) => ({ t: 'prism' as const, poly: t.poly, z0: flat(z + Math.max(0, t.top - g.riser - waist)), z1: flat(z + t.top), color: s.color, role: 'stair' as const })) });
    }

    // Roofs
    const rfs: LevelModel['roofs'] = [];
    for (const r of d.roofs.filter((x) => x.levelId === L && show(x.phase) && shownEl(d, x))) {
      const g = roofGeom(r, z);
      rfs.push({ id: r.id, g });
      if (!solidShow(r.phase)) continue;
      // 5.0: a roof may have a material (its covering); gables and parapets keep their plain colour.
      const rtex = !!r.finish;
      solids.push({ id: r.id, type: 'roof', levelId: L, phase: r.phase, prims: g.prims.map((p) => ({ t: 'prism' as const, poly: p.poly, z0: p.z0, z1: p.z1, color: p.part === 'gable' ? '#e9e4da' : r.color, role: (p.part === 'gable' ? 'wall' : 'roof') as BRole, ...(rtex && p.part === 'roof' ? { tex: { ...r.finish!, v: 4 as const } } : {}) })) });
    }

    const furnShown = d.furniture.filter((x) => x.levelId === L && solidShow(x.phase) && shownEl(d, x));
    const furnFirst = solids.length;
    for (const f of furnShown) {
      solids.push({ id: f.id, type: 'furniture', levelId: L, phase: f.phase, prims: furnitureSolids(f, z) });
      const it = furn(f.kind);
      if (it.light && (f.light?.on ?? true)) {
        const k = it.h > 0 ? f.h / it.h : 1;
        const c = rotatePt(v2(f.p.x, f.p.y), f.rot, f.p);
        lights.push({ id: f.id, levelId: L, x: c.x, y: c.y, z: z + f.elev + it.light.z * k, color: lightColor(f.light?.temp), power: it.light.power * (f.light?.dim ?? 1), type: it.light.type, decorative: !!it.light.decorative });
      }
    }
    cutWorktops(furnShown, solids.slice(furnFirst), z);
    for (const c of d.columns.filter((x) => x.levelId === L && solidShow(x.phase) && shownEl(d, x))) {
      const h = c.height ?? level.ceilingHeight;
      solids.push({ id: c.id, type: 'column', levelId: L, phase: c.phase, prims: [c.round ? { t: 'cyl', c: c.p, r: c.w / 2, z0: z, z1: z + h, color: c.color, role: 'column' } : { t: 'prism', poly: columnOutline(c), z0: flat(z), z1: flat(z + h), color: c.color, role: 'column' }] });
    }
    for (const b of d.beams.filter((x) => x.levelId === L && solidShow(x.phase) && shownEl(d, x))) {
      const q = segmentQuads([b.a, b.b], b.w)[0];
      if (!q) continue;
      const top = z + level.ceilingHeight;
      solids.push({ id: b.id, type: 'beam', levelId: L, phase: b.phase, prims: [{ t: 'prism', poly: q.quad, z0: flat(top - b.h), z1: flat(top), color: b.color, role: 'beam' }] });
    }

    levelModels.push({ level, walls: wms, faces, rooms: rms, gross, grossArea, netArea: rms.reduce((a, r) => a + r.area, 0), stairs: sts, roofs: rfs });
  }
  const m: BuildingModel = { levels: levelModels, solids, lights, warnings, state };
  cache = { d, state, m };
  return m;
}

/** A point well inside a polygon for its label: the centroid when it is inside, else the middle of the widest horizontal run. */
export function labelPoint(pts: Vec2[]): Vec2 {
  const c = centroidOf(pts);
  if (pointInPoly(c, pts)) return c;
  let best: Vec2 | null = null, bestW = -1;
  const ys = pts.map((p) => p.y);
  const y0 = Math.min(...ys), y1 = Math.max(...ys);
  for (let i = 1; i < 12; i++) {
    const y = y0 + ((y1 - y0) * i) / 12;
    const xs: number[] = [];
    for (let j = 0; j < pts.length; j++) {
      const a = pts[j], b = pts[(j + 1) % pts.length];
      if ((a.y > y) !== (b.y > y)) xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) if (xs[k + 1] - xs[k] > bestW) { bestW = xs[k + 1] - xs[k]; best = v2((xs[k] + xs[k + 1]) / 2, y); }
  }
  return best ?? c;
}

function centroidOf(pts: Vec2[]): Vec2 {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const c = p.x * q.y - q.x * p.y;
    a += c; cx += (p.x + q.x) * c; cy += (p.y + q.y) * c;
  }
  if (Math.abs(a) < 1e-9) return pts[0];
  return v2(cx / (3 * a), cy / (3 * a));
}

/** Holes that lie inside a slab outline (by their first point). */
function holesIn(holes: Vec2[][], outline: Vec2[]): Vec2[][] | undefined {
  const inside = holes.filter((h) => h.every((p) => pointIn(p, outline)));
  return inside.length ? inside : undefined;
}
function pointIn(p: Vec2, poly: Vec2[]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

export { dist, dot };
