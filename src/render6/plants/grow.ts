// 6.1: plants that grow by themselves inside given sizes: a trunk, limbs that divide towards the light until they fill
// the crown, and small cards of leaves on the ends of the twigs (the pictures: leaves.ts). The crown's diameter, the
// height and the trunk are those of the project, so a plant never changes its size, only how it looks. The same seed
// always gives the same plant. Units: mm, standing on z = 0.

import { rng } from '../noise';
import { CARD, type CardName } from './cards';

export interface PlantSize { dia: number; h: number; trunkH: number; trunkD: number; paint?: Paint; /** A second colour, as light (the leaves under the flowers of lavender). */ second?: [number, number, number]; /** A colour chosen for the trunk and the branches. */ bark?: Paint }
/** 0: far or a light view, 1: the working view, 2: close by and in the final render. */
export type PlantDetail = 0 | 1 | 2;

/** Triangles with everything the two materials need (leaves and wood); colours are already divided by those of the pictures. */
export interface Part { pos: number[]; nor: number[]; uv: number[]; col: number[]; sway: number[]; idx: number[]; paint: Paint }
export interface Plant { leaves: Part; wood: Part }
/** The plant's colour, as light, and how far it goes over the natural colours of the leaves (0 = natural, 1 = this colour). */
export interface Paint { color: [number, number, number]; share: number; /** How this plant's own leaves differ from the pictures. */ leaf?: [number, number, number] }
const NATURAL: Paint = { color: [1, 1, 1], share: 0 };

type V3 = [number, number, number];
const part = (paint = NATURAL): Part => ({ pos: [], nor: [], uv: [], col: [], sway: [], idx: [], paint });
const count = (p: Part) => p.pos.length / 3;
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** A shade of the plant's colour; or a colour by itself, as light (green leaves between blossoms, wood), marked by a red below zero. */
type Tint = V3;
const own = (t: Tint): Tint => [-t[0] - 1e-4, t[1], t[2]];
const same = (t: Tint) => t;
/** Pictures without a colour of their own: they take the plant's. */
const PALE = new Set<CardName>(['petal', 'flower', 'spike', 'grass', 'solid']);
function over(t: Tint, n: CardName, p: Paint): V3 {
  const m = CARD[n].mean, k = PALE.has(n) ? 1 : p.share, f = (i: number) => (t[0] < 0 ? Math.abs(t[i]) / m[i] : t[i] * ((1 - k) * (p.leaf?.[i] ?? 1) + (k * p.color[i]) / m[i]));
  return [f(0), f(1), f(2)];
}

// ------------------------------------------------------------------ cards of leaves

/**
 * A card with its stem at `at`, growing along `up`; `face`: about where its upper side looks. nor: the direction the
 * leaves of a place turn to together (the outside of the crown), which gives a crown soft light instead of confetti.
 */
function card(p: Part, name: CardName, at: V3, up: V3, face: V3, w: number, h: number, nor: V3 | ((v: V3) => V3), tint: Tint, sway: number, fold = 0, self = 0.4) {
  const u = unit(up); let s = cross(u, face); if (len(s) < 1e-3) s = cross(u, [0.3, 0.9, 0.2]); s = unit(s);
  const n = unit(cross(s, u)), c = CARD[name], col = over(tint, name, p.paint), x0 = add(at, s, -w / 2), x1 = add(at, s, w / 2), top = (v: V3) => add(v, u, h), N = (v: V3, turn = 0) => unit(add(mix(typeof nor === 'function' ? nor(v) : nor, n, self), s, turn));
  const quad = (q: [V3, V3, V3, V3], u0: number, u1: number, turn = 0) => {
    const o = count(p);
    for (let i = 0; i < 4; i++) { p.pos.push(...q[i]); p.nor.push(...N(q[i], turn)); p.uv.push(i === 0 || i === 3 ? u0 : u1, i < 2 ? c.v0 : c.v1); p.col.push(...col); p.sway.push(sway * (i < 2 ? 0.6 : 1)); }
    p.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  if (fold > 0) {
    // Folded along the middle like an open book: it shows leaves from every side.
    const m = add(at, n, fold * w), um = (c.u0 + c.u1) / 2;
    quad([x0, m, top(m), top(x0)], c.u0, um, -0.3);
    quad([m, x1, top(x1), top(m)], um, c.u1, 0.3);
  } else quad([x0, x1, top(x1), top(x0)], c.u0, c.u1);
}

/** A long leaf that bends down under its weight (a palm frond): the card lies along it. */
function frond(p: Part, name: CardName, at: V3, dir: V3, L: number, w: number, bend: number, seg: number, tint: Tint, sway: number, vee = 0.28) {
  const c = CARD[name], side = unit(cross(dir, [0, 0, 1])), pts: V3[] = [], ups: V3[] = [];
  let d = unit(dir), at0 = at;
  for (let i = 0; i <= seg; i++) {
    const nn = unit(cross(side, d)); pts.push(at0); ups.push(nn);
    at0 = add(at0, d, L / seg); d = unit(add(d, [0, 0, -1], (bend * (0.5 + i / seg)) / seg));
  }
  const o = count(p), col = over(tint, name, p.paint), mid = (c.v0 + c.v1) / 2;
  for (let i = 0; i <= seg; i++) for (const sd of [-1, 0, 1]) {
    const t = i / seg; p.pos.push(...add(add(pts[i], side, (sd * w) / 2), ups[i], Math.abs(sd) * vee * w * 0.5)); p.nor.push(...unit(add(ups[i], side, sd * 0.35)));
    p.uv.push(c.u0 + (c.u1 - c.u0) * t, sd < 0 ? c.v0 : sd ? c.v1 : mid); p.col.push(...col); p.sway.push(sway * t * t);
  }
  for (let i = 0; i < seg; i++) for (const k of [0, 1]) { const a = o + i * 3 + k; p.idx.push(a, a + 1, a + 4, a, a + 4, a + 3); }
}

// ------------------------------------------------------------------ wood

/** Size of the picture of bark, mm. */
export const BARK_MM = 900;
/** A round branch along points with its radii; the bark keeps its real size, on a thick trunk without a seam. */
function tube(p: Part, pts: V3[], r: number[], sides: number, tint: Tint, sway: (z: number) => number, look?: (i: number, k: number) => { r: number; v: number }) {
  let ref: V3 = [1, 0, 0.2], v = 0;
  const o = count(p), c = look ? over(tint, 'solid', p.paint) : tint.map(Math.abs), girth = (r[0] * 2 * Math.PI) / BARK_MM, round = girth > 0.75 ? Math.round(girth) : girth;
  for (let i = 0; i < pts.length; i++) {
    const t = unit(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)])), b = unit(cross(t, ref)), a = cross(b, t);
    ref = a;
    if (i) v += len(sub(pts[i], pts[i - 1])) / BARK_MM;
    for (let k = 0; k <= sides; k++) {
      const g = (k / sides) * Math.PI * 2, n: V3 = [a[0] * Math.cos(g) + b[0] * Math.sin(g), a[1] * Math.cos(g) + b[1] * Math.sin(g), a[2] * Math.cos(g) + b[2] * Math.sin(g)], l = look?.(i, k), w = add(pts[i], n, r[i] * (l?.r ?? 1)), q = l?.v ?? 1;
      p.pos.push(...w); p.nor.push(...n); p.uv.push(look ? CARD.solid.u0 : (k / sides) * round, look ? CARD.solid.v0 : v); p.col.push(c[0] * q, c[1] * q, c[2] * q); p.sway.push(sway(w[2]));
    }
  }
  for (let i = 0; i + 1 < pts.length; i++) for (let k = 0; k < sides; k++) { const a = o + i * (sides + 1) + k, b = a + sides + 1; p.idx.push(a, a + 1, b + 1, a, b + 1, b); }
}

// ------------------------------------------------------------------ branches that divide towards the light

interface Grown { nodes: V3[]; parent: number[]; r: number[]; /** Ends of the twigs with the direction they grow in, and places along the thinnest ones. */ ends: { at: V3; dir: V3 }[]; twigs: { at: V3; dir: V3 }[] }

/** Space colonisation (Runions et al.): points of light pull the nearest twigs until each point is reached. */
function grow(start: V3[], light: V3[], step: number, r0: number, tip: number, pull: V3): Grown {
  const nodes = start.slice(), parent = start.map((_, i) => i - 1), dir: V3[] = start.map((q, i) => (i ? unit(sub(q, start[i - 1])) : [0, 0, 1])), kids = start.map((_, i) => (i < start.length - 1 ? 1 : 0));
  const near = light.map((q) => { let b = 0, bd = Infinity; nodes.forEach((n, i) => { const d = len(sub(q, n)); if (d < bd) { bd = d; b = i; } }); return { b, bd }; }), live = light.map(() => true), kill = step * 1.7;
  for (let it = 0; it < 90; it++) {
    const pullOf = new Map<number, V3>();
    for (let k = 0; k < light.length; k++) if (live[k]) { const { b } = near[k], d = unit(sub(light[k], nodes[b])), o = pullOf.get(b); pullOf.set(b, o ? add(o, d) : d); }
    if (!pullOf.size) break;
    const first = nodes.length;
    for (const [i, s] of pullOf) {
      if (kids[i] >= 3) continue;
      const d = unit(add(add(unit(s), dir[i], 0.45), pull, 0.12));
      nodes.push(add(nodes[i], d, step)); parent.push(i); dir.push(d); kids.push(0); kids[i]++;
    }
    if (nodes.length === first) break;
    for (let k = 0; k < light.length; k++) if (live[k]) {
      const c = near[k];
      for (let i = first; i < nodes.length; i++) { const d = len(sub(light[k], nodes[i])); if (d < c.bd) { c.bd = d; c.b = i; } }
      if (c.bd < kill) live[k] = false;
      else if (kids[c.b] >= 3) { c.bd = Infinity; for (let i = 0; i < nodes.length; i++) if (kids[i] < 3) { const d = len(sub(light[k], nodes[i])); if (d < c.bd) { c.bd = d; c.b = i; } } }
    }
    if (nodes.length > 2600) break;
  }
  // A branch is as thick as all that it carries (Leonardo's rule).
  const E = 2.25, load = nodes.map(() => 0), ends: Grown['ends'] = [], twigs: Grown['ends'] = [];
  for (let i = nodes.length - 1; i >= 0; i--) { if (kids[i] === 0) { load[i] = 1; ends.push({ at: nodes[i], dir: dir[i] }); } else if (load[i] <= 3) twigs.push({ at: nodes[i], dir: dir[i] }); if (parent[i] >= 0) load[parent[i]] += load[i]; }
  const base = load[start.length - 1] || 1, r = load.map((l) => Math.max(tip, r0 * Math.pow(l / base, 1 / E)));
  return { nodes, parent, r, ends, twigs };
}

/** The branches as smooth tubes: every chain from a fork to its thickest end is one. */
function wood(p: Part, g: Grown, from: number, sides: (r: number) => number, least: number, tint: Tint, sway: (z: number) => number) {
  const kids: number[][] = g.nodes.map(() => []);
  g.parent.forEach((q, i) => { if (q >= 0) kids[q].push(i); });
  const start: [number, number][] = [[-1, from]];
  while (start.length) {
    const [q, i0] = start.pop()!, pts: V3[] = q >= 0 ? [g.nodes[q]] : [], r: number[] = q >= 0 ? [Math.min(g.r[q], g.r[i0] * 1.15)] : [];
    for (let i = i0; i >= 0;) { pts.push(g.nodes[i]); r.push(g.r[i]); const k = kids[i].slice().sort((a, b) => g.r[b] - g.r[a]); for (const b of k.slice(1)) start.push([i, b]); i = k.length ? k[0] : -1; }
    if (pts.length > 1 && r[0] > least) tube(p, pts, r, sides(r[0]), tint, sway);
  }
}

// ------------------------------------------------------------------ kinds of plants

/** Radius of the crown (0…1) at a part of its height (0 bottom … 1 top). */
type Outline = (t: number) => number;
const ROUND: Outline = (t) => Math.sqrt(Math.max(0, 1 - (2 * t - 0.92) ** 2 / 1.17));
const WIDE: Outline = (t) => Math.min(1, 1.35 * Math.sqrt(Math.max(0, t * 1.4 + 0.08))) * Math.sqrt(Math.max(0, 1 - Math.max(0, t - 0.35) ** 2 / 0.43));
const FLAT: Outline = (t) => Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.78 + 0.2)), 0.55);

interface TreeKind {
  outline: Outline; cards: CardName[]; /** Size of a card against the crown's diameter, and its least and most size, mm. */ card: [number, number, number];
  /** How many leaves lie behind each other, and how far the light hangs outside (0 filled … 1 a shell). */
  layers: number; shell: number;
  /** How the twigs hang (−1 down … 1 up). */
  hang: number; bark: Tint; gnarl?: number; blossom?: { card: CardName; share: number };
  /** Fruit: its colour as light (unless the plant is given a second one) and radius, mm. */
  fruit?: { color: V3; r: number };
}

const TREES = {
  round: { outline: ROUND, cards: ['broad', 'round'], card: [0.135, 380, 900], layers: 4.6, shell: 0.45, hang: 0.25, bark: [0.30, 0.24, 0.18] },
  oak: { outline: WIDE, cards: ['broad'], card: [0.1, 420, 950], layers: 5, shell: 0.45, hang: 0.2, bark: [0.26, 0.21, 0.165], gnarl: 0.5 },
  ficus: { outline: WIDE, cards: ['round', 'citrus'], card: [0.09, 420, 1050], layers: 5.2, shell: 0.5, hang: 0.05, bark: [0.36, 0.33, 0.29], gnarl: 0.4 },
  olive: { outline: ROUND, cards: ['olive'], card: [0.135, 380, 800], layers: 3.6, shell: 0.4, hang: 0.3, bark: [0.30, 0.27, 0.225], gnarl: 1 },
  citrus: { outline: ROUND, cards: ['citrus'], card: [0.2, 300, 620], layers: 5, shell: 0.5, hang: 0.1, bark: [0.29, 0.25, 0.19], fruit: { color: [0.8, 0.27, 0.012], r: 42 } },
  jacaranda: { outline: WIDE, cards: ['petal'], card: [0.11, 400, 850], layers: 4.8, shell: 0.45, hang: 0.1, bark: [0.33, 0.28, 0.23], blossom: { card: 'broad', share: 0.16 } },
  pine: { outline: FLAT, cards: ['needle'], card: [0.098, 420, 820], layers: 7.5, shell: 0.2, hang: 0.55, bark: [0.33, 0.20, 0.125], gnarl: 0.3 },
} satisfies Record<string, TreeKind>;
/** Share of a card that is covered by leaves. */
const COVER: Partial<Record<CardName, number>> = { broad: 0.36, round: 0.36, olive: 0.28, citrus: 0.36, needle: 0.33, scale: 0.4, fir: 0.22, box: 0.49, petal: 0.24, flower: 0.26 };

export type PlantKind = keyof typeof TREES | 'poplar' | 'cypress' | 'conifer' | 'willow' | 'date' | 'fan' | 'shrub' | 'clipped' | 'cone' | 'hedge' | 'lavender' | 'rosemary' | 'oleander' | 'bougainvillea' | 'grass' | 'agave' | 'cactus' | 'bamboo' | 'areca' | 'snake' | 'leafy' | 'flowers';

/** Blue-grey, dry… how the cards of a kind differ from the plant's colour. */
const shade = (R: () => number, inside: number, warm = 0.12): Tint => { const v = (0.55 + 0.45 * inside) * (0.92 + 0.16 * R()), w = (R() - 0.35) * warm; return [v * (1 + w), v * (1 + w * 0.35), v * (1 - w)]; };
const GREEN: Tint = [0.115, 0.185, 0.055];

function tree(k: TreeKind, s: PlantSize, seed: number, d: PlantDetail): Plant {
  const R = rng(seed + 5), leaves = part(s.paint), bark = part(), rad = s.dia / 2, th = Math.min(s.trunkH, s.h * 0.9), H = s.h - th, size = Math.max(k.card[1], Math.min(k.card[2], s.dia * k.card[0])) * [1.55, 1.1, 0.82][d];
  // The points of light: inside the outline, more of them near its surface. The cards reach beyond them by about half their size.
  const n = [120, 360, 620][d], light: V3[] = [], er = Math.max(rad * 0.4, rad - size * 0.42), z0 = th + Math.min(H * 0.25, size * 0.3), z1 = s.h - Math.min(H * 0.3, size * 0.45);
  for (let i = 0; light.length < n && i < n * 20; i++) {
    const t = R(), a = R() * Math.PI * 2, o = k.outline(t); if (R() > o * o + 0.1) continue;
    const q = Math.pow(R(), 0.5 - 0.35 * k.shell) * o * er; light.push([Math.cos(a) * q, Math.sin(a) * q, z0 + t * (z1 - z0)]);
  }
  const lean = (k.gnarl ?? 0.15) * s.trunkD * 0.9, a0 = R() * 6.28, m = 5, step = Math.max(rad, H * 0.5) / [7, 11, 14][d], start: V3[] = [];
  for (let i = 0; i <= m; i++) { const t = i / m; start.push([Math.cos(a0 + t * 3) * lean * Math.sin(t * Math.PI) * (0.6 + R() * 0.4), Math.sin(a0 + t * 3) * lean * Math.sin(t * Math.PI) * (0.6 + R() * 0.4), t * (th + H * 0.06)]); }
  const g = grow(start, light, step, (s.trunkD / 2) * 0.8, 7, [0, 0, k.hang]), sw = swayAt(s.h);
  // The foot of the trunk is wider.
  for (let i = 0; i <= m; i++) g.r[i] = (s.trunkD / 2) * (0.8 + 0.2 * (1 - i / m) + 0.28 * Math.max(0, 1 - i * 1.6));
  wood(bark, g, 0, (r) => (r > s.trunkD * 0.3 ? [7, 8, 14][d] : r > 40 ? [4, 4, 8][d] : [3, 3, 5][d]), Math.min([30, 24, 8][d], s.trunkD * 0.3), own(k.bark), (z) => sw(z) * 0.5);
  // As many cards as it takes to cover the crown: first on the ends of the twigs, then along them.
  const c: V3 = [0, 0, th + H * 0.42], cover = COVER[k.cards[0]] ?? 0.33, whole = Math.round((k.layers * [1, 1.3, 1.25][d] * Math.PI * rad * (rad + H * 0.5) * 0.5) / (size * size * cover)), want = Math.min([260, 1250, 2900][d], whole);
  // Where there may not be that many, they are larger.
  const large = Math.min(1.45, Math.sqrt(whole / want));
  const E = g.ends.length, T = g.twigs.length, nor = (v: V3) => unit([v[0] / rad, v[1] / rad, (v[2] - c[2]) / (H * 0.55) + 0.25]);
  for (let i = 0; i < want; i++) {
    const e = i < E || !T || R() < 0.55 ? g.ends[i % E] : g.twigs[(R() * T) | 0], from: V3 = [e.at[0] / rad, e.at[1] / rad, (e.at[2] - c[2]) / (H * 0.55)], out = unit(from), inside = Math.max(0, Math.min(1, Math.min(1, len(from)) * 0.85 + out[2] * 0.18));
    const a = i * 2.39996 + R() * 1.6, w: V3 = [Math.cos(a), Math.sin(a), R() * 0.8 - 0.4], up = unit(add(add(unit(add(e.dir, out, 0.8)), w, 0.85), [0, 0, 1], k.hang * 0.9)), z = size * large * (0.78 + R() * 0.5), b = k.blossom && R() < k.blossom.share ? k.blossom.card : k.cards[(R() * k.cards.length) | 0], t = shade(R, inside);
    card(leaves, b, add(e.at, up, -z * 0.22), up, add(add(out, [0, 0, 0.7]), w, 0.5), z, z, nor, b === k.blossom?.card ? own([GREEN[0] * t[0], GREEN[1] * t[1], GREEN[2] * t[2]]) : t, sw(e.at[2]), d === 2 ? 0.16 : 0, 0.3);
  }
  // Fruit hangs in the outer leaves, more of it low down.
  if (k.fruit && d) for (let i = 0, many = Math.min(d === 2 ? 90 : 46, Math.round((rad * H) / 42000)); i < many; i++) {
    const t = 0.1 + 0.75 * R() ** 1.4, a = i * 2.39996 + R(), q = Math.max(0.2, k.outline(t)) * rad * (0.8 + 0.14 * R());
    ball(leaves, [Math.cos(a) * q, Math.sin(a) * q, th + t * H], k.fruit.r * (0.85 + 0.3 * R()), d === 2 ? 10 : 6, own((s.second ?? k.fruit.color).map((v) => v * (0.85 + 0.3 * R())) as V3), sw(th + t * H));
  }
  return { leaves, wood: bark };
}

/** A round thing of one colour; tall: so many times higher than wide. */
function ball(p: Part, at: V3, r: number, n: number, tint: Tint, sway: number, tall = 1) {
  const o = count(p), m = Math.max(3, n >> 1), c = over(tint, 'solid', p.paint);
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const b = (j / m) * Math.PI, a = (i / n) * Math.PI * 2, q: V3 = [Math.sin(b) * Math.cos(a), Math.sin(b) * Math.sin(a), -Math.cos(b)]; p.pos.push(...add(at, [q[0], q[1], q[2] * tall], r)); p.nor.push(...unit([q[0] * tall, q[1] * tall, q[2]])); p.uv.push(CARD.solid.u0, CARD.solid.v0); p.col.push(...c); p.sway.push(sway); }
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = o + j * (n + 1) + i; p.idx.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1); }
}

/** How far a point of a plant moves in the wind (mm): the higher the more. */
const swayAt = (h: number) => (z: number) => Math.min(130, h * 0.011) * Math.max(0, Math.min(1, z / h)) ** 1.6;

/** A crown whose twigs start from a straight stem: cypresses (upright sprays close to it), firs (tiers) and poplars. */
function pillar(s: PlantSize, seed: number, d: PlantDetail, habit: 'scale' | 'fir' | 'broad'): Plant {
  const R = rng(seed + 9), leaves = part(s.paint), bark = part(), rad = s.dia / 2, z0 = Math.max(Math.min(s.trunkH, s.h * 0.9), s.h * 0.02), H = s.h - z0, sw = swayAt(s.h), stem: V3[] = [], r: number[] = [], fir = habit === 'fir';
  for (let i = 0; i <= 8; i++) { const t = i / 8; stem.push([0, 0, t * s.h * 0.95]); r.push(Math.max(8, (s.trunkD / 2) * (1 - t * 0.93) * (i ? 1 : 1.25))); }
  tube(bark, stem, r, [6, 8, 12][d], own([0.27, 0.2, 0.145]), () => 0);
  const outline: Outline = fir ? (t) => Math.pow(Math.max(0, 1 - t), 0.92) * (0.94 + 0.06 * Math.sin(t * 40)) + 0.015 : habit === 'broad' ? (t) => Math.pow(Math.sin(Math.PI * Math.min(1, 0.07 + t * 0.93) ** 0.7), 0.7) : (t) => Math.pow(Math.sin(Math.PI * Math.min(1, 0.10 + t * 0.9) ** 0.62), 0.8);
  const size = fir ? Math.max(420, Math.min(1250, rad * 0.5)) : Math.max(400, Math.min(1100, rad * (habit === 'broad' ? 0.8 : 1.25))), n = Math.min(fir ? [420, 1700, 3600][d] : [360, 1300, 3000][d], Math.max(40, Math.round(((2 * Math.PI * rad * H * 0.62) / (size * size)) * (fir ? [6.5, 15, 24] : habit === 'scale' ? [4.4, 5.2, 9] : [2.6, 5.2, 9])[d])));
  // Far away the sprays of a cypress are few: a dark body inside keeps its stem and the sky behind it out of sight.
  if (habit === 'scale' && d < 2) ball(leaves, [0, 0, z0 + H * 0.45], rad * 0.66, d ? 10 : 7, own(DARK), 0, (H * 0.45) / (rad * 0.66));
  for (let i = 0; i < n; i++) {
    const t = (i + R()) / n, o = outline(t), a = i * 2.39996 + R() * 0.5, out: V3 = [Math.cos(a), Math.sin(a), 0], z = size * (0.75 + 0.45 * R()) * (fir ? 0.55 + 0.6 * o : 0.8 + 0.25 * o), q = Math.max(0, o * rad - z * (fir ? 0.72 : 0.24)) * ((fir ? 0.45 : 0.72) + (fir ? 0.55 : 0.28) * R() ** 0.5), at: V3 = [out[0] * q, out[1] * q, z0 + t * H * (fir ? 0.93 : 0.875)], k = habit === 'broad' ? 0.55 : 0.24;
    // A fir: flat boughs, boughs seen from the side, and twigs that hang down in front of them; its tip stands up.
    const how = !fir ? 0 : t > 0.94 ? 3 : i % 3, side: V3 = [-out[1] + (R() - 0.5) * 0.8, out[0] + (R() - 0.5) * 0.8, 0.3];
    const up = how === 3 ? unit([out[0] * 0.25, out[1] * 0.25, 1]) : how === 2 ? unit([out[0] * 0.5 + (R() - 0.5) * 0.7, out[1] * 0.5 + (R() - 0.5) * 0.7, -0.75]) : fir ? unit([out[0], out[1], 0.28 - 0.5 * (1 - t) + R() * 0.2]) : unit([out[0] * k + (R() - 0.5) * 0.24, out[1] * k + (R() - 0.5) * 0.24, 1]);
    card(leaves, habit, how === 2 ? add(at, out, z * 0.3) : at, up, how === 1 ? side : fir && !how ? [0, 0, 1] : out, z, z, unit(add(out, [0, 0, fir ? 0.7 : 0.25])), shade(R, 0.35 + 0.65 * Math.min(1, q / Math.max(1, o * rad - z * 0.3)), 0.08), sw(at[2]), d ? 0.14 : 0, fir ? 0.5 : 0.3);
  }
  return { leaves, wood: bark };
}

function willow(s: PlantSize, seed: number, d: PlantDetail): Plant {
  const p = tree({ ...TREES.round, outline: WIDE, cards: ['olive'], card: [0.08, 380, 700], layers: 1.2, bark: [0.3, 0.25, 0.18] }, s, seed, d), R = rng(seed + 3), rad = s.dia / 2, sw = swayAt(s.h), n = [70, 190, 380][d];
  // Long hanging twigs, like a curtain around the crown.
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996, q = rad * (0.1 + 0.9 * Math.sqrt(R())), top = s.h - (s.h - s.trunkH) * 0.62 * (q / rad) ** 2 * (0.8 + 0.4 * R()), out: V3 = [Math.cos(a), Math.sin(a), 0], w = rad * 0.4, L = Math.max(600, Math.min(top - 250, top * (0.55 + 0.35 * R())));
    card(p.leaves, 'willow', [out[0] * q, out[1] * q, top - L], [out[0] * 0.04, out[1] * 0.04, 1], out, w, L, unit(add(out, [0, 0, 0.3])), shade(R, 0.5 + 0.5 * R()), sw(s.h) * 1.2, 0.1);
  }
  return p;
}

function palm(s: PlantSize, seed: number, d: PlantDetail, fan: boolean): Plant {
  const R = rng(seed + 21), leaves = part(s.paint), bark = part(), rad = s.dia / 2, th = Math.max(300, Math.min(s.trunkH || s.h * 0.75, s.h - rad * 0.35)), sw = swayAt(s.h), lean = th * 0.035, a0 = R() * 6.28, pts: V3[] = [], r: number[] = [];
  // The trunk: rings of old leaf bases.
  const rings = Math.max(6, Math.min([10, 26, 60][d], Math.round(th / 140)));
  for (let i = 0; i <= rings * 2; i++) { const t = i / (rings * 2); pts.push([Math.cos(a0) * lean * t * t, Math.sin(a0) * lean * t * t, t * th]); r.push((s.trunkD / 2) * ((i % 2 ? 1.06 : 0.94) - 0.12 * t + 0.35 * Math.max(0, 1 - t * 9))); }
  tube(bark, pts, r, [7, 10, 16][d], own([0.31, 0.25, 0.185]), (z) => sw(z) * 0.4);
  const top = pts.at(-1)!, n = fan ? [22, 36, 50][d] : [20, 36, 48][d], L = rad * 1.16;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, el = (fan ? 1.3 : 1.35) - t * (fan ? 2.0 : 1.75), a = i * 2.39996 + R() * 0.3, dir: V3 = [Math.cos(a) * Math.cos(el), Math.sin(a) * Math.cos(el), Math.sin(el)], v = shade(R, 0.35 + 0.65 * (1 - t), 0.1);
    if (fan) { const l = rad * 0.52, q = add(add(top, [0, 0, -rad * 0.05]), dir, l * 0.9), z = rad * 0.62; card(leaves, 'fan', q, unit(add(dir, [0, 0, -0.25 - 0.5 * t])), [0, 0, 1], z * 1.25, z * 1.25, unit(add(dir, [0, 0, 0.8])), v, sw(s.h), 0.12, 0.5); } else frond(leaves, 'palm', top, dir, L * (0.86 + 0.2 * R()), rad * 0.36, 1.15 + 0.5 * R(), [3, 6, 10][d], v, sw(s.h) * 1.4);
  }
  // Dry leaves hang under the crown.
  for (let i = 0; i < [0, 5, 9][d]; i++) { const a = i * 2.4 + 1, dir: V3 = [Math.cos(a) * 0.55, Math.sin(a) * 0.55, -0.8]; if (!fan) frond(leaves, 'palm', add(top, [0, 0, -120]), dir, L * 0.5, rad * 0.2, 0.5, 4, own([0.27, 0.19, 0.09]), sw(s.h) * 0.6); }
  return { leaves, wood: bark };
}

interface Bush { cards: CardName[]; size: number; dense: number; loose: number; up: number; hull?: boolean; outline?: Outline; blossom?: { card: CardName; share: number; size: number } }
const BUSH: Record<string, Bush> = {
  shrub: { cards: ['round', 'broad'], size: 0.31, dense: 1.1, loose: 0.4, up: 0.45 },
  oleander: { cards: ['olive'], size: 0.27, dense: 1.25, loose: 0.35, up: 0.75, blossom: { card: 'flower', share: 0.24, size: 0.7 } },
  bougainvillea: { cards: ['petal'], size: 0.25, dense: 1.35, loose: 0.4, up: 0.3, blossom: { card: 'round', share: 0.26, size: 1 } },
  rosemary: { cards: ['fir', 'scale'], size: 0.36, dense: 1.7, loose: 0.3, up: 1.1 },
  clipped: { cards: ['box'], size: 0.3, dense: 1.7, loose: 0.03, up: 0, hull: true },
  cone: { cards: ['box'], size: 0.32, dense: 1.9, loose: 0.03, up: 0, hull: true, outline: (t) => Math.max(0.02, 1 - t) },
};

/** The inside of a clipped plant, where hardly any light comes (as light). */
const DARK: V3 = [0.03, 0.058, 0.016];

/** A shrub from the ground up: cards over a half ball (loose) or a clipped shape (dense, with a dark body inside). */
function bush(b: Bush, s: PlantSize, seed: number, d: PlantDetail): Plant {
  const R = rng(seed + 31), leaves = part(s.paint), bark = part(), rad = s.dia / 2, sw = swayAt(s.h), size = Math.max(110, Math.min(700, Math.min(s.dia, s.h * 1.4) * b.size)) * (d ? 1 : 1.35), area = Math.PI * rad * (rad + 2 * s.h), n = Math.min([110, 420, 1100][d], Math.max(14, Math.round((area / (size * size)) * b.dense * [1.4, 2.8, 4.6][d]))), wild = b.hull ? 0.25 : 0.7;
  if (b.hull) {
    const N = 14, M = 8, o = count(leaves), at = (i: number, j: number): V3 => { const t = j / M, a = (i / N) * 6.2832, q = rad * 0.86 * Math.max(0, b.outline ? b.outline(t) : Math.sin(Math.PI * (0.12 + 0.88 * t))); return [Math.cos(a) * q, Math.sin(a) * q, t * s.h * 0.94]; };
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) { const q = at(i, j); leaves.pos.push(...q); leaves.nor.push(...unit([q[0], q[1], rad * 0.3])); leaves.uv.push(CARD.solid.u0, CARD.solid.v0); leaves.col.push(...DARK); leaves.sway.push(0); }
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = o + j * (N + 1) + i, c = a + N + 1; leaves.idx.push(a, a + 1, c + 1, a, c + 1, c); }
  }
  for (let i = 0; i < n; i++) {
    let out: V3, at: V3;
    if (b.outline) { const t = 1 - Math.sqrt(1 - (i + 0.5) / n) * 0.98, a = i * 2.39996, q = b.outline(t) * rad; out = unit([Math.cos(a), Math.sin(a), rad / s.h]); at = [Math.cos(a) * q, Math.sin(a) * q, t * s.h * 0.97]; } else {
      const z = 1 - (1.0 * (i + 0.5)) / n * (b.hull ? 1.85 : 1), a = i * 2.39996, q = b.hull ? Math.sqrt(Math.max(0, 1 - z * z)) : Math.pow(Math.max(0, 1 - Math.abs(z) ** 2.3), 1 / 2.3) * (0.86 + 0.14 * Math.min(1, z * 4)), k = 1 - b.loose * R() ** 2; out = unit([Math.cos(a) * q / rad, Math.sin(a) * q / rad, z / (b.hull ? s.h / 2 : s.h)]);
      at = b.hull ? [Math.cos(a) * q * rad * k, Math.sin(a) * q * rad * k, s.h * (0.5 + 0.5 * z * k)] : [Math.cos(a) * q * rad * k, Math.sin(a) * q * rad * k, Math.max(0, z * s.h * k)];
    }
    const j: V3 = [R() - 0.5, R() - 0.5, R() - 0.5], bl = b.blossom && R() < b.blossom.share ? b.blossom : null, z = size * (0.8 + 0.4 * R()) * (bl ? bl.size : 1) * (b.outline ? 0.4 + 0.75 * Math.min(1, Math.hypot(at[0], at[1]) / rad) : 1), t = shade(R, b.hull ? 0.7 + 0.3 * R() : 0.35 + 0.65 * Math.min(1, at[2] / s.h + 0.25));
    const face = unit(add(out, j, wild)), side = unit(cross(face, [j[1], j[2], j[0] + 0.01])), flat = b.up === 0, up = flat ? side : unit(add(add(out, j, 0.9), [0, 0, 1], b.up)), in_ = Math.min(z * (flat ? 0.5 : 0.8), Math.min(rad, s.h) * 0.6), p0 = flat ? add(add(at, up, -z / 2), out, -z * 0.1) : add(at, up, -in_);
    const tint = b === BUSH.bougainvillea && bl ? own([GREEN[0] * t[0], GREEN[1] * t[1], GREEN[2] * t[2]]) : b === BUSH.oleander && bl ? own([0.75 * t[0], 0.22 * t[1], 0.32 * t[2]]) : t;
    card(leaves, bl ? bl.card : b.cards[(R() * b.cards.length) | 0], [p0[0], p0[1], Math.max(0, p0[2])], up, flat ? face : add(out, j, 0.8), z, z, unit(add(out, [0, 0, 0.4])), tint, sw(at[2]), !flat && d ? 0.14 : 0, b.hull ? 0.25 : 0.35);
  }
  return { leaves, wood: bark };
}

/** Colours of flowers in a mixed group, as light: pink, white, yellow, violet, red. */
const BLOOM: V3[] = [[0.72, 0.16, 0.34], [0.85, 0.83, 0.78], [0.85, 0.56, 0.05], [0.33, 0.13, 0.55], [0.62, 0.05, 0.05]];
/** An open flower: six petals around a yellow middle. */
function daisy(p: Part, at: V3, dir: V3, r: number, tint: Tint, sway: number, turn: number) {
  const s = unit(cross(dir, [0.31, 0.95, 0.1])), t = cross(dir, s), P = 6, c = over(tint, 'solid', p.paint), mid = over(own([0.7, 0.42, 0.03]), 'solid', p.paint);
  const put = (x: number, y: number, z: number, col: V3) => { p.pos.push(...add(add(add(at, s, x * r), t, y * r), dir, z * r)); p.nor.push(...unit(add(dir, [s[0] * x + t[0] * y, s[1] * x + t[1] * y, s[2] * x + t[2] * y], 0.5))); p.uv.push(CARD.solid.u0, CARD.solid.v0); p.col.push(...col); p.sway.push(sway); return count(p) - 1; };
  for (let i = 0; i < P; i++) {
    const a = turn + (i / P) * 6.2832, k = 0.5, x = Math.cos(a), y = Math.sin(a), o = put(x * 0.16, y * 0.16, 0.05, c);
    put(Math.cos(a - k) * 0.78, Math.sin(a - k) * 0.78, 0.16, c); put(x * 1.06, y * 1.06, 0.1, c); put(Math.cos(a + k) * 0.78, Math.sin(a + k) * 0.78, 0.16, c);
    p.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const o = put(0, 0, 0.26, mid);
  for (let i = 0; i < 5; i++) put(Math.cos(i * 1.2566) * 0.27, Math.sin(i * 1.2566) * 0.27, 0.12, mid);
  for (let i = 0; i < 5; i++) p.idx.push(o, o + 1 + i, o + 1 + ((i + 1) % 5));
}

/** Upright tufts: lavender, ornamental grass, flowers in a bed. */
function tuft(s: PlantSize, seed: number, d: PlantDetail, k: 'spike' | 'grass' | 'flower'): Plant {
  const R = rng(seed + 41), leaves = part(s.paint), rad = s.dia / 2, sw = swayAt(s.h * 2), n = k === 'grass' ? [8, 18, 34][d] : [10, 24, 46][d], mixed = k === 'flower' && s.paint!.share < 0.5;
  if (k !== 'grass') for (let i = 0; i < n; i++) { const a = i * 2.4, q = rad * 0.75 * Math.sqrt((i + 0.5) / n), h = s.h * (0.5 + 0.2 * R()), ln = Math.min(0.5, (rad * 0.5) / h); card(leaves, k === 'spike' ? 'grass' : 'round', [Math.cos(a) * q, Math.sin(a) * q, 0], [Math.cos(a) * ln, Math.sin(a) * ln, 1], [Math.sin(a), -Math.cos(a), 0.2], Math.min(h * 1.1, rad * 1.1), h, unit([Math.cos(a), Math.sin(a), 1]), own(s.second ?? (k === 'spike' ? [0.2, 0.235, 0.15] : [0.09, 0.16, 0.045])), sw(h), 0.1); }
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + R() * 0.4, q = rad * (k === 'grass' ? 0.25 : 0.55) * Math.sqrt((i + 0.5) / n), ln = Math.min(k === 'grass' ? 0.6 : 0.42, ((k === 'grass' ? 0.95 : 0.6) * rad) / s.h) * Math.sqrt((i + 0.5) / n), h = s.h * (0.82 + 0.22 * R()), t = shade(R, 0.6 + 0.4 * R(), 0.06);
    if (k === 'flower' && d) {
      // Each group of flowers is of one kind, a few of them together.
      const c0 = mixed ? own(BLOOM[(R() * BLOOM.length) | 0]) : t, many = d === 2 ? 5 : 4;
      for (let j = 0; j < many; j++) { const g = R() * 6.28, o = rad * 0.16 * Math.sqrt(R()), x = Math.cos(a) * q * 1.62 + Math.cos(g) * o, y = Math.sin(a) * q * 1.62 + Math.sin(g) * o, out = Math.hypot(x, y) / rad; daisy(leaves, [x, y, s.h * (0.78 + 0.22 * R() - 0.22 * out * out)], unit([x / rad * 0.8 + (R() - 0.5) * 0.7, y / rad * 0.8 + (R() - 0.5) * 0.7, 1]), Math.min(38, Math.max(14, s.h * 0.075)) * (0.8 + 0.4 * R()), (mixed ? own : same)(c0.map((v) => Math.abs(v) * (0.85 + 0.3 * R())) as V3), sw(h), R() * 6); }
      continue;
    }
    if (k === 'flower') { card(leaves, 'flower', [Math.cos(a) * q * 1.5, Math.sin(a) * q * 1.5, h * 0.8], [Math.cos(a + 1), Math.sin(a + 1), 0.25 * R()], [Math.cos(a) * 0.4, Math.sin(a) * 0.4, 1], s.h * 0.9, s.h * 0.9, [0, 0, 1], mixed ? own(BLOOM[(R() * BLOOM.length) | 0].map((c) => c * (0.9 + 0.2 * R())) as V3) : t, sw(h), 0); continue; }
    card(leaves, k, [Math.cos(a) * q, Math.sin(a) * q, 0], [Math.cos(a) * ln, Math.sin(a) * ln, 1], [Math.sin(a) + (R() - 0.5), -Math.cos(a), 0], Math.min(k === 'grass' ? h * 1.05 : h * 0.95, rad * 1.5), h, unit([Math.cos(a) * 0.8, Math.sin(a) * 0.8, 1]), t, sw(s.h) * 1.5, d ? 0.12 : 0);
  }
  return { leaves, wood: part() };
}

/** Thick leaves in a rosette. */
function agave(s: PlantSize, seed: number, d: PlantDetail): Plant {
  const R = rng(seed + 51), leaves = part(s.paint), n = [14, 26, 38][d], rad = s.dia / 2, seg = [3, 5, 8][d];
  for (let i = 0; i < n; i++) {
    const t = i / n, el = 1.45 - 1.25 * t + (R() - 0.5) * 0.12, a = i * 2.39996 + (R() - 0.5) * 0.3, L = Math.hypot(rad, s.h * 0.5) * (0.62 + 0.4 * Math.sin(Math.PI * (0.25 + t * 0.6))) * (0.94 + 0.1 * R()), w = L * 0.16, dir: V3 = [Math.cos(a) * Math.cos(el), Math.sin(a) * Math.cos(el), Math.sin(el)], side = unit(cross(dir, [0, 0, 1])), up = unit(cross(side, dir)), v = 0.82 + 0.3 * R(), o = count(leaves);
    for (let j = 0; j <= seg; j++) for (const u of [-1, 0, 1]) {
      const q = j / seg, ww = w * Math.sin(Math.PI * Math.min(1, 0.16 + q * 0.84) ** 0.75) * (q > 0.98 ? 0.02 : 1), e = v * (u ? 1.22 : 0.9) * (0.75 + 0.25 * Math.min(1, q * 3));
      leaves.pos.push(...add(add(add([0, 0, s.h * 0.05], dir, L * q), side, u * ww * 0.5), up, Math.abs(u) * ww * 0.32 - q * q * L * 0.1)); leaves.nor.push(...unit(add(up, side, -u * 0.55))); leaves.uv.push(CARD.solid.u0, CARD.solid.v0); leaves.col.push(...over([e, e, e * 0.98], 'solid', leaves.paint)); leaves.sway.push(0);
    }
    for (let j = 0; j < seg; j++) for (const k of [0, 1]) { const q = o + j * 3 + k; leaves.idx.push(q, q + 1, q + 4, q, q + 4, q + 3); }
  }
  return { leaves, wood: part() };
}

function cactus(s: PlantSize, seed: number, d: PlantDetail): Plant {
  const R = rng(seed + 61), w = part(s.paint), rib = [10, 18, 28][d], r0 = s.dia * 0.2;
  const column = (pts: V3[], r: number) => {
    const n = pts.length, rr = pts.map((_, i) => { const t = i / (n - 1); return r * (t > 0.9 ? Math.sqrt(Math.max(0.0004, 1 - ((t - 0.9) / 0.1) ** 2)) : 1); });
    // Ribs: every second line of the column lies deeper and is darker.
    tube(w, pts, rr, rib, [1, 1, 1], () => 0, (_, k) => (k % 2 ? { r: 0.88, v: 0.66 } : { r: 1, v: 1.08 }));
  };
  const up = (x: number, y: number, z0: number, z1: number, k: number): V3[] => Array.from({ length: k + 1 }, (_, i) => [x, y, z0 + ((z1 - z0) * i) / k] as V3);
  column([...up(0, 0, 0, s.h * 0.9, 6), ...[0.93, 0.955, 0.975, 0.99, 1].map((t): V3 => [0, 0, s.h * t])], r0);
  for (let i = 0; i < 2; i++) { const a = R() * 1.2 + i * Math.PI, z = s.h * (0.3 + 0.2 * R() + i * 0.08), x = Math.cos(a) * (s.dia / 2 - r0 * 0.75), y = Math.sin(a) * (s.dia / 2 - r0 * 0.75), e = Math.min(s.h * 0.92, z + s.h * 0.34); column([[Math.cos(a) * r0 * 0.6, Math.sin(a) * r0 * 0.6, z], [x * 0.8, y * 0.8, z + r0 * 0.1], [x, y, z + r0 * 0.9], ...up(x, y, z + r0 * 1.6, e, 7)], r0 * 0.72); }
  return { leaves: w, wood: part() };
}

function bamboo(s: PlantSize, seed: number, d: PlantDetail): Plant {
  const R = rng(seed + 71), leaves = part(s.paint), w = part(), n = [8, 14, 24][d], sw = swayAt(s.h * 1.5);
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996, q = (s.dia / 2) * 0.62 * Math.sqrt((i + 0.5) / n), h = s.h * (0.78 + 0.22 * R()), x = Math.cos(a) * q, y = Math.sin(a) * q, b = (s.dia / 2) * 0.3, pts: V3[] = [], r: number[] = [], k = [4, 8, 14][d], cr = Math.min(38, Math.max(14, s.dia * 0.018));
    for (let j = 0; j <= k; j++) { const t = j / k; pts.push([x + Math.cos(a) * b * t * t, y + Math.sin(a) * b * t * t, h * t]); r.push(cr * (1 - 0.6 * t) * (j % 2 ? 1.07 : 1)); }
    tube(w, pts, r, [4, 6, 8][d], own([0.33, 0.36, 0.13]), sw);
    for (let j = 0; j < [7, 15, 26][d]; j++) { const t = 0.24 + (0.76 * (j + R())) / [7, 15, 26][d], g = R() * 6.28, z = Math.max(320, s.dia * 0.34) * (0.8 + 0.4 * R()), o: V3 = [Math.cos(g), Math.sin(g), 0.25]; card(leaves, 'olive', [x + Math.cos(a) * b * t * t, y + Math.sin(a) * b * t * t, h * t], unit(add(o, [0, 0, 0.2])), [0, 0, 1], z, z, unit(add(o, [0, 0, 0.6])), shade(R, 0.5 + 0.5 * t), sw(h * t), d ? 0.14 : 0); }
  }
  return { leaves, wood: w };
}

/** A house palm: thin canes from the pot, each ending in a frond that bows outwards. */
function areca(s: PlantSize, seed: number, d: PlantDetail): Plant {
  const R = rng(seed + 101), leaves = part(s.paint), w = part(), n = [11, 20, 30][d], rad = s.dia / 2, sw = swayAt(s.h * 1.6), slim = Math.min(1, s.dia / s.h / 0.65);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.3) / n, a = i * 2.39996 + R() * 0.4, el = 1.571 - (0.13 + 0.8 * t + 0.1 * R()) * slim, out: V3 = [Math.cos(a) * Math.cos(el), Math.sin(a) * Math.cos(el), Math.sin(el)], q = rad * 0.2 * Math.sqrt(t), L = s.h * (1 - 0.46 * t) * (0.9 + 0.14 * R()), cane = L * (0.26 + 0.14 * R()), foot: V3 = [Math.cos(a) * q, Math.sin(a) * q, 0], top = add(foot, out, cane), k = [2, 3, 5][d];
    tube(w, Array.from({ length: k + 1 }, (_, j) => add(foot, out, (cane * 1.06 * j) / k)), Array.from({ length: k + 1 }, (_, j) => Math.max(2.2, s.h * 0.0048 * (1 - (0.45 * j) / k))), [3, 5, 7][d], own([0.27, 0.3, 0.085]), sw);
    frond(leaves, 'palm', top, out, L - cane, Math.min(rad * 1.15, (L - cane) * 0.62), (1.0 + 0.55 * t + 0.35 * R()) * (0.35 + 0.65 * slim), [3, 6, 10][d], shade(R, 0.6 + 0.4 * (1 - t * 0.6), 0.1), sw(s.h) * 1.3, 0.16);
  }
  return { leaves, wood: w };
}

/** A house plant of large single leaves, each on a stalk of its own that bows outwards. */
function leafy(s: PlantSize, seed: number, d: PlantDetail): Plant {
  const R = rng(seed + 121), leaves = part(s.paint), w = part(), rad = s.dia / 2, n = Math.min([14, 34, 60][d], Math.max(9, Math.round([10, 20, 28][d] * Math.max(1, s.h / s.dia)))), seg = [3, 6, 10][d], cols = d ? [-1, -0.5, 0, 0.5, 1] : [-1, 0, 1], m = cols.length, sw = swayAt(s.h * 1.6), size = Math.min(s.dia * 0.44, s.h * 0.42);
  for (let i = 0; i < n; i++) {
    // The young leaves stand in the middle, the old ones hang at the rim.
    const t = (i + 0.4) / n, a = i * 2.39996 + R() * 0.5, L = size * (0.72 + 0.35 * R()) * (0.8 + 0.3 * t), z1 = s.h * (0.98 - 0.72 * t ** 1.15) - L * 0.35 * (1 - t), q1 = Math.max(rad * 0.08, (rad - L * 0.62) * Math.sqrt(t)), o3: V3 = [Math.cos(a), Math.sin(a), 0], side: V3 = [-o3[1], o3[0], 0], foot: V3 = [o3[0] * rad * 0.06, o3[1] * rad * 0.06, 0], tip: V3 = [o3[0] * q1, o3[1] * q1, Math.max(s.h * 0.08, z1)], mid = add(mix(foot, tip, 0.55), [0, 0, s.h * 0.05]), k = [2, 4, 7][d], pts: V3[] = [];
    for (let j = 0; j <= k; j++) { const u = j / k; pts.push(mix(mix(foot, mid, u), mix(mid, tip, u), u)); }
    tube(w, pts, pts.map((_, j) => Math.max(1.4, size * 0.016 * (1.2 - (0.5 * j) / k))), [3, 5, 7][d], own([0.2, 0.27, 0.075]), sw);
    let el = 0.75 - 1.05 * t + (R() - 0.5) * 0.4, at = tip; const o = count(leaves), W = L * (0.3 + 0.05 * R()), v = shade(R, 0.55 + 0.45 * (1 - t), 0.14), droop = 0.9 + 0.7 * t + 0.4 * R(), turn = (R() - 0.5) * 0.5;
    for (let j = 0; j <= seg; j++) {
      const z = j / seg, dir = unit(add(add([0, 0, Math.sin(el)], o3, Math.cos(el)), side, turn * z)), up = unit(cross(dir, side)), half = W * Math.sin(Math.PI * Math.min(1, 0.04 + z * 0.96) ** 0.72) ** 0.85;
      for (const u of cols) {
        const e = u === 0 ? 1.5 : Math.abs(u) < 0.9 ? 0.94 : 1.04;
        leaves.pos.push(...add(add(at, side, u * half), up, Math.abs(u) * half * 0.22 + (Math.abs(u) > 0.9 ? Math.sin(z * 14 + i) * half * 0.05 : 0))); leaves.nor.push(...unit(add(up, side, -u * 0.45))); leaves.uv.push(CARD.solid.u0, CARD.solid.v0); leaves.col.push(...over([v[0] * e, v[1] * e, v[2] * e], 'solid', leaves.paint)); leaves.sway.push(sw(at[2]) * (1 + z));
      }
      at = add(at, dir, L / seg); el -= droop / seg;
    }
    for (let j = 0; j < seg; j++) for (let c = 0; c + 1 < m; c++) { const b = o + j * m + c; leaves.idx.push(b, b + 1, b + m + 1, b, b + m + 1, b + m); }
  }
  return { leaves, wood: w };
}

/** Stiff leaves like swords, banded across, with a pale edge (a snake plant). */
function swords(s: PlantSize, seed: number, d: PlantDetail): Plant {
  const R = rng(seed + 111), leaves = part(s.paint), n = [9, 15, 20][d], seg = [5, 14, 26][d], rad = s.dia / 2, cols = d ? [-1, -0.8, 0, 0.8, 1] : [-1, 0, 1], m = cols.length;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.4) / n, a = i * 2.39996 + R() * 0.7, q = rad * 0.34 * Math.sqrt(t), L = s.h * (0.99 - 0.52 * t ** 1.3 * (0.5 + 0.7 * R())), w = Math.min(rad * 0.44, s.h * 0.1) * (0.85 + 0.3 * R()), lean = 0.04 + 0.2 * t + 0.05 * R(), turn = R() * 6.28, twist = (R() - 0.5) * 1.8, wave = R() * 6.28, dir: V3 = [Math.cos(a) * Math.sin(lean), Math.sin(a) * Math.sin(lean), Math.cos(lean)], o = count(leaves), v = 0.85 + 0.3 * R();
    for (let j = 0; j <= seg; j++) {
      const z = j / seg, g = turn + twist * z, side = unit(cross([Math.sin(g), -Math.cos(g), 0], dir)), up = unit(cross(side, dir)), half = (w / 2) * (0.5 + 0.5 * Math.min(1, z * 2.6)) * Math.sqrt(Math.max(0, 1 - Math.max(0, (z - 0.45) / 0.55) ** 2.4)), at = add(add([Math.cos(a) * q, Math.sin(a) * q, 0], dir, z * L), up, Math.sin(z * 3 + wave) * L * 0.012), band = 0.72 + 0.42 * Math.max(0, Math.sin(z * L * 0.09 + wave + Math.sin(z * L * 0.023) * 2)) ** 2;
      for (const u of cols) {
        const rim = Math.abs(u) > 0.9 && d > 0, e = v * (rim ? 1 : band * (Math.abs(u) > 0.5 ? 1.05 : 0.92));
        leaves.pos.push(...add(add(at, side, u * half), up, Math.abs(u) * half * 0.34)); leaves.nor.push(...unit(add(up, side, -u * 0.5))); leaves.uv.push(CARD.solid.u0, CARD.solid.v0); leaves.col.push(...over(rim ? own([0.42 * e, 0.44 * e, 0.13 * e]) : [e, e, e], 'solid', leaves.paint)); leaves.sway.push(0);
      }
    }
    for (let j = 0; j < seg; j++) for (let k = 0; k + 1 < m; k++) { const b = o + j * m + k; leaves.idx.push(b, b + 1, b + m + 1, b, b + m + 1, b + m); }
  }
  return { leaves, wood: part() };
}

/** A straight clipped hedge along x: length, depth and height; cards of small leaves over a dark body. */
export function hedge(L: number, D: number, H: number, seed: number, d: PlantDetail, paint?: Paint): Plant {
  const R = rng(seed + 81), leaves = part(paint), size = Math.max(200, Math.min(420, Math.min(D, H) * 0.7)) * (d ? 1 : 1.4), x = L / 2 - 30, y = D / 2 - 35, z = H - 35, body: V3 = d ? DARK : [DARK[0] * 2, DARK[1] * 2, DARK[2] * 2];
  const faces: { o: V3; u: V3; v: V3; n: V3; l: number; h: number }[] = [
    { o: [-x, -y, 0], u: [1, 0, 0], v: [0, 0, 1], n: [0, -1, 0], l: 2 * x, h: z }, { o: [x, y, 0], u: [-1, 0, 0], v: [0, 0, 1], n: [0, 1, 0], l: 2 * x, h: z },
    { o: [x, -y, 0], u: [0, 1, 0], v: [0, 0, 1], n: [1, 0, 0], l: 2 * y, h: z }, { o: [-x, y, 0], u: [0, -1, 0], v: [0, 0, 1], n: [-1, 0, 0], l: 2 * y, h: z }, { o: [-x, -y, z], u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1], l: 2 * x, h: 2 * y },
  ];
  for (const f of faces) {
    const q: V3[] = [f.o, add(f.o, f.u, f.l), add(add(f.o, f.u, f.l), f.v, f.h), add(f.o, f.v, f.h)];
    const o = count(leaves);
    for (const v of q) { leaves.pos.push(...add(v, f.n, -70)); leaves.nor.push(...f.n); leaves.uv.push(CARD.solid.u0, CARD.solid.v0); leaves.col.push(...body); leaves.sway.push(0); }
    leaves.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    const n = Math.min(4000, Math.max(3, Math.round(((f.l * f.h) / (size * size)) * [3.1, 4.8, 7.5][d]))), in1 = Math.min(f.l, size) * (d ? 0.3 : 0.36), in2 = Math.min(f.h, size) * (d ? 0.27 : 0.36), wide = f.l - 2 * in1, high = f.h - in2;
    // Rows over the whole face, each card somewhere in its own cell and so far in from the edges that the leaves end there.
    // (A spread that follows a sequence of numbers shows as slanting stripes on a face that is long and low.)
    const rows = Math.max(high < size * 0.9 ? 1 : 2, Math.round(Math.sqrt((n * high) / Math.max(1, wide)))), cols = Math.max(wide < size * 0.9 ? 1 : 2, Math.round(n / rows)), place = (k: number, of: number) => Math.max(0, Math.min(1, of > 1 ? (k + (R() - 0.5) * 0.7) / (of - 1) : 0.5 + (R() - 0.5) * 0.5));
    for (let i = 0; i < rows * cols; i++) {
      const r = Math.floor(i / cols), a = place((i % cols) + (r % 2 ? 0.25 : -0.25), cols), b = place(r, rows), at = add(add(f.o, f.u, in1 + a * wide), f.v, b * high), g = R() * 6.28, j: V3 = [R() - 0.5, R() - 0.5, R() - 0.5], face = unit(add(f.n, j, 0.55)), up = unit(add([f.u[0] * Math.cos(g) + f.v[0] * Math.sin(g), f.u[1] * Math.cos(g) + f.v[1] * Math.sin(g), f.u[2] * Math.cos(g) + f.v[2] * Math.sin(g)], f.n, 0.12)), s = size * (0.8 + 0.4 * R());
      card(leaves, 'box', add(add(at, up, -s / 2), f.n, -15 + R() * 30), up, face, s, s, unit(add(f.n, [0, 0, 0.25])), shade(R, 0.72 + 0.28 * (f.n[2] > 0 ? 1 : b)), 6, 0, 0.25);
    }
  }
  return { leaves, wood: part() };
}

/** Leaves in the sun are a little yellower than the pictures; no two plants have quite the same green. */
const LEAF: Partial<Record<PlantKind, V3>> = { oak: [1.08, 0.86, 0.9], ficus: [0.95, 0.82, 0.9], pine: [1.2, 0.95, 0.95], cypress: [1.05, 0.9, 0.9], clipped: [1.05, 0.92, 0.9], cone: [1.05, 0.92, 0.9], hedge: [1.08, 0.95, 0.9], olive: [0.95, 0.9, 0.95], areca: [0.86, 1.02, 0.7] };

export function plant(kind: PlantKind, s0: PlantSize, seed: number, d: PlantDetail): Plant {
  const L = LEAF[kind] ?? [1.15, 0.92, 0.92], H = rng(seed + 91), y = 0.9 + 0.22 * H(), v = 0.92 + 0.16 * H(), s: PlantSize = { ...s0, paint: { ...(s0.paint ?? NATURAL), leaf: [L[0] * y * v, L[1] * v, L[2] * v] } };
  switch (kind) {
    case 'cypress': return pillar(s, seed, d, 'scale');
    case 'conifer': return pillar(s, seed, d, 'fir');
    case 'poplar': return pillar(s, seed, d, 'broad');
    case 'willow': return willow(s, seed, d);
    case 'date': return palm(s, seed, d, false);
    case 'fan': return palm(s, seed, d, true);
    case 'lavender': return tuft(s, seed, d, 'spike');
    case 'grass': return tuft(s, seed, d, 'grass');
    case 'flowers': return tuft(s, seed, d, 'flower');
    case 'agave': return agave(s, seed, d);
    case 'cactus': return cactus(s, seed, d);
    case 'bamboo': return bamboo(s, seed, d);
    case 'areca': return areca(s, seed, d);
    case 'snake': return swords(s, seed, d);
    case 'leafy': return leafy(s, seed, d);
    case 'hedge': return hedge(s.dia, s.trunkD || 600, s.h, seed, d, s.paint);
    default: return kind in TREES ? tree(TREES[kind as keyof typeof TREES], s, seed, d) : bush(BUSH[kind] ?? BUSH.shrub, s, seed, d);
  }
}
