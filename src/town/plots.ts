// 6.1: a plot of a neighbourhood with its house and garden, made of ordinary elements of a site: a wall or a hedge along
// the street with a gate, the path to the door, a driveway with a lowered kerb, lawn, beds with shrubs along the house,
// trees, and a terrace, a pergola or a pool behind it. It all comes from a few numbers and a row of random numbers, so
// the same plot always looks the same.

import { type Vec2, v2 } from '../geometry/vec';
import { type FinishLike, richFinish } from '../materials/finish';
import { lib, makeElement } from '../site/library';
import type { MaterialId, SiteElement, SiteGeom } from '../site/types';
import { parkCars } from '../site/urban';
import { type Form, HOUSE_SIZES, houseForm, type HouseSize, type HouseStyle } from './form';
import { houseKind, ROOFED, usualColors } from './house';

export type XY = [number, number];
/** x0, y0, x1, y1. */
export type Rect = [number, number, number, number];
interface Over { params?: Record<string, number>; color?: string; color2?: string; finish?: FinishLike; material?: MaterialId; elev?: number }

/** What runs along the edge of a plot. */
export type Edge = 'stone' | 'wall' | 'bars' | 'hedge' | 'wood' | 'none';

export const made = (id: string, color?: string): { finish: FinishLike; color: string } => { const f = richFinish(id, color); return { finish: f, color: f.color }; };
/** The earth of a bed and bark on the ground: darker than the samples of the catalogue, as they are outdoors. */
const TONE: Record<string, string> = { soil: '#6b5240', woodchips: '#866b52' };
export const earth = (id: string) => made(id, TONE[id]);

/**
 * Adds elements in a frame of its own: x to the right for somebody who stands in the street and looks at the plot, y into
 * the plot, and the edge of the street at y = 0.
 */
export class Yard {
  readonly out: SiteElement[] = [];
  readonly rnd: () => number;
  readonly rot: number;
  readonly newId: () => string;
  private readonly o: Vec2;
  private readonly c: number;
  private readonly s: number;
  /** Paths, driveways and buildings: nothing grows there. */
  private readonly full: Rect[] = [];
  private readonly crowns: [number, number, number][] = [];

  constructor(o: Vec2, rot: number, rnd: () => number, newId: () => string) {
    const a = (rot * Math.PI) / 180;
    this.o = o; this.rot = rot; this.rnd = rnd; this.newId = newId; this.c = Math.cos(a); this.s = Math.sin(a);
  }

  at(x: number, y: number): Vec2 { return v2(Math.round(this.o.x + x * this.c - y * this.s), Math.round(this.o.y + x * this.s + y * this.c)); }
  /** Another yard on this one: its street edge passes through (x, y), and it is turned. */
  inner(x: number, y: number, turn: number): Yard { return new Yard(this.at(x, y), this.rot + turn, this.rnd, this.newId); }

  between(lo: number, hi: number): number { return lo + (hi - lo) * this.rnd(); }
  chance(p: number): boolean { return this.rnd() < p; }
  pick<T>(list: readonly T[]): T { return list[Math.min(list.length - 1, Math.floor(this.rnd() * list.length))]; }
  /** One of a list of [what, how often]. */
  draw<T>(list: readonly (readonly [T, number])[]): T {
    let k = this.rnd() * list.reduce((a, [, w]) => a + w, 0);
    for (const [v, w] of list) if ((k -= w) <= 0) return v;
    return list[list.length - 1][0];
  }

  private put(kind: string, geom: SiteGeom, o: Over): SiteElement {
    const e = makeElement(kind, geom, this.newId(), { ...o, params: { ...lib(kind).params, ...o.params } });
    this.out.push(e);
    return e;
  }
  point(kind: string, x: number, y: number, o: Over = {}, turn = 0) { return this.put(kind, { type: 'point', p: this.at(x, y), rot: (((this.rot + turn) % 360) + 360) % 360 }, o); }
  line(kind: string, pts: XY[], o: Over = {}, curved = false) { return pts.length > 1 ? this.put(kind, { type: 'line', pts: pts.map(([x, y]) => this.at(x, y)), curved }, o) : null; }
  area(kind: string, pts: XY[], o: Over = {}, curved = false) { return this.put(kind, { type: 'area', pts: pts.map(([x, y]) => this.at(x, y)), curved }, o); }
  rect(kind: string, [x0, y0, x1, y1]: Rect, o: Over = {}) { return x1 - x0 > 50 && y1 - y0 > 50 ? this.area(kind, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], o) : null; }

  /** Nothing grows in this rectangle. */
  keep(...r: Rect[]) { this.full.push(...r); }
  /** Is there room for a plant with this radius? */
  free(x: number, y: number, r: number): boolean {
    return !this.full.some(([x0, y0, x1, y1]) => { const dx = Math.max(x0 - x, 0, x - x1), dy = Math.max(y0 - y, 0, y - y1); return Math.hypot(dx, dy) < r; });
  }

  /** The crown of a tree that stands there already. */
  crown(x: number, y: number, r: number) { this.crowns.push([x, y, r]); }

  /** A tree with this crown, where its stem has room and its crown does not grow into another tree. */
  tree(kind: string, x: number, y: number, dia: number, room = 700): boolean {
    if (!this.free(x, y, room) || this.crowns.some(([cx, cy, r]) => Math.hypot(cx - x, cy - y) < (r + dia / 2) * 0.8)) return false;
    // (A narrow tree, like a cypress, gets its height from the room there is, not its width; and no tree grows much larger than its kind.)
    const P = lib(kind).params, k = Math.min(1.15, dia / Math.max(P.dia, P.h / 2.2)), params: Record<string, number> = {};
    for (const [n, v] of Object.entries(P)) params[n] = Math.round((v * k) / 10) * 10;
    this.point(kind, x, y, { params }, Math.floor(this.rnd() * 360));
    this.crowns.push([x, y, (P.dia * k) / 2]);
    return true;
  }

  /** Something along an edge of the plot. */
  edge(kind: Edge, pts: XY[], h: number, color?: string) {
    if (kind === 'none' || pts.length < 2) return;
    if (kind === 'hedge') this.line('hedge', pts, { params: { width: 600, h } });
    else if (kind === 'wood') this.line('fence-wood', pts, { params: { width: 60, h } });
    else {
      const foot = kind === 'bars' ? 450 : h;
      this.line('wall', pts, { params: { width: kind === 'stone' ? 250 : 200, h: foot, cap: 1 }, ...(kind === 'stone' ? { material: 'stone' as const, ...made('stone-cladding') } : { material: 'plaster' as const, ...made('shlicht', color) }) });
      if (kind === 'bars') this.line('fence', pts, { params: { width: 40, h: h - foot }, elev: foot });
    }
  }

  /** A bed with a row of shrubs of one or two kinds. */
  bed(r: Rect, kinds: string[], ground: string) {
    const [x0, y0, x1, y1] = r, along = x1 - x0 >= y1 - y0, L = along ? x1 - x0 : y1 - y0, wide = along ? y1 - y0 : x1 - x0;
    if (L < 600 || wide < 300) return;
    this.rect('planting', r, earth(ground));
    let k = Math.floor(this.rnd() * kinds.length);
    for (let s = 0; ;) {
      const kind = kinds[k++ % kinds.length], P = lib(kind).params, dia = Math.min(P.dia, wide * 1.25) * this.between(0.8, 1.1), step = dia * 1.12;
      if (s + dia * 0.9 > L) break;
      const u = s + dia / 2, q = this.between(-0.08, 0.08) * wide, x = along ? x0 + u : (x0 + x1) / 2 + q, y = along ? (y0 + y1) / 2 + q : y0 + u;
      this.point(kind, x, y, { params: { dia: Math.round(dia), h: Math.round(P.h * (dia / P.dia) * this.between(0.85, 1.1)) } }, Math.floor(this.rnd() * 360));
      s += step * this.between(1, 1.35);
    }
  }
}

// ------------------------------------------------------------------ the taste of a neighbourhood

/** How the gardens of a neighbourhood look. */
export interface Taste {
  front: [Edge, number][]; frontH: [number, number];
  side: [Edge, number][]; sideH: [number, number];
  /** Trees before and behind the house. */
  trees: string[]; back: string[];
  /** Kinds of shrubs that go together. */
  shrubs: string[][];
  /** What lies under the shrubs, on the paths and on the driveways. */
  soil: string; path: [string, string?][]; drive: [string, string?][];
  /** Ground around the house: lawn all over, or paving in front of it. */
  court: number;
  terrace: number; pergola: number; pool: number; cars: number;
}

const GREY = '#b6b2a8';
export const TASTE: Record<'villas' | 'stone' | 'rows' | 'village', Taste> = {
  villas: {
    front: [['stone', 3], ['wall', 3], ['bars', 2], ['hedge', 3], ['none', 1]], frontH: [900, 1250], side: [['hedge', 5], ['wall', 3], ['wood', 1]], sideH: [1500, 1800],
    trees: ['tree-olive', 'tree-citrus', 'tree-olive', 'tree-round', 'palm', 'tree-jacaranda'], back: ['tree-round', 'tree-ficus', 'tree-oak', 'tree-citrus', 'tree-olive', 'palm', 'tree-jacaranda'],
    shrubs: [['shrub-lavender', 'grass-ornamental'], ['shrub-boxwood', 'shrub-lavender'], ['shrub-rosemary', 'shrub-oleander'], ['agave', 'grass-ornamental'], ['shrub', 'flowers'], ['shrub-bougainvillea', 'shrub-rosemary']],
    soil: 'soil', path: [['paving-stone'], ['paving-concrete'], ['pavers', GREY]], drive: [['pavers', GREY], ['pavers'], ['paving-concrete']], court: 0.15, terrace: 0.8, pergola: 0.4, pool: 0.3, cars: 0.6,
  },
  stone: {
    front: [['stone', 7], ['hedge', 1]], frontH: [900, 1300], side: [['stone', 4], ['hedge', 3]], sideH: [1400, 1700],
    trees: ['tree-olive', 'tree-cypress', 'tree-olive', 'tree-citrus'], back: ['tree-olive', 'tree-pine', 'tree-cypress', 'tree-round', 'tree-citrus'],
    shrubs: [['shrub-lavender', 'shrub-rosemary'], ['shrub-bougainvillea', 'shrub-rosemary'], ['shrub-rosemary', 'agave'], ['shrub-lavender', 'grass-ornamental']],
    soil: 'gravel', path: [['paving-stone']], drive: [['paving-stone'], ['pavers']], court: 0.7, terrace: 0.8, pergola: 0.35, pool: 0.06, cars: 0.55,
  },
  rows: {
    front: [['wall', 3], ['hedge', 4], ['bars', 2]], frontH: [900, 1100], side: [['hedge', 4], ['wall', 2], ['wood', 2]], sideH: [1500, 1700],
    trees: ['tree-citrus', 'tree-olive', 'tree-round'], back: ['tree-citrus', 'tree-round', 'tree-olive', 'tree-jacaranda'],
    shrubs: [['shrub-rosemary', 'shrub-lavender'], ['shrub', 'flowers'], ['shrub-boxwood', 'grass-ornamental'], ['shrub-oleander', 'shrub-rosemary']],
    soil: 'soil', path: [['pavers', GREY], ['paving-concrete']], drive: [['pavers', GREY], ['pavers']], court: 0, terrace: 0.9, pergola: 0.4, pool: 0, cars: 0.55,
  },
  village: {
    front: [['wood', 3], ['hedge', 2], ['stone', 2], ['none', 3]], frontH: [900, 1100], side: [['hedge', 3], ['wood', 3], ['none', 3]], sideH: [1100, 1500],
    trees: ['tree-oak', 'tree-citrus', 'tree-olive', 'tree-round'], back: ['tree-oak', 'tree-round', 'tree-pine', 'tree-ficus'],
    shrubs: [['shrub-rosemary', 'shrub-lavender'], ['shrub-oleander', 'flowers'], ['shrub', 'shrub-lavender']],
    soil: 'soil', path: [['paving-stone'], ['gravel']], drive: [['gravel'], ['gravel'], ['pavers']], court: 0, terrace: 0.6, pergola: 0.35, pool: 0.05, cars: 0.6,
  },
};

// ------------------------------------------------------------------ plots

export interface PlotIn {
  w: number; d: number;
  /** The radius that rounds a corner between two streets. */
  left?: number; right?: number;
  /** Which of its other edges it draws, and where the driveway may not be (-1 left, 1 right). */
  edges: { left: boolean; right: boolean; back: boolean };
  /** Width of the sidewalk before it. */
  walk: number;
}

const arc = (cx: number, cy: number, r: number, a0: number, a1: number): XY[] => Array.from({ length: 6 }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / 5) * Math.PI) / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });

/** The outline of a plot, d deep; its corners at other streets are round. */
export function plotOutline(p: PlotIn, i = 0): XY[] {
  const W = p.w / 2;
  return [
    ...(p.left ? arc(-W + p.left, p.left, p.left - i, 180, 270) : [[-W + i, i] as XY]),
    ...(p.right ? arc(W - p.right, p.right, p.right - i, 270, 360) : [[W - i, i] as XY]),
    [W - i, p.d - i], [-W + i, p.d - i],
  ];
}

/** The edge of a plot along the street, and around its corners along the other street, without the gaps. */
export function streetEdge(p: PlotIn, i: number, gaps: [number, number][]): XY[][] {
  const W = p.w / 2, L: XY[] = p.left ? [[-W + i, p.d], ...arc(-W + p.left, p.left, p.left - i, 180, 270)] : [[-W, i]], R: XY[] = p.right ? [...arc(W - p.right, p.right, p.right - i, 270, 360), [W - i, p.d]] : [[W, i]];
  const x0 = L[L.length - 1][0], x1 = R[0][0], out: XY[][] = [];
  let run = L;
  for (const [a, b] of joinGaps(gaps)) {
    if (a > x0 + 100) out.push([...run, [a, i]]); else if (run.length > 1) out.push(run);
    run = [[Math.max(x0, b), i]];
  }
  if (run[run.length - 1][0] < x1 - 100) out.push([...run, ...R]); else if (R.length > 1) out.push(R);
  return out;
}
/** Gaps in order; two with less than half a metre between them are one. */
export function joinGaps(gaps: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const [a, b] of [...gaps].sort((x, y) => x[0] - y[0])) { const last = out[out.length - 1]; if (last && a - last[1] < 500) last[1] = Math.max(last[1], b); else out.push([a, b]); }
  return out;
}

interface Placed { x: number; y: number; w: number; d: number; form: Form; wall: string }
const hasGarage = (f: Form) => f.blocks.some((b) => b.holes.s.some((q) => q.kind === 'garage'));
/** Puts a house with the front of its rectangle at y. foot: nobody drives there, so it is one without a garage. */
function place(Y: Yard, style: HouseStyle, x: number, y: number, size: Omit<HouseSize, 'look' | 'floorH'>, foot = false): Placed {
  const S = HOUSE_SIZES[style], w = Math.round(Math.max(S.w[0], size.w) / 100) * 100, d = Math.round(Math.max(S.d[0], size.d) / 100) * 100;
  let look = Math.floor(Y.rnd() * 48);
  if (foot) for (let i = 0; i < 12 && hasGarage(houseForm(style, { w, d, floors: size.floors, floorH: S.floorH, look, mirror: size.mirror, shops: size.shops })); i++) look = (look + 5) % 48;
  const colors = usualColors(style, look);
  const params: Record<string, number> = { w, d, floors: size.floors, floorH: S.floorH, look, mirror: size.mirror ? 1 : 0, shops: size.shops ? 1 : 0, cover: ROOFED.has(style) ? Y.draw([[0, 5], [1, 2], [2, 2], [3, 1]]) : 0 };
  Y.point(houseKind(style), x, y + d / 2, { params, color: colors.wall, color2: ROOFED.has(style) ? colors.roof : colors.wall2 });
  Y.keep([x - w / 2 - 300, y - 200, x + w / 2 + 300, y + d + 200]);
  return { x, y, w, d, wall: colors.wall, form: houseForm(style, { w, d, floors: size.floors, floorH: S.floorH, look, mirror: size.mirror, shops: size.shops }) };
}
/** Doors and garages at the front, in the frame of the plot. */
function fronts(h: Placed, kind: 'door' | 'garage'): { x: number; y: number; w: number }[] {
  return h.form.blocks.flatMap((b) => b.holes.s.filter((q) => q.kind === kind).map((q) => ({ x: h.x + (q.a + q.b) / 2, y: h.y + h.d / 2 + b.y0, w: q.b - q.a })));
}

/** A driveway from the street to y1 with its lowered kerb, and perhaps a car on it. */
export function park(Y: Yard, x0: number, x1: number, y1: number, walk: number, finish: [string, string?], cars: number) {
  Y.rect('plaza', [x0, 0, x1, y1], made(...finish));
  Y.keep([x0, 0, x1, y1]);
  if (walk > 800) Y.point('curb-ramp', (x0 + x1) / 2, -walk + 500, { params: { w: Math.round(Math.min(x1 - x0, 6000)) } });
  const n = Math.max(1, Math.floor((x1 - x0) / 2600)), w = (x1 - x0) / n;
  // They park with the nose to the house, clear of the sidewalk.
  const places = Array.from({ length: n }, (_, i) => ({ p: Y.at(x0 + w * (i + 0.5), Math.min(y1 - 2500, 3100)), rot: Y.rot + 180, w, d: 5000 }));
  if (y1 > 4700) Y.out.push(...parkCars(places, cars, Math.floor(Y.rnd() * 1e6), Y.newId));
}

/** The edges between a plot and its neighbours. */
function sides(Y: Yard, p: PlotIn, T: Taste, color?: string) {
  const W = p.w / 2, from = 600, kind = () => Y.draw(T.side), h = () => Math.round(Y.between(...T.sideH) / 50) * 50, half = (k: Edge) => (k === 'hedge' ? 320 : 130);
  if (p.edges.left && !p.left) { const k = kind(); Y.edge(k, [[-W + half(k), from], [-W + half(k), p.d]], h(), color); Y.keep([-W, 0, -W + 2 * half(k), p.d]); }
  if (p.edges.right && !p.right) { const k = kind(); Y.edge(k, [[W - half(k), from], [W - half(k), p.d]], h(), color); Y.keep([W - 2 * half(k), 0, W, p.d]); }
  if (p.edges.back) { const k = kind(); Y.edge(k, [[-W, p.d - half(k)], [W, p.d - half(k)]], h(), color); Y.keep([-W, p.d - 2 * half(k), W, p.d]); }
}

/** Trees in a part of the plot: tries places until so many stand. */
export function plant(Y: Yard, kinds: string[], r: Rect, n: number, dia: [number, number], room = 700) {
  for (let i = 0, left = n; i < n * 6 && left > 0; i++) if (Y.tree(Y.pick(kinds), Y.between(r[0], r[2]), Y.between(r[1], r[3]), Y.between(...dia), room)) left--;
}

/** Detached houses with a garden all around. foot: along a lane for people on foot, so without a driveway. */
export function homePlot(Y: Yard, p: PlotIn, style: HouseStyle, T: Taste, setback: [number, number], foot = false) {
  const S = HOUSE_SIZES[style], W = p.w / 2;
  // The driveway is on the side away from a corner of two streets.
  const s = p.left ? 1 : p.right ? -1 : Y.chance(0.5) ? 1 : -1, big = style === 'farm';
  const w = Math.min(p.w - 6200, Y.between(S.w[0], S.w[1] * 1.08)), floors = style === 'farm' ? 1 : Y.draw([[1, 2], [2, 7], [3, 1]]), front = Math.round(Y.between(...setback)), d = Math.min(p.d - front - 5000, Y.between(S.d[0], S.d[1]));
  const slack = Math.max(0, p.w - w - 6000), x = -s * Math.min(slack / 2, big ? 4000 : 1300);
  Y.area('lawn', plotOutline(p));
  sides(Y, p, T);
  const h = place(Y, style, Math.round(x), front, { w, d, floors, mirror: s < 0 }, foot), door = fronts(h, 'door')[0] ?? { x: h.x, y: h.y, w: 1200 }, garage = foot ? undefined : fronts(h, 'garage')[0];
  // The driveway: to the garage, or beside the house.
  const wide = Y.chance(0.35) && Math.abs(s * (W - 700 - 5500) - door.x) > 1900 && s * (s * (W - 700 - 5500) - door.x) > 0 ? 5500 : 3000, finish = Y.pick(T.drive);
  let gap: [number, number] | null = null;
  if (foot) { /* Nothing to drive on. */ } else if (garage) { gap = [garage.x - 1550, garage.x + 1550]; park(Y, gap[0], gap[1], garage.y, p.walk, finish, T.cars * 0.7); } else {
    const out = s * (W - 700), inn = out - s * wide, beside = s * (inn - h.x) > h.w / 2 + 200;
    gap = [Math.min(out, inn), Math.max(out, inn)];
    park(Y, gap[0], gap[1], beside ? front + 4200 : Math.max(5000, front - 250), p.walk, finish, T.cars);
  }
  // The way to the door.
  const pw = Y.pick([1200, 1400, 1600]), path = Y.pick(T.path), kind = Y.draw(T.front), fh = Math.round(Y.between(...T.frontH) / 50) * 50, i = kind === 'hedge' ? 350 : 150;
  Y.line('path', [[door.x, 0], [door.x, door.y + 60]], { params: { width: pw }, ...made(...path) });
  Y.keep([door.x - pw / 2, 0, door.x + pw / 2, door.y]);
  if (Y.chance(T.court)) { const r: Rect = [door.x - 2600, front - 3000, door.x + 2600, front]; Y.rect('plaza', r, made(...path)); Y.keep(r); }
  const gaps: [number, number][] = [[door.x - pw / 2, door.x + pw / 2], ...(gap ? [gap] : [])];
  for (const run of streetEdge(p, i, gaps)) Y.edge(kind, run, fh, h.wall);
  if (kind !== 'none' && Y.chance(0.75)) Y.point('gate', door.x, i, { params: { w: pw, d: 50, h: fh } });
  // Beds along the house and behind the wall.
  const shrubs = Y.pick(T.shrubs), x0 = h.x - h.w / 2, x1 = h.x + h.w / 2, clear = (a: number, b: number): [number, number][] => {
    let l: [number, number][] = [[a, b]];
    for (const [q0, q1] of [[door.x - pw / 2 - 250, door.x + pw / 2 + 250], ...(gap ? [[gap[0] - 200, gap[1] + 200]] : [])]) l = l.flatMap(([u, v]): [number, number][] => (q1 <= u || q0 >= v ? [[u, v]] : [[u, q0], [q1, v]]));
    return l.filter(([u, v]) => v - u > 900);
  };
  if (style !== 'stone' && style !== 'farm') for (const [a, b] of clear(x0 + 200, x1 - 200)) { const r: Rect = [a, front - 950, b, front - 50]; if (Y.free((a + b) / 2, front - 1100, 100)) Y.bed(r, shrubs, T.soil); }
  if (kind === 'stone' || kind === 'wall' || kind === 'bars') { const o = Y.pick(T.shrubs); for (const [a, b] of clear(-W + (p.left ?? 700), W - (p.right ?? 700))) if (Y.chance(0.75)) Y.bed([a, 300, b, 1250], o, T.soil); }
  // Trees before the house, where they do not hide the door.
  const spots: XY[] = [[-s * (W - 2300), 2600], [s * (W - 2300), 2600], [-s * (W / 2), 2900], [(door.x + s * (W - 700 - wide)) / 2, 2700]];
  for (const [i2, [tx, ty]] of spots.entries()) if (i2 === 0 || Y.chance(0.4)) Y.tree(Y.pick(T.trees), tx + Y.between(-300, 300), ty + Y.between(-300, 300), Y.between(2800, 4300), 500);
  behind(Y, p, T, [x0, h.y + h.d, x1, p.d], big);
}

/** The garden behind a house: a terrace, perhaps with a pergola, a pool, and trees. r: from its back wall to the end. */
function behind(Y: Yard, p: PlotIn, T: Taste, [x0, y0, x1, y1]: Rect, big = false) {
  const deep = y1 - y0, W = p.w / 2, m = (x0 + x1) / 2 + Y.between(-900, 900);
  if (deep < 3500) return;
  const ty = Math.min(3600, deep * 0.45);
  if (Y.chance(T.terrace)) {
    const tw = Math.min(x1 - x0 - 600, Y.between(5000, 8000)), r: Rect = [m - tw / 2, y0, m + tw / 2, y0 + ty];
    if (Y.chance(0.4)) Y.rect('deck', r, { params: { h: 150 }, ...made('deck-wood') }); else Y.rect('plaza', r, made(...Y.pick(T.path)));
    Y.keep(r);
    if (Y.chance(T.pergola)) Y.point('pergola', m, y0 + ty / 2 + 100, { params: { w: Math.min(4200, tw - 400), d: Math.max(2400, ty - 400), h: 2650 } });
  }
  const room = deep - ty;
  if (room > 6500 && Y.chance(T.pool)) {
    const pw = Y.between(6500, 8500), pd = Y.between(3200, 3900), cy = y0 + ty + 900 + pd / 2, cx = Math.max(-W + pw / 2 + 1900, Math.min(W - pw / 2 - 1900, m)), r: Rect = [cx - pw / 2 - 1000, cy - pd / 2 - 900, cx + pw / 2 + 1000, cy + pd / 2 + 900];
    Y.rect('plaza', r, made('paving-stone')); Y.rect('pool', [cx - pw / 2, cy - pd / 2, cx + pw / 2, cy + pd / 2], {}); Y.keep(r);
    for (const q of [-1, 1]) if (Y.chance(0.7)) Y.point('lounger', cx + q * 900, cy + pd / 2 + 1100, {}, 0);
  }
  if (big) {
    // A small orchard.
    const kind = Y.pick(['tree-citrus', 'tree-olive']), oy = y0 + 9000;
    for (let y = oy; y < y1 - 2500; y += 4800) for (let x = -W + 3000; x <= W - 3000; x += 4800) Y.tree(kind, x + Y.between(-250, 250), y + Y.between(-250, 250), Y.between(3200, 3900), 900);
  }
  plant(Y, T.back, [-W + 2200, y0 + 2600, W - 2200, y1 - 1900], big ? 1 : Y.draw([[1, 2], [2, 3], [3, 1]]), [3800, big ? 8500 : 6000], 900);
}

/** Houses side by side, each with its own door, driveway or path, and a strip of garden. */
export function rowPlot(Y: Yard, p: PlotIn, T: Taste) {
  const W = p.w / 2, S = HOUSE_SIZES.row, w = Math.max(S.w[0], p.w - 6200), front = Math.round(Y.between(5000, 6000)), d = Math.min(Y.between(...S.d), p.d - front - 6000), n = Math.max(2, Math.round(w / 7200)), u = w / n;
  Y.area('lawn', plotOutline(p));
  sides(Y, p, T);
  const h = place(Y, 'row', 0, front, { w, d, floors: Y.chance(0.3) ? 3 : 2 }), doors = fronts(h, 'door'), garages = fronts(h, 'garage'), gaps: [number, number][] = [], path = Y.pick(T.path), finish = Y.pick(T.drive), kind = Y.draw(T.front), fh = Math.round(Y.between(...T.frontH) / 50) * 50, i = kind === 'hedge' ? 350 : 150;
  for (const g of garages) { gaps.push([g.x - 1500, g.x + 1500]); park(Y, g.x - 1500, g.x + 1500, g.y, p.walk, finish, T.cars); }
  for (const q of doors) {
    Y.line('path', [[q.x, 0], [q.x, q.y + 60]], { params: { width: 1200 }, ...made(...path) });
    Y.keep([q.x - 600, 0, q.x + 600, q.y]); gaps.push([q.x - 600, q.x + 600]);
  }
  // A place for a car before every house that has no garage.
  for (let k = 0; k < n; k++) {
    const x0 = -w / 2 + k * u, own = (x: number) => x > x0 && x < x0 + u, door = doors.find((q) => own(q.x));
    if (!door || garages.some((g) => own(g.x)) || !Y.chance(0.7)) continue;
    const left = door.x - x0 > u / 2, a = left ? x0 + 500 : x0 + u - 3300;
    gaps.push([a, a + 2800]); park(Y, a, a + 2800, front - 500 > 4900 ? front - 300 : 4900, p.walk, finish, T.cars);
  }
  for (const run of streetEdge(p, i, gaps)) Y.edge(kind, run, fh, h.wall);
  if (kind !== 'none') for (const q of doors) if (Y.chance(0.6)) Y.point('gate', q.x, i, { params: { w: 1200, d: 50, h: fh } });
  // Each house has its own strip of garden behind it.
  for (let k = 1; k < n; k++) { const x = -w / 2 + k * u; Y.edge('hedge', [[x, front + d + 100], [x, p.d - 700]], 1500); Y.keep([x - 350, front + d, x + 350, p.d]); }
  for (let k = 0; k < n; k++) {
    const x0 = -w / 2 + k * u, r: Rect = [x0 + 600, front + d, x0 + u - 600, front + d + 2800];
    if (Y.chance(T.terrace)) { Y.rect(Y.chance(0.35) ? 'deck' : 'plaza', r, Y.chance(0.5) ? made('paving-concrete') : made('paving-stone')); Y.keep(r); if (Y.chance(T.pergola)) Y.point('pergola', (r[0] + r[2]) / 2, (r[1] + r[3]) / 2, { params: { w: Math.min(4000, u - 1600), d: 2500, h: 2600 } }); }
    plant(Y, T.back, [x0 + 1500, front + d + 4200, x0 + u - 1500, p.d - 1800], 1, [2800, 4200]);
    if (Y.chance(0.5)) plant(Y, T.trees, [x0 + 900, 1700, x0 + u - 900, front - 1900], 1, [2200, 3000], 500);
  }
  const shrubs = Y.pick(T.shrubs);
  for (let x = -W + 1200; x < W - 1200; x += Y.between(1100, 1900)) if (Y.free(x, 1000, 650)) Y.point(Y.pick(shrubs), x, 1000, { params: { dia: Math.round(Y.between(650, 1000)) } });
}

/** A building with flats: a garden and a path before it, a lane beside it to the parking places behind it. */
export function flatsPlot(Y: Yard, p: PlotIn, o: { tower?: boolean; shops?: boolean; cars: number; floors: [number, number] }) {
  const lane = 5000, tall = !!o.tower && p.w > HOUSE_SIZES.tower.w[0] + lane + 3000, style: HouseStyle = tall ? 'tower' : 'flats', S = HOUSE_SIZES[style], W = p.w / 2, s = p.left ? 1 : p.right ? -1 : Y.chance(0.5) ? 1 : -1;
  const front = o.shops ? 1200 : Math.round(Y.between(5500, 7000)), w = Math.max(S.w[0], Math.min(p.w - lane - 4000, S.w[1] * 1.15)), d = Math.max(S.d[0], Math.min(Y.between(...S.d), p.d - front - 13500)), x = Math.round((-s * (lane + 1000)) / 2);
  Y.area(o.shops ? 'plaza' : 'lawn', plotOutline(p), o.shops ? made('paving-concrete') : {});
  const T = TASTE.rows, back = front + d;
  sides(Y, p, { ...T, side: [['wall', 3], ['hedge', 3], ['bars', 1]], sideH: [1300, 1700] });
  const h = place(Y, style, x, front, { w, d, floors: Math.round(Y.between(...(o.tower && !tall ? ([5, 8] as [number, number]) : o.floors))), mirror: Y.chance(0.5), shops: o.shops });
  // The lane to the parking places, and the places along the back of the plot.
  const l0 = s > 0 ? W - 500 - lane : -W + 500, asphalt = made('asphalt'), y0 = back + 1500;
  Y.rect('parking', [l0, 0, l0 + lane, y0 + 200], asphalt); Y.keep([l0, 0, l0 + lane, p.d]);
  if (p.walk > 800) Y.point('curb-ramp', l0 + lane / 2, -p.walk + 500, { params: { w: lane } });
  if (p.d - y0 > 10500) {
    const r: Rect = [-W + 700, y0, W - 700, p.d - 700], n = Math.floor((r[2] - r[0]) / 2500), a = (r[0] + r[2]) / 2 - (n * 2500) / 2, places = Array.from({ length: n }, (_, k) => ({ x: a + 2500 * (k + 0.5), y: r[3] - 2600 }));
    Y.rect('parking', r, asphalt); Y.keep(r);
    for (const q of places) Y.point('parking-space', q.x, q.y);
    Y.out.push(...parkCars(places.map((q) => ({ p: Y.at(q.x, q.y), rot: Y.rot + 180, w: 2500, d: 5000 })), o.cars, Math.floor(Y.rnd() * 1e6), Y.newId));
  } else plant(Y, ['tree-ficus', 'tree-round', 'tree-jacaranda'], [-W + 2500, back + 2500, W - 2500, p.d - 2500], 3, [4500, 6500]);
  if (o.shops) return;
  // The garden before the building.
  const pw = tall ? 5000 : 2600, edge: Edge = Y.draw([['hedge', 3], ['stone', 3], ['wall', 2]]), fh = edge === 'hedge' ? 900 : 600, i = edge === 'hedge' ? 350 : 150, shrubs = Y.pick(T.shrubs);
  Y.rect('plaza', [h.x - pw / 2, 0, h.x + pw / 2, front + (tall ? 0 : 1300)], made('paving-stone')); Y.keep([h.x - pw / 2, 0, h.x + pw / 2, front]);
  for (const run of streetEdge(p, i, [[h.x - pw / 2, h.x + pw / 2], [l0 - 100, l0 + lane + 100]])) Y.edge(edge, run, fh, h.wall);
  for (const q of [-1, 1]) {
    const a = q < 0 ? h.x - h.w / 2 : h.x + pw / 2 + 400, b = q < 0 ? h.x - pw / 2 - 400 : h.x + h.w / 2;
    if (Y.free((a + b) / 2, front - 900, 200)) Y.bed([a, front - 1400, b, front - 100], shrubs, T.soil);
    plant(Y, ['tree-ficus', 'tree-jacaranda', 'tree-round', 'tree-olive', 'palm'], [a + 500, 2200, b - 500, front - 2600], 2, [3600, 5000]);
    if (Y.chance(0.6)) Y.point('bench', h.x + q * (pw / 2 + 450), front / 2, {}, q * 90);
  }
}
