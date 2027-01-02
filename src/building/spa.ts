// 6.1: spa tubs (jacuzzi): round or oval, square and rectangular; standing on the floor, half sunken, or flush with it.
// One description of the tub (outlines, heights, seats) feeds the library parts (plan, sections, simple 3D), the
// opening of a sunken tub in the floor, and the detailed 3D model with its water.

import type { FurnItem, FurnOpt, FurnOptValues, Part, PartColor } from './furniture';

type P2 = [number, number];

export interface Spa {
  round: boolean;
  w: number;
  d: number;
  /** Heights from the floor the tub is set on (negative = below it): rim, underside, basin floor, seats, water. */
  top: number;
  bottom: number;
  floor: number;
  seat: number;
  water: number;
  /** Distances inside the outer edge: the cladding, the rim's inner edge, the basin wall, the front of the seats. */
  clad: number;
  rim: number;
  wall: number;
  bench: number;
  /** Seats, bubbles 0…1, and which slot the rim takes its material from. */
  seats: number;
  bubbles: number;
  rimSlot: 1 | 2;
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const num = (v: number | string | undefined, def: number) => (typeof v === 'number' && Number.isFinite(v) ? v : def);

/** Height of the rim of a tub that is flush with the floor, mm. */
const FLUSH_LIP = 40;

const KINDS = new Set(['jacuzzi-round', 'jacuzzi-square', 'jacuzzi-rect']);
export const isSpa = (kind: string) => KINDS.has(kind);

/** The tub's measures from its size and options. */
export function spaOf(kind: string, w: number, d: number, h: number, opt: FurnOptValues = {}): Spa {
  const half = Math.max(200, Math.min(w, d) / 2), H = Math.max(300, h);
  const rim = clamp(num(opt.rim, 160), 50, half * 0.45);
  const wall = rim + 40;
  const bench = wall + clamp((half - wall) * 0.46, 60, 500);
  const top = opt.set === 'sunk' ? FLUSH_LIP : opt.set === 'half' ? Math.round(clamp(H / 2, 150, 600)) : H;
  const bottom = top - H, floor = bottom + 60, water = top - clamp(H * 0.13, 50, 120);
  return {
    round: kind === 'jacuzzi-round', w, d, top, bottom, floor, seat: floor + (water - floor) * 0.42, water,
    clad: Math.min(35, rim * 0.4), rim, wall, bench,
    seats: Math.round(clamp(num(opt.seats, 5), 2, 8)), bubbles: clamp(num(opt.bub, 60), 0, 100) / 100, rimSlot: opt.rimAs === 'clad' ? 1 : 2,
  };
}

/** Corner radius of a square or rectangular tub `inset` mm inside its edge (a little rounder towards the middle). */
export function spaCorner(s: Spa, inset: number): number {
  const r = clamp(Math.min(s.w, s.d) * 0.09, 60, 260) + inset * 0.25;
  return clamp(r, 1, Math.max(1, Math.min(s.w, s.d) / 2 - inset));
}

/** Lengths of the eight pieces of a tub's outline (corner, side, corner…) on a middle ring; positions along the
 *  outline are fractions of this ring, so the same fraction stays on one line from the edge to the middle. */
function pieces(s: Spa): number[] {
  const i = (s.rim + s.bench) / 2, r = spaCorner(s, i), arc = (Math.PI / 2) * r;
  const X = Math.max(1, s.w - 2 * i - 2 * r), Y = Math.max(1, s.d - 2 * i - 2 * r);
  return [arc / 2, X, arc, Y, arc, X, arc, Y, arc / 2];
}

/** Length of the middle ring, mm. */
export const spaGirth = (s: Spa) => (s.round ? Math.PI * ((s.w + s.d) / 2 - (s.rim + s.bench)) : pieces(s).reduce((a, b) => a + b, 0));

/**
 * A point of the outline `inset` mm inside the edge, at the fraction u of the way around (counterclockwise from the
 * middle of the front left corner), and the direction from it to the inside of the tub.
 */
export function spaAt(s: Spa, u: number, inset: number): { p: P2; n: P2 } {
  const t = ((u % 1) + 1) % 1;
  const hx = Math.max(0, s.w / 2 - inset), hy = Math.max(0, s.d / 2 - inset);
  if (s.round) {
    const a = 1.25 * Math.PI + t * 2 * Math.PI, c = Math.cos(a), q = Math.sin(a);
    const nx = c / Math.max(1, hx), ny = q / Math.max(1, hy), L = Math.hypot(nx, ny) || 1;
    return { p: [hx * c, hy * q], n: [-nx / L, -ny / L] };
  }
  const r = Math.min(spaCorner(s, inset), hx, hy), ps = pieces(s);
  let at = t * ps.reduce((a, b) => a + b, 0), k = 0;
  while (k < 8 && at > ps[k]) at -= ps[k++];
  const f = clamp(at / ps[k], 0, 1);
  // Corners: front left (two halves), front right, back right, back left.
  if (k % 2 === 0) {
    const a = (k === 0 ? 1.25 + 0.25 * f : k === 8 ? 1 + 0.25 * f : 1 + k / 4 + 0.5 * f) * Math.PI;
    const cx = k === 2 || k === 4 ? hx - r : r - hx, cy = k === 4 || k === 6 ? hy - r : r - hy;
    return { p: [cx + r * Math.cos(a), cy + r * Math.sin(a)], n: [-Math.cos(a), -Math.sin(a)] };
  }
  const x = (r - hx) * (1 - 2 * f), y = (r - hy) * (1 - 2 * f);
  return k === 1 ? { p: [x, -hy], n: [0, 1] } : k === 3 ? { p: [hx, y], n: [-1, 0] } : k === 5 ? { p: [-x, hy], n: [0, -1] } : { p: [-hx, -y], n: [1, 0] };
}

/** Positions around the outline for a smooth ring: about n, with the ends of the straight sides kept exactly. */
export function spaSteps(s: Spa, n: number): number[] {
  if (s.round) return Array.from({ length: n }, (_, i) => i / n);
  const ps = pieces(s), P = ps.reduce((a, b) => a + b, 0), out: number[] = [];
  let at = 0;
  ps.forEach((L, k) => {
    const m = Math.max(k === 0 || k === 8 ? 3 : k % 2 ? 2 : 6, Math.round((n * L) / P));
    for (let i = 0; i < m; i++) out.push((at + (L * i) / m) / P);
    at += L;
  });
  return out;
}

/** The outline `inset` mm inside the edge. */
export const spaRing = (s: Spa, inset: number, n = 48): P2[] => spaSteps(s, n).map((u) => spaAt(s, u, inset).p);

/** The middles of the seats (fractions around the outline): spread evenly, with an open place in the middle of the front. */
export function spaSeats(s: Spa): number[] {
  const ps = pieces(s), front = s.round ? 0.125 : (ps[0] + ps[1] / 2) / ps.reduce((a, b) => a + b, 0);
  return Array.from({ length: s.seats }, (_, i) => (front + (i + 0.5) / s.seats) % 1);
}

/** The tub as simple solids: used in the plan, in sections and in the fast 3D view. */
export function spaParts(kind: string, w: number, d: number, h: number, opt: FurnOptValues = {}): Part[] {
  const s = spaOf(kind, w, d, h, opt), n = opt.lod === 'low' ? 28 : 56;
  const R = (inset: number) => spaRing(s, inset, n);
  const poly = (pts: P2[], z0: number, z1: number, c: PartColor, hole?: P2[]): Part => ({ t: 'poly', pts, z0, z1, c, ...(hole ? { holes: [hole] } : {}) });
  const lip = s.top - 50, skin = s.clad + Math.min(40, (s.wall - s.clad) / 2), P = spaGirth(s);
  return [
    // From the outside in, and the water before the seats that stand in it (the order they are drawn in a section).
    poly(R(s.clad), s.bottom, lip, 1, R(skin)),
    poly(R(skin), s.bottom, lip, 2, R(s.wall)),
    poly(R(s.wall), s.floor, s.water, 3),
    poly(R(s.wall), s.bottom, s.floor, 2),
    poly(R(s.wall), s.floor, s.seat, 2, R(s.bench)),
    poly(R(0), lip, s.top, s.rimSlot, R(s.rim)),
    // Headrests on the inner edge of the rim.
    ...spaSeats(s).map((u): Part => {
      const du = Math.min(150, P / s.seats / 3) / P;
      return poly([spaAt(s, u - du, s.rim).p, spaAt(s, u + du, s.rim).p, spaAt(s, u + du, s.rim + 70).p, spaAt(s, u - du, s.rim + 70).p], s.top - 70, s.top - 8, 'dark');
    }),
  ];
}

/** Lines of the plan symbol: the front of the seats, the borders between them, and bubbles. */
export function spaLines(kind: string, w: number, d: number, opt: FurnOptValues = {}): [number, number, number, number][] {
  const s = spaOf(kind, w, d, 900, opt), out: [number, number, number, number][] = [];
  const ring = (pts: P2[]) => pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; out.push([p[0], p[1], q[0], q[1]]); });
  ring(spaRing(s, s.bench, 40));
  for (const u of spaSeats(s)) {
    const e = u + 0.5 / s.seats, a = spaAt(s, e, s.wall).p, b = spaAt(s, e, s.bench).p;
    out.push([a[0], a[1], b[0], b[1]]);
  }
  if (s.bubbles > 0) {
    const m = Math.round(4 + 8 * s.bubbles), R0 = Math.max(60, Math.min(w, d) / 2 - s.bench);
    for (let i = 0; i < m; i++) {
      // A sunflower spiral: evenly spread, the same every time.
      const a = i * 2.39996, k = Math.sqrt((i + 0.5) / m) * R0 * 0.8, r = R0 * (0.05 + 0.03 * ((i * 7) % 3));
      ring(Array.from({ length: 10 }, (_, j): P2 => [k * Math.cos(a) * (w / Math.min(w, d)) + r * Math.cos((j * Math.PI) / 5), k * Math.sin(a) * (d / Math.min(w, d)) + r * Math.sin((j * Math.PI) / 5)]));
    }
  }
  return out;
}

/** Height of the lamp under the water, from the floor the tub is set on. */
export const spaLampZ = (w: number, d: number, h: number, opt: FurnOptValues = {}) => { const s = spaOf('jacuzzi-round', w, d, h, opt); return s.seat + (s.water - s.seat) * 0.55; };

const options = (seats: number): FurnOpt[] => [
  { key: 'set', label: 'אופן ההתקנה', kind: 'choice', choices: [{ v: 'raised', label: 'מוגבה: עומד על הרצפה' }, { v: 'half', label: 'חצי שקוע ברצפה' }, { v: 'sunk', label: 'שקוע: השפה בגובה הרצפה' }], def: 'raised' },
  { key: 'bub', label: 'בועות', kind: 'range', min: 0, max: 100, step: 5, unit: '%', def: 60 },
  { key: 'seats', label: 'מקומות ישיבה', kind: 'range', min: 2, max: 8, step: 1, def: seats },
  { key: 'rim', label: 'רוחב השפה', kind: 'range', min: 80, max: 400, step: 10, unit: 'מ״מ', def: 160 },
  { key: 'rimAs', label: 'חומר השפה', kind: 'choice', choices: [{ v: 'shell', label: 'כמו האגן' }, { v: 'clad', label: 'כמו החיפוי החיצוני' }], def: 'shell' },
];

const tub = (kind: string, label: string, keywords: string, [w, d, h]: [number, number, number], seats: number): FurnItem => ({
  kind, label, cat: 'outdoor', sub: 'בריכות ומים', keywords: `ג׳קוזי ג'קוזי גקוזי ג׳אקוזי ג'אקוזי ספא אמבט חם מים בועות ${keywords}`, w, d, h, elev: 0,
  color: '#8f6a45', color2: '#f3f5f5', color3: '#58b7cf', material: 'ceramic', mats: ['fw-teak', null, null], slots: ['חיפוי חיצוני', 'אגן ושפה', 'צבע המים'], water: 3,
  v4: true, v6: true, mount: 'floor', family: 'spa', rooms: ['bath', 'any'], opts: options(seats),
  parts: (pw, pd, ph, o) => spaParts(kind, pw, pd, ph, o), lines: (pw, pd, o) => spaLines(kind, pw, pd, o),
  light: { type: 'point', z: 500, power: 0.16, temp: '#8fdcff', at: spaLampZ, reach: 1.1 },
  note: 'התאורה הפנימית נדלקת בשעות החושך. ג׳קוזי שקוע פותח לעצמו מקום ברצפה ובקרקע. להמחשה בלבד: משקל המים, האיטום והחשמל דורשים תכנון של אנשי מקצוע.',
});

/** Steps to a raised tub, with an optional handrail. */
const steps: FurnItem = {
  kind: 'jacuzzi-steps', label: 'מדרגות לג׳קוזי', cat: 'outdoor', sub: 'בריכות ומים', keywords: "מדרגות ג'קוזי ספא מאחז יד", w: 800, d: 600, h: 440, elev: 0,
  color: '#8f6a45', color2: '#c9ced2', material: 'wood', mats: ['fw-teak', 'chrome'], slots: ['מדרגות', 'מאחז יד'], v4: true, v6: true, mount: 'floor', rooms: ['bath', 'any'],
  opts: [
    { key: 'n', label: 'מספר מדרגות', kind: 'range', min: 1, max: 4, step: 1, def: 2 },
    { key: 'rail', label: 'מאחז יד', kind: 'choice', choices: [{ v: 'no', label: 'ללא' }, { v: 'left', label: 'משמאל' }, { v: 'right', label: 'מימין' }], def: 'no' },
  ],
  parts: (w, d, h, o) => {
    const n = Math.round(clamp(num(o?.n, 2), 1, 4)), out: Part[] = [];
    for (let k = 0; k < n; k++) out.push({ t: 'box', x0: -w / 2, x1: w / 2, y0: -d / 2 + (d * k) / n, y1: d / 2, z0: (h * k) / n, z1: (h * (k + 1)) / n, c: 1 });
    if (o?.rail === 'left' || o?.rail === 'right') {
      const x = (o.rail === 'left' ? -1 : 1) * (w / 2 - 40), y0 = -d / 2 + d / n / 2, y1 = d / 2 - 40;
      out.push({ t: 'cyl', cx: x, cy: y0, r: 20, z0: h / n, z1: h + 850, c: 2 }, { t: 'cyl', cx: x, cy: y1, r: 20, z0: h, z1: h + 850, c: 2 }, { t: 'box', x0: x - 20, x1: x + 20, y0: y0 - 20, y1: y1 + 20, z0: h + 850, z1: h + 890, c: 2 });
    }
    return out;
  },
};

export const SPA_ITEMS: FurnItem[] = [
  tub('jacuzzi-round', 'ג׳קוזי עגול', 'עגול אובלי', [2200, 2200, 900], 5),
  tub('jacuzzi-square', 'ג׳קוזי מרובע', 'מרובע ריבועי', [2100, 2100, 900], 5),
  tub('jacuzzi-rect', 'ג׳קוזי מלבני', 'מלבני ארוך', [2800, 2100, 900], 6),
  steps,
];
