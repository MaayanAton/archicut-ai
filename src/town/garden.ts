// 6.1: the furniture of gardens in the 3D view and in the final render: tables and seats of boards on steel legs, a grill, a
// fire, sails, loungers, raised beds, a shed, stones and jars. Each stands in its own frame (its front to -y, the ground at
// 0) and keeps the size that the plan, the sections and the tables have. Numbers in, triangles out (mm).

import { linear } from '../surface/compose';
import type { Detail, Stuff } from './mesh';
import { add, type Frame, mix, Pieces, turnedAt, type V3, vary } from './pieces';

/** What a piece is made from: its measures, its two colours and how fine it is drawn. */
export interface Item { p: (key: string) => number; c: V3; c2: V3; n: Detail; seed: number }
export type Make = (k: Pieces, o: Item) => void;

export const STEEL = linear('#b4b8bb'), DARK = linear('#2c2e31'), BLACK: V3 = [0.012, 0.012, 0.013], ROCK = linear('#a9a294'), ASH = linear('#3a3632'), WOOD = linear('#9c7650'), SOIL = linear('#4b3a2b'), WHITE = linear('#eceae4');
/** How many sides a round thing has. */
export const around = (n: Detail, few = 6) => few + n * (few - 1);
/** A profile over y and z that runs along x, and one over x and z that runs to the front. */
export const alongX = (o: V3): Frame => ({ o, x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] });
export const toFront = (o: V3): Frame => ({ o, x: [1, 0, 0], y: [0, 0, 1], z: [0, -1, 0] });
/** Small numbers that are always the same for the same thing. */
export function dice(seed: number) { let a = (seed * 2654435761) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Boards side by side over a rectangle: they run along x (0) or y (1). */
export function boards(k: Pieces, a: V3, b: V3, along: 0 | 1, size: number, gap: number, c: V3, seed = 0, s: Stuff = 'timber') {
  const q = along ? 0 : 1, L = b[q] - a[q], n = Math.max(1, Math.round((L + gap) / (size + gap))), step = (L + gap) / n;
  for (let i = 0; i < n; i++) {
    const o: V3 = [a[0], a[1], a[2]], w = step - gap;
    o[q] += i * step;
    k.block(o, [q ? b[0] - a[0] : w, 0, 0], [0, q ? w : b[1] - a[1], 0], [0, 0, b[2] - a[2]], vary(c, seed + i * 11), s);
  }
}
/** A flat piece with four corners (to the left around) between two heights. */
function wedge(k: Pieces, q: [number, number][], z0: number, z1: number, c: V3, s: Stuff, under = false) {
  const at = (i: number, z: number): V3 => [q[i][0], q[i][1], z];
  k.quad([at(0, z1), at(1, z1), at(2, z1), at(3, z1)], c, s);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; k.quad([at(i, z0), at(j, z0), at(j, z1), at(i, z1)], c, s); }
  if (under) k.quad([at(3, z0), at(2, z0), at(1, z0), at(0, z0)], c, s);
}
const ring = (r: number, a: number): [number, number] => [r * Math.cos(a), r * Math.sin(a)];
export const arc = (r: number, a0: number, a1: number, n: number, z: number, x = 0, y = 0): V3[] => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [x + r * Math.cos(a), y + r * Math.sin(a), z]; });

/** A legged frame of flat steel, across the depth. */
function steelFrame(k: Pieces, x: number, y0: number, y1: number, h: number, c: V3) {
  for (const y of [y0 + 15, y1 - 15]) k.post([x, y, 0], [1, 0], 60, 30, h, c, 'flat');
  k.block([x - 30, y0 + 30, 0], [60, 0, 0], [0, y1 - y0 - 60, 0], [0, 0, 26], c, 'flat', 'wvV');
  k.block([x - 30, y0 + 30, h - 30], [60, 0, 0], [0, y1 - y0 - 60, 0], [0, 0, 30], c, 'flat', 'vV');
}

const table: Make = (k, { p, c }) => {
  const w = p('w'), d = p('d'), h = p('h'), x = Math.max(w / 2 - 200, 0);
  boards(k, [-w / 2, -d / 2, h - 36], [w / 2, d / 2, h], 0, 130, 7, c, 3);
  for (const s of x > 90 ? [-1, 1] : [0]) steelFrame(k, s * x, -d * 0.37, d * 0.37, h - 36, DARK);
  if (x > 90) k.block([-x + 30, -20, h - 76], [2 * x - 60, 0, 0], [0, 40, 0], [0, 0, 40], DARK, 'flat', 'uUW');
};

const picnic: Make = (k, { p, c, n }) => {
  const w = p('w'), d = Math.max(1150, p('d')), h = p('h'), T = 375, sh = Math.min(450, h - 200), X = Math.max(150, w / 2 - 260);
  boards(k, [-w / 2, -T, h - 42], [w / 2, T, h], 0, 142, 8, c, 1);
  for (const s of [-1, 1]) boards(k, [-w / 2, s > 0 ? d / 2 - 300 : -d / 2, sh - 42], [w / 2, s > 0 ? d / 2 : -d / 2 + 300, sh], 0, 146, 8, c, s * 30 + 40);
  for (const x of [-X, X]) {
    const q = x > 0 ? -45 : 45;
    for (const s of [-1, 1]) k.bar([x, s * (d / 2 - 190), 0], [x, s * 215, h - 42], [1, 0, 0], 42, 92, vary(c, x + s * 7), 'timber');
    k.block([x + q - 21, -d / 2 + 25, sh - 132], [42, 0, 0], [0, d - 50, 0], [0, 0, 90], vary(c, x + 5), 'timber');
    k.block([x + q - 21, -T + 25, h - 128], [42, 0, 0], [0, 2 * T - 50, 0], [0, 0, 86], vary(c, x + 9), 'timber');
    // Braces from the cross-pieces to the middle of the top.
    if (n) k.bar([x + q * 1.9, 0, sh - 90], [Math.sign(x) * 170, 0, h - 50], [0, 1, 0], 88, 38, vary(c, x + 15), 'timber');
  }
};

const chair: Make = (k, { p, c, n }) => {
  const w = p('w'), d = p('d'), h = p('h'), x = w / 2 - 22, s = around(n, 5), z = Math.min(440, h * 0.6), y0 = -d / 2 + 40, y1 = d / 2 - 70;
  for (const q of [-1, 1]) {
    k.tube([[q * x, y0 - 18, 0], [q * x, y0, z - 30], [q * x, y0 + 14, z - 14], [q * x, y1, z - 14]], 11, s, c, 'flat');
    k.tube([[q * x, d / 2 - 14, 0], [q * x, y1, z - 14], [q * x, d / 2 - 58, z + 130], [q * x, d / 2 - 24, h - 6]], 11, s, c, 'flat');
    // An arm that comes down to the front leg.
    if (h > 700) k.tube([[q * x, d / 2 - 48, z + 205], [q * x, y0 + 60, z + 212], [q * x, y0 + 8, z + 195], [q * x, y0, z + 150], [q * x, y0, z - 20]], 11, s, c, 'flat');
  }
  boards(k, [-x, y0, z - 6], [x, y1 + 10, z + 8], 0, 52, 9, c, 2, 'flat');
  const m = Math.max(2, Math.round((h - z - 190) / 95));
  for (let i = 0; i < m; i++) { const t = (i + 0.5) / m, za = z + 150 + (h - z - 175) * t, y = d / 2 - 62 + 36 * t; k.bar([-x, y, za], [x, y, za], [0, 0.1, 1], Math.min(62, ((h - z - 175) / m) * 0.7), 12, c, 'flat'); }
};

/** A seat of boards that point to the middle of a round, on steel. */
function roundSeat(k: Pieces, r0: number, r1: number, a0: number, a1: number, h: number, c: V3, n: Detail, y = 0) {
  const rm = (r0 + r1) / 2, N = Math.max(6, Math.round(((a1 - a0) * rm) / (n === 2 ? 78 : n ? 104 : 210))), step = (a1 - a0) / N, gap = 8 / rm, full = a1 - a0 > 6.28, S = Math.max(8, Math.round(((a1 - a0) * rm) / 190));
  const at = ([x, q]: [number, number]): [number, number] => [x, q + y];
  for (let i = 0; i < N; i++) { const A = a0 + i * step + gap / 2, B = a0 + (i + 1) * step - gap / 2; wedge(k, [ring(r0, A), ring(r1, A), ring(r1, B), ring(r0, B)].map((q) => at(q as [number, number])) as [number, number][], h - 40, h, vary(c, i * 7 + 2), 'timber', n > 0); }
  for (const r of [r0 + 80, r1 - 80]) k.tube(arc(r, a0 + (full ? 0 : 0.03), a1 - (full ? 0 : 0.03), S, h - 58, 0, y), 17, around(n, 5), DARK, 'flat', !full);
  const legs = Math.max(2, Math.round(((a1 - a0) * rm) / 1150)) + (full ? 0 : 1);
  for (let i = 0; i < legs; i++) {
    const a = full ? (i / legs) * Math.PI * 2 : a0 + 0.1 + ((a1 - a0 - 0.2) * i) / (legs - 1), t: [number, number] = [-Math.sin(a), Math.cos(a)];
    for (const r of [r0 + 80, r1 - 80]) { const [x, q] = ring(r, a); k.post([x, q + y, 0], t, 50, 12, h - 58, DARK, 'flat'); }
    const [x0, q0] = ring(r0 + 80, a), [x1, q1] = ring(r1 - 80, a);
    k.beam([x0, q0 + y, 8], [x1, q1 + y, 8], 50, 12, DARK, 'flat', 'w'); k.beam([x0, q0 + y, h - 50], [x1, q1 + y, h - 50], 40, 14, DARK, 'flat');
  }
}
const benchCurved: Make = (k, { p, c, n }) => { const R = Math.max(p('w') / 2, 800); roundSeat(k, R - 450, R, Math.PI * 0.15, Math.PI * 0.85, p('h'), c, n, p('d') / 2 - R); };
const benchTree: Make = (k, { p, c, n }) => roundSeat(k, Math.max(120, p('dia') / 2 - 450), p('dia') / 2, 0, Math.PI * 2, p('h'), c, n);

/** A mattress or cushion with a seam around it. */
function mattress(k: Pieces, a: V3, b: V3, c: V3, n: Detail) { k.pad(a, b, c, 'cloth', { round: 0.4, side: 0.14, nu: 12 + n * 8, nv: 4 + n * 2 }); }

const lounger: Make = (k, { p, c, c2, n }) => {
  const w = p('w'), d = p('d'), h = p('h'), z = 330, hinge = d * 0.2, up = Math.max(60, h - z - 60), run = d / 2 - hinge - 30, L = Math.hypot(run, up), deg = (Math.atan2(up, run) * 180) / Math.PI;
  for (const s of [-1, 1]) {
    k.block([s > 0 ? w / 2 - 45 : -w / 2, -d / 2, z - 85], [45, 0, 0], [0, d, 0], [0, 0, 85], vary(c, s + 3), 'timber');
    for (const y of [-d / 2 + 190, d / 2 - 330]) k.post([s * (w / 2 - 68), y, 0], [1, 0], 45, 75, z - 30, vary(c, s * 5 + y), 'timber');
  }
  for (const y of [-d / 2 + 190, d / 2 - 330]) k.block([-w / 2 + 90, y - 18, z - 150], [w - 180, 0, 0], [0, 36, 0], [0, 0, 70], vary(c, y), 'timber');
  boards(k, [-w / 2 + 45, -d / 2, z - 30], [w / 2 - 45, hinge, z - 6], 0, 70, 14, c, 4);
  mattress(k, [-w / 2 + 35, -d / 2 + 15, z - 4], [w / 2 - 35, hinge + 15, z + 72], c2, n);
  k.within(turnedAt([0, hinge, z - 20], 0, deg), () => {
    boards(k, [-w / 2 + 52, 10, 0], [w / 2 - 52, L, 22], 0, 70, 14, c, 9);
    mattress(k, [-w / 2 + 35, 12, 24], [w / 2 - 35, L - 8, 98], c2, n);
    mattress(k, [-w / 2 + 90, L - 300, 84], [w / 2 - 90, L - 60, 168], mix(c2, WHITE, 0.3), n);
  });
  if (n) for (const s of [-1, 1]) k.bar([s * (w / 2 - 75), d / 2 - 40, z - 40], [s * (w / 2 - 75), hinge + run * 0.62, z - 20 + up * 0.62], [1, 0, 0], 22, 40, vary(c, s + 20), 'timber');
  // Its wheels.
  if (n) for (const s of [-1, 1]) k.within(alongX([s * (w / 2 + 2) - 14, d / 2 - 330, 85]), () => k.lathe([0, 0, 0], [[85, 0], [85, 28]], 18, DARK, 'flat', 'tb'));
};

const halfRound = (r: number, h: number, n: number): [number, number][] => Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI; return [r * Math.cos(a), h * Math.sin(a) ** 0.8]; });

const grill: Make = (k, { p, c, c2, n }) => {
  const w = p('w'), d = p('d'), h = p('h'), top = h - 40, y0 = -d / 2 + 25, y1 = d / 2 - 15, gw = Math.min(w * 0.46, 780), gx = -w / 4, nx0 = Math.max(gx + gw / 2 + 60, w * 0.06), nx1 = w / 2 - 110, niche = nx1 - nx0 > 180, S: Stuff = 'stone';
  // A body of stone with a niche for the wood.
  k.block([-w / 2 + 15, y0, 0], [(niche ? nx0 : w / 2 - 15) + w / 2 - 15, 0, 0], [0, y1 - y0, 0], [0, 0, top], c, S, 'w');
  if (niche) {
    k.block([nx1, y0, 0], [w / 2 - 15 - nx1, 0, 0], [0, y1 - y0, 0], [0, 0, top], c, S, 'w');
    k.block([nx0, y1 - 80, 0], [nx1 - nx0, 0, 0], [0, 80, 0], [0, 0, top], c, S, 'wuU'); k.block([nx0, y0, 0], [nx1 - nx0, 0, 0], [0, y1 - y0 - 80, 0], [0, 0, 70], c, S, 'wuUV'); k.block([nx0, y0, top - 110], [nx1 - nx0, 0, 0], [0, y1 - y0 - 80, 0], [0, 0, 110], c, S, 'uUV');
    const r = 46, cols = Math.floor((nx1 - nx0 - 20) / (2 * r + 4)), rows = Math.min(4, Math.floor((top - 220) / (2 * r)));
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols - (j % 2); i++) {
      const x = nx0 + 14 + r + i * (2 * r + 4) + (j % 2) * r, z = 72 + r + j * r * 1.78, q = r * (0.82 + 0.16 * (((i * 7 + j * 5) % 5) / 4)), tone = vary(linear('#6a4f38'), i * 3 + j);
      k.tube([[x, y1 - 90, z], [x, y0 + 45 + ((i * 13 + j * 29) % 30), z]], q, around(n, 5), tone, 'timber'); k.within(toFront([x, y0 + 44 + ((i * 13 + j * 29) % 30), z]), () => k.lathe([0, 0, 0], [[q * 0.9, 1]], around(n, 5) & ~1, vary(linear('#c9a478'), i + j), 'timber', 't'));
    }
  }
  k.block([-w / 2, -d / 2, top], [w, 0, 0], [0, d, 0], [0, 0, 40], linear('#8f8a80'), 'flat');
  // The grill: a panel with knobs, two doors, and a lid with a handle.
  const x0 = gx - gw / 2, yf = y0 - 12;
  k.block([x0, yf, top - 165], [gw, 0, 0], [0, 14, 0], [0, 0, 155], STEEL, 'metal', 'V');
  for (const q of [0.2, 0.5, 0.8]) k.within(toFront([x0 + gw * q, yf, top - 88]), () => k.lathe([0, 0, 0], [[30, 0], [30, 6], [22, 8], [19, 32]], 10 + n * 6, DARK, 'flat', 't'));
  for (const q of [0, 1]) { k.block([x0 + q * (gw / 2 + 3), yf, 90], [gw / 2 - 3, 0, 0], [0, 14, 0], [0, 0, top - 165 - 100], STEEL, 'metal', 'V'); k.block([x0 + gw / 2 + (q ? 26 : -42), yf - 22, top - 330], [16, 0, 0], [0, 22, 0], [0, 0, 130], STEEL, 'metal', 'V'); }
  const r = Math.min(d / 2 - 60, 290), zg = h + 24, high = 265;
  k.block([x0, -r - 15, h], [gw, 0, 0], [0, 2 * r + 30, 0], [0, 0, 24], c2, 'flat');
  k.within(alongX([x0 + 8, 0, zg]), () => k.plate(halfRound(r, high, 8 + n * 5), 0, gw - 16, STEEL, 'metal', { soft: true, under: true }));
  const hy = -r * 0.94, hz = zg + high * 0.52;
  k.tube([[x0 + 70, hy - 42, hz], [x0 + gw - 70, hy - 42, hz]], 11, around(n, 5), STEEL, 'metal');
  for (const q of [x0 + 90, x0 + gw - 90]) k.tube([[q, hy - 42, hz], [q, hy + 16, hz + 6]], 7, 6, STEEL, 'metal');
  if (n) k.within({ o: [gx, -r * 0.8, zg + high * 0.72], x: [1, 0, 0], y: [0, 0.6, 0.8], z: [0, -0.8, 0.6] }, () => { k.lathe([0, 0, -6], [[40, 0], [40, 16], [34, 18]], 20, STEEL, 'metal'); k.lathe([0, 0, 10], [[34, 0]], 20, WHITE, 'flat', 't'); });
  // A board to cut on.
  if (w > 1000) k.plate([[w * 0.16, -d * 0.3], [w * 0.16 + 380, -d * 0.3], [w * 0.16 + 380, -d * 0.3 + 250], [w * 0.16, -d * 0.3 + 250]].map(([x, y]): [number, number] => [Math.min(x, w / 2 - 30), y]), h, h + 26, vary(WOOD, 4), 'timber', { bevel: 5 });
};

/** Tongues of fire over a place. */
export function flames(k: Pieces, at: V3, r: number, h: number, n: Detail, seed: number) {
  const q = dice(seed), N = 4 + n * 2;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * 6.28 + q(), e = r * (i ? 0.35 + 0.4 * q() : 0), x = at[0] + Math.cos(a) * e, y = at[1] + Math.sin(a) * e, H = h * (i ? 0.5 + 0.35 * q() : 1), R = r * (0.17 + 0.09 * q()), b = q() * 6.28, lean = (q() - 0.5) * r * 0.4, J = 5 + n * 2;
    const tongue = (t: number, up: number, s: Stuff) => k.tube(Array.from({ length: J + 1 }, (_, j): V3 => { const u = j / J; return [x + Math.sin(b + u * 4.2) * R * 0.6 * u + lean * u * u - Math.cos(a) * e * 0.55 * u, y + Math.cos(b + u * 3.4) * R * 0.5 * u - Math.sin(a) * e * 0.55 * u, at[2] + H * up * u]; }), Array.from({ length: J + 1 }, (_, j) => Math.max(0.5, R * t * Math.sin(Math.PI * Math.min(1, j / J + 0.07) ** 0.6) ** 0.9)), 5 + n * 2, [1, 1, 1], s, false);
    tongue(1, 1, 'fire');
    if (n) tongue(0.55, 0.6, 'glow');
  }
}
/** Blocks of stone around a round, one course on the other. */
function stones(k: Pieces, r0: number, r1: number, h: number, courses: number, c: V3, seed: number) {
  const q = dice(seed), N = Math.max(8, Math.round((r1 * 6.28) / 310)), each = h / courses;
  for (let j = 0; j < courses; j++) for (let i = 0; i < N; i++) {
    const a0 = ((i + (j % 2) * 0.5) / N) * 6.2832 + 0.012, a1 = a0 + 6.2832 / N - 0.024, out = r1 - q() * 14, m = (a0 + a1) / 2;
    k.plate([ring(r0 + q() * 10, a0), ring(out, a0), ring(out * 1.012, m), ring(out, a1), ring(r0 + q() * 10, a1)], j * each, (j + 1) * each - 5, vary(c, i * 5 + j * 17 + seed), 'gravel', { bevel: 9 });
  }
}
const firePit: Make = (k, { p, c, n, seed }) => {
  const R = p('dia') / 2, h = p('h'), r = R - 180, zi = Math.min(h * 0.35, 130), q = dice(seed + 5);
  stones(k, r, R, h, h > 260 ? 2 : 1, c, seed);
  k.lathe([0, 0, 0], [[r + 4, zi], [r * 0.5, zi + 26], [1, zi + 40]], 10 + n * 6, ASH, 'gravel');
  // Logs that lean on each other, black where they burn.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.2832 + q() * 0.4, e = r * 0.66, g: V3 = [Math.cos(a) * e, Math.sin(a) * e, zi + 34], t: V3 = [-Math.cos(a + 0.5) * r * 0.08, -Math.sin(a + 0.5) * r * 0.08, zi + r * 0.62 + q() * 30], m = mix(g, t, 0.55), R1 = r * 0.075 + q() * 8;
    k.tube([g, m], [R1, R1 * 0.95], around(n, 5), linear('#5b4331'), 'timber'); k.tube([m, t], [R1 * 0.95, R1 * 0.7], around(n, 5), ASH, 'flat');
  }
  k.lathe([0, 0, zi + 30], [[r * 0.42, 0], [r * 0.3, 14], [1, 22]], 8 + n * 4, [1, 1, 1], 'fire');
  flames(k, [0, 0, zi + 40], r * 0.72, Math.max(260, r * 1.25), n, seed);
};

const sail: Make = (k, { p, c, c2, n }) => {
  const w = p('w'), d = p('d'), h = p('h'), lo = h * 0.75, N = 6 + n * 4, s = around(n, 6), pull = 0.15;
  const corner = (a: number, b: number): V3 => [(a * w) / 2, (b * d) / 2, b < 0 ? lo : h];
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const q = corner(a, b), L = Math.hypot(a, b), T: V3 = [q[0] + (a / L) * 60, q[1] + (b / L) * 60, q[2]];
    k.tube([[q[0], q[1], 0], T], 55, s, c, 'flat'); k.lathe([q[0], q[1], 0], [[115, 0], [115, 14]], s, c, 'flat', 't');
    k.tube([[T[0], T[1], T[2] - 70], [q[0] - (a / L) * 240, q[1] - (b / L) * 240, T[2] - 92]], 7, 5, STEEL, 'metal');
  }
  const W = w / 2 - 190, D = d / 2 - 190;
  const P = (u: number, v: number): V3 => { const a = 2 * u - 1, b = 2 * v - 1; return [a * (1 - pull * (1 - b * b)) * W, b * (1 - pull * (1 - a * a)) * D, lo + (h - lo) * (0.5 + (b * (1 - pull * (1 - a * a))) / 2) - 96 - 130 * (1 - a * a) * (1 - b * b)]; };
  const g = Array.from({ length: N + 1 }, (_, i) => Array.from({ length: N + 1 }, (_, j) => P(j / N, i / N)));
  k.cloth(g, c2, 'cloth');
  const hem = mix(c2, [0, 0, 0], 0.25);
  for (const e of [g[0], g[N], g.map((r) => r[0]), g.map((r) => r[N])]) k.tube(e, 9, 5, hem, 'flat', false);
};

const umbrella: Make = (k, { p, c, c2, n }) => {
  const R = p('dia') / 2, h = p('h'), N = 8, top = h - 60, low = Math.min(430, h * 0.18), J = 3 + n * 2, I = 2 + n * 2, s = around(n, 6);
  k.lathe([0, 0, 0], [[260, 0], [262, 55], [240, 70], [60, 78], [36, 90], [32, 240], [0, 240]], 12 + n * 10, c, 'flat'); k.tube([[0, 0, 60], [0, 0, h - 20]], 22, s, c, 'metal'); k.lathe([0, 0, h - 24], [[18, 0], [20, 10], [10, 24]], 10, c, 'metal', 't');
  const P = (i: number, u: number, t: number, z: number): V3 => { const a = ((i + 0.5) / N) * 6.28319, b = ((i + 1.5) / N) * 6.28319, x = Math.cos(a) * (1 - u) + Math.cos(b) * u, y = Math.sin(a) * (1 - u) + Math.sin(b) * u, dip = 4 * u * (1 - u) * t; return [x * R * t * (1 - dip * 0.05), y * R * t * (1 - dip * 0.05), z - low * t ** 1.12 - dip * 26]; };
  const cone = (t0: number, t1: number, z: number, rows: number) => { for (let i = 0; i < N; i++) k.cloth(Array.from({ length: rows + 1 }, (_, j) => Array.from({ length: I + 1 }, (_, q) => P(i, q / I, t0 + ((t1 - t0) * j) / rows, z))).reverse(), c2, 'cloth'); };
  cone(0.1, 1, top, J); cone(0.02, 0.22, top + 32, 1);
  for (let i = 0; i < N; i++) {
    const hem = Array.from({ length: I + 1 }, (_, q) => P(i, q / I, 1, top)), e = P(i, 0, 1, top), m = P(i, 0, 0.5, top);
    k.cloth([hem.map(([x, y, z], q): V3 => [x * 1.002, y * 1.002, z - 90 + 12 * Math.abs(Math.sin((q / I) * 6.28))]), hem], c2, 'cloth');
    k.tube([[0, 0, top - 14], [e[0], e[1], e[2] - 9]], 7, 5, c, 'metal', false); if (n) k.tube([[0, 0, top - low - 170], [m[0], m[1], m[2] - 12]], 6, 5, c, 'metal', false);
  }
  k.lathe([0, 0, top - low - 200], [[30, 0], [32, 60], [24, 62]], s, c, 'metal');
  if (n) { k.tube([[20, 0, h * 0.42], [62, 0, h * 0.42], [62, 0, h * 0.42 - 80]], 7, 6, DARK, 'flat'); }
};

const waterWall: Make = (k, { p, c, n }) => {
  const w = p('w'), d = p('d'), h = p('h'), yw = d / 2 - 200, H = Math.min(400, h * 0.4), t = 110, sw = w * 0.6, zs = h - 190;
  k.block([-w / 2, yw, 0], [w, 0, 0], [0, 200, 0], [0, 0, h - 45], c, 'stone', 'w'); k.block([-w / 2 - 20, yw - 20, h - 45], [w + 40, 0, 0], [0, 240, 0], [0, 0, 45], vary(c, 2), 'gravel');
  // The basin and the steel lip from which the water falls.
  const rim = (x: number, y: number, a: number, b: number) => { k.block([x, y, 0], [a, 0, 0], [0, b, 0], [0, 0, H - 40], c, 'stone', 'w'); k.block([x - 12, y - 12, H - 40], [a + 24, 0, 0], [0, b + 24, 0], [0, 0, 40], vary(c, 3), 'gravel'); };
  rim(-w / 2, -d / 2, w, t); rim(-w / 2, -d / 2 + t, t, d - 200 - t); rim(w / 2 - t, -d / 2 + t, t, d - 200 - t);
  k.quad([[-w / 2 + t, -d / 2 + t, 60], [w / 2 - t, -d / 2 + t, 60], [w / 2 - t, yw, 60], [-w / 2 + t, yw, 60]], linear('#4d5552'), 'gravel');
  k.quad([[-w / 2 + t, -d / 2 + t, H - 75], [w / 2 - t, -d / 2 + t, H - 75], [w / 2 - t, yw, H - 75], [-w / 2 + t, yw, H - 75]], [1, 1, 1], 'water');
  k.block([-sw / 2 - 15, yw - 70, zs], [sw + 30, 0, 0], [0, 72, 0], [0, 0, 40], STEEL, 'metal');
  const J = 5 + n * 3;
  k.cloth(Array.from({ length: J + 1 }, (_, i) => { const u = 1 - i / J, z = H - 78 + (zs + 14 - H + 78) * (1 - u * u); return Array.from({ length: 9 }, (_, j): V3 => [-sw / 2 + (sw * j) / 8 + (j === 0 ? 24 : j === 8 ? -24 : 0) * u, yw - 72 - 70 * u - 5 * Math.sin(j * 2.1 + u * 5), z]); }), [1, 1, 1], 'water', false);
  // Bright threads where the water runs thicker.
  const q = dice(7), m = n ? 11 : 5;
  for (let t = 0; t < m; t++) { const x = -sw / 2 + 50 + ((sw - 100) * (t + q() * 0.8)) / m, b = 7 + q() * 16; k.cloth(Array.from({ length: J + 1 }, (_, i) => { const u = 1 - i / J, z = H - 76 + (zs + 12 - H + 76) * (1 - u * u); return [-b, b].map((s): V3 => [x + s * (1 - 0.3 * u), yw - 80 - 70 * u, z]); }), [1, 1, 1], 'spray', false); }
};

/** Walls of beams around an area, earth in it. Drawn in the place of the plan: the outline to the left around, its ground and its height. */
export function raisedBed(k: Pieces, pts: [number, number][], inner: [number, number][], z: number, h: number, c: V3, s: Stuff) {
  const N = pts.length, rows = s === 'timber' ? Math.max(1, Math.round(h / 165)) : 1, each = h / rows;
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N, a = pts[i], b = pts[j], A = inner[i], B = inner[j];
    for (let r = 0; r < rows; r++) wedge(k, [a, b, B, A], z + r * each - (r ? 0 : 60), z + (r + 1) * each - (r + 1 < rows ? 5 : 0), s === 'timber' ? vary(c, i * 13 + r * 7) : c, s);
  }
  k.plate(inner, z, z + h - Math.min(60, h * 0.3), SOIL, 'gravel');
}

// ------------------------------------------------------------------ pieces that are new in 6.1

const hammock: Make = (k, { p, c, c2, n }) => {
  const w = p('w'), d = p('d'), h = p('h'), s = around(n, 6), X = w / 2 - 40, z = h - 60, I = 8 + n * 6, J = 4 + n * 2, low = Math.min(z - 330, h * 0.55), L = X - 430;
  // A bow of wood on two feet, ropes, and the cloth between them.
  const bow = Array.from({ length: 13 }, (_, i): V3 => { const t = (i / 12) * 2 - 1; return [t * X, 0, 80 + (h - 120) * Math.abs(t) ** 2.6]; });
  k.tube(bow, bow.map((_, i) => 44 - 10 * Math.abs(i / 6 - 1)), s, c, 'timber');
  for (const q of [-1, 1]) { k.bar([q * X * 0.52, -d / 2, 40], [q * X * 0.52, d / 2, 40], [0, 0, 1], 80, 80, vary(c, q + 4), 'timber'); k.bar([q * L, -d * 0.44, z - 250], [q * L, d * 0.44, z - 250], [0, 0, 1], 42, 32, vary(c, q + 8), 'timber'); }
  for (const q of [-1, 1]) for (let i = 0; i < 5; i++) { const y = (i / 4 - 0.5) * d * 0.84; k.tube([[q * (X - 30), 0, z - 20], [q * L, y, z - 240]], 4, 4, linear('#d9cdb4'), 'flat', false); }
  k.cloth(Array.from({ length: J + 1 }, (_, j) => Array.from({ length: I + 1 }, (_, i): V3 => { const t = (i / I) * 2 - 1, v = (j / J) * 2 - 1; return [t * (L - 18), v * d * 0.42 * (1 - 0.1 * (1 - t * t)), z - 236 - low * (1 - t * t) + 90 * v * v * (1 - t * t)]; })), c2, 'cloth');
  mattress(k, [-L + 60, -d * 0.24, z - 300 - low * 0.16], [-L + 340, d * 0.24, z - 190 - low * 0.16], mix(c2, WHITE, 0.45), n);
};

const swingBench: Make = (k, { p, c, c2, n }) => {
  const w = p('w'), d = p('d'), h = p('h'), X = w / 2 - 50, s = around(n, 5), sw = w - 360, sd = Math.min(620, d * 0.5), z = 440;
  for (const q of [-1, 1]) {
    for (const r of [-1, 1]) k.bar([q * X, r * (d / 2 - 50), 0], [q * X, r * 70, h - 120], [1, 0, 0], 70, 90, vary(c, q * 3 + r + 9), 'timber');
    k.block([q * X - 30, -d * 0.36, 280], [60, 0, 0], [0, d * 0.72, 0], [0, 0, 80], vary(c, q + 2), 'timber');
  }
  k.block([-w / 2, -45, h - 190], [w, 0, 0], [0, 90, 0], [0, 0, 90], vary(c, 11), 'timber');
  // A roof of cloth over it.
  const e = d * 0.46, roof = Array.from({ length: 9 }, (_, i) => { const t = (i / 8) * 2 - 1; return Array.from({ length: 2 + n * 3 + 1 }, (_, j): V3 => [-w / 2 - 20 + ((w + 40) * j) / (2 + n * 3), t * e, h - 20 - 170 * Math.abs(t) ** 1.8]); });
  k.cloth(roof, c2, 'cloth');
  for (const r of [roof[0], roof[8]]) k.cloth([r.map(([x, y, q], j): V3 => [x, y, q - 110 + 14 * Math.abs(Math.sin(j * 1.57))]), r], c2, 'cloth');
  for (const q of [-1, 1]) { k.bar([q * X, -e, h - 190], [q * X, 0, h - 40], [1, 0, 0], 40, 40, c, 'timber'); k.bar([q * X, e, h - 190], [q * X, 0, h - 40], [1, 0, 0], 40, 40, c, 'timber'); }
  // The seat on four chains.
  boards(k, [-sw / 2, -sd / 2, z - 30], [sw / 2, sd / 2, z], 0, 90, 10, c, 5);
  for (const q of [-1, 1]) {
    k.block([(q * sw) / 2 - 25, -sd / 2, z - 90], [50, 0, 0], [0, sd + 60, 0], [0, 0, 60], vary(c, q), 'timber');
    for (const [y, b] of [[-sd / 2 + 30, -14], [sd / 2 + 20, 14]]) k.tube([[(q * sw) / 2, y, z - 40], [(q * sw) / 2, b, h - 190]], 6, 5, STEEL, 'metal', false);
    k.block([(q * sw) / 2 - 30, -sd / 2 + 10, z + 210], [60, 0, 0], [0, sd - 20, 0], [0, 0, 28], vary(c, q + 6), 'timber');
  }
  k.within(turnedAt([0, sd / 2 - 10, z], 0, -14), () => boards(k, [-sw / 2 + 30, 0, 60], [sw / 2 - 30, 26, 100], 0, 30, 4, c, 2));
  for (let i = 0; i < 5; i++) k.bar([-sw / 2 + 30, sd / 2 - 4 + i * 24, z + 90 + i * 92], [sw / 2 - 30, sd / 2 - 4 + i * 24, z + 90 + i * 92], [0, 0.25, 1], 76, 24, vary(c, i * 5), 'timber');
  for (const q of [-1, 1]) mattress(k, [q > 0 ? 8 : -sw / 2 + 20, -sd / 2 + 20, z - 2], [q > 0 ? sw / 2 - 20 : -8, sd / 2 - 20, z + 86], c2, n);
  if (s) for (const q of [-1, 1]) k.within(turnedAt([q * sw * 0.25, sd / 2 + 8, z + 84], 0, -15), () => mattress(k, [-sw * 0.23, -96, 0], [sw * 0.23, 0, 330], mix(c2, WHITE, 0.25), n));
};

/** A hut of boards with a pitched roof; its door is at the back (+y), as in the plan, or at the front. */
export function hut(k: Pieces, w: number, d: number, h: number, o: { wall: number; c: V3; roof: V3; door: [number, number, number]; front: -1 | 1; open: boolean; trim: V3; n: Detail; eave: number; seed: number }) {
  const { wall, c, n, trim, door, eave } = o, T = 26, each = n === 2 ? 110 : n ? 145 : 260, rows = Math.max(2, Math.round(wall / each)), z = (i: number) => (wall * i) / rows, [dx0, dx1, dh] = door, hw = w / 2, hd = d / 2;
  for (let i = 0; i < rows; i++) {
    const a = z(i) + 2, b = z(i + 1) - 2, col = (q: number) => vary(c, i * 7 + q + o.seed);
    k.block([-hw, -hd * 1 * (o.front > 0 ? 1 : -1) - (o.front > 0 ? 0 : T), a], [w, 0, 0], [0, T, 0], [0, 0, b - a], col(1), 'timber');
    for (const s of [-1, 1]) k.block([s > 0 ? hw - T : -hw, -hd, a], [T, 0, 0], [0, d, 0], [0, 0, b - a], col(s + 3), 'timber');
    const y = o.front > 0 ? hd - T : -hd;
    if (b < dh) { k.block([-hw, y, a], [dx0 + hw, 0, 0], [0, T, 0], [0, 0, b - a], col(5), 'timber'); k.block([dx1, y, a], [hw - dx1, 0, 0], [0, T, 0], [0, 0, b - a], col(6), 'timber'); } else k.block([-hw, y, a], [w, 0, 0], [0, T, 0], [0, 0, b - a], col(7), 'timber');
  }
  // The gables, the roof of boards, and white edges.
  const rise = h - wall, yF = o.front > 0 ? hd : -hd;
  for (const s of [-1, 1]) k.within(s > 0 ? { o: [0, hd, 0], x: [-1, 0, 0], y: [0, 0, 1], z: [0, 1, 0] } : toFront([0, -hd, 0]), () => k.plate([[-hw, wall - 2], [hw, wall - 2], [0, h - 20]], -T, 0, vary(c, 31), 'timber', { under: true }));
  for (const s of [-1, 1]) {
    const L = Math.hypot(hw + eave, (rise * (hw + eave)) / hw), m = n === 2 ? 7 : n ? 5 : 2, ux = (s * (hw + eave)) / L, uz = -((rise * (hw + eave)) / hw) / L;
    for (let i = 0; i < m; i++) { const a = (L * i) / m, b = (L * (i + 1)) / m + 12, lift = 14 + (m - i) * 2; k.bar([ux * ((a + b) / 2) - uz * lift * s, -hd - eave, h + uz * ((a + b) / 2) + Math.abs(ux) * lift], [ux * ((a + b) / 2) - uz * lift * s, hd + eave, h + uz * ((a + b) / 2) + Math.abs(ux) * lift], [ux, 0, uz], b - a, 20, vary(o.roof, i * 9 + s + o.seed), 'timber'); }
    for (const y of [-hd - eave - 10, hd + eave - 14]) k.bar([0, y + 12, h + 8], [s * (hw + eave), y + 12, h - (rise * (hw + eave)) / hw + 8], [0, 0, 1], 90, 24, trim, 'flat');
    for (const y of [-1, 1]) k.block([s > 0 ? hw - 40 : -hw - 12, y > 0 ? hd - 40 : -hd - 12, 0], [52, 0, 0], [0, 52, 0], [0, 0, wall + 10], trim, 'flat', 'wW');
  }
  k.beam([0, -hd - eave, h + 42], [0, hd + eave, h + 42], 90, 30, trim, 'flat');
  const f = o.front, q = (x: number, z0: number, a: number, b: number, t = 20) => k.block([x, f > 0 ? yF - 4 : yF - t, z0], [a, 0, 0], [0, t + 4, 0], [0, 0, b], trim, 'flat');
  q(dx0 - 50, 0, 50, dh + 50); q(dx1, 0, 50, dh + 50); q(dx0 - 50, dh, dx1 - dx0 + 100, 50);
  if (!o.open) { const y = f > 0 ? yF - 22 : yF - 4; boards(k, [dx0, y, 30], [dx1, y + 26, dh], 1, 105, 5, mix(c, trim, 0.55), 60); if (n) for (const zz of [0.2, 0.8]) k.block([dx0 + 15, f > 0 ? y + 24 : y - 14, dh * zz - 40], [dx1 - dx0 - 30, 0, 0], [0, 16, 0], [0, 0, 80], trim, 'flat'); k.post([dx1 - 60, f > 0 ? y + 40 : y - 20, dh * 0.47], [1, 0], 18, 40, 90, DARK, 'flat', ''); }
  return { yF };
}
const shed: Make = (k, { p, c, c2, n, seed }) => {
  const w = p('w'), d = p('d'), h = p('h'), wall = h - Math.min(620, w * 0.26), dw = Math.min(900, w * 0.42), x = -w * 0.06;
  hut(k, w, d, h, { wall, c, roof: c2, door: [x - dw / 2 - w * 0.12, x + dw / 2 - w * 0.12, Math.min(wall - 90, 1950)], front: -1, open: false, trim: linear('#e9e6dd'), n, eave: 140, seed });
  // A window with four panes beside the door.
  const wx = w * 0.3, ww = Math.min(520, w * 0.24), z = wall * 0.52, hh = Math.min(620, wall * 0.32), y = -d / 2, T = linear('#e9e6dd');
  k.quad([[wx - ww / 2, y - 6, z], [wx + ww / 2, y - 6, z], [wx + ww / 2, y - 6, z + hh], [wx - ww / 2, y - 6, z + hh]], [0.02, 0.025, 0.03], 'gloss');
  for (const [a, b, e, f] of [[-ww / 2 - 40, -40, ww + 80, 40], [-ww / 2 - 40, hh, ww + 80, 40], [-ww / 2 - 40, 0, 40, hh], [ww / 2, 0, 40, hh], [-9, 0, 18, hh], [-ww / 2, hh / 2 - 9, ww, 18]]) k.block([wx + a, y - 24, z + b], [e, 0, 0], [0, 24, 0], [0, 0, f], T, 'flat', 'V');
};

/** A jar of clay. */
const urn: Make = (k, { p, c, n }) => {
  const R = p('dia') / 2, h = p('h'), N = 14 + n * 12;
  k.lathe([0, 0, 0], ([[0.5, 0], [0.54, 0.02], [0.7, 0.12], [0.9, 0.3], [1, 0.5], [0.97, 0.66], [0.82, 0.8], [0.62, 0.88], [0.56, 0.92], [0.6, 0.955], [0.68, 0.98], [0.69, 1], [0.58, 1], [0.5, 0.94], [0.5, 0.89]] as const).map(([r, z]) => [R * r, h * z]), N, c, 'gravel');
  k.lathe([0, 0, 0], [[R * 0.51, h * 0.895]], N & ~1, BLACK, 'flat', 't');
  for (const z of [0.33, 0.62]) k.lathe([0, 0, 0], [[R * (z < 0.5 ? 0.91 : 0.975), h * (z - 0.012)], [R * (z < 0.5 ? 0.95 : 1.005), h * z], [R * (z < 0.5 ? 0.93 : 0.97), h * (z + 0.012)]], N, vary(c, 3), 'gravel');
};

/** A natural boulder: a ball that was pushed in and out, sitting in the ground. */
const rock: Make = (k, { p, c, n, seed }) => {
  const q = dice(seed + 3), R = p('dia') / 2, h = p('h'), M = 7 + n * 5, N = 12 + n * 10, cuts = Array.from({ length: 9 }, (): [V3, number] => { const a = q() * 6.28, z = q() * 1.5 - 0.35, l = Math.hypot(1, z); return [[Math.cos(a) / l, Math.sin(a) / l, z / l], 0.72 + q() * 0.2]; });
  const wave = [q() * 6, q() * 6, q() * 6];
  const P = (i: number, j: number): V3 => {
    const f = -0.42 + (i / M) * (Math.PI / 2 + 0.42), g = (j / N) * Math.PI * 2, d: V3 = [Math.cos(f) * Math.cos(g), Math.cos(f) * Math.sin(g), Math.sin(f)];
    let r = 1;
    for (const [m, e] of cuts) { const t = d[0] * m[0] + d[1] * m[1] + d[2] * m[2]; if (t > 0.05) r = Math.min(r, e / t); }
    r *= 1 + 0.035 * Math.sin(d[0] * 7 + wave[0]) * Math.cos(d[1] * 6 + wave[1]) + 0.02 * Math.sin(d[2] * 13 + d[0] * 9 + wave[2]);
    return [d[0] * r * R, d[1] * r * R * 0.84, d[2] * r * h * 1.05];
  };
  k.cloth(Array.from({ length: M + 1 }, (_, i) => Array.from({ length: N + 1 }, (_, j) => P(i, j % N))), c, 'gravel', false);
};

/** Vegetables in rows in a box of boards. */
const vegetables: Make = (k, { p, c, n, seed }) => {
  const w = p('w'), d = p('d'), h = p('h');
  const o: [number, number][] = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], t = 45;
  raisedBed(k, o, o.map(([x, y]) => [x - Math.sign(x) * t, y - Math.sign(y) * t]), 0, h, c, 'timber');
  for (const [x, y] of o) k.post([x - Math.sign(x) * (t + 30), y - Math.sign(y) * (t + 30), 0], [1, 0], 60, 60, h + 20, vary(c, x + y), 'timber');
  // Stakes with a string for what climbs.
  const q = dice(seed), m = Math.max(2, Math.round((w - 200) / 430)), gap = (w - 280) / m, y = Math.round((d - 260) / 340) < 2 ? 0 : d / 2 - 180, at = (i: number) => (i - (m - 1) / 2) * gap;
  for (let i = 0; i < m; i++) { const x = at(i) + 40; k.tube([[x, y, h - 60], [x + (q() - 0.5) * 30, y, h + 980]], 11, 5, vary(linear('#a98a5c'), i), 'timber'); }
  if (n) for (let i = 0; i < m; i++) for (let j = 0; j < 7; j++) { const x = at(i), g = q() * 6.28, far = 50 + q() * 70, z = h + 130 + q() * 330, r = 21 + q() * 9; k.pad([x + Math.cos(g) * far - r, y + Math.sin(g) * far - r, z - r * 0.9], [x + Math.cos(g) * far + r, y + Math.sin(g) * far + r, z + r * 0.9], linear(j % 4 ? '#c8321f' : '#a9b13c'), 'gloss', { round: 0.9, side: 1, nu: 8, nv: 6 }); }
  if (n) for (const z of [420, 820]) k.tube([[-w / 2 + t + 100, y, h + z], [w / 2 - t - 100, y, h + z]], 3, 4, linear('#c9b98e'), 'flat', false);
};

/** Bulbs on a cord between posts: the posts where the line has its points. Its place is that of the plan. */
export function bulbs(k: Pieces, line: V3[], h: number, c: V3, n: Detail): V3[] {
  const out: V3[] = [], s = around(n, 5);
  line.forEach((q) => { k.tube([q, [q[0], q[1], q[2] + h]], 32, s, c, 'flat'); k.lathe([q[0], q[1], q[2]], [[85, 0], [85, 12]], 10, c, 'flat', 't'); });
  for (let i = 0; i + 1 < line.length; i++) {
    const a = add(line[i], [0, 0, h - 40]), b = add(line[i + 1], [0, 0, h - 40]), L = Math.hypot(b[0] - a[0], b[1] - a[1]), sag = Math.min(h * 0.22, L * 0.07), m = Math.max(2, Math.round(L / 480)), N = Math.max(8, m * 2), at = (t: number): V3 => add(mix(a, b, t), [0, 0, -sag * 4 * t * (1 - t)]);
    k.tube(Array.from({ length: N + 1 }, (_, j) => at(j / N)), 5, 4, BLACK, 'flat', false);
    for (let j = 0; j < m; j++) { const q = at((j + 0.5) / m); k.lathe([q[0], q[1], q[2] - 48], [[15, 0], [17, 48]], 6 + n, BLACK, 'flat', 't'); k.pad([q[0] - 30, q[1] - 30, q[2] - 122], [q[0] + 30, q[1] + 30, q[2] - 44], [1, 1, 1], 'lamp', { round: 1, side: 1, nu: 8 + n * 2, nv: 5 + n }); out.push([q[0], q[1], q[2] - 85]); }
  }
  return out;
}

/** A light in the ground: a ring of steel around a round glass. (It stands out of the ground as far as the paving is drawn above it.) */
const groundLight: Make = (k, { p, c, n }) => {
  const r = p('dia') / 2, N = around(n, 12), z = 33;
  k.lathe([0, 0, 0], [[r, 0], [r, z - 2], [r - 3, z], [r * 0.78, z], [r * 0.76, z - 5]], N, c, 'metal'); k.lathe([0, 0, 0], [[r * 0.77, z - 4]], N, [1, 1, 1], 'lamp', 't');
};

/** A small spot on a spike, that can be turned up towards a tree or a wall. */
const spikeLight: Make = (k, { p, c, n }) => {
  const h = p('h'), t = (p('tilt') * Math.PI) / 180, N = around(n, 9), dir: V3 = [0, -Math.cos(t), Math.sin(t)], on = (a: number): V3 => [0, dir[1] * a, h + dir[2] * a];
  k.lathe([0, 0, 0], [[6, 0], [9, 30], [9, Math.max(40, h - 20)]], 6 + n * 2, c, 'flat', 't');
  k.tube([on(-62), on(-50), on(70)], [34, 44, 46], N, c, 'flat'); k.tube([on(69), on(72)], 38, N, [1, 1, 1], 'lamp');
  if (n) for (const a of [-38, -24, -10]) k.tube([on(a), on(a + 6)], 49, N, c, 'flat');
};

/** One stone of a path: look 0 a cut slab, 1 a natural stone, 2 a round one. Its outline to the left around, in the frame of the stone. */
export function stoneOutline(w: number, d: number, look: number, seed: number): [number, number][] {
  const q = dice(seed + 11), a = w / 2, b = d / 2;
  if (look === 1) { const N = 11, off = q() * 6.28; return Array.from({ length: N }, (_, i) => { const t = (i / N) * 6.2832, r = 0.9 + 0.1 * Math.sin(t * 2 + off) + (q() - 0.5) * 0.13, e = 0.7; const pw = (v: number) => Math.sign(v) * Math.abs(v) ** e; return [Math.max(-a, Math.min(a, a * r * pw(Math.cos(t)))), Math.max(-b, Math.min(b, b * r * pw(Math.sin(t))))]; }); }
  if (look === 2) { const r = Math.min(a, b); return Array.from({ length: 24 }, (_, i) => ring(r, (i / 24) * 6.2832)); }
  return [[-a, -b], [a, -b], [a, b], [-a, b]];
}

export const GARDEN: Record<string, Make> = {
  table, 'picnic-set': picnic, 'chair-outdoor': chair, 'bench-curved': benchCurved, 'bench-tree': benchTree, lounger, bbq: grill, 'fire-pit': firePit, 'shade-sail': sail, umbrella, 'fountain-wall': waterWall,
  hammock, 'swing-bench': swingBench, 'garden-shed': shed, urn, rock, 'veg-bed': vegetables, 'light-ground': groundLight, 'light-spike': spikeLight,
};
