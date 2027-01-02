// 6.1: the houses of a neighbourhood as numbers: blocks with openings, slabs, railings, roof slopes and small things, in
// the house's own frame (x across the front, y into the lot, the front at -d/2, z up from the ground; mm). The same shape
// gives the roof plan, the elevations, the sections and the 3D model. Every house can be drawn again from its numbers:
// style, width, depth, floors and a number that varies it.

import { boxesMeet, difference, type Region } from '../geometry/polybool';
import { type Vec2, v2 } from '../geometry/vec';
import { rng } from '../render6/noise';
import { clipHalfPlane } from '../site/poly';

export type HouseStyle = 'modern' | 'tiled' | 'stone' | 'row' | 'farm' | 'flats' | 'tower';

/** What a part of a house is made of. wall, wall2: the house's own two colours. */
export type Skin = 'wall' | 'wall2' | 'stone' | 'wood' | 'slab' | 'white' | 'trim' | 'metal' | 'dark' | 'roof' | 'gravel' | 'panel' | 'cloth' | 'shutter';
/** Sides of a block: s = the front (-y), n = the back, w = left (-x), e = right. */
export type Face = 's' | 'e' | 'n' | 'w';

/** An opening in a side of a block. a, b: along x on the front and the back, along y on the sides. */
export interface Hole {
  a: number; b: number; z0: number; z1: number;
  kind: 'window' | 'door' | 'garage' | 'through';
  /** Leaves side by side, and where a bar divides them (share of the height). */
  leaves?: number; bar?: number;
  /** Round top. */
  arch?: boolean;
  /** Share that a rolling shutter covers. */
  shut?: number;
  /** Open wooden shutters beside it. */
  wings?: boolean;
  /** Which picture is seen in the glass (0…1). */
  look: number;
}
export interface Block {
  x0: number; y0: number; z0: number; x1: number; y1: number; z1: number;
  skin: Skin; sides?: Partial<Record<Face, Skin>>; holes: Record<Face, Hole[]>;
  /** What its flat top is (null: it carries something else). */
  top: Skin | null;
  /** Its walls stand this far over the flat roof. */
  edge?: number;
  /** Its under side is seen. */
  under?: boolean;
  /** Another material up to this height. */
  base?: { h: number; skin: Skin };
}
/** A plain box. from: the lowest level of detail that shows it. */
export interface Bit { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; skin: Skin; from: 0 | 1 | 2 }
/** An upright round part. */
export interface Rod { x: number; y: number; z0: number; z1: number; r: number; skin: Skin; from: 0 | 1 | 2 }
/** A round part that lies along x (the tank of a solar heater). */
export interface Tank { x0: number; x1: number; y: number; z: number; r: number }
/** A sloping plate over a rectangle: z0 at y0, z1 at y1 (collectors). */
export interface Tilt { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }
export interface Rail { pts: [number, number][]; z: number; h: number; kind: 'glass' | 'bars' | 'wall' }
/** A slope of a roof: its outline in the plan and its height z = c + cx·x + cy·y. */
export interface Slope { poly: Vec2[]; c: number; cx: number; cy: number }
/** The upright triangle under a gable, seen from outside with `a` on the left. */
export interface Gable { a: Vec2; b: Vec2; z: number; top: number; skin: Skin }

export interface Form {
  w: number; d: number; h: number; floors: number; floorH: number;
  blocks: Block[]; bits: Bit[]; rods: Rod[]; tanks: Tank[]; tilts: Tilt[]; rails: Rail[]; slopes: Slope[]; gables: Gable[];
  /** What is there of the slopes: where two of them cross, the lower one ends in a valley. */
  roofs: (Region & { slope: Slope })[];
  /** Ridges and hips. */
  ridges: [number, number, number, number, number, number][];
  /** Where the lights at the doors are. */
  lamps: [number, number, number][];
}

/** The numbers a house is made from. */
export interface HouseSize { w: number; d: number; floors: number; floorH: number; /** Varies the house. */ look: number; mirror?: boolean; /** Shops on the ground floor of a building with flats. */ shops?: boolean }

/** Thickness of sloping roofs. */
export const ROOF_T = 180;
/** Height of the edge around a flat roof. */
const EDGE = 450;

class Maker {
  readonly f: Form;
  readonly R: () => number;
  constructor(w: number, d: number, floors: number, floorH: number, seed: number) {
    this.f = { w, d, h: 0, floors, floorH, blocks: [], bits: [], rods: [], tanks: [], tilts: [], rails: [], slopes: [], gables: [], roofs: [], ridges: [], lamps: [] };
    this.R = rng(seed * 7919 + 13);
    for (let i = 0; i < 4; i++) this.R();
  }
  /** One of several, by chance. */
  pick<T>(...o: T[]): T { return o[Math.min(o.length - 1, Math.floor(this.R() * o.length))]; }
  chance(p: number) { return this.R() < p; }

  block(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skin: Skin, o: Partial<Omit<Block, 'holes'>> = {}): Block {
    const b: Block = { x0, y0, z0, x1, y1, z1, skin, top: 'gravel', holes: { s: [], e: [], n: [], w: [] }, ...o };
    this.f.blocks.push(b);
    this.f.h = Math.max(this.f.h, z1);
    return b;
  }
  bit(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skin: Skin, from: 0 | 1 | 2 = 0) {
    this.f.bits.push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0, x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1, skin, from });
    this.f.h = Math.max(this.f.h, z1);
  }
  rod(x: number, y: number, z0: number, z1: number, r: number, skin: Skin, from: 0 | 1 | 2 = 0) { this.f.rods.push({ x, y, z0, z1, r, skin, from }); }

  /** An opening of this width around the middle `m`, kept off the corners of the side. */
  hole(b: Block, side: Face, m: number, width: number, z0: number, z1: number, kind: Hole['kind'], o: Partial<Hole> = {}): boolean {
    const along = side === 's' || side === 'n', lo = (along ? b.x0 : b.y0) + 300, hi = (along ? b.x1 : b.y1) - 300;
    const w = Math.min(width, hi - lo);
    if (w < 350 || z1 > b.z1 - 120) return false;
    const c = Math.max(lo + w / 2, Math.min(hi - w / 2, m)), h: Hole = { a: c - w / 2, b: c + w / 2, z0: Math.max(b.z0, z0), z1, kind, look: this.R(), ...o };
    if (b.holes[side].some((q) => q.a < h.b + 120 && q.b > h.a - 120 && q.z0 < h.z1 + 80 && q.z1 > h.z0 - 80)) return false;
    b.holes[side].push(h);
    return true;
  }
  /** A usual window: its middle, width and height over the floor `z`. */
  window(b: Block, side: Face, m: number, z: number, w = 1400, h = 1250, o: Partial<Hole> = {}) {
    const shut = o.shut ?? (this.chance(0.3) ? this.pick(0.25, 0.4, 0.6, 1) : 0), sill = h > 1900 ? 40 : 2200 - h;
    return this.hole(b, side, m, w, z + sill, z + sill + h, 'window', { leaves: w > 2400 ? 3 : w > 900 ? 2 : 1, ...o, shut });
  }
  /** A wide sliding door to a terrace or a balcony. */
  slide(b: Block, side: Face, m: number, z: number, w = 2800, o: Partial<Hole> = {}) {
    return this.hole(b, side, m, w, z + 30, z + 2380, 'window', { leaves: Math.max(2, Math.round(w / 1100)), ...o });
  }
  /** n windows evenly between two places. */
  windows(b: Block, side: Face, from: number, to: number, n: number, z: number, w?: number, h?: number, o?: Partial<Hole>) {
    for (let i = 0; i < n; i++) this.window(b, side, from + ((to - from) * (i + 0.5)) / n, z, w, h, o);
  }
  /** The front door, with a light beside it. */
  door(b: Block, side: Face, m: number, z: number, w = 1100, o: Partial<Hole> = {}) {
    if (!this.hole(b, side, m, w, z, z + 2200, 'door', o)) return;
    if (side === 's') this.f.lamps.push([m + w / 2 + 260, b.y0 - 70, z + 2000]);
  }

  /** A balcony in front of a side: slab and railing. */
  balcony(x0: number, x1: number, y0: number, y1: number, z: number, kind: Rail['kind'], skin: Skin = 'slab') {
    this.bit(x0, y0, z - 200, x1, y1, z, skin);
    const g = 60;
    if (kind === 'wall') { const t = 120; this.bit(x0, y0, z, x1, y0 + t, z + 950, 'wall'); this.bit(x0, y0 + t, z, x0 + t, y1, z + 950, 'wall'); this.bit(x1 - t, y0 + t, z, x1, y1, z + 950, 'wall'); this.bit(x0 - 15, y0 - 15, z + 950, x1 + 15, y0 + t + 15, z + 990, 'slab', 2); } else this.f.rails.push({ pts: [[x0 + g, y1], [x0 + g, y0 + g], [x1 - g, y0 + g], [x1 - g, y1]], z, h: 1050, kind });
  }

  /** The walls of a block stand `edge` over its flat roof, with flat stones on them. */
  coping(b: Block, edge = EDGE, skin: Skin = 'slab') {
    const o = 35, t = 230, z = b.z1;
    if (edge) b.edge = edge;
    this.bit(b.x0 - o, b.y0 - o, z, b.x1 + o, b.y0 + t, z + 50, skin, 1); this.bit(b.x0 - o, b.y1 - t, z, b.x1 + o, b.y1 + o, z + 50, skin, 1);
    this.bit(b.x0 - o, b.y0 + t, z, b.x0 + t, b.y1 - t, z + 50, skin, 1); this.bit(b.x1 - t, b.y0 + t, z, b.x1 + o, b.y1 - t, z + 50, skin, 1);
  }

  /** A solar water heater on a flat roof: collectors that look to the front and the tank behind them. */
  heater(x: number, y: number, z: number, n = 1) {
    const w = 1050 * n;
    this.f.tilts.push({ x0: x - w / 2, x1: x + w / 2, y0: y - 750, y1: y + 550, z0: z + 200, z1: z + 1350 });
    this.f.tanks.push({ x0: x - 620, x1: x + 620, y: y + 900, z: z + 1500, r: 270 });
    for (const sx of [-1, 1]) this.bit(x + sx * (w / 2 - 60) - 25, y + 500, z, x + sx * (w / 2 - 60) + 25, y + 550, z + 1330, 'metal', 1);
    this.bit(x - 500, y + 760, z, x - 440, y + 1040, z + 1280, 'metal', 1); this.bit(x + 440, y + 760, z, x + 500, y + 1040, z + 1280, 'metal', 1);
    this.f.h = Math.max(this.f.h, z + 1800);
  }
  /** Units of air conditioners. */
  cooler(x: number, y: number, z: number, n = 1) { for (let i = 0; i < n; i++) { this.bit(x + i * 1100, y, z + 120, x + i * 1100 + 860, y + 340, z + 820, 'white', 1); this.bit(x + i * 1100 + 90, y - 12, z + 170, x + i * 1100 + 640, y, z + 770, 'dark', 2); } }
  chimney(x: number, y: number, z0: number, z1: number, skin: Skin) { this.bit(x - 350, y - 300, z0, x + 350, y + 300, z1, skin); this.bit(x - 420, y - 370, z1, x + 420, y + 370, z1 + 80, 'slab', 1); this.bit(x - 200, y - 150, z1 + 80, x + 200, y + 150, z1 + 260, 'dark', 2); }

  /** A roof with four slopes over a rectangle whose walls end at z. over: how far it reaches past them; t: its slope. */
  hip(x0: number, y0: number, x1: number, y1: number, z: number, over = 550, t = 0.5) {
    const X0 = x0 - over, X1 = x1 + over, Y0 = y0 - over, Y1 = y1 + over, c = z - over * t + ROOF_T * 0.4, wide = X1 - X0 >= Y1 - Y0, h = (wide ? Y1 - Y0 : X1 - X0) / 2, mx = (X0 + X1) / 2, my = (Y0 + Y1) / 2;
    const [p, q] = wide ? [v2(X0 + h, my), v2(X1 - h, my)] : [v2(mx, Y0 + h), v2(mx, Y1 - h)];
    const S = (poly: Vec2[], cx: number, cy: number, at: number) => this.f.slopes.push({ poly, cx, cy, c: c - at });
    if (wide) { S([v2(X0, Y0), v2(X1, Y0), q, p], 0, t, Y0 * t); S([v2(X1, Y1), v2(X0, Y1), p, q], 0, -t, -Y1 * t); S([v2(X1, Y0), v2(X1, Y1), q], -t, 0, -X1 * t); S([v2(X0, Y1), v2(X0, Y0), p], t, 0, X0 * t); } else { S([v2(X0, Y0), v2(X1, Y0), p], 0, t, Y0 * t); S([v2(X1, Y1), v2(X0, Y1), q], 0, -t, -Y1 * t); S([v2(X1, Y0), v2(X1, Y1), q, p], -t, 0, -X1 * t); S([v2(X0, Y1), v2(X0, Y0), p, q], t, 0, X0 * t); }
    const top = c + h * t, corners: [number, number][] = [[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1]];
    this.f.ridges.push([p.x, p.y, top, q.x, q.y, top]);
    corners.forEach(([x, y], i) => { const e = wide ? (i === 1 || i === 2 ? q : p) : i > 1 ? q : p; this.f.ridges.push([x, y, c, e.x, e.y, top]); });
    this.f.h = Math.max(this.f.h, top);
  }
  /** A roof with two slopes; the ridge runs along x or y. gables: where its upright triangles are ('' = none, 'a' = the lower end of the ridge, 'b' = the other, 'ab' = both). */
  gable(x0: number, y0: number, x1: number, y1: number, z: number, ridge: 'x' | 'y', o: { over?: number; t?: number; gables?: '' | 'a' | 'b' | 'ab'; skin?: Skin; ends?: [number, number] } = {}) {
    const { over = 500, t = 0.55, gables = 'ab', skin = 'wall', ends = [350, 350] } = o, c = z - over * t + ROOF_T * 0.4;
    if (ridge === 'x') {
      const Y0 = y0 - over, Y1 = y1 + over, my = (Y0 + Y1) / 2, X0 = x0 - ends[0], X1 = x1 + ends[1];
      this.f.slopes.push({ poly: [v2(X0, Y0), v2(X1, Y0), v2(X1, my), v2(X0, my)], cx: 0, cy: t, c: c - Y0 * t }, { poly: [v2(X1, Y1), v2(X0, Y1), v2(X0, my), v2(X1, my)], cx: 0, cy: -t, c: c + Y1 * t });
      if (gables.includes('a')) this.f.gables.push({ a: v2(x0, y1), b: v2(x0, y0), z, top: z + ((y1 - y0) / 2) * t, skin });
      if (gables.includes('b')) this.f.gables.push({ a: v2(x1, y0), b: v2(x1, y1), z, top: z + ((y1 - y0) / 2) * t, skin });
      const top = c + (my - Y0) * t; this.f.ridges.push([X0, my, top, X1, my, top]); this.f.h = Math.max(this.f.h, top);
    } else {
      const X0 = x0 - over, X1 = x1 + over, mx = (X0 + X1) / 2, Y0 = y0 - ends[0], Y1 = y1 + ends[1];
      this.f.slopes.push({ poly: [v2(X0, Y1), v2(X0, Y0), v2(mx, Y0), v2(mx, Y1)], cx: t, cy: 0, c: c - X0 * t }, { poly: [v2(X1, Y0), v2(X1, Y1), v2(mx, Y1), v2(mx, Y0)], cx: -t, cy: 0, c: c + X1 * t });
      if (gables.includes('a')) this.f.gables.push({ a: v2(x0, y0), b: v2(x1, y0), z, top: z + ((x1 - x0) / 2) * t, skin });
      if (gables.includes('b')) this.f.gables.push({ a: v2(x1, y1), b: v2(x0, y1), z, top: z + ((x1 - x0) / 2) * t, skin });
      const top = c + (mx - X0) * t; this.f.ridges.push([mx, Y0, top, mx, Y1, top]); this.f.h = Math.max(this.f.h, top);
    }
  }
  /** One slope that leans on a wall: low at y0, high at y1. */
  lean(x0: number, y0: number, x1: number, y1: number, z0: number, z1: number) { const t = (z1 - z0) / (y1 - y0); this.f.slopes.push({ poly: [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)], cx: 0, cy: t, c: z0 - y0 * t }); }

  /** Steps up to a door from the front. */
  steps(x0: number, x1: number, y: number, z: number) { const n = Math.max(1, Math.round(z / 150)); for (let i = 0; i < n; i++) this.bit(x0, y - 300 * (n - i), 0, x1, y - 300 * (n - i - 1), (z * (i + 1)) / n, 'slab', 0); }
}

// ------------------------------------------------------------------ the styles

/** White boxes one over the other, wide windows, stone and wood. */
function modern(m: Maker, { w, d, floors, floorH: fh }: HouseSize) {
  const W = w / 2, D = d / 2, top = floors * fh, cut = floors > 1 ? -W + w * (0.55 + 0.13 * m.R()) : W;
  const front = m.pick<Skin>('wood', 'wall2', 'stone'), glass = m.pick<Rail['kind']>('glass', 'glass', 'bars');
  if (floors === 1) {
    // One floor: a high living room and a lower wing.
    const x = -W + w * 0.45, A = m.block(-W, -D, 0, x, D, fh + 1050, 'wall', { sides: { s: front } }), B = m.block(x, -D + 1300, 0, W, D, fh + EDGE, 'wall');
    m.coping(A); m.coping(B);
    m.hole(A, 's', (-W + x) / 2, w * 0.3, 40, fh - 100, 'window', { leaves: 3, bar: 0.72 });
    m.bit(x, -D + 100, fh - 60, W * 0.6, -D + 1300, fh + 140, 'slab'); m.rod(W * 0.6 - 200, -D + 250, 0, fh - 60, 60, 'metal');
    m.door(B, 's', x + 1500, 0); m.window(B, 's', (x + W) / 2 + 1100, 0, 2000, 700);
    m.slide(A, 'n', (-W + x) / 2, 0, 3400); m.windows(B, 'n', x, W, 2, 0, 1500); m.windows(A, 'w', -D, D, 2, 0, 900, 1700); m.windows(B, 'e', -D + 1300, D, 3, 0, 800, 700);
    m.heater(W * 0.45, D * 0.3, fh); m.cooler(x + 700, D - 1100, fh, 2);
    return;
  }
  const back = D - 1700, G = m.block(-W + 260, -D + 1500, 0, W, D, fh, 'wall', { top: 'slab' });
  // The upper block stands out over the entrance, in a white frame.
  const U = m.block(-W, -D + 480, fh, cut, back, top + EDGE, 'wall', { sides: { s: front }, under: true }), t = 300;
  m.bit(-W, -D, fh, -W + t, -D + 480, top + EDGE, 'wall'); m.bit(cut - t, -D, fh, cut, -D + 480, top + EDGE, 'wall');
  m.bit(-W + t, -D, top + EDGE - 380, cut - t, -D + 480, top + EDGE, 'wall'); m.bit(-W + t, -D, fh, cut - t, -D + 480, fh + 300, 'wall');
  m.coping(U);
  const uw = cut + W;
  for (let k = 1; k < floors; k++) {
    const z = k * fh, zf = z + (k === 1 ? 270 : 0);
    if (m.chance(0.6)) { m.slide(U, 's', -W + uw * 0.33, zf, uw * 0.42); m.window(U, 's', -W + uw * 0.78, z + 150, uw * 0.2, 1500, { leaves: 1 }); } else { m.window(U, 's', -W + uw * 0.27, z + 150, uw * 0.32, 1500); m.window(U, 's', -W + uw * 0.72, z + 150, uw * 0.32, 1500); }
    m.windows(U, 'n', -W, cut, 2, z, 1700); m.windows(U, 'w', -D + 480, back, 3, z, 700, 1000, { leaves: 1 });
  }
  m.f.rails.push({ pts: [[-W + t, -D + 60], [cut - t, -D + 60]], z: fh + 300, h: 850, kind: glass });
  // A wall of stone beside the door goes up through both floors.
  const x = cut + 180;
  if (x + 320 < W - 2600) {
    m.block(x, -D - 500, 0, x + 320, -D + 2700, fh + 1300, 'stone', { top: 'slab' });
    m.chance(0.5) ? m.hole(G, 's', (x + 320 + W) / 2, 2600, 0, 2350, 'garage') : m.window(G, 's', (x + 320 + W) / 2, 0, 2600, 1500);
    // The roof beside the upper block is a terrace.
    m.f.rails.push({ pts: [[x + 320, -D + 1560], [W - 60, -D + 1560], [W - 60, D - 60], [-W + 320, D - 60], [-W + 320, back]], z: fh, h: 1050, kind: glass });
    m.slide(U, 'e', (-D + back) / 2 + 300, fh, 2600);
    if (m.chance(0.55)) { const px = W - 400, py = D - 2200; for (const a of [x + 900, px]) for (const b of [-D + 2400, py]) m.bit(a - 60, b - 60, fh, a + 60, b + 60, fh + 2500, 'wood', 1); for (let i = 0; i < 9; i++) { const q = -D + 2300 + ((py + D - 2200) * i) / 8; m.bit(x + 700, q - 30, fh + 2500, px + 200, q + 30, fh + 2640, 'wood', 1); } }
  }
  m.door(G, 's', cut - 1300, 0, 1200); m.bit(cut - 2300, -D + 700, 0, cut - 300, -D + 1500, 90, 'slab');
  m.window(G, 's', -W + 260 + (uw - 2300) / 2, 0, Math.min(2800, uw - 3300), 1000);
  m.slide(G, 'n', -W * 0.45, 0, 3600); m.slide(G, 'n', W * 0.5, 0, 2800);
  m.windows(G, 'e', -D + 1500, D, 2, 0, 1000, 600); m.windows(G, 'w', -D + 1500, D, 2, 0, 1800, 600);
  m.heater(-W + uw * 0.35, back - 2600, top); m.cooler(-W + uw * 0.6, back - 1300, top, 2);
}

/** Plaster walls, a tiled roof with a gable to the street, a porch, wooden shutters. */
function tiled(m: Maker, { w, d, floors, floorH: fh }: HouseSize) {
  const W = w / 2, D = d / 2, H = floors * fh + (floors > 1 ? 0 : 350), ww = w * (0.38 + 0.08 * m.R()), front = -D + 1700, base = { h: 650, skin: 'stone' as Skin }, wings = m.chance(0.55), t = 0.5;
  const M = m.block(-W, front, 0, W, D, H, 'wall', { base, top: null }), A = m.block(-W, -D, 0, -W + ww, front + 20, H, 'wall', { base, top: null });
  m.hip(-W, front, W, D, H, 520, t);
  m.gable(-W, -D, -W + ww, front, H, 'y', { t, over: 520, gables: 'a', ends: [420, ww / 2 + 520], skin: m.chance(0.3) ? 'stone' : 'wall' });
  for (let k = 0; k < floors; k++) {
    const z = k * fh, x = -W + ww / 2;
    if (k === 0) m.window(A, 's', x, z, Math.min(2200, ww - 1200), 1400, { wings }); else if (m.chance(0.5)) { m.slide(A, 's', x, z, 1800, { leaves: 2, wings }); m.balcony(x - 1300, x + 1300, -D - 900, -D, z, m.pick('bars', 'glass')); } else m.window(A, 's', x, z, 1700, 1400, { wings, arch: m.chance(0.4) });
    m.window(A, 'w', (-D + front) / 2, z, 700, 1000, { leaves: 1 });
    m.windows(M, 'w', front, D, 2, z, 1200); m.windows(M, 'e', front, D, 3, z, 1100, undefined, { wings });
    if (k === 0) { m.slide(M, 'n', -W * 0.4, 0, 3000); m.windows(M, 'n', W * 0.1, W, 2, 0, 1400, undefined, { wings }); } else { m.windows(M, 'n', -W, W, 4, z, 1300, undefined, { wings }); m.windows(M, 's', -W + ww + 300, W, 2, z, 1200, undefined, { wings }); }
  }
  // A round window under the gable.
  m.bit(-W + ww / 2 - 230, -D - 25, H + 180, -W + ww / 2 + 230, -D + 10, H + 600, 'white', 1); m.bit(-W + ww / 2 - 170, -D - 35, H + 240, -W + ww / 2 + 170, -D - 25, H + 540, 'dark', 1);
  // The porch.
  const xa = -W + ww + 40, xb = W - 200, step = 150;
  m.bit(xa, -D + 200, 0, xb, front, step, 'slab');
  m.lean(xa, -D - 250, xb + 250, front + 40, fh - 520, floors > 1 ? fh + 250 : fh - 40);
  m.bit(xa, -D + 260, fh - 760, xb + 40, -D + 500, fh - 560, 'white');
  const n = Math.max(2, Math.round((xb - xa) / 3000) + 1);
  for (let i = 1; i < n; i++) { const x = xa + ((xb - xa - 300) * i) / (n - 1) + 150; m.rod(x, -D + 380, step, fh - 760, 130, 'white'); m.bit(x - 190, -D + 190, step, x + 190, -D + 570, step + 160, 'slab', 1); m.bit(x - 180, -D + 200, fh - 880, x + 180, -D + 560, fh - 760, 'white', 1); }
  m.door(M, 's', xa + 1100, step, 1150, { arch: m.chance(0.4) }); m.window(M, 's', (xa + 1700 + xb) / 2 + 300, step, 1700, 1300, { wings });
  if (m.chance(0.6)) m.chimney(W * 0.5, D * 0.25, H - 200, H + ((D - front) / 2 + 520) * t + 500, m.pick('stone', 'wall'));
  m.cooler(W - 1400, D + 40, 60, 1);
}

/** Stone walls, round arches, flat roofs with a stone edge, a terrace on the lower part. */
function stone(m: Maker, { w, d, floors, floorH: fh }: HouseSize) {
  const W = w / 2, D = d / 2, H = floors * fh, cut = -W + w * (0.6 + 0.08 * m.R()), front = -D + 1900, wings = m.chance(0.7);
  const A = m.block(-W, -D + 500, 0, cut, D, H + 650, 'stone'), B = m.block(cut, front, 0, W, D - 600, fh + 300, 'stone', { top: 'slab' });
  m.coping(A, 650); m.coping(B, 0);
  for (let k = 0; k < floors; k++) {
    const z = k * fh, u = cut + W;
    if (k === 0) { m.door(A, 's', -W + u * 0.5, 0, 1300, { arch: true }); m.window(A, 's', -W + u * 0.18, 0, 1000, 1500, { arch: true, wings }); m.window(A, 's', -W + u * 0.82, 0, 1000, 1500, { arch: true, wings }); } else {
      m.slide(A, 's', -W + u * 0.5, z, 1700, { arch: true, leaves: 2, wings }); m.balcony(-W + u * 0.5 - 1500, -W + u * 0.5 + 1500, -D - 550, -D + 500, z, 'bars');
      m.window(A, 's', -W + u * 0.17, z, 950, 1500, { arch: true, wings }); m.window(A, 's', -W + u * 0.83, z, 950, 1500, { arch: true, wings });
    }
    m.windows(A, 'w', -D + 500, D, 3, z, 900, 1400, { arch: m.chance(0.5), leaves: 1 }); m.windows(A, 'n', -W, cut, 3, z, 1000, 1400, { arch: true, wings });
    if (k) m.windows(A, 'e', front, D, 2, z, 1000, 1400, { arch: true });
  }
  // A walk behind arches in front of the lower part.
  const n = Math.max(1, Math.round((W - cut) / 2600)), s = (W - cut) / n;
  const P = m.block(cut, -D + 300, 0, W, -D + 650, fh + 300, 'stone', { top: 'slab' });
  for (let i = 0; i < n; i++) m.hole(P, 's', cut + s * (i + 0.5), s - 700, 0, 2700, 'through', { arch: true });
  m.bit(cut, -D + 650, fh + 50, W, front, fh + 300, 'slab'); m.bit(cut, -D + 650, 0, W, front, 90, 'slab');
  m.bit(W - 350, -D + 650, 0, W, front, fh + 50, 'stone'); m.f.rails.push({ pts: [[cut, -D + 480], [W - 180, -D + 480], [W - 180, front]], z: fh + 300, h: 700, kind: 'bars' });
  m.slide(B, 's', (cut + W) / 2, 90, Math.min(2600, W - cut - 900)); m.window(B, 'e', 0, 0, 1000, 1400, { arch: true, wings }); m.window(B, 'n', (cut + W) / 2, 0, 1500, 1300);
  m.heater(-W + (cut + W) * 0.35, D * 0.2, H); m.cooler(-W + (cut + W) * 0.65, D - 1300, H, 1);
  if (m.chance(0.5)) { const z = fh + 300; for (const x of [cut + 500, W - 500]) for (const y of [front + 300, D - 1100]) m.bit(x - 60, y - 60, z, x + 60, y + 60, z + 2300, 'wood', 1); for (let i = 0; i < 8; i++) { const y = front + 200 + ((D - 900 - front - 200) * i) / 7; m.bit(cut + 200, y - 30, z + 2300, W - 200, y + 30, z + 2440, 'wood', 1); } }
}

/** Houses side by side, each with its own door, two or three floors. */
function row(m: Maker, { w, d, floors, floorH: fh }: HouseSize) {
  const W = w / 2, D = d / 2, n = Math.max(2, Math.round(w / 7200)), u = w / n, pitched = m.chance(0.45), rail = m.pick<Rail['kind']>('glass', 'bars', 'glass');
  for (let i = 0; i < n; i++) {
    const x0 = -W + i * u, x1 = x0 + u, off = i % 2 ? 900 : 0, y0 = -D + 1300 + off, H = floors * fh, flip = i % 2 === 1, at = (k: number) => (flip ? x1 - k * u : x0 + k * u), high = pitched || floors < 3 ? floors : floors - 1;
    const skin: Skin = i % 3 === 1 ? 'wall2' : 'wall', G = m.block(x0, y0, 0, x1, D, high * fh + (pitched ? 0 : EDGE), skin, { base: { h: 500, skin: 'stone' }, top: pitched ? null : 'slab' });
    // A bay of another material goes up beside the door.
    const bx = flip ? [x0 + 250, x0 + u * 0.52] : [x1 - u * 0.52, x1 - 250], bay = m.block(bx[0], y0 - 850, 0, bx[1], y0 + 20, high * fh - (pitched ? 350 : 0), m.pick<Skin>('stone', 'wood', 'wall2'), { top: 'slab' }), bm = (bx[0] + bx[1]) / 2, bw = bx[1] - bx[0];
    if (i % 2 && m.chance(0.5)) m.hole(bay, 's', bm, bw - 700, 0, 2300, 'garage'); else m.window(bay, 's', bm, 0, bw - 900, 1500);
    m.door(G, 's', at(0.24), 0, 1050); m.bit(at(0.24) - 900, y0 - 1200, 2480, at(0.24) + 900, y0, 2600, 'slab');
    for (let k = 1; k < high; k++) { m.window(bay, 's', bm, k * fh, bw - 800, 1500); m.window(G, 's', at(0.24), k * fh, 1100, 1400); }
    for (let k = 0; k < high; k++) { if (k) m.windows(G, 'n', x0, x1, 2, k * fh, 1400); else m.slide(G, 'n', (x0 + x1) / 2, 0, u * 0.6); if (i === 0) m.windows(G, 'w', y0, D, 3, k * fh, 900, 1000); if (i === n - 1) m.windows(G, 'e', y0, D, 3, k * fh, 900, 1000); }
    if (pitched) { m.gable(x0, y0, x1, D, H, 'x', { ends: [i === 0 ? 300 : 0, i === n - 1 ? 300 : 0], skin, t: 0.45 }); } else {
      m.coping(G);
      if (floors >= 3) { const T = m.block(x0 + 200, y0 + 3200, high * fh, x1 - 200, D - 400, H + 300, 'white'); m.slide(T, 's', (x0 + x1) / 2, high * fh, u * 0.55); m.coping(T, 260); m.f.rails.push({ pts: [[x0 + 120, y0 + 3200], [x0 + 120, y0 + 120], [x1 - 120, y0 + 120], [x1 - 120, y0 + 3200]], z: high * fh + EDGE, h: 600, kind: rail }); m.heater((x0 + x1) / 2, D - 3200, H); } else m.heater((x0 + x1) / 2, D - 3000, H);
      if (i) m.bit(x0 - 120, y0 - 400, 0, x0 + 120, D, high * fh + EDGE + 300, 'white');
    }
  }
}

/** A long low house with a tiled roof and a wooden porch. */
function farm(m: Maker, { w, d, floors, floorH: fh }: HouseSize) {
  const W = w / 2, D = d / 2, H = floors * fh + 300, front = -D + 2300, t = 0.52, A = m.block(-W, front, 0, W, D, H, 'wall', { base: { h: 750, skin: 'stone' }, top: null });
  m.gable(-W, front, W, D, H, 'x', { t, over: 450, ends: [450, 450], skin: m.pick<Skin>('wall', 'wood') });
  m.bit(-W, -D, 0, W, front, 200, 'wood'); m.lean(-W - 300, -D - 200, W + 300, front + 30, fh - 640, fh - 130); m.steps(-900, 900, -D, 200);
  const n = Math.max(3, Math.round(w / 2700) + 1), step = 200;
  m.bit(-W, -D + 60, fh - 900, W, -D + 220, fh - 690, 'wood');
  for (let i = 0; i < n; i++) { const x = -W + 90 + ((w - 180) * i) / (n - 1); m.bit(x - 70, -D + 70, step, x + 70, -D + 210, fh - 900, 'wood'); }
  const gap = Math.max(1, Math.floor((n - 1) / 2)), x = (i: number) => -W + 90 + ((w - 180) * i) / (n - 1);
  m.f.rails.push({ pts: [[-W + 90, front], [-W + 90, -D + 140], [x(gap), -D + 140]], z: step, h: 900, kind: 'bars' }, { pts: [[x(Math.min(n - 1, gap + 1)), -D + 140], [W - 90, -D + 140], [W - 90, front]], z: step, h: 900, kind: 'bars' });
  m.door(A, 's', (x(gap) + x(Math.min(n - 1, gap + 1))) / 2, step, 1100);
  for (let k = 0; k < floors; k++) { m.windows(A, 's', -W, x(gap), 2, k * fh + (k ? 0 : step), 1200, 1250, { wings: true, shut: 0 }); m.windows(A, 's', x(Math.min(n - 1, gap + 1)), W, 2, k * fh + (k ? 0 : step), 1200, 1250, { wings: true, shut: 0 }); m.windows(A, 'n', -W, W, 4, k * fh, 1300, undefined, { wings: true }); m.windows(A, 'w', front, D, 2, k * fh, 1200, undefined, { wings: true }); m.windows(A, 'e', front, D, 2, k * fh, 1200, undefined, { wings: true }); }
  m.chimney(-W + 2200, D * 0.4, H, H + ((D - front) / 2) * t + 700, 'stone');
}

/** Behind the glass doors of a house with flats: a room with a picture and a lamp, without blinds or curtains (windows.ts). */
const LOBBY = 2.5 / 16;
/** A building with flats: a stone ground floor, a stair tower in the middle, balconies one over the other. A long one has an entrance with its own stairs every 20 m or so. */
function flats(m: Maker, { w, d, floors, floorH: fh, shops }: HouseSize) {
  const W = w / 2, D = d / 2, H = floors * fh, y0 = -D + 1600, high = floors > 9, parts = w > 30000 ? Math.round(w / 21000) : 1, P = W / parts, core = Math.min(4200, (w / parts) * 0.2), rail = m.pick<Rail['kind']>('glass', 'wall', 'glass', 'bars'), band = m.pick<Skin>('wall2', 'stone', 'wall2');
  const G = m.block(-W + 300, y0 + 300, 0, W - 300, D - 300, fh, 'stone', { top: null }), A = m.block(-W, y0, fh, W, D, H + 1000, 'wall', { under: true });
  m.coping(A, 1000);
  const side = P - core / 2, rows = Math.max(1, Math.min(4, Math.floor(floors / 2)));
  for (let part = 0; part < parts; part++) {
    const c = P * (2 * part + 1 - parts), C = m.block(c - core / 2, y0 - 450, 0, c + core / 2, y0 + 10, H + 1900, band, { top: 'slab' });
    m.hole(C, 's', c, 2000, 0, 2400, 'window', { leaves: 2, shut: 0, look: LOBBY }); m.bit(c - 1700, y0 - 1900, 2600, c + 1700, y0 - 450, 2760, 'slab'); m.f.lamps.push([c, y0 - 900, 2500]);
    for (let k = 1; k < floors; k++) m.window(C, 's', c, k * fh - 900, 1500, 1700, { leaves: 2, shut: 0 });
    const bw = Math.min(4600, side * 0.5), far = side - bw > 2600;
    for (const s of [-1, 1]) {
      const bx = c + s * (core / 2 + (far ? side * 0.62 : side / 2)), wx = c + s * (core / 2 + side * 0.18), end = part === (s < 0 ? 0 : parts - 1);
      if (shops) { m.hole(G, 's', c + s * (core / 2 + side / 2), side - 1500, 60, 2650, 'window', { leaves: 4, shut: 0 }); m.bit(c + s * (core / 2 + 500), y0 - 700, 2750, c + s * (P - 500), y0 + 300, 2850, 'cloth'); m.bit(c + s * (core / 2 + 500), y0 + 230, 2850, c + s * (P - 500), y0 + 290, fh - 100, 'wall2'); } else { m.window(G, 's', wx, 0, 1300, 700); m.window(G, 's', bx, 0, 2400, 900); }
      // Pillars carry the balconies of the first floor.
      for (const q of [-1, 1]) m.bit(bx + q * (bw / 2 - 350) - 150, -D + 150, 0, bx + q * (bw / 2 - 350) + 150, -D + 450, fh - 200, 'stone');
      for (let k = 1; k < floors; k++) {
        const z = k * fh;
        m.slide(A, 's', bx - s * bw * 0.12, z, bw * 0.62, { shut: m.chance(0.2) ? 0.35 : 0 });
        if (far) m.window(A, 's', wx, z, 1400, 1250);
        m.balcony(bx - bw / 2, bx + bw / 2, -D, y0, z, rail);
        if (k > 1 || floors < 4) m.bit(bx + s * (bw / 2 - 60) - 60, -D + 300, z, bx + s * (bw / 2 - 60) + 60, y0, z + fh - 200, 'wall2', 1);
        if (!end) continue;
        const f: Face = s < 0 ? 'w' : 'e';
        m.windows(A, f, y0, D, d > 15000 ? 4 : 3, z, 1000, 1250);
        // A screen of slats hides the washing.
        if (!high) m.bit(s * W, D * 0.42, z + 500, s * (W + 700), D * 0.42 + 1900, z + 2300, 'shutter', 0);
      }
      m.bit(bx - bw / 2, -D, H - 200, bx + bw / 2, y0, H, 'slab');
    }
  }
  const back = Math.max(4, Math.round(w / 3300));
  for (let k = 1; k < floors; k++) m.windows(A, 'n', -W, W, back, k * fh, 1400, 1250);
  m.windows(G, 'n', -W + 300, W - 300, 4 * parts, 0, 1200, 600);
  for (let part = 0; part < parts; part++) {
    const c = P * (2 * part + 1 - parts), T = m.block(c - core / 2, y0 + 10, H + 1000, c + core / 2, y0 + 5200, H + 2900, 'wall'); m.coping(T, 200);
    for (const s of [-1, 1]) for (let i = 0; i < rows; i++) if (core / 2 + 1500 + i * 2500 < P - 1400) m.heater(c + s * (core / 2 + 1600 + i * 2500), D - 3400, H + 40, 2);
  }
  m.cooler(-W + 1200, y0 + 1800, H + 40, 3);
}

/** A tall building: glass balconies around its corners. */
function tower(m: Maker, { w, d, floors, floorH: fh, shops }: HouseSize) {
  const W = w / 2, D = d / 2, H = floors * fh, o = 1700, x0 = -W + o, x1 = W - o, y0 = -D + o, y1 = D - o, base = shops ? 2 : 1;
  const G = m.block(-W + 300, -D + 300, 0, W - 300, D - 300, base * fh, 'stone', { top: 'slab' }), A = m.block(x0, y0, base * fh, x1, y1, H + 1200, 'wall');
  m.coping(A, 1200);
  for (const f of ['s', 'n', 'e', 'w'] as Face[]) { const a = f === 's' || f === 'n' ? -W + 300 : -D + 300, n = Math.max(2, Math.round((-2 * a) / 5200)); for (let k = 0; k < base; k++) for (let i = 0; i < n; i++) if (!(f === 's' && k === 0 && i === Math.floor(n / 2))) m.hole(G, f, a + ((-2 * a) * (i + 0.5)) / n, 4200, k * fh + 100, k * fh + fh - 500, 'window', { leaves: 3, shut: 0 }); }
  m.hole(G, 's', 0, 2600, 0, 2500, 'window', { leaves: 2, shut: 0, look: LOBBY }); m.bit(-2600, -D - 1500, 2750, 2600, -D + 300, 2950, 'slab');
  const c = Math.min(7200, w * 0.36), band = m.pick<Skin>('wall2', 'stone');
  m.block(-1900, y0 - 320, base * fh, 1900, y0 + 10, H + 2200, band, { top: 'slab' }); m.block(-1900, y1 - 10, base * fh, 1900, y1 + 320, H + 2200, band, { top: 'slab' });
  for (let k = base; k < floors; k++) {
    const z = k * fh;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      // Balconies around the corner: two slabs, one railing.
      const ex = sx * W, ey = sy * D, ix = sx * (W - c), iy = sy * (D - c * 0.8), wx = sx < 0 ? x0 : x1, wy = sy < 0 ? y0 : y1;
      m.bit(ix, ey, z - 200, ex, wy, z, 'slab'); m.bit(ex, wy, z - 200, wx, iy, z, 'slab');
      m.f.rails.push({ pts: [[ix, wy], [ix, ey - sy * 60], [ex - sx * 60, ey - sy * 60], [ex - sx * 60, iy], [wx, iy]], z, h: 1050, kind: 'glass' });
      m.slide(A, sy < 0 ? 's' : 'n', sx * (W - o - c * 0.36), z, c * 0.6, { shut: 0 }); m.slide(A, sx < 0 ? 'w' : 'e', sy * (D - o - c * 0.3), z, c * 0.44, { shut: 0 });
    }
    m.windows(A, 's', -W + c, -1900, 1, z, 1500, 1400); m.windows(A, 's', 1900, W - c, 1, z, 1500, 1400); m.windows(A, 'n', -W + c, -1900, 1, z, 1500, 1400); m.windows(A, 'n', 1900, W - c, 1, z, 1500, 1400);
    m.window(A, 'w', 0, z, 1500, 1400); m.window(A, 'e', 0, z, 1500, 1400);
  }
  m.block(-3400, -3000, H, 3400, 3000, H + 3600, 'wall2'); m.cooler(x0 + 900, y0 + 1500, H, 4);
}

const heightAt = (s: Slope, p: Vec2) => s.c + s.cx * p.x + s.cy * p.y;

/** Cuts every slope where another one that crosses it is higher. */
function valleys(slopes: Slope[]): Form['roofs'] {
  return slopes.flatMap((a, i) => {
    const cut = slopes.flatMap((b, j) => {
      if (i === j || !boxesMeet(a.poly, b.poly)) return [];
      const dx = b.cx - a.cx, dy = b.cy - a.cy, l = Math.hypot(dx, dy);
      if (l < 1e-6) return [];
      // Where b is higher than a; a roof that passes well over another one does not end it.
      const n = v2(dx / l, dy / l), at = (1 + a.c - b.c) / l, over = clipHalfPlane(b.poly, v2(n.x * at, n.y * at), n);
      let common = over; const s = area(a.poly) > 0 ? 1 : -1;
      a.poly.forEach((p, k) => { const q = a.poly[(k + 1) % a.poly.length]; common = common.length > 2 ? clipHalfPlane(common, p, v2(-(q.y - p.y) * s, (q.x - p.x) * s)) : []; });
      if (common.length < 3 || Math.min(...common.map((p) => heightAt(b, p) - heightAt(a, p))) > ROOF_T) return [];
      return [over];
    });
    return difference(a.poly, cut).map((r) => ({ ...r, slope: a }));
  });
}
const area = (p: Vec2[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a.x * b.y - b.x * a.y; }, 0) / 2;

/** Open shutters stay only where the wall beside the window is free. */
function shutters(f: Form) {
  for (const b of f.blocks) for (const side of ['s', 'e', 'n', 'w'] as Face[]) {
    const along = side === 's' || side === 'n', lo = along ? b.x0 : b.y0, hi = along ? b.x1 : b.y1, list = b.holes[side], wing = (q: Hole) => (q.wings ? wingWidth(q) + 60 : 0);
    for (const h of list) if (h.wings && (h.a - wing(h) < lo + 40 || h.b + wing(h) > hi - 40 || list.some((q) => q !== h && q.z0 < h.z1 && q.z1 > h.z0 && q.a - wing(q) < h.b + wing(h) + 40 && q.b + wing(q) > h.a - wing(h) - 40))) h.wings = false;
  }
}
/** Where the round top of an opening begins. */
export const spring = (h: Hole) => h.z1 - Math.min((h.b - h.a) / 2, (h.z1 - h.z0) * 0.45);
/** The outline of an opening on its wall (along, height): up on the left, over the top, down on the right. */
export function outline(h: Hole, arcs: number): [number, number][] {
  if (!h.arch) return [[h.a, h.z0], [h.a, h.z1], [h.b, h.z1], [h.b, h.z0]];
  const s = spring(h), c = (h.a + h.b) / 2, w = (h.b - h.a) / 2, out: [number, number][] = [[h.a, h.z0]];
  for (let i = 0; i <= arcs; i++) { const t = Math.PI * (1 - i / arcs); out.push([c + Math.cos(t) * w, s + Math.sin(t) * (h.z1 - s)]); }
  out.push([h.b, h.z0]);
  return out;
}
/** Width of one open shutter beside a window. */
export const wingWidth = (h: Hole) => Math.min(720, (h.b - h.a) / 2);

const MAKERS: Record<HouseStyle, (m: Maker, s: HouseSize) => void> = { modern, tiled, stone, row, farm, flats, tower };

/** The other hand: left and right change places. */
function mirrored(f: Form): Form {
  const X = (b: { x0: number; x1: number }) => { const a = b.x0; b.x0 = -b.x1; b.x1 = -a; };
  for (const b of f.blocks) {
    X(b);
    const h = b.holes; b.holes = { s: h.s, n: h.n, e: h.w, w: h.e };
    for (const side of ['s', 'n'] as const) for (const q of h[side]) { const a = q.a; q.a = -q.b; q.b = -a; }
    if (b.sides) b.sides = { ...b.sides, e: b.sides.w, w: b.sides.e };
  }
  for (const b of f.bits) X(b);
  for (const b of f.tanks) X(b);
  for (const b of f.tilts) X(b);
  for (const r of f.rods) r.x = -r.x;
  for (const r of f.rails) r.pts = r.pts.map(([x, y]): [number, number] => [-x, y]).reverse();
  for (const s of f.slopes) { s.poly = s.poly.map((p) => v2(-p.x, p.y)).reverse(); s.cx = -s.cx; }
  for (const g of f.gables) { const a = g.a; g.a = v2(-g.b.x, g.b.y); g.b = v2(-a.x, a.y); }
  f.ridges = f.ridges.map(([x0, y0, z0, x1, y1, z1]) => [-x0, y0, z0, -x1, y1, z1]);
  f.lamps = f.lamps.map(([x, y, z]) => [-x, y, z]);
  return f;
}

/** Smallest and usual sizes of every style (mm), and its floors. */
/** (least: how narrow one may be when it takes the size of a building that is there already.) */
export const HOUSE_SIZES: Record<HouseStyle, { w: [number, number]; d: [number, number]; least?: number; floors: [number, number, number]; floorH: number }> = {
  modern: { w: [10500, 13500], d: [8500, 11000], floors: [1, 2, 3], floorH: 3200 }, tiled: { w: [10000, 12500], d: [8500, 10500], floors: [1, 2, 3], floorH: 3050 },
  stone: { w: [9500, 12000], d: [8500, 10500], floors: [1, 2, 3], floorH: 3300 }, row: { w: [12500, 28000], d: [8500, 11500], floors: [2, 3, 4], floorH: 3050 },
  farm: { w: [9500, 14500], d: [8000, 10500], floors: [1, 1, 2], floorH: 3000 }, flats: { w: [15000, 24000], d: [11000, 15000], least: 8400, floors: [2, 5, 14], floorH: 3050 },
  tower: { w: [18000, 25000], d: [18000, 23000], floors: [6, 16, 40], floorH: 3150 },
};

const kept = new Map<string, Form>();
/** The shape of a house (kept: many houses of a street share one). Not to be changed. */
export function houseForm(style: HouseStyle, s: HouseSize): Form {
  const L = HOUSE_SIZES[style], w = Math.max(L.w[0], s.w), d = Math.max(L.least ?? L.d[0], s.d), floors = Math.max(L.floors[0], Math.min(L.floors[2], Math.round(s.floors))), floorH = Math.max(2600, Math.min(5000, s.floorH));
  const key = `${style}|${w}|${d}|${floors}|${floorH}|${s.look}|${s.mirror ? 1 : 0}|${s.shops ? 1 : 0}`, hit = kept.get(key);
  if (hit) return hit;
  const m = new Maker(w, d, floors, floorH, Math.max(0, Math.round(s.look)) + 1);
  MAKERS[style](m, { ...s, w, d, floors, floorH });
  const f = s.mirror ? mirrored(m.f) : m.f;
  shutters(f);
  f.roofs = valleys(f.slopes);
  if (kept.size > 400) kept.clear();
  kept.set(key, f);
  return f;
}
