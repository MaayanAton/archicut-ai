// Stairs: treads and landings computed from width, total rise, number of risers and tread depth.
// The numbers are checked for consistency and compared with common rules of thumb. The app never approves
// stairs against building codes or safety rules; that needs a qualified professional.

import { type Vec2, v2 } from '../geometry/vec';
import { rotatePt } from '../site/poly';
import type { Stair, StairBuild } from './types';

export interface Tread { poly: Vec2[]; top: number; landing: boolean }

/** 6.1: a run of steps without a landing: where its steps are in plan. */
export interface Flight {
  /** Number of steps, and the height of what the run starts from, mm. */
  k: number; z: number;
  /** A place in plan: t steps from its first edge, v mm to the left of its middle line. */
  at(t: number, v: number): Vec2;
  /** Parts of one step along a curve (1: straight). */
  parts: number;
  /** Depth of a step at v, mm. */
  deep(v: number): number;
}
/** 6.1: a landing: a rectangle in the directions of the first run, which comes in over the side x0. */
export interface Landing { z: number; x0: number; x1: number; y0: number; y1: number; W(x: number, y: number): Vec2 }

export interface StairGeom {
  treads: Tread[];
  /** Outline of the whole stair in plan (world). */
  outline: Vec2[];
  riser: number;
  run: number;
  /** Walking line through the middle of the treads, for the arrow in the plan. */
  path: Vec2[];
  notes: string[];
  errors: string[];
  /** 6.1 */
  flights: Flight[];
  landing: Landing | null;
  /** The opening in the floor above, when it is not the outline itself, and the line over which one steps onto that floor. */
  hole?: Vec2[];
  arrive: Vec2[];
  /** A spiral stair: its platform on top. */
  plate?: Vec2[];
  /** The middle of a curved or spiral stair, and the radius of its pole. */
  centre?: Vec2;
  pole?: number;
}

const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)];

/** Numbers of a stair: riser height and the comfort rule 2R + G, with plain warnings. */
export function stairCheck(s: Stair): { riser: number; blondel: number; notes: string[]; errors: string[] } {
  const errors: string[] = [], notes: string[] = [];
  if (!(s.width > 0)) errors.push('רוחב המדרגות חייב להיות גדול מאפס.');
  if (!(s.rise > 0)) errors.push('הפרש הגובה חייב להיות גדול מאפס.');
  if (!Number.isInteger(s.risers) || s.risers < 2) errors.push('מספר הרומים חייב להיות מספר שלם, 2 לפחות.');
  if (!(s.going > 0)) errors.push('עומק השלח חייב להיות גדול מאפס.');
  const riser = s.risers > 0 ? s.rise / s.risers : 0, going = goingOf(s);
  const blondel = 2 * riser + going;
  if (!errors.length) {
    if (riser > 190) notes.push(`גובה רום ${riser.toFixed(1)} מ״מ – גבוה מהמקובל בבתי מגורים (בדרך כלל עד כ-175–190 מ״מ).`);
    if (riser < 120) notes.push(`גובה רום ${riser.toFixed(1)} מ״מ – נמוך מהמקובל.`);
    if (going < 250) notes.push(`עומק שלח ${s.form ? `${going.toFixed(0)} מ״מ בקו ההליכה` : `${s.going} מ״מ`} – קטן מהמקובל (בדרך כלל 260 מ״מ ומעלה).`);
    if (blondel < 600 || blondel > 650) notes.push(`2×רום + שלח = ${blondel.toFixed(0)} מ״מ, מחוץ לטווח הנוחות המקובל 600–650 מ״מ.`);
    if (s.width < 800) notes.push(`רוחב ${s.width} מ״מ – צר מהמקובל.`);
    if (s.form) { const r = roundCheck(s, riser); notes.push(...r.notes); errors.push(...r.errors); }
    else if (s.shape === 'L' && s.risers < 4) errors.push('מדרגות L צריכות 4 רומים לפחות.');
    else if (s.shape === 'U' && s.risers < 4) errors.push('מדרגות U צריכות 4 רומים לפחות.');
    if (!s.form && s.shape === 'U' && s.landing < s.width) notes.push('עומק משטח הביניים קטן מרוחב המדרגות.');
  }
  return { riser, blondel, notes, errors };
}

export function stairGeom(s: Stair): StairGeom {
  const chk = stairCheck(s);
  const out: StairGeom = { treads: [], outline: [], riser: chk.riser, run: 0, path: [], notes: chk.notes, errors: chk.errors, flights: [], landing: null, arrive: [] };
  if (chk.errors.length) return out;
  if (s.form) return roundStair(s, out);
  const n = s.risers, r = chk.riser, g = s.going, w = s.width;
  const local: Tread[] = [];
  let outline: Vec2[] = [];
  const path: Vec2[] = [];
  const sgn = s.turn === 'left' ? 1 : -1;
  const flip = (p: Vec2[]) => p.map((q) => v2(q.x, q.y * sgn));
  const T = (q: Vec2) => rotatePt(v2(s.p.x + q.x, s.p.y + q.y), s.rot, s.p);
  /** A straight run from the middle of its first edge in the direction (dx, dy). */
  const flight = (k: number, z: number, x: number, y: number, dx: number, dy: number): Flight => ({ k, z, parts: 1, deep: () => g, at: (t, v) => T(v2(x + dx * t * g - dy * v, y + dy * t * g + dx * v)) });
  const W = (x: number, y: number) => T(v2(x, y * sgn));
  if (s.shape === 'straight') {
    for (let i = 0; i < n - 1; i++) local.push({ poly: rect(i * g, -w / 2, (i + 1) * g, w / 2), top: (i + 1) * r, landing: false });
    outline = rect(0, -w / 2, (n - 1) * g, w / 2);
    path.push(v2(0, 0), v2((n - 1) * g, 0));
    out.run = (n - 1) * g;
    out.flights.push(flight(n - 1, 0, 0, 0, 1, 0));
  } else if (s.shape === 'L') {
    const k1 = Math.floor((n - 2) / 2), k2 = n - 2 - k1;
    for (let i = 0; i < k1; i++) local.push({ poly: rect(i * g, -w / 2, (i + 1) * g, w / 2), top: (i + 1) * r, landing: false });
    local.push({ poly: flip(rect(k1 * g, -w / 2, k1 * g + w, w / 2)), top: (k1 + 1) * r, landing: true });
    for (let j = 0; j < k2; j++) local.push({ poly: flip(rect(k1 * g, w / 2 + j * g, k1 * g + w, w / 2 + (j + 1) * g)), top: (k1 + 2 + j) * r, landing: false });
    outline = flip([v2(0, -w / 2), v2(k1 * g + w, -w / 2), v2(k1 * g + w, w / 2 + k2 * g), v2(k1 * g, w / 2 + k2 * g), v2(k1 * g, w / 2), v2(0, w / 2)]);
    if (sgn < 0) outline.reverse();
    path.push(v2(0, 0), v2(k1 * g + w / 2, 0), v2(k1 * g + w / 2, sgn * (w / 2 + k2 * g)));
    out.run = k1 * g + w + k2 * g;
    out.flights.push(flight(k1, 0, 0, 0, 1, 0), flight(k2, (k1 + 1) * r, k1 * g + w / 2, (sgn * w) / 2, 0, sgn));
    out.landing = { z: (k1 + 1) * r, x0: k1 * g, x1: k1 * g + w, y0: -w / 2, y1: w / 2, W };
  } else {
    const k1 = Math.floor((n - 2) / 2), k2 = n - 2 - k1, gap = Math.max(0, s.gap), L = Math.max(s.landing, 1);
    const y2 = w / 2 + gap; // inner edge of the second flight
    for (let i = 0; i < k1; i++) local.push({ poly: rect(i * g, -w / 2, (i + 1) * g, w / 2), top: (i + 1) * r, landing: false });
    local.push({ poly: flip(rect(k1 * g, -w / 2, k1 * g + L, y2 + w)), top: (k1 + 1) * r, landing: true });
    for (let j = 0; j < k2; j++) local.push({ poly: flip(rect(k1 * g - (j + 1) * g, y2, k1 * g - j * g, y2 + w)), top: (k1 + 2 + j) * r, landing: false });
    const xMin = Math.min(0, k1 * g - k2 * g);
    outline = flip(rect(xMin, -w / 2, k1 * g + L, y2 + w));
    if (sgn < 0) outline.reverse();
    path.push(v2(0, 0), v2(k1 * g + L / 2, 0), v2(k1 * g + L / 2, sgn * (y2 + w / 2)), v2(k1 * g - k2 * g, sgn * (y2 + w / 2)));
    out.run = k1 * g + L;
    out.flights.push(flight(k1, 0, 0, 0, 1, 0), flight(k2, (k1 + 1) * r, k1 * g, sgn * (y2 + w / 2), -1, 0));
    out.landing = { z: (k1 + 1) * r, x0: k1 * g, x1: k1 * g + L, y0: -w / 2, y1: y2 + w, W };
  }
  out.treads = local.map((t) => ({ ...t, poly: t.poly.map(T) }));
  out.outline = outline.map(T);
  out.path = path.map(T);
  const last = out.flights[out.flights.length - 1];
  out.arrive = [last.at(last.k, w / 2), last.at(last.k, -w / 2)];
  return out;
}

// ---------------------------------------------------------------- 6.1: curved and spiral stairs

/** What a new curved or spiral stair starts with. */
export const ROUND = { curved: { sweep: 180, radius: 700, width: 1000 }, spiral: { sweep: 360, radius: 70, width: 830 } } as const;
export const sweepOf = (s: Stair) => (s.form ? s.sweep ?? ROUND[s.form].sweep : 0);
export const radiusOf = (s: Stair) => (s.form ? s.radius ?? ROUND[s.form].radius : 0);
/** Where one walks on a turning stair, from its middle: half way between its edges, on a spiral stair further out. */
export const walkRadius = (s: Stair) => radiusOf(s) + s.width * (s.form === 'spiral' ? 2 / 3 : 1 / 2);
/** Depth of the steps where one walks, mm. */
export const goingOf = (s: Stair) => (s.form ? ((sweepOf(s) * Math.PI) / 180 / Math.max(1, s.risers - 1)) * walkRadius(s) : s.going);

function roundCheck(s: Stair, riser: number): { notes: string[]; errors: string[] } {
  const errors: string[] = [], notes: string[] = [], a = sweepOf(s), r = radiusOf(s);
  if (!(a >= 20 && a <= 1440)) errors.push('זווית הסיבוב צריכה להיות בין 20° ל־1440°.');
  if (!(r >= 20)) errors.push('הרדיוס הפנימי חייב להיות 20 מ״מ לפחות.');
  if (errors.length) return { notes, errors };
  // One turn higher the steps pass overhead.
  const free = (360 / (a / (s.risers - 1))) * riser - treadOf(s) - (buildOf(s) === 'solid' ? 150 : 0);
  if (a > 360 && free < 2000) notes.push(`גובה הראש בין סיבוב לסיבוב: כ־${Math.round(free / 10)} ס״מ, פחות מ־2 מטרים.`);
  if (s.form === 'curved' && r < 300) notes.push('הרדיוס הפנימי קטן: המדרגות צרות מאוד בצד הפנימי.');
  return { notes, errors };
}

/** Usual thickness of the steps: a covering of cast steps, boards between beams, thick floating steps. */
export const TREAD: Record<StairBuild, number> = { solid: 30, sides: 45, mono: 60, float: 80 };
export const treadOf = (s: Stair) => Math.max(10, s.tread ?? (s.form === 'spiral' && buildOf(s) === 'float' ? 45 : TREAD[buildOf(s) ?? 'solid']));
/** How a stair is built; a spiral one hangs its steps on the pole, or is cast. */
export const buildOf = (s: Stair): StairBuild | undefined => (s.form ? (s.build === 'solid' || (s.form === 'curved' && s.build) ? s.build : s.form === 'spiral' ? 'float' : s.build ?? 'solid') : s.build);

/** A stair that turns further than this (degrees) comes up through a round opening, with a platform on top; the opening is this much larger than the stair, mm. */
const FULL = 330, ROOM = 50;
const platform = (s: Stair) => (s.form === 'spiral' || sweepOf(s) > FULL);
/** How far that platform turns on, in radians. */
const plateTurn = (s: Stair) => { const R = radiusOf(s) + s.width; return Math.min(Math.PI / 3, R > 1500 ? 1000 / R : Math.PI); };
/** The angle from the first step to the far edge of the platform, degrees; 0 for stairs without one. */
export const platformOf = (s: Stair) => (s.form && platform(s) ? sweepOf(s) + (plateTurn(s) * 180) / Math.PI : 0);

function roundStair(s: Stair, out: StairGeom): StairGeom {
  const n = s.risers, w = s.width, rIn = radiusOf(s), mid = rIn + w / 2, side = s.turn === 'left' ? 1 : -1, a = (sweepOf(s) * Math.PI) / 180 / (n - 1), rot = (s.rot * Math.PI) / 180;
  const u = v2(Math.cos(rot), Math.sin(rot)), left = v2(-u.y, u.x), c = v2(s.p.x + left.x * mid * side, s.p.y + left.y * mid * side);
  // From the middle out to the start; turning to the left goes counter-clockwise.
  const at = (t: number, v: number) => { const f = t * a * side, r = mid - v * side, co = Math.cos(f), si = Math.sin(f), x = -left.x * side, y = -left.y * side; return v2(c.x + (x * co - y * si) * r, c.y + (x * si + y * co) * r); };
  const parts = Math.max(1, Math.ceil((a * 180) / Math.PI / 5));
  const f: Flight = { k: n - 1, z: 0, at, parts, deep: (v) => a * (mid - v * side) };
  /** The area from t0 to t1 between the edges, counter-clockwise. */
  const sector = (t0: number, t1: number, vr = -w / 2, vl = w / 2) => bandPoly(f, t0, t1, vr, vl);
  for (let i = 0; i < n - 1; i++) out.treads.push({ poly: sector(i, i + 1), top: (i + 1) * out.riser, landing: false });
  out.flights.push(f);
  out.centre = c;
  out.run = a * (n - 1) * walkRadius(s);
  const walk = (mid - walkRadius(s)) * side;
  out.path = Array.from({ length: (n - 1) * parts + 1 }, (_, i) => at(i / parts, walk));
  if (s.form === 'spiral') out.pole = rIn;
  if (platform(s)) {
    // It turns (almost) all the way: the opening above is a circle, and a platform leads from the last step to its edge.
    const R = rIn + w, m = plateTurn(s) / a, ring = (r: number) => Array.from({ length: 48 }, (_, i) => v2(c.x + r * Math.cos((i / 48) * 2 * Math.PI), c.y + r * Math.sin((i / 48) * 2 * Math.PI)));
    out.outline = ring(R);
    out.hole = ring((R + ROOM) / Math.cos(Math.PI / 48));
    out.plate = side > 0 ? sector(n - 1, n - 1 + m, -w / 2 - ROOM + 3, w / 2) : sector(n - 1, n - 1 + m, -w / 2, w / 2 + ROOM - 3);
    out.arrive = Array.from({ length: Math.ceil(m * parts) + 1 }, (_, i) => at(n - 1 + Math.min(m, i / parts), (-w / 2 - ROOM) * side));
  } else {
    out.outline = sector(0, n - 1);
    out.arrive = [at(n - 1, w / 2), at(n - 1, -w / 2)];
  }
  return out;
}

/** The part of a run from t0 to t1 between vr (right) and vl (left), counter-clockwise. */
export function bandPoly(f: Flight, t0: number, t1: number, vr: number, vl: number): Vec2[] {
  if (f.parts === 1) return [f.at(t0, vr), f.at(t1, vr), f.at(t1, vl), f.at(t0, vl)];
  const m = Math.max(1, Math.round((t1 - t0) * f.parts)), ts = Array.from({ length: m + 1 }, (_, i) => t0 + ((t1 - t0) * i) / m);
  return [...ts.map((t) => f.at(t, vr)), ...ts.reverse().map((t) => f.at(t, vl))];
}
