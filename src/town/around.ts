// 6.1: the neighbourhood around a project from a few numbers: streets that meet, plots with houses and gardens, small
// public gardens at the corners, trees, lamps and parked cars. All of it is ordinary elements of a site, so the plan, the
// sections, the elevations and the 3D view draw it like anything else, and every part can be changed by hand. The same
// numbers always give the same neighbourhood. It shows surroundings; it is not a plan of a real place.
//
// It is laid out in a frame of its own: u along the street in front of the project, v from the street into the project's
// plot, and the middle of the plot's edge at (0, 0). Lengths in mm.

import { type Vec2, v2 } from '../geometry/vec';
import { type FinishLike, richFinish } from '../materials/finish';
import { emptySite } from '../site/migrate';
import type { SiteElement } from '../site/types';
import { dice, furnishStreet } from '../site/urban';
import type { OwnPlot, Side } from './own';
import { flatsPlot, homePlot, plant, type PlotIn, rowPlot, TASTE, type XY, Yard } from './plots';

export type AroundKind = 'villas' | 'stone' | 'rows' | 'flats' | 'village' | 'city';
export const AROUND_KINDS: AroundKind[] = ['villas', 'stone', 'rows', 'flats', 'village', 'city'];

export interface AroundSpec {
  kind: AroundKind;
  /** 1: the street of the project; 2: the streets around the whole block; 3: a longer block, and houses along the streets that lead to it. */
  size: 1 | 2 | 3;
  /** Where the street passes, in degrees from the middle of the plot (0 to the right, 90 up). */
  side: number;
  /** Another number gives other houses. */
  seed: number;
}
export interface AroundPlace {
  /** The corners of the project's plot; with less than three, a plot is laid around its house. */
  lot: Vec2[];
  /** Points of what stands on it, seen from above. */
  house: Vec2[];
  /** Directions in degrees that stay open, because of the view there. */
  open?: number[];
}
export interface Around {
  elements: SiteElement[];
  /** The project's plot: the one that was given, or the one that was laid around its house. */
  lot: Vec2[];
  /** The same plot for its own garden (own.ts). */
  plot: OwnPlot;
  /** Everything that was made lies in this circle. */
  center: Vec2; radius: number;
  houses: number;
}

interface Recipe {
  w: [number, number]; d: [number, number];
  /** Carriageway, sidewalk, parking along it (see `road`), lanes. */
  road: number; walk: number; park: number; lanes: number; kerb: number; paving: number;
  tree: string; crown: number; trees: number; lamps: number; cars: number;
  plot: (Y: Yard, p: PlotIn, at: { far: boolean }) => void;
}
const RECIPES: Record<AroundKind, Recipe> = {
  villas: { w: [18000, 23000], d: [27000, 30000], road: 7600, walk: 2400, park: 1, lanes: 1, kerb: 0, paving: 0, tree: 'tree-round', crown: 5000, trees: 10500, lamps: 30000, cars: 0.35, plot: (Y, p) => homePlot(Y, p, Y.chance(0.58) ? 'modern' : 'tiled', TASTE.villas, [5000, 6500]) },
  stone: { w: [17000, 21000], d: [25000, 28000], road: 7200, walk: 2400, park: 1, lanes: 1, kerb: 0, paving: 4, tree: 'tree-round', crown: 4600, trees: 12000, lamps: 30000, cars: 0.4, plot: (Y, p) => homePlot(Y, p, Y.chance(0.85) ? 'stone' : 'tiled', TASTE.stone, [4500, 6000]) },
  rows: { w: [27000, 34000], d: [24000, 26000], road: 7800, walk: 2600, park: 3, lanes: 1, kerb: 0, paving: 1, tree: 'tree-round', crown: 4600, trees: 11000, lamps: 30000, cars: 0.55, plot: (Y, p) => rowPlot(Y, p, TASTE.rows) },
  flats: { w: [30000, 36000], d: [36000, 39000], road: 10400, walk: 3000, park: 3, lanes: 2, kerb: 0, paving: 0, tree: 'tree-ficus', crown: 6000, trees: 11000, lamps: 28000, cars: 0.6, plot: (Y, p) => flatsPlot(Y, p, { cars: 0.6, floors: [4, 8] }) },
  village: { w: [28000, 36000], d: [38000, 46000], road: 6000, walk: 1500, park: 0, lanes: 1, kerb: 0, paving: 1, tree: 'tree-oak', crown: 6500, trees: 17000, lamps: 42000, cars: 0, plot: (Y, p) => homePlot(Y, p, 'farm', TASTE.village, [8000, 11000]) },
  city: { w: [26000, 33000], d: [32000, 36000], road: 12500, walk: 4200, park: 3, lanes: 2, kerb: 1, paving: 3, tree: 'tree-ficus', crown: 5600, trees: 10000, lamps: 26000, cars: 0.7, plot: (Y, p, at) => flatsPlot(Y, p, at.far && Y.chance(0.45) ? { tower: true, cars: 0.6, floors: [12, 22] } : { shops: true, cars: 0.6, floors: [5, 8] }) },
};

/** The radius that rounds the plots at the corners of two streets. */
const ROUND = 4000;
/** The narrowest plot, as a share of the usual ones. */
const NARROW = 0.92;

/** The plot of the project in the frame of its street. */
function ownPlot(place: AroundPlace, side: number, r: Recipe): { o: Vec2; rot: number; w: number; d: number; lot: Vec2[] } {
  const a = (side * Math.PI) / 180, to = v2(Math.cos(a), Math.sin(a));
  let rot = side + 90, given = place.lot.length >= 3 ? place.lot : null;
  if (given) {
    // The edge of the plot that looks to that side gives the direction of the street.
    const area = given.reduce((s, p, i) => { const q = given![(i + 1) % given!.length]; return s + p.x * q.y - q.x * p.y; }, 0), ring = area > 0 ? given : [...given].reverse();
    let best = 0;
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length], L = Math.hypot(q.x - p.x, q.y - p.y), f = L > 1 ? ((q.y - p.y) * to.x - (q.x - p.x) * to.y) / L : 0;
      if (f > 0.7 && L * f > best) { best = L * f; rot = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI; }
    });
    if (!best) given = null;
  }
  const c = Math.cos((rot * Math.PI) / 180), s = Math.sin((rot * Math.PI) / 180), box = (pts: Vec2[]) => { const u = pts.map((p) => p.x * c + p.y * s), v = pts.map((p) => -p.x * s + p.y * c); return [Math.min(...u), Math.min(...v), Math.max(...u), Math.max(...v)]; };
  let [u0, v0, u1, v1] = box(given ?? (place.house.length ? place.house : [v2(-5000, -5000), v2(5000, 5000)]));
  if (!given) {
    const wide = Math.max(u1 - u0 + 8000, r.w[0]), mid = (u0 + u1) / 2;
    u0 = mid - wide / 2; u1 = mid + wide / 2; v0 -= 6000; v1 = Math.max(v1 + 7000, v0 + r.d[0]);
  }
  const back = (u: number, v: number) => v2(Math.round(u * c - v * s), Math.round(u * s + v * c));
  return { o: back((u0 + u1) / 2, v0), rot, w: u1 - u0, d: v1 - v0, lot: given ?? [back(u0, v0), back(u1, v0), back(u1, v1), back(u0, v1)] };
}

type Facing = 's' | 'n' | 'e' | 'w';
const TURN: Record<Facing, number> = { s: 0, n: 180, e: 90, w: -90 };

/** Is a side of a plot (0 right, 90 back, 180 left, -90 front, in its frame) one of those that stay open? */
const isOpen = (place: AroundPlace, rot: number, local: number) => (place.open ?? []).some((q) => Math.abs((((q - rot - local + 180) % 360) + 360) % 360 - 180) <= 50);
const SIDES: [Side, number][] = [['front', -90], ['right', 0], ['back', 90], ['left', 180]];
/** The plot of a project on its own, without a neighbourhood. */
export function plotAlone(place: AroundPlace, spec: AroundSpec): OwnPlot {
  const own = ownPlot(place, spec.side, RECIPES[spec.kind] ?? RECIPES.villas);
  return { ...own, walk: 0, shared: [], open: SIDES.filter(([, a]) => isOpen(place, own.rot, a)).map(([w]) => w) };
}

export function neighbourhoodAround(place: AroundPlace, spec: AroundSpec, newId: () => string): Around {
  const r = RECIPES[spec.kind] ?? RECIPES.villas, rnd = dice(spec.seed * 977 + 13), own = ownPlot(place, spec.side, r), G = new Yard(own.o, own.rot, rnd, newId), all: Yard[] = [], h = r.road / 2 + r.walk;
  const open = (local: number) => isOpen(place, own.rot, local), closed = { front: !open(-90), right: !open(0), back: !open(90), left: !open(180) };
  const each = spec.size === 3 ? 3 : 2, widths = (n: number) => Array.from({ length: n }, () => G.between(...r.w)), wl = widths(closed.left ? each : 0), wr = widths(closed.right ? each : 0), sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
  const dOwn = Math.max(r.d[0] * 0.85, Math.min(own.d, r.d[1] * 1.6)), depth = () => Math.round(G.between(...r.d)), corners: Vec2[] = [];
  let houses = 0;

  // One street with houses on both sides, or streets around a block: the project's own, or the one across the street when
  // the view behind the project stays open. t: which way that block lies from the street in front of the project.
  const ring = spec.size > 1, t = (ring ? closed.back : !closed.front) ? 1 : -1;
  const BL = -own.w / 2 - sum(wl) - (closed.left || t < 0 ? 0 : ROUND), BR = own.w / 2 + sum(wr) + (closed.right || t < 0 ? 0 : ROUND);
  const near = t > 0 ? Math.max(dOwn, own.d) : depth(), far = ring ? depth() : 0, deep = near + far, outer = t > 0 ? depth() : dOwn;
  /** A distance from the middle line of the street in front of the project, into the block. */
  const V = (y: number) => -h + t * y, up: Facing = t > 0 ? 'n' : 's', down: Facing = t > 0 ? 's' : 'n';

  const plot = (f: Facing, a: number, b: number, front: number, d: number, o: { from?: number; to?: number; first?: boolean; last?: boolean; back?: boolean; far?: boolean }) => {
    const m = (a + b) / 2, along = f === 's' || f === 'e', Y = f === 's' || f === 'n' ? G.inner(m, front, TURN[f]) : G.inner(front, m, TURN[f]);
    r.plot(Y, { w: b - a, d, ...(along ? { left: o.from, right: o.to } : { left: o.to, right: o.from }), walk: r.walk, edges: { left: !!(along ? o.first : o.last), right: !!(along ? o.last : o.first), back: o.back !== false } }, { far: !!o.far });
    all.push(Y); houses++;
    const W = (b - a) / 2; corners.push(Y.at(-W, 0), Y.at(W, 0), Y.at(W, d), Y.at(-W, d));
  };
  /** Plots side by side from a to b; from, to: the radius of a corner with another street there. */
  const row = (f: Facing, a: number, b: number, front: number, d: number, o: { from?: number; to?: number; back?: boolean; far?: boolean }) => {
    const L = b - a, least = r.w[0] * NARROW, n = Math.min(Math.round((2 * L) / (r.w[0] + r.w[1])) || 1, Math.floor(L / least));
    if (n < 1) return;
    const more = Math.min(0.12, (L / n / least - 1) / 2), w = Array.from({ length: n }, () => G.between(1 - more, 1 + more)), k = L / sum(w);
    // Every plot draws the edge at its far end, the first one both.
    for (let i = 0, x = a; i < n; x += w[i] * k, i++) plot(f, x, x + w[i] * k, front, d, { from: i ? undefined : o.from, to: i < n - 1 ? undefined : o.to, first: !i, last: true, back: o.back, far: o.far });
  };

  // ---- the row of the project ----
  const inside = t > 0 ? ROUND : undefined;
  for (let i = 0, x = -own.w / 2; i < wl.length; x -= wl[i], i++) plot('s', x - wl[i], x, 0, dOwn, { from: i === wl.length - 1 ? inside : undefined, first: true, last: !i });
  for (let i = 0, x = own.w / 2; i < wr.length; x += wr[i], i++) plot('s', x, x + wr[i], 0, dOwn, { to: i === wr.length - 1 ? inside : undefined, first: !i, last: true });

  // A plot of the project that is shorter or longer than those beside it: the rest up to the next row is a green for all.
  const green = (u0: number, v0: number, u1: number, v1: number) => {
    if (u1 - u0 < 1500 || v1 - v0 < 1500) return;
    G.rect('lawn', [u0, v0, u1, v1]);
    if (Math.min(u1 - u0, v1 - v0) > 4500) plant(G, ['tree-round', 'tree-ficus', 'tree-oak', 'tree-jacaranda'], [u0 + 1800, v0 + 1800, u1 - 1800, v1 - 1800], Math.max(1, Math.round(((u1 - u0) * (v1 - v0)) / 9e7)), [4200, 6000], 1200);
  };
  if (closed.back) { green(-own.w / 2, own.d, own.w / 2, t > 0 ? near : dOwn); if (t > 0) { green(BL, dOwn, -own.w / 2, near); green(own.w / 2, dOwn, BR, near); } }

  // ---- across the street ----
  const lanes: { u: number; from: number; end: number }[] = [];
  /** A row outside the block with a street through it that leads away, and small gardens at its ends. */
  const outside = (y: number, f: Facing, d: number, side: number) => {
    // The street passes beside the view from the project, and leaves room for a plot on both sides.
    const a = BL + ROUND, b = BR - ROUND, front = V(y), off = Math.min((b - a) / 2 - h - r.w[0] * NARROW, Math.max(own.w / 2 + h, (b - a) * G.between(0.2, 0.3))), u = (a + b) / 2 + side * off;
    if (off < own.w / 2) { row(f, a, b, front, d, { far: true }); return; }
    row(f, a, u - h, front, d, { to: ROUND, far: true }); row(f, u + h, b, front, d, { from: ROUND, far: true });
    lanes.push({ u, from: y + (y < 0 ? h : -h), end: y + (y < 0 ? -d : d) });
  };
  const turn = G.chance(0.5) ? 1 : -1;
  if (closed.front) { if (t < 0) row('n', BL, BR, V(h), near, { from: ROUND, to: ROUND }); else outside(-h, 'n', outer, turn); }
  // ---- the other side of the block, and the rows around it ----
  if (ring) {
    row(up, BL, BR, V(h + deep), far, { from: ROUND, to: ROUND, back: false, far: true });
    outside(3 * h + deep, down, depth(), -turn);
  }
  const v0 = Math.min(V(h), V(h + deep)) + ROUND, v1 = Math.max(V(h), V(h + deep)) - ROUND, dl = depth(), dr = depth();
  if (closed.left) row('e', v0, v1, BL - 2 * h, dl, { far: true });
  if (closed.right) row('w', v0, v1, BR + 2 * h, dr, { far: true });

  if (spec.size === 3) for (const l of lanes) {
    const a = V(l.end), b = a + Math.sign(a - V(l.from)) * (r.w[0] + r.w[1]);
    row('e', Math.min(a, b), Math.max(a, b), l.u - h, depth(), { far: true }); row('w', Math.min(a, b), Math.max(a, b), l.u + h, depth(), { far: true });
  }

  // ---- small public gardens in the corners ----
  const outFar = ring ? 26000 : 0;
  for (const [sx, on, dc] of [[-1, closed.left, dl], [1, closed.right, dr]] as const) if (on) for (const nearSide of [true, false]) {
    const g = nearSide ? (t > 0 ? (closed.front ? outer : 0) : dOwn) : outFar;
    if (g > 9000) corner(G, sx < 0 ? BL : BR, nearSide ? V(h) : V(h + deep), sx, nearSide ? -t : t, 2 * h, dc, g, sx < 0 === nearSide);
  }

  // ---- how far it reaches; the streets that lead away run on to there ----
  const c = place.house.length ? v2(place.house.reduce((a, p) => a + p.x, 0) / place.house.length, place.house.reduce((a, p) => a + p.y, 0) / place.house.length) : G.at(0, dOwn / 2);
  for (const Y of [G, ...all]) for (const e of Y.out) if (e.geom.type === 'area') corners.push(...e.geom.pts);
  const radius = Math.max(...corners.map((p) => Math.hypot(p.x - c.x, p.y - c.y))) + 6000;
  const road = (pts: XY[]) => G.line('road', pts, { params: { width: r.road, sidewalk: r.walk, park: r.park, lanes: r.lanes, kerb: r.kerb, paving: r.paving } });
  /** Where a line along v at u leaves the circle. */
  const edge = (u: number, dir: number) => { let v = 0; while (v < 2e6) { const p = G.at(u, dir * v); if (Math.hypot(p.x - c.x, p.y - c.y) > radius - 400) break; v += 500; } return dir * v; };
  const R = h + ROUND, bend = (cu: number, cv: number, a0: number, a1: number): XY[] => Array.from({ length: 9 }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / 8) * Math.PI) / 180; return [cu + R * Math.cos(a), cv + R * Math.sin(a)]; });
  const uL = BL - h, uR = BR + h, y0 = V(0), y1 = V(2 * h + deep), lo = Math.min(y0, y1), hi = Math.max(y0, y1);
  if (ring) {
    // It begins in the middle of a straight piece.
    const at: XY = [lanes[0]?.u ?? 0, lanes[0] ? V(lanes[0].from) : lo], low = Math.abs(at[1] - lo) < 1;
    const bottom = [...bend(uR - R, lo + R, 270, 360)], top = [...bend(uR - R, hi - R, 0, 90), ...bend(uL + R, hi - R, 90, 180)], start = [...bend(uL + R, lo + R, 180, 270)];
    road(low ? [at, ...bottom, ...top, ...start, at] : [at, ...bend(uL + R, hi - R, 90, 180), ...start, ...bottom, ...bend(uR - R, hi - R, 0, 90), at]);
    for (const l of lanes) road([[l.u, V(l.from)], [l.u, edge(l.u, Math.sign(V(l.from) - (lo + hi) / 2))]]);
  } else road(t < 0 ? [[uL, edge(uL, -1)], ...bend(uL + R, y0 - R, 180, 90), ...bend(uR - R, y0 - R, 90, 0), [uR, edge(uR, -1)]] : [[uL, edge(uL, 1)], ...bend(uL + R, y0 + R, 180, 270), ...bend(uR - R, y0 + R, 270, 360), [uR, edge(uR, 1)]]);

  // ---- where the street has the view: a promenade ----
  if (!closed.front) {
    const y = -2 * h, a = BL, b = BR;
    G.rect('plaza', [a, y - 3600, b, y], { finish: richFinish('paving-stone') as FinishLike }); G.line('railing', [[a, y - 3500], [b, y - 3500]]);
    for (let u = a + 4000; u < b - 3000; u += 9500) { if (Math.abs(u) > own.w * 0.4) G.point('palm', u, y - 900); if (Math.abs(u + 4700) > own.w * 0.35) G.point('bench', u + 4700, y - 1500, {}, 0); }
  }

  // ---- crossings, trees, lamps and cars along the streets ----
  const streets = G.out.filter((e) => e.kind === 'road');
  for (const l of lanes) { const s = Math.sign(V(l.from) - (lo + hi) / 2); G.point('crosswalk', l.u, V(l.from) + s * (r.road / 2 + 7200)); G.point('crosswalk', l.u + turn * (r.road / 2 + 7200), V(l.from), {}, 90); }
  const elements = [...G.out, ...all.flatMap((Y) => Y.out)], cr = Math.cos((own.rot * Math.PI) / 180), sr = Math.sin((own.rot * Math.PI) / 180);
  for (const s of streets) {
    const d = { ...emptySite(), elements }, add = furnishStreet(d, s, { tree: r.tree, treeSpacing: r.trees, lampSpacing: r.lamps, sides: 'both', cars: r.cars }, newId);
    for (const e of add) {
      if (e.geom.type !== 'point') continue;
      // The view of the project's house from the street stays free.
      const x = e.geom.p.x - own.o.x, y = e.geom.p.y - own.o.y, u = x * cr + y * sr, v = -x * sr + y * cr;
      if (e.kind !== 'lamp' && Math.abs(u) < own.w / 2 + (e.kind.startsWith('car') ? 0 : -1500) && v < 0 && v > -2 * h) continue;
      if (e.kind === r.tree) { const k = (r.crown * G.between(0.85, 1.12)) / e.params.dia; for (const n of Object.keys(e.params)) e.params[n] = Math.round((e.params[n] * k) / 10) * 10; }
      elements.push(e);
    }
  }
  const mine: OwnPlot = { ...own, walk: r.walk, shared: (['left', 'right'] as const).filter((k) => closed[k]), open: SIDES.map(([k]) => k).filter((k) => !closed[k]) };
  return { elements, lot: own.lot, plot: mine, center: c, radius, houses };
}

/** A small public garden outside the bend of a street. (cu, cv): the corner of the block; it lies on the side sx, sv of it. */
function corner(G: Yard, cu: number, cv: number, sx: number, sv: number, wide: number, du: number, dv: number, play: boolean) {
  const C: XY = [cu - sx * ROUND, cv - sv * ROUND], R0 = wide + ROUND, on = (a: number, r: number): XY => { const q = (a * Math.PI) / 180; return [C[0] + sx * r * Math.cos(q), C[1] + sv * r * Math.sin(q)]; };
  const arc = Array.from({ length: 10 }, (_, i) => on(i * 10, R0)), U = cu + sx * (wide + du), Vv = cv + sv * (wide + dv);
  const pts: XY[] = [...arc, [C[0], Vv], [U, Vv], [U, C[1]]];
  G.area('lawn', sx * sv > 0 ? pts : pts.reverse());
  // A path that turns with the street, with benches along it.
  G.line('path', [on(7, R0), on(14, R0 + 3200), ...[24, 34, 45, 56, 66].map((a) => on(a, R0 + 5200)), on(76, R0 + 3200), on(83, R0)], { params: { width: 1800 }, finish: richFinish('pavers') as FinishLike }, true);
  const face = (a: number) => (Math.atan2(sv * Math.sin((a * Math.PI) / 180), sx * Math.cos((a * Math.PI) / 180)) * 180) / Math.PI - 90;
  for (const a of [32, 58]) { const [x, y] = on(a, R0 + 6700); G.point('bench', x, y, {}, face(a)); }
  G.point('bin', ...on(40, R0 + 6500)); G.point('lamp-garden', ...on(45, R0 + 4000));
  if (play) {
    const [x, y] = on(45, R0 + 12000), k = 4500;
    G.area('plaza', [[x - k, y - k], [x + k, y - k], [x + k, y + k], [x - k, y + k]], { finish: richFinish('rubber-safety') as FinishLike, material: 'rubber' }); G.keep([x - k, y - k, x + k, y + k]);
    G.point('play', x, y, {}, G.between(0, 360));
  }
  const kinds = ['tree-ficus', 'tree-oak', 'tree-round', 'tree-pine', 'tree-jacaranda'], dia = (): number => G.between(5000, 8000);
  for (const [a, d] of [[14, 7500], [45, 1900], [76, 7500], [26, 10500], [64, 10500], [36, 15500], [54, 15500]] as const) {
    const [x, y] = on(a + G.between(-3, 3), R0 + d);
    if (Math.abs(x - cu) < wide + du - 2500 && Math.abs(y - cv) < wide + dv - 2500) G.tree(G.pick(kinds), x, y, dia(), 1200);
  }
  // A loose grove farther away.
  const x0 = cu + sx * (wide - 2000), y0 = cv + sv * (wide - 2000), x1 = U - sx * 3000, y1 = Vv - sv * 3000;
  plant(G, kinds, [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)], Math.round((Math.abs(x1 - x0) * Math.abs(y1 - y0)) / 1.1e8), [5000, 8500], 1200);
}
