// Version 6.1: kitchens. One division of a run of cabinets into doors, drawers and built-in appliances feeds the plan,
// the sections and the elevations (the parts below) and the detailed 3D model (src/render6/models/kitchen61.ts), so all
// of them show the same kitchen. A run is described in its own frame: x along it (left to right for whoever stands in
// front of it), the front edge of its worktop at y, the wall at y + d; runs on the sides of an L or a U are turned into place.

import type { FurnOpt, FurnOptValues, Part, PartColor } from './furniture';
import { mapParts, sinkBowls, sinkParts, tapAt, type P2, type SinkBowls, type SinkSpec, type TapStyle } from './fixtures';

// ---------------------------------------------------------------- the choices

export type FrontStyle = 'flat' | 'shaker' | 'slats';
export type HandleStyle = 'bar' | 'edge' | 'knob' | 'cup' | 'groove' | 'none';
export type UpperStyle = 'closed' | 'glass' | 'shelves' | 'none';
export type TallKind = 'oven' | 'micro' | 'fridge' | 'pantry';

/** An option with fixed answers. */
export const choice = (key: string, label: string, def: string, choices: [string, string][], ex: Partial<FurnOpt> = {}): FurnOpt => ({ key, label, kind: 'choice', def, choices: choices.map(([v, l]) => ({ v, label: l })), ...ex });

export const FRONT_OPT = choice('front', 'סגנון החזיתות', 'flat', [['flat', 'חלקות'], ['shaker', 'מסגרת (שייקר)'], ['slats', 'פסים אנכיים']]);
export const HANDLE_OPT = choice('handle', 'ידיות', 'bar', [['bar', 'ידית מוט'], ['edge', 'פרופיל לאורך החזית'], ['knob', 'כפתור'], ['cup', 'ידית צדף'], ['groove', 'חריץ אחיזה, בלי ידיות'], ['none', 'פתיחה בלחיצה, בלי ידיות']]);
export const UPPER_OPT = choice('upper', 'ארונות עליונים', 'closed', [['closed', 'סגורים'], ['glass', 'דלתות זכוכית'], ['shelves', 'מדפים פתוחים'], ['none', 'בלי ארונות עליונים']]);
export const UPPER_UNIT_OPT = choice('upper', 'סוג', 'closed', [['closed', 'סגורים'], ['glass', 'דלתות זכוכית'], ['shelves', 'מדפים פתוחים']]);
export const HOB_OPT = choice('hob', 'כיריים', 'induction', [['induction', 'אינדוקציה'], ['gas', 'גז']]);
const MORE = { more: true as const };
const SPLASH_OPT = choice('splash', 'חיפוי הקיר מעל המשטח', 'none', [['none', 'בלי'], ['low', 'פס נמוך (10 ס״מ)'], ['full', 'עד הארונות העליונים']]);
const BOWLS_OPT = choice('bowls', 'קערות בכיור', 'single', [['single', 'אחת'], ['one-half', 'אחת וחצי'], ['double', 'שתיים']], MORE);
const TAP_OPT = choice('tap', 'ברז', 'modern', [['modern', 'מודרני'], ['arc', 'גבוה מעוגל'], ['pullout', 'נשלף'], ['minimal', 'מינימליסטי'], ['classic', 'קלאסי'], ['square', 'מרובע']], MORE);
const side = (label: string, l: string, r: string) => choice('side', label, 'left', [['left', l], ['right', r]]);

export const STRAIGHT_OPTS: FurnOpt[] = [FRONT_OPT, HANDLE_OPT, UPPER_OPT, SPLASH_OPT, side('הכיור', 'משמאל', 'מימין'), { ...HOB_OPT, ...MORE }, BOWLS_OPT, TAP_OPT];
export const L_OPTS: FurnOpt[] = [FRONT_OPT, HANDLE_OPT, UPPER_OPT, SPLASH_OPT, side('הצלע הצדדית', 'משמאל', 'מימין'), { ...HOB_OPT, ...MORE }, BOWLS_OPT, TAP_OPT];
export const U_OPTS: FurnOpt[] = [FRONT_OPT, HANDLE_OPT, UPPER_OPT, SPLASH_OPT, side('הכיריים', 'משמאל', 'מימין'), { ...HOB_OPT, ...MORE }, BOWLS_OPT, TAP_OPT];
export const BASE_OPTS: FurnOpt[] = [FRONT_OPT, HANDLE_OPT];
export const ISLAND_OPTS: FurnOpt[] = [FRONT_OPT, HANDLE_OPT,
  choice('ends', 'צידי האי', 'plain', [['plain', 'כמו החזיתות'], ['waterfall', 'המשטח יורד עד הרצפה']]),
  choice('fit', 'על המשטח', 'none', [['none', 'משטח חלק'], ['sink', 'כיור'], ['hob', 'כיריים']]),
  { ...HOB_OPT, ...MORE, when: (o) => o.fit === 'hob' }, { ...BOWLS_OPT, when: (o) => o.fit === 'sink' }, { ...TAP_OPT, when: (o) => o.fit === 'sink' }];
export const TALL_OPTS: FurnOpt[] = [choice('tall', 'מה בפנים', 'oven', [['oven', 'תנור בנוי'], ['micro', 'תנור ומיקרוגל'], ['fridge', 'מקרר משולב'], ['pantry', 'מזווה']]), FRONT_OPT, HANDLE_OPT];

export interface KitchenLook { front: FrontStyle; handle: HandleStyle; upper: UpperStyle; hob: 'induction' | 'gas'; splash: 'none' | 'low' | 'full'; bowls: SinkBowls; tap: TapStyle }
export const kitchenLook = (o: FurnOptValues = {}): KitchenLook => ({
  front: (o.front ?? 'flat') as FrontStyle, handle: (o.handle ?? 'bar') as HandleStyle, upper: (o.upper ?? 'closed') as UpperStyle, hob: (o.hob ?? 'induction') as KitchenLook['hob'],
  splash: (o.splash ?? 'none') as KitchenLook['splash'], bowls: (o.bowls ?? 'single') as SinkBowls, tap: (o.tap ?? 'modern') as TapStyle,
});

// ---------------------------------------------------------------- sizes

/** Height of the plinth, thickness of the worktop, of a front; the front stands this far behind the worktop's edge; gaps. */
export const PLINTH = 100, TOP = 40, BOARD = 19, FACE = 20, GAP = 3;
/** Wall units: from, to, depth. */
export const UPPER = { z0: 1450, z1: 2150, d: 350 };
/** Room a groove for the fingers takes above a front. */
const GROOVE = 28;
/** How far a handle stands out of its front. */
export const GRIP_OUT = 18;

export type ModuleKind = 'door' | 'doors' | 'drawers' | 'sink' | 'oven' | 'dish' | 'pull' | 'blank' | 'hood';
export interface Module { x0: number; x1: number; kind: ModuleKind }

export type Turn = 'x' | 'yl' | 'yr' | 'back';
export interface Run {
  x0: number; x1: number;
  /** Where its fronts start and end: a corner is closed by the neighbouring run. */
  f0: number; f1: number;
  y: number; d: number; h: number;
  sink: number | null; hob: number | null; upper: boolean;
  turn: Turn;
  /** Every unit is of this kind (a unit of drawers). */
  all?: ModuleKind;
  /** The ends that meet another run (no side board, a strip closes the corner). */
  corner?: { at0?: boolean; at1?: boolean };
}

/** Where a point of a run is in the item. */
export function turnPoint(r: Pick<Run, 'turn' | 'y' | 'd'>): (x: number, y: number) => P2 {
  switch (r.turn) {
    case 'yl': return (x, y) => [2 * r.y + r.d - y, x];
    case 'yr': return (x, y) => [y, -x];
    case 'back': return (x, y) => [-x, -y];
    default: return (x, y) => [x, y];
  }
}

/** Equal units of about 60 cm between two points. */
function units(a: number, b: number): [number, number][] {
  const g = b - a;
  if (g < 8) return [];
  let n = Math.max(1, Math.round(g / 600));
  while (g / n > 900) n++;
  return Array.from({ length: n }, (_, i) => [a + (g * i) / n, a + (g * (i + 1)) / n] as [number, number]);
}

/** What stands under the worktop: the sink unit, the oven under the hob, a dishwasher by the sink, drawers by the oven. */
export function runModules(r: Pick<Run, 'f0' | 'f1' | 'sink' | 'hob' | 'all'>): Module[] {
  const { f0, f1 } = r;
  if (f1 - f0 < 60) return [];
  if (r.all) return units(f0, f1).map(([x0, x1]) => ({ x0, x1, kind: r.all! }));
  const held: Module[] = [];
  const hold = (c: number | null, half: number, kind: ModuleKind) => {
    if (c === null) return;
    const x0 = Math.max(f0, c - half), x1 = Math.min(f1, c + half);
    if (x1 - x0 > 200) held.push({ x0, x1, kind });
  };
  hold(r.sink, 400, 'sink'); hold(r.hob, 300, 'oven');
  held.sort((a, b) => a.x0 + a.x1 - b.x0 - b.x1);
  if (held.length === 2 && held[0].x1 > held[1].x0) held[0].x1 = held[1].x0 = (held[0].x1 + held[1].x0) / 2;
  const out: Module[] = [];
  let at = f0;
  const fill = (to: number, before?: Module, after?: Module) => {
    const g = to - at;
    if (g < 0.5) return;
    if (g < 120 && before?.kind === 'sink') before.x1 = to;
    else if (g < 120 && after?.kind === 'sink') after.x0 = at;
    else if (g < 120) out.push({ x0: at, x1: to, kind: 'blank' });
    else if (g < 280) out.push({ x0: at, x1: to, kind: 'pull' });
    else for (const [x0, x1] of units(at, to)) out.push({ x0, x1, kind: x1 - x0 > 620 ? 'doors' : 'door' });
  };
  held.forEach((m, i) => { fill(m.x0, held[i - 1], m); out.push(m); at = m.x1; });
  fill(f1, held[held.length - 1]);
  out.forEach((m, i) => {
    const near = (k: ModuleKind) => out[i - 1]?.kind === k || out[i + 1]?.kind === k, w = m.x1 - m.x0;
    if (m.kind === 'oven' && w < 560) m.kind = 'drawers';
    else if (m.kind === 'door' && w >= 540 && near('sink') && !out.some((q) => q.kind === 'dish')) m.kind = 'dish';
    else if ((m.kind === 'door' || m.kind === 'doors') && (near('oven') || (!held.length && i % 3 === 1))) m.kind = 'drawers';
  });
  return out;
}

/** Wall units over a run: the hood over the hob, doors beside it. */
export function upperModules(x0: number, x1: number, hob: number | null): Module[] {
  const out: Module[] = [], put = (a: number, b: number) => { for (const [p, q] of units(a, b)) out.push({ x0: p, x1: q, kind: q - p > 620 ? 'doors' : 'door' }); };
  if (hob === null || hob - 300 < x0 - 1 || hob + 300 > x1 + 1) { put(x0, x1); return out; }
  put(x0, hob - 300); out.push({ x0: hob - 300, x1: hob + 300, kind: 'hood' }); put(hob + 300, x1);
  return out;
}

// ---------------------------------------------------------------- fronts and handles

export interface Front { x0: number; x1: number; z0: number; z1: number; kind: 'door' | 'drawer' | 'dish' | 'oven' | 'micro' | 'panel'; /** The side of a pair of doors its handle is on; 0 = one door, a drawer. */ grip: -1 | 0 | 1 }

const pairOf = (m: Module, z0: number, z1: number): Front[] => {
  const a = m.x0 + GAP / 2, b = m.x1 - GAP / 2, c = (a + b) / 2;
  return [{ x0: a, x1: c - GAP / 2, z0, z1, kind: 'door', grip: 1 }, { x0: c + GAP / 2, x1: b, z0, z1, kind: 'door', grip: -1 }];
};

/** The fronts under a worktop of height h. */
export function baseFronts(mods: Module[], h: number, handle: HandleStyle): Front[] {
  const g = handle === 'groove' ? GROOVE : GAP, z0 = PLINTH + 2, z1 = h - TOP - g, full = z1 - z0;
  return mods.flatMap((m): Front[] => {
    const a = m.x0 + GAP / 2, b = m.x1 - GAP / 2;
    if (full < 60 || b - a < 5) return [];
    if (m.kind === 'doors' || m.kind === 'sink') return b - a > 460 ? pairOf(m, z0, z1) : [{ x0: a, x1: b, z0, z1, kind: 'door', grip: 0 }];
    if (m.kind === 'drawers') {
      const n = full > 600 ? 3 : 2, room = full - (n - 1) * g, top = n === 3 ? room * 0.22 : room * 0.42, low = (room - top) / (n - 1);
      return Array.from({ length: n }, (_, i) => { const zb = z0 + i * (low + g), last = i === n - 1; return { x0: a, x1: b, z0: zb, z1: last ? z1 : zb + low, kind: 'drawer', grip: 0 } as Front; });
    }
    if (m.kind === 'oven') {
      const t = h - TOP - GAP, o = t - 595;
      return o - z0 > 45 ? [{ x0: a, x1: b, z0: o, z1: t, kind: 'oven', grip: 0 }, { x0: a, x1: b, z0, z1: o - GAP, kind: 'panel', grip: 0 }] : [{ x0: a, x1: b, z0, z1: t, kind: 'oven', grip: 0 }];
    }
    return [{ x0: a, x1: b, z0, z1, kind: m.kind === 'dish' ? 'dish' : m.kind === 'pull' ? 'drawer' : m.kind === 'blank' ? 'panel' : 'door', grip: 0 }];
  });
}

/** The fronts of wall units between two heights; the hood keeps its strip free. */
export function upperFronts(mods: Module[], z0: number, z1: number, handle: HandleStyle): Front[] {
  const lift = handle === 'groove' ? 0 : 2;
  return mods.flatMap((m): Front[] => {
    const a = m.x0 + GAP / 2, b = m.x1 - GAP / 2;
    if (m.kind === 'hood') return [{ x0: a, x1: b, z0: z0 + HOOD_STRIP + GAP, z1: z1 - 2, kind: 'panel', grip: 0 }];
    return m.kind === 'doors' ? pairOf(m, z0 + lift, z1 - 2) : [{ x0: a, x1: b, z0: z0 + lift, z1: z1 - 2, kind: 'door', grip: 0 }];
  });
}
/** Height of the steel strip of a built-in hood. */
export const HOOD_STRIP = 45;

/** The fronts of a tall unit: every 60 cm is a column of its own. */
export function tallFronts(x0: number, x1: number, h: number, kind: TallKind): Front[] {
  const n = Math.max(1, Math.round((x1 - x0) / 600)), end = h - 2, out: Front[] = [];
  const order: TallKind[] = [kind, kind === 'fridge' ? 'oven' : 'fridge', 'pantry'];
  for (let i = 0; i < n; i++) {
    const m: Module = { x0: x0 + ((x1 - x0) * i) / n, x1: x0 + ((x1 - x0) * (i + 1)) / n, kind: 'door' }, a = m.x0 + GAP / 2, b = m.x1 - GAP / 2, k = order[Math.min(i, 2)];
    const put = (za: number, zb: number, q: Front['kind']) => { if (zb - za > 30) out.push({ x0: a, x1: b, z0: za, z1: zb, kind: q, grip: 0 }); };
    const leaf = (za: number, zb: number) => { if (zb - za > 30) { if (b - a > 620) out.push(...pairOf(m, za, zb)); else put(za, zb, 'door'); } };
    const low = PLINTH + 2;
    if (k === 'oven' || k === 'micro') {
      const top = Math.min(1450, end - 4), bot = Math.max(low + 100, top - 600), mid = (low + bot - GAP) / 2;
      put(low, mid - GAP / 2, 'drawer'); put(mid + GAP / 2, bot - GAP, 'drawer'); put(bot, top, 'oven');
      const up = k === 'micro' && end - top > 420 ? top + 390 : top;
      if (up > top) put(top + GAP, up, 'micro');
      leaf(up + GAP, end);
    } else if (k === 'fridge') { put(low, Math.min(800, end * 0.4), 'door'); leaf(Math.min(800, end * 0.4) + GAP, end); } else leaf(low, end);
  }
  return out;
}

export interface Grip { x0: number; x1: number; z0: number; z1: number; kind: 'bar' | 'edge' | 'knob' | 'cup'; upright?: boolean; /** The side of the door an upright profile is on. */ at?: 1 | -1 }
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Where the handles of a front are. */
export function gripsOf(f: Front, style: HandleStyle, place: 'base' | 'upper' | 'tall' = 'base'): Grip[] {
  if (style === 'none' || style === 'groove' || f.kind === 'oven' || f.kind === 'micro' || f.kind === 'panel') return [];
  const w = f.x1 - f.x0, h = f.z1 - f.z0, cx = (f.x0 + f.x1) / 2, door = f.kind === 'door', right = f.grip >= 0;
  const spot = (x: number, z: number, a: number, b: number, kind: Grip['kind'], upright?: boolean): Grip => ({ x0: x - a / 2, x1: x + a / 2, z0: z - b / 2, z1: z + b / 2, kind, ...(upright ? { upright } : {}) });
  // The height a hand reaches on a tall door.
  const reach = (half: number) => (f.z0 < 700 ? clamp(1080, f.z0 + 40 + half, f.z1 - 50 - half) : f.z0 + 50 + half);
  if (style === 'edge') {
    if (place === 'tall' && door) return [{ x0: right ? f.x1 - 16 : f.x0 - 1.5, x1: right ? f.x1 + 1.5 : f.x0 + 16, z0: f.z0 + 2, z1: f.z1 - 2, kind: 'edge', upright: true, at: right ? 1 : -1 }];
    return [place === 'upper' ? { x0: f.x0 + 1, x1: f.x1 - 1, z0: f.z0 - 1.5, z1: f.z0 + 16, kind: 'edge' } : { x0: f.x0 + 1, x1: f.x1 - 1, z0: f.z1 - 16, z1: f.z1 + 1.5, kind: 'edge' }];
  }
  if (style === 'bar') {
    if (place === 'tall' && door) { const L = clamp(h * 0.34, 120, 420); return [spot(right ? f.x1 - 42 : f.x0 + 42, reach(L / 2), 11, L, 'bar', true)]; }
    const L = clamp(w * 0.42, Math.min(90, w * 0.7), 320), z = place === 'upper' ? f.z0 + 38 : h < 110 ? (f.z0 + f.z1) / 2 : f.z1 - 38;
    return [spot(f.grip ? (right ? f.x1 - 40 - L / 2 : f.x0 + 40 + L / 2) : cx, z, L, 11, 'bar')];
  }
  if (style === 'cup' && !door) return [spot(cx, h < 110 ? (f.z0 + f.z1) / 2 : f.z1 - 55, Math.min(100, w * 0.6), 40, 'cup')];
  if (!door) { const z = h < 260 ? (f.z0 + f.z1) / 2 : f.z1 - 75; return w > 700 ? [spot(cx - w / 4, z, 30, 30, 'knob'), spot(cx + w / 4, z, 30, 30, 'knob')] : [spot(cx, z, 30, 30, 'knob')]; }
  const z = place === 'upper' ? f.z0 + 60 : place === 'tall' ? reach(15) : f.z1 - 60;
  return [spot(right ? f.x1 - 42 : f.x0 + 42, z, 30, 30, 'knob')];
}

// ---------------------------------------------------------------- whole kitchens

const LEG = 600;
export type KitchenKind = 'kitchen-straight' | 'kitchen-l' | 'kitchen-u' | 'kitchen-base' | 'kitchen-drawers' | 'island' | 'peninsula';

/** The runs of a kitchen and the outline of its worktop. */
export function kitchenPlan(kind: KitchenKind, w: number, d: number, h: number, o: FurnOptValues = {}): { runs: Run[]; top: P2[] } {
  const L = -w / 2, R = w / 2, F = -d / 2, B = d / 2, right = o.side === 'right';
  const one = (ex: Partial<Run>): Run => ({ x0: L, x1: R, f0: L, f1: R, y: F, d, h, sink: null, hob: null, upper: false, turn: 'x', ...ex });
  const box: P2[] = [[L, F], [R, F], [R, B], [L, B]];
  if (kind === 'kitchen-straight') { const k = right ? -1 : 1; return { runs: [one({ sink: (-w / 4) * k, hob: (w / 4) * k, upper: true })], top: box }; }
  if (kind === 'kitchen-base') return { runs: [one({})], top: box };
  if (kind === 'kitchen-drawers') return { runs: [one({ all: 'drawers' })], top: box };
  if (kind === 'island' || kind === 'peninsula') {
    // The cupboards open towards the kitchen (the back of the item); people sit under the overhang at its front.
    const back = kind === 'island' ? 250 : 300, over = kind === 'island' ? 20 : 0, e0 = L - over, e1 = R + 20, fall = o.ends === 'waterfall' ? 20 : 0, f = o.fit;
    return {
      runs: [one({ x0: L + fall, x1: R - fall, f0: L + fall, f1: R - fall, y: F - over, d: d - back + over, turn: 'back', sink: f === 'sink' ? 0 : null, hob: f === 'hob' ? 0 : null })],
      top: [[e0, F], [e1, F], [e1, B + over], [e0, B + over]],
    };
  }
  const q = Math.min(LEG, w / 2), dl = Math.min(LEG, d / 2), yb = B - dl;
  // The back run; a run on a side takes its first (or last) 60 cm, and a strip keeps the handles apart.
  const strip = 30, long = (l: boolean, r: boolean): Run => one({ y: yb, d: dl, sink: 0, upper: true, f0: l ? L + q + strip : L, f1: r ? R - q - strip : R, corner: { at0: l, at1: r } });
  const left = (hob: number | null): Run => one({ x0: F, x1: yb, f0: F, f1: yb - strip, y: L, d: q, hob, turn: 'yl', corner: { at1: true } });
  const rgt = (hob: number | null): Run => one({ x0: -yb, x1: -F, f0: -yb + strip, f1: -F, y: R - q, d: q, hob: hob === null ? null : -hob, turn: 'yr', corner: { at0: true } });
  if (kind === 'kitchen-l') {
    return right ? { runs: [long(false, true), rgt(-d / 6)], top: [[L, yb], [R - q, yb], [R - q, F], [R, F], [R, B], [L, B]] }
      : { runs: [long(true, false), left(-d / 6)], top: [[L, F], [L + q, F], [L + q, yb], [R, yb], [R, B], [L, B]] };
  }
  return { runs: [long(true, true), left(right ? null : 0), rgt(right ? 0 : null)], top: [[L, F], [L + q, F], [L + q, yb], [R - q, yb], [R - q, F], [R, F], [R, B], [L, B]] };
}

/** The sink of a run (in the run's frame). */
export const runSink = (r: Run, k: KitchenLook): SinkSpec | null => (r.sink === null ? null : { cx: r.sink, cy: r.y + Math.min(r.d, 600) / 2 - 5, w: Math.min(800, r.x1 - r.x0 - 40), d: Math.min(500, r.d - 70), z: r.h, bowls: k.bowls, c: 'steel', inner: 'steel2' });
/** The outline of the hob of a run: from, to, front, back. */
export const runHob = (r: Run): [number, number, number, number] | null => (r.hob === null ? null : [r.hob - 300, r.hob + 300, r.y + 60, r.y + Math.min(r.d, 600) - 60]);
/** The bowls cut out of the worktop, in the item's frame. */
export function topHoles(runs: Run[], k: KitchenLook): P2[][] {
  return runs.flatMap((r) => { const s = runSink(r, k), M = turnPoint(r); return s ? sinkBowls(s).map((b) => b.map(([x, y]) => M(x, y))) : []; });
}

const box = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, c: PartColor): Part => ({ t: 'box', x0, y0, x1, y1, z0, z1, c });
/** A part that the plan leaves out (the worktop hides it). */
const under = (p: Part): Part => (p.t === 'slice' ? p : { ...p, hidePlan: true });

/** Fronts with their handles as parts. y = their outer face. */
export function frontParts(fs: Front[], y: number, handle: HandleStyle, place: 'base' | 'upper' | 'tall', hc: PartColor, c: PartColor = 1): Part[] {
  const out: Part[] = [];
  for (const f of fs) {
    if (f.kind === 'oven' || f.kind === 'micro') {
      out.push(box(f.x0, y, f.x1, y + BOARD, f.z0, f.z1, 'dark'), box(f.x0 + 45, y - 2, f.x1 - 45, y, f.z0 + 45, f.z1 - 120, 'glass'));
      if (f.kind === 'oven') out.push(box(f.x0 + 60, y - GRIP_OUT, f.x1 - 60, y - 6, f.z1 - 108, f.z1 - 96, 'steel'));
      continue;
    }
    out.push(box(f.x0, y, f.x1, y + BOARD, f.z0, f.z1, c));
    for (const g of gripsOf(f, handle, place)) out.push(box(g.x0, y - GRIP_OUT, g.x1, y, g.z0, g.z1, hc));
    if (handle === 'groove' && f.kind !== 'panel') out.push(place === 'upper' ? box(f.x0, y + BOARD - 4, f.x1, y + BOARD, f.z0 - 2, f.z0, hc) : box(f.x0, y + BOARD - 4, f.x1, y + BOARD, f.z1, f.z1 + GROOVE - 1, hc));
  }
  return out;
}

function runParts(r: Run, k: KitchenLook, hc: PartColor): Part[] {
  const out: Part[] = [], face = r.y + FACE, back = r.y + r.d, sink = runSink(r, k), bowls = sink ? sinkBowls(sink) : [], hob = runHob(r);
  const p0 = r.x0 - (r.corner?.at0 && r.turn !== 'x' ? 60 : 0), p1 = r.x1 + (r.corner?.at1 && r.turn !== 'x' ? 60 : 0);
  out.push(under(box(p0, r.y + 60, p1, back, 0, PLINTH, 'dark')));
  out.push(under({ t: 'poly', pts: [[r.x0, face + BOARD], [r.x1, face + BOARD], [r.x1, back], [r.x0, back]], ...(bowls.length ? { holes: bowls } : {}), z0: PLINTH, z1: r.h - TOP, c: 1 }));
  out.push(...frontParts(baseFronts(runModules(r), r.h, k.handle), face, k.handle, 'base', hc).map(under));
  // The strip that closes a corner.
  for (const [a, b] of [[r.corner?.at0 ? r.f0 - 50 : NaN, r.f0], [r.f1, r.corner?.at1 ? r.f1 + 50 : NaN]]) if (b - a > 0) out.push(under(box(a, face, b, face + BOARD, PLINTH + 2, r.h - TOP - GAP, 1)));
  if (sink) out.push(...sinkParts(sink), ...tapAt(k.tap, sink.cx, sink.cy + sink.d / 2 - 45, r.h + 3, hc));
  if (hob) out.push(box(hob[0], hob[2], hob[1], hob[3], r.h, r.h + 6, 'dark'));
  if (k.splash !== 'none') out.push(box(r.x0, back - (k.splash === 'low' ? 20 : 12), r.x1, back, r.h, k.splash === 'low' ? r.h + 100 : UPPER.z0, 2));
  if (r.upper && k.upper !== 'none') out.push(...upperParts(r.x0, r.x1, back - UPPER.d, UPPER.d, UPPER.z0, UPPER.z1, r.hob, k, hc));
  return out;
}

/** Wall units as parts. The plan shows their outline only. */
export function upperParts(x0: number, x1: number, y: number, d: number, z0: number, z1: number, hob: number | null, k: KitchenLook, hc: PartColor): Part[] {
  const mods = upperModules(x0, x1, hob), out: Part[] = [];
  if (k.upper === 'shelves') {
    for (const m of mods) {
      if (m.kind === 'hood') { out.push(box(m.x0, y, m.x1, y + d, z0, z1, 1)); continue; }
      const n = shelfCount(z1 - z0);
      for (let i = 0; i < n; i++) { const z = z0 + ((z1 - z0 - 30) * i) / Math.max(1, n - 1), p = box(m.x0, y + d - Math.min(d, 260), m.x1, y + d, z, z + 30, 1); out.push(i ? under(p) : p); }
    }
    return out;
  }
  out.push(box(x0, y + BOARD, x1, y + d, z0, z1, 1));
  for (const m of mods) if (m.kind === 'hood') out.push(under(box(m.x0 + 1, y, m.x1 - 1, y + BOARD, z0, z0 + HOOD_STRIP, 'steel')));
  for (const f of upperFronts(mods, z0, z1, k.handle)) {
    out.push(...frontParts([f], y, k.handle, 'upper', hc).map(under));
    if (k.upper === 'glass' && f.kind === 'door') out.push(under(box(f.x0 + 45, y - 1, f.x1 - 45, y, f.z0 + 45, f.z1 - 45, 'glass')));
  }
  return out;
}
/** Open shelves that fit in a height. */
export const shelfCount = (h: number) => Math.max(1, Math.round(h / 350));

/** All parts of a kitchen, an island or a base unit. hc = the slot of the handles. */
export function kitchenParts(kind: KitchenKind, w: number, d: number, h: number, o: FurnOptValues = {}, hc: PartColor = 3): Part[] {
  const k = kitchenLook(o), { runs, top } = kitchenPlan(kind, w, d, h, o), holes = topHoles(runs, k), out: Part[] = [];
  for (const r of runs) out.push(...mapParts(runParts(r, k, hc), turnPoint(r)));
  out.push({ t: 'poly', pts: top, ...(holes.length ? { holes } : {}), z0: h - TOP, z1: h, c: 2 });
  if ((kind === 'island' || kind === 'peninsula') && o.ends === 'waterfall') {
    const xs = top.map((p) => p[0]), ys = top.map((p) => p[1]), a = Math.min(...xs), b = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    out.push(under(box(a, y0, a + TOP, y1, 0, h - TOP, 2)), under(box(b - TOP, y0, b, y1, 0, h - TOP, 2)));
  }
  return out;
}

/** A tall unit or a larder as parts (its handles are slot 2). */
export function tallParts(w: number, d: number, h: number, kind: TallKind, handle: HandleStyle): Part[] {
  const y = -d / 2 + FACE;
  return [box(-w / 2, -d / 2 + 60, w / 2, d / 2, 0, PLINTH, 'dark'), box(-w / 2, y + BOARD, w / 2, d / 2, PLINTH, h, 1), ...frontParts(tallFronts(-w / 2, w / 2, h, kind), y, handle, 'tall', 2)];
}
