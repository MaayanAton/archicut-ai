// 6.1: parked cars for streets, car parks and driveways, made by code from a few numbers per body. They are no real model
// of any maker. Frame of a car: x across, its front at -y, z from the road; mm.

import { type Vec2, v2 } from '../geometry/vec';
import type { SiteElement } from '../site/types';
import { linear } from '../surface/compose';
import { type Detail, type HouseMesh, Sheet, type Stuff } from './mesh';

export const CAR_BODIES = ['mini', 'hatch', 'sedan', 'suv', 'van', 'pickup'] as const;
export type CarBody = (typeof CAR_BODIES)[number];
export interface Car { body: CarBody; color: string; w: number; d: number; h: number }

/** Colours of paint seen in the street, the usual ones more often. */
export const CAR_COLORS = ['#f0f0ec', '#c6c9cb', '#8a8f94', '#f0f0ec', '#3b3f44', '#c6c9cb', '#17191c', '#24416e', '#f0f0ec', '#9c1c1f', '#d2c9b6', '#5c7b92'];

/** s = distance from the front, z = height. */
interface Shape {
  L: number; W: number; H: number;
  /** Wheels: radius, and how far their axles are from the front. */
  R: number; axles: [number, number];
  /** Lower edge of the body, front edge of the bonnet, height of the rear end. */
  sill: number; nose: number; end: number;
  cowl: [number, number]; roof: [number, number, number, number, number];
  /** Foot of the rear window; it reaches the rear end in cars with a tailgate. */
  tail: [number, number];
  belt: [number, number];
  /** Pillar between the doors, and the end of the side windows. */
  pillars: [number, number];
}
export const CARS: Record<CarBody, Shape> = {
  mini: { L: 3650, W: 1640, H: 1520, R: 292, axles: [715, 3065], sill: 185, nose: 790, end: 1010, cowl: [930, 1015], roof: [1630, 1470, 2250, 3240, 1445], tail: [3640, 1010], belt: [965, 1010], pillars: [2230, 3080] },
  hatch: { L: 4270, W: 1800, H: 1460, R: 322, axles: [865, 3490], sill: 180, nose: 725, end: 985, cowl: [1130, 965], roof: [1960, 1412, 2560, 3630, 1385], tail: [4260, 985], belt: [925, 985], pillars: [2560, 3520] },
  sedan: { L: 4690, W: 1830, H: 1445, R: 330, axles: [905, 3700], sill: 175, nose: 705, end: 975, cowl: [1260, 950], roof: [2110, 1396, 2700, 3360, 1372], tail: [4020, 1010], belt: [912, 978], pillars: [2690, 3560] },
  suv: { L: 4500, W: 1855, H: 1675, R: 362, axles: [885, 3570], sill: 240, nose: 885, end: 1120, cowl: [1190, 1100], roof: [1960, 1622, 2600, 3900, 1600], tail: [4490, 1120], belt: [1060, 1125], pillars: [2560, 3680] },
  van: { L: 4790, W: 1870, H: 1860, R: 332, axles: [860, 3820], sill: 195, nose: 880, end: 1080, cowl: [930, 1120], roof: [1820, 1790, 2700, 4470, 1815], tail: [4780, 1080], belt: [1070, 1090], pillars: [2620, 4330] },
  pickup: { L: 5260, W: 1860, H: 1790, R: 384, axles: [905, 4020], sill: 300, nose: 955, end: 1130, cowl: [1310, 1130], roof: [2080, 1740, 2560, 3270, 1728], tail: [3470, 1150], belt: [1085, 1130], pillars: [2690, 3240] },
};

type V3 = [number, number, number];
type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => linear(hex) as Rgb;
const GLASS = rgb('#1a2024'), BLACK = rgb('#121315'), PLASTIC = rgb('#24262a'), RUBBER = rgb('#1a1b1d'), RIM = rgb('#b9bdc1'), WELL = rgb('#0c0d0e'), LAMP = rgb('#e8edf1'), RED = rgb('#a5151b'), YELLOW = rgb('#f2c21a'), BLUE = rgb('#1d4fa3');

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mix3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (u: V3, v: V3): V3 => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Height of the roof line over the middle of the car. */
function topOf(c: Shape, s: number): number {
  const [r0, z0, m, r1, z1] = c.roof;
  if (s <= c.cowl[0]) { const t = Math.max(0, Math.min(1, (s - 100) / (c.cowl[0] - 100))); return c.nose + (c.cowl[1] - c.nose) * t ** 0.72; }
  if (s <= r0) { const t = (s - c.cowl[0]) / (r0 - c.cowl[0]); return lerp(c.cowl[1], z0, t) + 26 * Math.sin(Math.PI * t); }
  if (s <= m) return c.H - (c.H - z0) * ((m - s) / (m - r0)) ** 2;
  if (s <= r1) return c.H - (c.H - z1) * ((s - m) / (r1 - m)) ** 2;
  if (s <= c.tail[0]) { const t = (s - r1) / (c.tail[0] - r1); return lerp(z1, c.tail[1], t) + 24 * Math.sin(Math.PI * t); }
  return lerp(c.tail[1], c.end, (s - c.tail[0]) / Math.max(1, c.L - c.tail[0]));
}
const sample = (list: [number, number][], z: number) => {
  if (z <= list[0][0]) return list[0][1];
  for (let i = 1; i < list.length; i++) if (z <= list[i][0]) return lerp(list[i - 1][1], list[i][1], (z - list[i - 1][0]) / (list[i][0] - list[i - 1][0]));
  return list[list.length - 1][1];
};
/** How far the front (and the rear) steps back at a height. */
const noseBack = (c: Shape, z: number) => sample([[c.sill, 120], [c.sill + 70, 48], [c.nose * 0.55, 0], [c.nose * 0.74, 6], [c.nose * 0.92, 44], [c.nose, 105]], z);
const tailBack = (c: Shape, z: number) => sample([[c.sill, 110], [c.sill + 90, 36], [c.end * 0.5, 0], [c.end * 0.78, 12], [c.end - 30, 46], [c.end, 80]], z);
/** How far a point of the front (or the rear) lies from the very end: the corners are rounded in plan as well. */
const back = (c: Shape, front: boolean, x: number, z: number) => (front ? noseBack(c, z) : tailBack(c, z)) + (front ? 215 : 170) * (Math.abs(x) / (c.W / 2)) ** 3.6;

/** Rows of a cross-section, from the middle of the floor over the side to the middle of the roof. */
const ROWS = 12;
const COLS = [1, 0.92, 0.8, 0.68, 0.38, 0];

interface Body { c: Shape; at: number[]; grid: V3[][]; hatch: boolean }
/** The right half of the body as a net: stations along the car, rows around it. */
function bodyOf(c: Shape, detail: Detail): Body {
  const { L, W, H } = c, half = W / 2, Ra = c.R + 52, hatch = c.tail[0] > L - 260;
  const taper = (s: number) => 1 - 0.1 * Math.max(0, 1 - s / 760) ** 2.2 - 0.085 * Math.max(0, 1 - (L - s) / 640) ** 2.2;
  // ---- where the sections are taken
  const arcs = detail === 0 ? [0, 40, 90, 140, 180] : detail === 1 ? [0, 16, 36, 62, 90, 118, 144, 164, 180] : [0, 10, 22, 36, 52, 70, 90, 110, 128, 144, 158, 170, 180];
  const arch = c.axles.flatMap((a) => arcs.map((t) => a - Ra * Math.cos((t * Math.PI) / 180)));
  const between = (a: number, b: number, n: number) => Array.from({ length: n - 1 }, (_, i) => lerp(a, b, (i + 1) / n));
  const k = detail === 0 ? 1 : detail === 1 ? 2 : 3, [r0, , rm, r1] = c.roof;
  const other = [330, c.cowl[0], ...between(c.cowl[0], r0, 1 + k), r0, ...between(r0, rm, k + 1), rm, ...between(rm, r1, k + 1), r1, ...between(r1, Math.min(c.tail[0], L - 300), 1 + k), Math.min(c.tail[0], L - 300), L - 300,
    c.pillars[0] - 40, c.pillars[0] + 40, c.pillars[1]];
  const at = [...arch];
  for (const s of other) if (s > 320 && s < L - 290 && !at.some((q) => Math.abs(q - s) < 14)) at.push(s);
  at.sort((p, q) => p - q);
  const mid = lerp(c.belt[0], c.belt[1], 0.5), crease = Math.max(c.sill + 0.62 * (mid - c.sill), c.R + Ra + 34);
  // The side of the body bulges the same way everywhere, so the arches over the wheels are clean cuts in it.
  const bulge = (z: number) => sample([[c.sill, 0.925], [c.sill + 26, 0.955], [lerp(c.sill, crease, 0.45), 0.99], [crease, 1]], z);
  const beltAt = (s: number) => lerp(c.belt[0], c.belt[1], Math.max(0, Math.min(1, (s - c.cowl[0]) / (L - 300 - c.cowl[0]))));
  const archAt = (s: number) => { let z = c.sill; for (const a of c.axles) { const d = Math.abs(s - a); if (d < Ra - 0.5) z = Math.max(z, c.R + Math.sqrt(Ra * Ra - d * d)); } return z; };
  // ---- one section: rows of [share of the half width, height]
  const rows = (s: number, low: number, cabin: boolean): [number, number][] => {
    const top = topOf(c, s), belt = cabin ? beltAt(s) : Math.min(beltAt(s), top - 42), cr = Math.min(crease, belt - 60);
    const z2 = low + (low > c.sill + 1 ? 3 : 26), z3 = lerp(low, cr, 0.45);
    const side: [number, number][] = [[0, low], [low > c.sill + 1 ? 0.88 : 0.86, low], [bulge(z2), z2], [bulge(z3), z3], [bulge(cr), cr], [0.988, belt - 46], [0.958, belt]];
    if (!cabin) return [...side, [0.958 * COLS[1], top - 20], [0.958 * COLS[2], top - 11], [0.958 * COLS[3], top - 7], [0.958 * COLS[4], top - 2], [0, top]];
    const zt = Math.max(belt + 14, top - (s < r0 || s > r1 ? 30 : 64)), xt = 0.935 - 0.2 * ((zt - belt) / (H - belt)), roof = s < r0 || s > r1;
    return [...side, [0.94, belt + 12], [xt, zt], [xt - (roof ? 0.062 : 0.04), Math.max(belt + 16, top - (roof ? 14 : 27))], [xt * 0.52, top - (roof ? 3 : 7)], [0, top]];
  };
  const inCabin = (s: number) => s >= c.cowl[0] - 1 && (hatch || s <= c.tail[0] + 1);
  // The glass in front and behind is bent: its middle lies further out than its sides.
  const bow = (s: number, x: number) => (s >= c.cowl[0] - 1 && s <= r0 ? -95 * (1 - x * x) * (1 - 0.6 * ((s - c.cowl[0]) / (r0 - c.cowl[0]))) : s > r1 && !hatch && s <= c.tail[0] + 1 ? 70 * (1 - x * x) * ((s - r1) / (c.tail[0] - r1)) : 0);
  const net = at.map((s) => rows(s, archAt(s), inCabin(s)).map(([x, z], r): V3 => [x * half * taper(s), s + (r > 7 ? bow(s, x) : 0) - L / 2, z]));
  // ---- the ends: rounded in plan and leaning back above and below
  const endRow = (front: boolean): V3[] => rows(front ? 100 : L, c.sill, false).map(([x, z], r): V3 => {
    const zz = r < 7 || front ? z : Math.min(z, c.end), X = x * half * taper(front ? 0 : L), e = back(c, front, X, zz);
    return [X, (front ? e : L - e) - L / 2, zz];
  });
  return { c, at: [170, ...at, L - 170], grid: [endRow(true), ...net, endRow(false)], hatch };
}

/** Triangles in the making: neighbours that bend little share their normals, so the paint flows over the edges of the net. */
class Skin {
  private faces: { p: V3[]; n: V3; c: Rgb; s: Stuff; g: number }[] = [];
  private scale: V3;
  constructor(scale: V3) { this.scale = scale; }
  face(p: V3[], c: Rgb, s: Stuff = 'gloss', g = 0) {
    const q = p.map((v): V3 => [v[0] * this.scale[0], v[1] * this.scale[1], v[2] * this.scale[2]]);
    // The normal of a quad that is a little bent: across both diagonals.
    const n = q.length === 4 ? cross(minus(q[2], q[0]), minus(q[3], q[1])) : cross(minus(q[1], q[0]), minus(q[2], q[0]));
    if (Math.hypot(...n) > 1) this.faces.push({ p: q, n, c, s, g });
  }
  /** On both sides of the car. */
  both(p: V3[], c: Rgb, s: Stuff = 'gloss', g = 0) { this.face(p, c, s, g); this.face(p.map((v): V3 => [-v[0], v[1], v[2]]).reverse(), c, s, g); }
  build(): HouseMesh {
    const key = (v: V3, g: number) => `${g}|${Math.round(v[0] * 2)}|${Math.round(v[1] * 2)}|${Math.round(v[2] * 2)}`, at = new Map<string, V3[]>(), out: HouseMesh = {};
    for (const f of this.faces) for (const v of f.p) { const k = key(v, f.g); let l = at.get(k); if (!l) at.set(k, l = []); l.push(f.n); }
    for (const f of this.faces) {
      const s = (out[f.s] ??= new Sheet()), o = s.pos.length / 3, u = unit(f.n);
      for (const v of f.p) {
        const n: V3 = [0, 0, 0];
        for (const m of at.get(key(v, f.g))!) { const w = unit(m); if (w[0] * u[0] + w[1] * u[1] + w[2] * u[2] > 0.72) { n[0] += m[0]; n[1] += m[1]; n[2] += m[2]; } }
        const q = unit(n);
        s.pos.push(...v); s.nor.push(...q); s.col.push(...f.c); s.uv.push(v[0], v[1]);
      }
      for (let i = 1; i + 1 < f.p.length; i++) s.idx.push(o, o + i, o + i + 1);
    }
    return out;
  }
}

/** A flat box, for plates, rails and handles. */
function box(k: Skin, a: V3, b: V3, c: Rgb, s: Stuff, both = false) {
  const [x0, y0, z0] = a, [x1, y1, z1] = b, put = (p: V3[]) => (both ? k.both(p, c, s, 9) : k.face(p, c, s, 9));
  put([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]); put([[x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]]);
  put([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]); put([[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]]);
  put([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]);
}

function wheel(k: Skin, c: Shape, y: number, detail: Detail) {
  const n = detail === 0 ? 10 : detail === 1 ? 20 : 32, R = c.R, out = c.W / 2 - 16, dir = Array.from({ length: n + 1 }, (_, i) => { const a = (i / n - 0.25) * 2 * Math.PI; return [Math.cos(a), Math.sin(a)]; });
  const p = (r: number, u: number, i: number): V3 => [out - u, y + dir[i][0] * r, R + dir[i][1] * r];
  const turn = (list: [number, number][], col: Rgb, s: Stuff, g: number) => { for (let i = 0; i < n; i++) for (let j = 0; j + 1 < list.length; j++) k.both([p(list[j][0], list[j][1], i), p(list[j][0], list[j][1], i + 1), p(list[j + 1][0], list[j + 1][1], i + 1), p(list[j + 1][0], list[j + 1][1], i)].reverse() as V3[], col, s, g); };
  turn(detail === 0 ? [[0.66 * R, 8], [0.97 * R, 10], [R, 34], [R, 190]] : [[0.655 * R, 14], [0.8 * R, 2], [0.94 * R, 6], [R, 32], [R, 190]], RUBBER, 'flat', 2);
  if (detail === 0) { for (let i = 0; i < n; i++) k.both([p(0, 24, i), p(0.66 * R, 12, i), p(0.66 * R, 12, i + 1)], RIM, 'metal', 3); return; }
  turn([[0.6 * R, 26], [0.655 * R, 14]], RIM, 'metal', 3);
  for (let i = 0; i < n; i++) k.both([p(0, 70, i), p(0.62 * R, 60, i), p(0.62 * R, 60, i + 1)], WELL, 'flat', 4);
  // Five pairs of spokes, and the hub.
  for (let q = 0; q < 10; q++) {
    const a = ((Math.floor(q / 2) + (q % 2 ? 0.17 : -0.17)) / 5) * 2 * Math.PI + 0.3, dx = Math.cos(a), dz = Math.sin(a), at = (r: number, w: number, u: number): V3 => [out - u, y + dx * r - dz * w, R + dz * r + dx * w];
    const w0 = 0.055 * R, w1 = 0.042 * R, r0 = 0.1 * R, r1 = 0.63 * R;
    k.both([at(r0, w0, 34), at(r0, -w0, 34), at(r1, -w1, 20), at(r1, w1, 20)], RIM, 'metal', 5);
    k.both([at(r0, w0, 62), at(r0, w0, 34), at(r1, w1, 20), at(r1, w1, 60)], RIM, 'metal', 6);
    k.both([at(r0, -w0, 34), at(r0, -w0, 62), at(r1, -w1, 60), at(r1, -w1, 20)], RIM, 'metal', 7);
  }
  for (let i = 0; i < n; i++) k.both([p(0, 24, i), p(0.17 * R, 28, i), p(0.17 * R, 28, i + 1)], RIM, 'metal', 8);
}

/** The triangles of a car. */
export function carMesh(car: Car, detail: Detail): HouseMesh {
  const c = CARS[car.body], b = bodyOf(c, detail), { grid, at } = b, n = grid.length, paint = rgb(car.color), k = new Skin([car.w / c.W, car.d / c.L, car.h / c.H]);
  const [r0, , , r1] = c.roof, tail = b.hatch ? c.L : c.tail[0], [pB, pC] = c.pillars;
  // ---- the body
  for (let i = 0; i + 1 < n; i++) for (let r = 0; r + 1 < ROWS; r++) {
    const s0 = at[i], s1 = at[i + 1], m = (s0 + s1) / 2, q = [grid[i][r], grid[i + 1][r], grid[i + 1][r + 1], grid[i][r + 1]];
    if (r === 0) { k.both(q, WELL, 'flat', 1); continue; }
    const side = r === 7 && m > c.cowl[0] && m < pC && (m < pB - 40 || m > pB + 40), front = r >= 9 && m > c.cowl[0] && m < r0, rear = r >= 9 && m > r1 && m < tail, post = r === 7 && Math.abs(m - pB) <= 40;
    k.both(q, side || front || rear ? GLASS : post ? BLACK : r === 1 ? PLASTIC : paint, 'gloss');
  }
  // ---- its ends
  const half = (z: number, x: number, front: boolean, lift = 0): V3 => {
    const X = x * Math.abs(grid[front ? 0 : n - 1][4][0]), e = back(c, front, X, z) - lift;
    return [X, (front ? e : c.L - e) - c.L / 2, z];
  };
  for (const front of [true, false]) {
    const row = grid[front ? 0 : n - 1], net = [1, 2, 3, 4, 5, 6].map((r) => COLS.map((x): V3 => { const [X, , z] = row[r], e = back(c, front, X * x, z); return [X * x, (front ? e : c.L - e) - c.L / 2, z]; }));
    net.push(COLS.map((_, j) => row[6 + j]));
    for (let r = 0; r + 1 < net.length; r++) for (let j = 0; j + 1 < COLS.length; j++) {
      const q = [net[r][j], net[r + 1][j], net[r + 1][j + 1], net[r][j + 1]];
      k.both(front ? q : [q[0], q[3], q[2], q[1]], r === 0 ? PLASTIC : paint, 'gloss');
    }
    // Lamps, grille and number plate lie on the rounded end.
    const strip = (x0: number, x1: number, z0: number, z1: number, col: Rgb, lift: number, s: Stuff = 'gloss', skew = 0) => {
      const m = Math.max(1, Math.round((Math.abs(x1 - x0) * 5) / (detail === 0 ? 3 : 1)));
      for (let i = 0; i < m; i++) { const a = lerp(x0, x1, i / m), e = lerp(x0, x1, (i + 1) / m), up = (x: number) => skew * (x - x0); const q = [half(z0 + up(a), a, front, lift), half(z1 + up(a), a, front, lift), half(z1 + up(e), e, front, lift), half(z0 + up(e), e, front, lift)]; k.both(front ? q : [q[0], q[3], q[2], q[1]], col, s, 10); }
    };
    if (front) {
      strip(0.97, 0.6, c.nose * 0.77, c.nose * 0.9, BLACK, 5, 'gloss', 60);
      strip(0.95, 0.66, c.nose * 0.79, c.nose * 0.87, LAMP, 8, 'gloss', 60);
      strip(0.42, 0, c.nose * 0.72, c.nose * 0.86, BLACK, 5, 'gloss');
      strip(0.78, 0, c.sill + 60, c.sill + 170, PLASTIC, 5, 'flat');
    } else {
      strip(0.98, 0.62, c.end * 0.76, c.end * 0.9, RED, 6);
      strip(0.8, 0, c.sill + 20, c.sill + 130, PLASTIC, 5, 'flat');
    }
    const zp = front ? c.nose * 0.56 : c.end * 0.62, y = half(zp, 0, front)[1], t = front ? -1 : 1;
    box(k, [-260, Math.min(y, y + 14 * t), zp - 55], [260, Math.max(y, y + 14 * t), zp + 55], YELLOW, 'flat');
    if (detail > 0) box(k, [front ? 214 : -260, Math.min(y, y + 16 * t), zp - 55], [front ? 260 : -214, Math.max(y, y + 16 * t), zp + 55], BLUE, 'flat');
  }
  for (const a of c.axles) wheel(k, c, a - c.L / 2, detail);
  // The floor between the wheels, so no sun shines through under the car.
  { const x = c.W / 2 - 215, y = c.L / 2 - 190, z = c.sill + 12; k.face([[-x, -y, z], [-x, y, z], [x, y, z], [x, -y, z]], WELL, 'flat', 17); }
  if (detail === 0) return k.build();

  // ---- on the sides: the lines of the doors, handles, mirrors
  const on = (s: number, r: number, lift: number): V3 => {
    let i = 1;
    while (i + 2 < n && at[i + 1] < s) i++;
    const t = Math.max(0, Math.min(1, (s - at[i]) / (at[i + 1] - at[i]))), j = Math.floor(r), f = r - j, p = (u: number) => mix3(grid[i][u], grid[i + 1][u], t), q = mix3(p(j), p(Math.min(ROWS - 1, j + 1)), f);
    const w = unit(cross(minus(grid[i + 1][j], grid[i][j]), minus(grid[i][j + 1], grid[i][j])));
    return [q[0] + w[0] * lift, q[1] + w[1] * lift, q[2] + w[2] * lift];
  };
  const line = (s: number, rA: number, rB: number) => { const m = 6; for (let i = 0; i < m; i++) { const a = lerp(rA, rB, i / m), e = lerp(rA, rB, (i + 1) / m); k.both([on(s - 4, a, 4), on(s + 4, a, 4), on(s + 4, e, 4), on(s - 4, e, 4)], WELL, 'flat', 11); } };
  const doorA = Math.max(c.cowl[0] + 60, c.axles[0] + c.R + 90), doorC = Math.min(pC - 60, c.axles[1] - c.R * 0.35);
  line(doorA, 2.4, 6); line(pB, 2.4, 6);
  for (let i = 1; i + 1 < n && at[i + 1] <= c.cowl[0] + 1; i++) k.both([on(at[i], 8.05, 1.5), on(at[i + 1] - 0.5, 8.05, 1.5), on(at[i + 1] - 0.5, 7.98, 1.5), on(at[i], 7.98, 1.5)].reverse() as V3[], WELL, 'flat', 16);
  if (car.body !== 'mini') line(doorC, doorC > c.axles[1] - c.R - 60 ? 4.2 : 2.4, 6);
  for (const s of [pB - 250, ...(car.body === 'mini' ? [] : [doorC - 250])]) for (const [z0, z1, col, lift] of [[4.86, 5.16, PLASTIC, 3], [4.92, 5.12, paint, 20]] as const) k.both([on(s, z0, lift), on(s + 190, z0, lift), on(s + 190, z1, lift), on(s, z1, lift)], col, 'gloss', 12);
  // A mirror is a rounded block on a short arm.
  const ms = c.cowl[0] + 300, mz = lerp(c.belt[0], c.belt[1], 0.2) + 105, mx = c.W / 2 + 92, my = ms - c.L / 2, rings = 5, turns = 10;
  const blob = (i: number, j: number): V3 => { const a = (i / rings) * Math.PI, e = (j / turns) * 2 * Math.PI, pw = (v: number) => Math.sign(v) * Math.abs(v) ** 0.6; return [mx + 98 * pw(Math.cos(a)), my + 52 * pw(Math.sin(a)) * pw(Math.cos(e)), mz + 68 * pw(Math.sin(a)) * pw(Math.sin(e))]; };
  for (let i = 0; i < rings; i++) for (let j = 0; j < turns; j++) k.both([blob(i, j), blob(i + 1, j), blob(i + 1, j + 1), blob(i, j + 1)].reverse() as V3[], paint, 'gloss', 13);
  k.both([[mx - 78, my + 53, mz - 46], [mx - 78, my + 53, mz + 46], [mx + 78, my + 53, mz + 46], [mx + 78, my + 53, mz - 46]], GLASS, 'gloss', 15);
  box(k, [c.W / 2 - 60, my - 16, mz - 62], [c.W / 2 + 40, my + 16, mz - 34], BLACK, 'flat', true);
  if (car.body === 'suv') box(k, [c.W / 2 * 0.7, r0 + 160 - c.L / 2, c.H - 24], [c.W / 2 * 0.7 + 28, r1 - 40 - c.L / 2, c.H + 22], RIM, 'metal', true);
  if (car.body === 'pickup') {
    // The bed: a dark cover over it, with a rim of paint around.
    const z = topOf(c, c.tail[0] + 200) + 6, a = c.tail[0] + 90 - c.L / 2, e = c.L / 2 - 210;
    k.face([[-c.W * 0.4, a, z], [c.W * 0.4, a, z], [c.W * 0.4, e, z], [-c.W * 0.4, e, z]], PLASTIC, 'flat', 14);
  }
  return k.build();
}

/** A car far down the street, in about a hundred triangles: its body, its windows and its wheels. */
export function carFar(car: Car): HouseMesh {
  const c = CARS[car.body], k = new Skin([car.w / c.W, car.d / c.L, car.h / c.H]), paint = rgb(car.color), half = c.W / 2, [r0, , , r1] = c.roof, tail = Math.min(c.tail[0], c.L - 110);
  const at = [70, c.cowl[0], r0, r1, tail, c.L - 60].filter((s, i, l) => !i || s - l[i - 1] > 40), low = c.sill + 40;
  const rows = at.map((s, i): V3[] => {
    const top = topOf(c, s), end = i === 0 || i === at.length - 1, roof = s >= r0 && s <= r1, w = half * (end ? 0.86 : 1), belt = Math.min(lerp(c.belt[0], c.belt[1], s / c.L), top - 40), y = s - c.L / 2;
    return [[w * 0.94, y, low], [w, y, belt], [half * (roof ? 0.74 : 0.86), y, top], [0, y, top + (roof ? 20 : 6)]];
  });
  for (let i = 0; i + 1 < at.length; i++) {
    const a = rows[i], b = rows[i + 1], m = (at[i] + at[i + 1]) / 2, cabin = m > c.cowl[0] && m < tail, roof = m > r0 && m < r1;
    k.both([a[0], b[0], b[1], a[1]], paint, 'gloss', 1);
    k.both([a[1], b[1], b[2], a[2]], cabin ? GLASS : paint, 'gloss', cabin ? 2 : 1);
    k.both([a[2], b[2], b[3], a[3]], cabin && !roof ? GLASS : paint, 'gloss', cabin && !roof ? 3 : 1);
  }
  for (const [r, front] of [[rows[0], true], [rows[rows.length - 1], false]] as const) {
    const mid = (v: V3): V3 => [0, v[1], v[2]], q: V3[] = [r[0], r[1], r[2], r[3], mid(r[0])];
    k.both(front ? [...q].reverse() : q, paint, 'gloss', 4);
    const y = r[0][1] + (front ? -6 : 6), z = lerp(r[0][2], r[2][2], 0.68), lamp: V3[] = [[r[1][0] * 0.98, y, z - 60], [r[1][0] * 0.98, y, z + 60], [r[1][0] * 0.62, y, z + 60], [r[1][0] * 0.62, y, z - 60]];
    k.both(front ? [...lamp].reverse() : lamp, front ? LAMP : RED, 'gloss', 5);
  }
  // (Wheels of eight sides that stand on one of them.)
  const r = c.R * 1.08;
  for (const a of c.axles) k.both(Array.from({ length: 8 }, (_, i): V3 => { const t = (i / 8) * 2 * Math.PI + 0.39; return [half + 4, a - c.L / 2 + Math.cos(t) * r, c.R + Math.sin(t) * r]; }), RUBBER, 'flat', 6);
  return k.build();
}

// ------------------------------------------------------------------ in the drawings

/** The car from above: its outline, its windows and a few lines. */
export function carPlan(car: Car): { outline: Vec2[]; glass: Vec2[][]; lines: Vec2[][] } {
  const c = CARS[car.body], b = bodyOf(c, 1), kx = car.w / c.W, ky = car.d / c.L, n = b.grid.length, [r0, , , r1] = c.roof;
  const p = (v: V3) => v2(v[0] * kx, v[1] * ky), flip = (l: Vec2[]) => l.map((q) => v2(-q.x, q.y)).reverse();
  const end = (front: boolean) => COLS.slice(1).map((x) => { const X = b.grid[front ? 0 : n - 1][4][0] * x, e = back(c, front, X, front ? c.nose * 0.6 : c.end * 0.5); return p([X, (front ? e : c.L - e) - c.L / 2, 0]); });
  const half = [...end(true).reverse(), ...b.grid.map((g) => p(g[4])), ...end(false)];
  const at = (s: number) => b.at.reduce((best, v, i) => (Math.abs(v - s) < Math.abs(b.at[best] - s) ? i : best), 0);
  // A window in front or behind: its lower and upper edges, bent like the glass.
  const pane = (sA: number, sB: number): Vec2[] => { const row = (i: number) => [11, 10, 9].map((r) => p(b.grid[i][r])), A = row(at(sA)), B = row(at(sB)); return [...flip(A), ...A.slice(1), ...[...B].reverse(), ...flip(B).reverse().slice(1)]; };
  const side = (sA: number, sB: number): Vec2[] => { const l = b.grid.slice(at(sA), at(sB) + 1); return [...l.map((g) => p(g[7])), ...l.map((g) => p(g[8])).reverse()]; };
  const wins = [side(c.cowl[0] + 1, c.pillars[0] - 40), side(c.pillars[0] + 40, c.pillars[1])];
  const cover = car.body === 'pickup' ? [[v2(-c.W * 0.4 * kx, (c.tail[0] + 90 - c.L / 2) * ky), v2(c.W * 0.4 * kx, (c.tail[0] + 90 - c.L / 2) * ky), v2(c.W * 0.4 * kx, (c.L / 2 - 210) * ky), v2(-c.W * 0.4 * kx, (c.L / 2 - 210) * ky)]] : [];
  return { outline: [...half, ...flip(half).slice(1, -1)], glass: [pane(c.cowl[0], r0), pane(r1, b.hatch ? c.L - 200 : c.tail[0]), ...wins, ...wins.map(flip)], lines: cover };
}

export type CarPart =
  | { t: 'prism'; poly: Vec2[]; /** Heights: c + cx·x + cy·y. */ z0: Lin3; z1: Lin3; color: string }
  /** A thin upright sheet on a side of the car, seen from outside only: its outline as (distance from a, height). */
  | { t: 'sheet'; a: Vec2; b: Vec2; face: [number, number][]; color: string };
interface Lin3 { c: number; cx: number; cy: number }

const kept = new Map<string, CarPart[]>();
/** Solids for sections and elevations: the body in pieces along the car with the slopes of its roof line, tyres, and its windows, wheels and lamps as sheets. */
export function carParts(car: Car): CarPart[] {
  const key = JSON.stringify(car), hit = kept.get(key);
  if (hit) return hit;
  const c = CARS[car.body], kx = car.w / c.W, ky = car.d / c.L, kz = car.h / c.H, hw = (c.W / 2) * kx, Y = (s: number) => (s - c.L / 2) * ky, [r0, , rm, r1] = c.roof, tailEnd = Math.min(c.tail[0], c.L - 90), out: CarPart[] = [];
  /** A piece from s = a to e and x = x0 to x1; its lower and upper sides rise along the car, the upper one also falls by k for each mm of x. */
  const piece = (a: number, e: number, x0: number, x1: number, low: [number, number], top: [number, number], color: string, fall = 0, from = 0) => {
    const ya = Y(a), ye = Y(e), lin = ([za, ze]: [number, number], cx: number, c0: number): Lin3 => { const g = (ze - za) / (ye - ya); return { c: za - g * ya + c0, cx, cy: g }; };
    out.push({ t: 'prism', poly: [v2(x0, ya), v2(x1, ya), v2(x1, ye), v2(x0, ye)], z0: lin(low, 0, 0), z1: lin(top, -fall, fall * from), color });
  };
  for (const a of c.axles) for (const m of [-1, 1]) { const x = m * (hw - (16 + 102) * kx); piece(a - 0.35 * c.R, a + 0.35 * c.R, x - 102 * kx, x + 102 * kx, [0, 0], [c.R * kz, c.R * kz], TYRE); }
  const sill = c.sill * kz, belt = c.belt[0] * kz, top = (s: number) => topOf(c, s) * kz;
  piece(0, 105, -hw * 0.8, hw * 0.8, [c.nose * 0.5 * kz, sill], [c.nose * 0.72 * kz, top(105)], car.color);
  piece(c.L - 80, c.L, -hw * 0.84, hw * 0.84, [sill, c.end * 0.45 * kz], [top(c.L - 80), c.end * 0.8 * kz], car.color);
  const cuts = [105, 330, (330 + c.cowl[0]) / 2, c.cowl[0], (c.cowl[0] + r0) / 2, r0, rm, r1, (r1 + tailEnd) / 2, tailEnd, c.L - 80].filter((s, i, l) => i === 0 || s - l[i - 1] > 15), cabinEnd = c.tail[0] > c.L - 260 ? c.L : c.tail[0];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i], e = cuts[i + 1], za = top(a), ze = top(e), w = hw * (i === 0 || i + 2 === cuts.length ? 0.93 : 1);
    if (a < c.cowl[0] - 1 || e > cabinEnd + 1) { piece(a, e, -w, w, [sill, sill], [za, ze], car.color); continue; }
    piece(a, e, -w, w, [sill, sill], [Math.min(za, belt), Math.min(ze, belt)], car.color);
    // The cabin leans in towards the roof.
    const inner = 0.72 * w, outer = 0.94 * w, k = Math.max(0, Math.max(za, ze) - belt) / (outer - inner);
    piece(a, e, -inner, inner, [belt - 150, belt - 150], [za, ze], car.color);
    piece(a, e, inner, outer, [belt - 150, belt - 150], [za, ze], car.color, k, inner);
    piece(a, e, -outer, -inner, [belt - 150, belt - 150], [za, ze], car.color, -k, -inner);
  }
  // ---- on both sides
  const over = (s: number) => (topOf(c, s) - 75) * kz, base = (c.belt[0] + 14) * kz;
  const flank = (pts: [number, number][], color: string, x: number) => {
    const ys = pts.map(([s]) => Y(s)), lo = Math.min(...ys), hi = Math.max(...ys);
    out.push({ t: 'sheet', a: v2(x, lo), b: v2(x, hi), face: pts.map(([, z], i) => [ys[i] - lo, z]), color }, { t: 'sheet', a: v2(-x, hi), b: v2(-x, lo), face: pts.map(([, z], i) => [hi - ys[i], z]), color });
  };
  for (const [a, e] of [[c.cowl[0] + 150, c.pillars[0] - 40], [c.pillars[0] + 40, c.pillars[1]]]) flank([[a, base], [e, base], ...[a, ...[r0, rm, r1].filter((s) => s > a && s < e), e].reverse().map((s): [number, number] => [s, Math.max(base + 2, over(s))])], PANE, hw * 0.85);
  for (const ax of c.axles) for (const [r, color] of [[c.R, TYRE], [c.R * 0.64, '#b9bdc1']] as const) flank(Array.from({ length: 24 }, (_, i): [number, number] => { const t = (i / 24) * 2 * Math.PI; return [ax + Math.cos(t) * r, (c.R + Math.sin(t) * r) * kz]; }), color, hw * 0.97);
  // ---- in front and behind
  const across = (front: boolean, s: number, pts: [number, number][], color: string) => {
    const us = pts.map(([x]) => x * hw), lo = Math.min(...us), hi = Math.max(...us), y = Y(s);
    out.push(front ? { t: 'sheet', a: v2(lo, y), b: v2(hi, y), face: pts.map(([, z], i) => [us[i] - lo, z]), color } : { t: 'sheet', a: v2(hi, y), b: v2(lo, y), face: pts.map(([, z], i) => [hi - us[i], z]), color });
  };
  const pane = (front: boolean, s: number, z0: number, z1: number) => across(front, s, [[-0.84, z0 * kz], [0.84, z0 * kz], [0.69, z1 * kz], [-0.69, z1 * kz]], PANE);
  pane(true, (c.cowl[0] + r0) / 2, c.cowl[1] + 25, c.roof[1] - 45);
  pane(false, (r1 + tailEnd) / 2, c.tail[1] + 25, c.roof[4] - 45);
  const block = (front: boolean, x0: number, x1: number, z0: number, z1: number, color: string) => across(front, front ? 0 : c.L, [[x0, z0 * kz], [x1, z0 * kz], [x1, z1 * kz], [x0, z1 * kz]], color);
  for (const m of [-1, 1]) { block(true, m * 0.88, m * 0.58, c.nose * 0.78, c.nose * 0.88, '#e8edf1'); block(false, m * 0.9, m * 0.58, c.end * 0.76, c.end * 0.9, '#a5151b'); }
  block(true, -0.42, 0.42, c.nose * 0.72, c.nose * 0.86, '#2a2b2d');
  const plate = 260 / (c.W / 2);
  block(true, -plate, plate, c.nose * 0.56 - 55, c.nose * 0.56 + 55, '#f2c21a'); block(false, -plate, plate, c.end * 0.62 - 55, c.end * 0.62 + 55, '#f2c21a');
  if (kept.size > 80) kept.clear();
  kept.set(key, out);
  return out;
}
const TYRE = '#2a2b2d', PANE = '#5f6f78';

// ------------------------------------------------------------------ as an element of a site

const PREFIX = 'car-';
export const carKind = (b: CarBody) => `${PREFIX}${b}`;
/** The body of a car of the library (null: the element is something else). */
export function carBody(kind: string): CarBody | null {
  const b = kind.startsWith(PREFIX) ? (kind.slice(PREFIX.length) as CarBody) : null;
  return b && b in CARS ? b : null;
}
/** The car that an element of the site stands for. */
export function carOf(e: SiteElement): Car | null {
  const body = carBody(e.kind);
  if (!body) return null;
  const c = CARS[body], q = (k: string, or: number) => { const v = e.params[k]; return Number.isFinite(v) && v > 0 ? v : or; };
  return { body, color: e.color, w: q('w', c.W), d: q('d', c.L), h: q('h', c.H) };
}
