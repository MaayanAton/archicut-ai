// 6.1: what stands in parks and along streets, in the 3D view and in the final render: a pavilion of wood, fountains with
// running water, shelters, signs and bins. Each stands in its own frame (its front to -y, the ground at 0) and keeps the
// size that the plan, the sections and the tables have. Numbers in, triangles out (mm).

import { linear } from '../surface/compose';
import { alongX, arc, around, BLACK, boards, DARK, dice, type Make, STEEL, toFront, WHITE, WOOD } from './garden';
import type { Detail } from './mesh';
import { type Pieces, type V3, vary } from './pieces';

const STONE = linear('#bdb5a7'), GREEN = linear('#4c8a57'), BLUE = linear('#3f74b0'), ORANGE = linear('#d98a33'), CLEAR: V3 = [1, 1, 1], BASIN = linear('#5b6461');
const TAU = Math.PI * 2;
/** An outline of points on a circle, to the left around. */
const circle = (r: number, n: number, x = 0, y = 0): [number, number][] => Array.from({ length: n }, (_, i) => [x + r * Math.cos((i / n) * TAU), y + r * Math.sin((i / n) * TAU)]);
/** An outline with round corners. */
function soft(w: number, d: number, r: number, n: number, x = 0, y = 0): [number, number][] {
  return ([[1, -1, -1], [1, 1, 0], [-1, 1, 1], [-1, -1, 2]] as const).flatMap(([sx, sy, q]) => Array.from({ length: n + 1 }, (_, i): [number, number] => { const a = (q + i / n) * (Math.PI / 2); return [x + sx * (w / 2 - r) + r * Math.cos(a), y + sy * (d / 2 - r) + r * Math.sin(a)]; }));
}
/** Water that springs up and falls back around. */
function jet(k: Pieces, [x, y, z]: V3, h: number, n: Detail, wide = 0.16) {
  const r = Math.min(30, 9 + h * 0.008), S = 5 + n * 3, m = 5 + n * 4;
  k.lathe([x, y, z], [[r, 0], [r * 0.8, h * 0.55], [r * 1.5, h * 0.86], [r * 2, h * 0.96], [r * 0.5, h]], S, CLEAR, 'spray');
  for (let i = 0; i < m; i++) {
    const a = (i / m) * TAU + 0.3, top = h * (0.93 - 0.1 * (i % 3)), out = h * wide * (0.75 + 0.14 * (i % 3)), low = top * (i % 2 ? 0.25 : 0.05), N = 4 + n * 2;
    k.tube(Array.from({ length: N + 1 }, (_, j): V3 => { const u = j / N, q = r * 0.6 + out * u; return [x + q * Math.cos(a), y + q * Math.sin(a), z + top - (top - low) * u * u]; }), r * 0.34, 3 + n, CLEAR, 'spray', false);
  }
}
/** Water that runs over the rim of a bowl: threads from a ring of radius r at z1 down to z0. */
function over(k: Pieces, r: number, z1: number, z0: number, n: Detail, each = 130) {
  const m = Math.max(8, Math.round((TAU * r) / (each * (n ? 1 : 2)))), N = 4 + n * 2, fall = Math.sqrt(Math.max(0, z1 - z0)) * 2.6;
  for (let i = 0; i < m; i++) {
    const a = (i / m) * TAU, w = [-Math.sin(a), Math.cos(a)], half = Math.min(34, (TAU * r) / m / 3.2);
    k.cloth(Array.from({ length: N + 1 }, (_, j) => { const u = 1 - j / N, q = r + fall * u, z = z1 - (z1 - z0) * u * u, b = half * (1 - 0.45 * u); return [-1, 0, 1].map((s): V3 => [(q + (s ? 0 : 5)) * Math.cos(a) + w[0] * b * s, (q + (s ? 0 : 5)) * Math.sin(a) + w[1] * b * s, z]); }), CLEAR, 'spray');
  }
}
/** A round basin: its wall with a coping, its floor and the water in it. */
function basin(k: Pieces, r: number, ri: number, h: number, low: number, water: number, c: V3, sides: number) {
  const cap = Math.min(70, h * 0.25);
  k.lathe([0, 0, 0], [[r - 20, low], [r - 20, h - cap]], sides, c, 'stone');
  k.lathe([0, 0, 0], [[r - 20, h - cap], [r, h - cap], [r, h - 12], [r - 12, h], [ri, h], [ri - 12, h - 12], [ri - 12, h - cap], [ri + 10, h - cap], [ri + 10, water - 260]], sides, vary(c, 4), 'gravel');
  k.plate(circle(ri + 12, sides), water - 262, water - 260, BASIN, 'gravel');
  k.plate(circle(ri + 11, sides), water - 2, water, CLEAR, 'water');
}

const fountain: Make = (k, { p, c, n }) => {
  // (Its solids begin 300 under the ground.)
  const r = p('dia') / 2, h = p('h'), ri = Math.max(r - 200, r * 0.5), up = p('jet'), w = h - 100;
  k.within({ o: [0, 0, 300], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, () => {
    basin(k, r, ri, h, -300, w, c, 24 + n * 20);
    if (up <= 0) return;
    k.lathe([0, 0, w - 260], [[170, 0], [150, 240], [70, 290], [40, 330]], around(n, 8), vary(c, 2), 'gravel');
    jet(k, [0, 0, w + 60], h + up - w - 60, n, Math.min(0.2, (ri * 0.6) / Math.max(1, up)));
    // Small jets from the rim to the middle.
    const m = Math.max(6, Math.round(r / 190)), N = 5 + n * 3, high = Math.min(up * 0.45, ri * 0.5);
    for (let i = 0; i < m; i++) {
      const a = ((i + 0.5) / m) * TAU, x = Math.cos(a), y = Math.sin(a);
      k.lathe([x * (ri - 60), y * (ri - 60), w - 30], [[22, 0], [16, 50], [11, 62]], 6 + n * 2, STEEL, 'metal', 't');
      k.tube(Array.from({ length: N + 1 }, (_, j): V3 => { const u = j / N, q = ri - 60 - ri * 0.55 * u; return [x * q, y * q, w + 30 + 4 * high * u * (1 - u) - 30 * u]; }), Array.from({ length: N + 1 }, (_, j) => 7 + (j / N) * 9), 4 + n, CLEAR, 'spray', false);
    }
  });
};

/** A bowl on a foot: its middle radius, its rim and its bottom; water to the brim. */
function bowl(k: Pieces, r: number, z0: number, z1: number, foot: number, c: V3, sides: number) {
  const d = z1 - z0;
  k.lathe([0, 0, 0], [[foot, z0 - d * 0.15], [r * 0.45, z0 + d * 0.12], [r * 0.8, z0 + d * 0.42], [r * 0.96, z0 + d * 0.8], [r, z1 - 10], [r - 10, z1], [r * 0.9, z1], [r * 0.88, z1 - d * 0.2]], sides, c, 'gravel');
  k.plate(circle(r * 0.895, sides), z1 - 16, z1 - 14, CLEAR, 'water');
}
const tiers: Make = (k, { p, c, n }) => {
  const R = p('dia') / 2, H = p('h'), S = 24 + n * 18, h0 = Math.min(450, H * 0.3), ri = Math.max(R - 190, R * 0.6), w = h0 - 70, za = H * 0.62, zb = H * 0.93, ra = R * 0.45, rb = R * 0.2, f = R * 0.12;
  basin(k, R, ri, h0, 0, w, c, S);
  // The stem with its rings, the two bowls and the water that runs from one into the other.
  k.lathe([0, 0, 0], [[f * 2, w - 250], [f * 1.9, w - 60], [f * 1.4, w + 40], [f * 0.85, w + 120], [f * 0.75, (w + za) / 2], [f * 0.95, za * 0.86], [f * 1.5, za * 0.9]], around(n, 9), vary(c, 1), 'gravel');
  bowl(k, ra, za * 0.9, za + H * 0.02, f * 1.5, c, S);
  const g = R * 0.07;
  k.lathe([0, 0, 0], [[g * 1.9, za], [g * 1.2, za + H * 0.05], [g * 0.75, za + H * 0.1], [g * 0.85, zb - H * 0.06], [g * 1.4, zb - H * 0.05]], around(n, 8), vary(c, 1), 'gravel');
  bowl(k, rb, zb - H * 0.055, zb, g * 1.4, c, Math.round(S * 0.7));
  over(k, ra, za + H * 0.02, w, n); over(k, rb, zb, za + H * 0.02, n, 90);
  jet(k, [0, 0, zb - 14], H - zb + 14, n, 0.5);
};

/** A pavilion on six posts: a floor of stone, railings, and a roof of boards in rows. */
const gazebo: Make = (k, { p, c, c2, n, seed }) => {
  const R = p('dia') / 2, H = p('h'), wall = H * 0.65, r = R - 150, A = Math.PI / 3, at = (i: number, q: number, z: number): V3 => [Math.cos(i * A) * q, Math.sin(i * A) * q, z];
  k.plate(circle(R, 24 + n * 20), 0, 150, STONE, 'stone', { soft: true, bevel: 18 });
  for (let i = 0; i < 6; i++) {
    const t: [number, number] = [-Math.sin(i * A), Math.cos(i * A)], a = at(i, r, 0), b = at(i + 1, r, 0), L = Math.hypot(b[0] - a[0], b[1] - a[1]), e: V3 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L, 0], on = (s: number, z: number): V3 => [a[0] + e[0] * s, a[1] + e[1] * s, z];
    k.post([a[0], a[1], 150], t, 130, 130, wall - 150, vary(c, i * 7), 'timber');
    k.post([a[0], a[1], 150], t, 176, 176, 130, vary(c, i * 7 + 2), 'timber');
    k.bar(on(0, wall + 75), on(L, wall + 75), [0, 0, 1], 150, 110, vary(c, i + 30), 'timber');
    if (n) for (const s of [0, 1]) k.bar(on(s ? L - 50 : 50, wall - 430), on(s ? L - 420 : 420, wall + 20), [-e[1], e[0], 0], 60, 80, vary(c, i * 3 + s), 'timber');
    // Railings, and a way in at the front.
    if (i === 4) continue;
    for (const z of [270, 1080]) k.bar(on(60, z), on(L - 60, z), [-e[1], e[0], 0], z > 500 ? 95 : 60, 50, vary(c, i * 5 + z), 'timber');
    const m = Math.max(3, Math.round((L - 130) / (n ? 125 : 420)));
    for (let j = 1; j < m; j++) { const q = on(65 + ((L - 130) * j) / m, 290); k.post(q, [e[0], e[1]], 38, 38, 775, vary(c, i * 11 + j), 'timber', 'wW'); }
  }
  // The roof: rows of boards, each a little over the one below, boards on its edges and a ball on its top.
  const Ro = R + 240, z0 = wall + 150, z1 = H - 130, rows = Math.max(3, Math.round(Math.hypot(Ro, z1 - z0) / (n ? 210 : 420))), q = dice(seed + 9);
  const rim = (u: number): [number, number] => [Ro * (1 - u) + 50 * u, z0 + (z1 - z0) * (1 - (1 - u) ** 1.12)];
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < rows; j++) {
      const [ra, za] = rim(j / rows), [rb, zb] = rim((j + 1) / rows), tone = vary(c2, Math.floor(q() * 90)), A0 = at(i, ra, za + 26), B0 = at(i + 1, ra, za + 26), A1 = at(i, rb, zb + 4), B1 = at(i + 1, rb, zb + 4);
      k.quad([A0, B0, B1, A1], tone, 'timber');
      k.quad([at(i, ra, za), at(i + 1, ra, za), B0, A0], tone, 'timber');
    }
    k.bar(at(i, Ro, z0 + 36), at(i, 60, z1 + 30), [-Math.sin(i * A), Math.cos(i * A), 0], 90, 34, vary(c2, i + 50), 'timber');
    k.quad([at(i + 1, Ro, z0), at(i, Ro, z0), at(i, 50, z1 - 30), at(i + 1, 50, z1 - 30)], vary(c, i + 3), 'wood');
  }
  k.lathe([0, 0, 0], [[95, z1 - 20], [85, z1 + 30], [38, z1 + 46], [34, z1 + 60], [62, z1 + 84], [60, H - 22], [30, H - 2], [6, H]], around(n, 8), vary(c, 60), 'timber');
};

/** A shelter at a stop: a frame of steel, panes behind, a seat of boards and the timetable. */
const stop: Make = (k, { p, c, n }) => {
  const w = p('w'), d = p('d'), h = p('h'), y1 = d / 2 - 50, y0 = -d / 2 + 150, W = w - 100;
  for (const x of [-w / 2 + 50, w / 2 - 50]) {
    for (const y of [y0, y1]) { k.post([x, y, 0], [1, 0], 80, 80, h, c, 'flat'); k.post([x, y, 0], [1, 0], 170, 170, 12, c, 'flat'); }
    k.block([x - 40, y0 + 40, h - 80], [80, 0, 0], [0, y1 - y0 - 80, 0], [0, 0, 80], c, 'flat', 'vVW');
  }
  for (const y of [y0, y1]) k.block([-W / 2 + 40, y - 40, h - 80], [W - 80, 0, 0], [0, 80, 0], [0, 0, 80], c, 'flat', 'uUW');
  // The roof with a thin edge, a little lower at the back.
  k.block([-w / 2 - 100, -d / 2 - 100, h], [w + 200, 0, 0], [0, d + 150, 0], [0, 0, 62], c, 'flat');
  k.block([-w / 2 - 70, -d / 2 - 70, h + 62], [w + 140, 0, 0], [0, d + 90, 0], [0, 0, 18], vary(c, 5), 'flat', 'w');
  const m = Math.max(2, Math.round(W / 1200));
  for (let i = 0; i < m; i++) {
    const a = -W / 2 + 50 + (i * (W - 100)) / m, b = a + (W - 100) / m;
    k.block([a + 8, y1 - 8, 200], [b - a - 16, 0, 0], [0, 12, 0], [0, 0, h - 300], CLEAR, 'glass', 'uUwW');
    if (i) k.block([a - 14, y1 - 20, 180], [28, 0, 0], [0, 36, 0], [0, 0, h - 260], c, 'flat', 'wW');
  }
  for (const z of [170, h - 112]) k.block([-W / 2 + 40, y1 - 20, z], [W - 80, 0, 0], [0, 36, 0], [0, 0, 32], c, 'flat', 'uU');
  // The seat and, beside it, the timetable.
  const L = w * 0.7, ys = d / 2 - 300;
  boards(k, [-L / 2, ys - 200, 436], [L / 2, ys + 200, 470], 0, 92, 8, WOOD, 3);
  for (const x of [-L / 2 + 160, L / 2 - 160]) { k.block([x - 25, ys - 190, 400], [50, 0, 0], [0, 380, 0], [0, 0, 36], DARK, 'flat'); k.post([x, ys + 120, 0], [1, 0], 50, 50, 400, DARK, 'flat'); }
  if (n && w > 1800) {
    const x = w / 2 - 50 - 380, z = h * 0.42, y = y1 - 34;
    k.block([x - 250, y, z], [500, 0, 0], [0, 22, 0], [0, 0, 720], DARK, 'flat');
    k.quad([[x - 232, y - 1, z + 18], [x + 232, y - 1, z + 18], [x + 232, y - 1, z + 702], [x - 232, y - 1, z + 702]], WHITE, 'flat');
    k.quad([[x - 232, y - 2, z + 600], [x + 232, y - 2, z + 600], [x + 232, y - 2, z + 702], [x - 232, y - 2, z + 702]], BLUE, 'flat');
    for (let i = 0; i < 8; i++) { const q = z + 545 - i * 64; k.quad([[x - 200, y - 2, q], [x + 40 + ((i * 53) % 150), y - 2, q], [x + 40 + ((i * 53) % 150), y - 2, q + 22], [x - 200, y - 2, q + 22]], [0.22, 0.24, 0.27], 'flat'); }
  }
};

/** A hoop of steel tube to lock a bicycle to: it stands across x. */
function hoop(k: Pieces, x: number, deep: number, h: number, c: V3, n: Detail) {
  const r = Math.min(deep / 2, 190), b = deep / 2, N = 3 + n * 2;
  k.within({ o: [x, 0, 0], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] }, () => k.tube([[-b, 0, 0], ...arc(r, Math.PI, Math.PI / 2, N, 0, -b + r, h - r), ...arc(r, Math.PI / 2, 0, N, 0, b - r, h - r), [b, 0, 0]], 22, around(n, 5), c, 'flat'));
}
const bikes: Make = (k, { p, c, n }) => {
  const w = p('w'), d = p('d'), h = p('h'), m = Math.max(1, Math.round(p('n'))), y1 = d / 2 - 60, M = 6 + n * 4;
  // The roof is a shallow arch of clear sheet on ribs, held by two posts at the back.
  const z = (y: number) => h - 40 - 150 * ((y + d * 0.1) / (d * 0.6)) ** 2, prof = Array.from({ length: M + 1 }, (_, i): [number, number] => { const y = -d / 2 + (d * i) / M; return [y, z(y)]; });
  for (const x of [-w / 2 + 60, w / 2 - 60]) {
    k.post([x, y1, 0], [1, 0], 100, 100, z(y1) - 30, c, 'flat'); k.post([x, y1, 0], [1, 0], 200, 200, 14, c, 'flat');
    k.bar([x, y1 - 40, h - 900], [x, -d * 0.12, z(-d * 0.12) - 60], [1, 0, 0], 60, 60, c, 'flat');
  }
  const ribs = Math.max(2, Math.round((w - 120) / 1300) + 1);
  for (let i = 0; i < ribs; i++) { const x = -w / 2 + 60 + ((w - 120) * i) / (ribs - 1); for (let j = 0; j < M; j++) k.bar([x, prof[j][0], prof[j][1] - 34], [x, prof[j + 1][0], prof[j + 1][1] - 34], [1, 0, 0], 44, 56, c, 'flat', 'uU'); }
  for (const y of [-d / 2 + 25, y1]) k.block([-w / 2 + 20, y - 25, z(y) - 62], [w - 40, 0, 0], [0, 50, 0], [0, 0, 50], c, 'flat');
  k.within(alongX([-w / 2, 0, 0]), () => { for (const q of [0, 1]) k.cloth([0, 1].map((u) => prof.map(([y, zz]): V3 => [q ? y : -y, q ? zz : z(-y), u * w])), CLEAR, 'glass', false); });
  for (let i = 0; i < m; i++) hoop(k, m === 1 ? 0 : -w / 2 + 300 + (i * (w - 600)) / (m - 1), 700, 800, STEEL, n);
};

/** A board with a small map on two posts. */
const sign: Make = (k, { p, c, c2, n, seed }) => {
  const w = p('w'), d = p('d'), h = p('h'), t = d / 2, z0 = h - 1000, z1 = h - 100, f = -t / 2, q = dice(seed + 5), W = w - 120, x0 = -W / 2, a = z0 + 60, b = z1 - 190;
  for (const x of [-w / 2 + 40, w / 2 - 40]) { k.post([x, 0, 0], [1, 0], 60, 60, h - 20, c, 'flat'); k.lathe([x, 0, h - 20], [[36, 0], [36, 12], [20, 20]], 8 + n * 4, c, 'flat', 't'); }
  k.block([-w / 2, -t / 2, z0], [w, 0, 0], [0, t, 0], [0, 0, z1 - z0], c2, 'flat');
  const face = (x: number, z: number, u: number, v: number, col: V3, k0: number) => k.quad([[x, f - k0, z], [x + u, f - k0, z], [x + u, f - k0, z + v], [x, f - k0, z + v]], col, 'flat');
  face(x0, a, W, b - a, linear('#ece7d8'), 1.5);
  for (const [i, v] of [0.62, 0.34].entries()) face(x0 + 10, z1 - 82 - i * 52, W * v, 26, WHITE, 1.5);
  if (!n) return;
  // Lawns, a pond, ways and a dot for the place where it stands.
  for (let i = 0; i < 5; i++) { const u = W * (0.16 + q() * 0.16), v = (b - a) * (0.2 + q() * 0.14); face(x0 + 20 + (i % 3) * (W / 3) + q() * 20, a + 20 + (i > 2 ? (b - a) * 0.52 : 0) + q() * 20, Math.min(u, W / 3 - 50), v, linear(i % 2 ? '#9cc07a' : '#84ad66'), 2.5); }
  k.within(toFront([x0 + W * 0.83, f - 2.5, a + (b - a) * 0.72]), () => k.plate(circle(W * 0.1, 16), 0, 1, linear('#7fb2d6'), 'flat'));
  face(x0, a + (b - a) * 0.45, W, 20, linear('#cdbb94'), 3.5); face(x0 + W * 0.34, a, 18, b - a, linear('#cdbb94'), 3.5); face(x0 + W * 0.68, a, 14, (b - a) * 0.5, linear('#cdbb94'), 3.5);
  k.within(toFront([x0 + W * 0.35, f - 4, a + (b - a) * 0.46]), () => k.plate(circle(20, 12), 0, 2, linear('#c9372c'), 'flat'));
};

/** Bins side by side, each with a lid, a mouth and a label. */
const bins: Make = (k, { p, n }) => {
  const w = p('w') / 3, d = p('d'), h = p('h'), W = w - 44;
  [GREEN, BLUE, ORANGE].forEach((c, i) => {
    const x = (i - 1) * w, f = -d / 2 + 5, mouth = i === 1 ? 46 : 130, z = h - 265;
    k.plate(soft(W - 30, d - 34, 40, 2 + n, x), 0, 40, BLACK, 'flat'); k.plate(soft(W - 8, d - 12, 50, 2 + n * 2, x), 40, h - 120, c, 'flat', { soft: true });
    k.plate(soft(W, d, 54, 2 + n * 2, x), h - 120, h, vary(c, 2), 'flat', { soft: true, bevel: 36, under: true });
    // The mouth: a slot for paper, a round one for bottles and cans.
    if (i === 1) k.block([x - W * 0.34, f - 12, z], [W * 0.68, 0, 0], [0, 14, 0], [0, 0, mouth], BLACK, 'flat', 'V');
    else k.within(toFront([x, f - 4, z + 40]), () => { k.lathe([0, 0, 0], [[mouth * 0.74, 0], [mouth * 0.74, 12], [mouth * 0.58, 12]], 14 + n * 6, DARK, 'flat'); k.plate(circle(mouth * 0.6, 14 + n * 6), 0, 7, BLACK, 'flat'); });
    if (n) { k.quad([[x - 95, f - 9, h * 0.36], [x + 95, f - 9, h * 0.36], [x + 95, f - 9, h * 0.36 + 190], [x - 95, f - 9, h * 0.36 + 190]], WHITE, 'flat'); k.within(toFront([x, f - 10, h * 0.36 + 100]), () => k.lathe([0, 0, 0], [[62, 1], [40, 1]], 18, c, 'flat')); }
  });
};

/** A round pillar with posters around it. */
const pillar: Make = (k, { p, c, c2, n, seed }) => {
  const r = p('dia') / 2, h = p('h'), S = 20 + n * 14, q = dice(seed + 4), z0 = 330, z1 = h - 340, R = r - 40;
  k.lathe([0, 0, 0], [[r, 0], [r, 240], [r - 24, 270], [r - 24, 300], [R, 300]], S, c, 'flat');
  k.lathe([0, 0, 0], [[R, 300], [R, h - 300]], S, c2, 'flat');
  k.lathe([0, 0, 0], [[R, h - 312], [r + 40, h - 300], [r + 60, h - 285], [r + 60, h - 215], [r + 30, h - 195], [r * 0.72, h - 130], [r * 0.3, h - 70], [60, h - 46], [34, h - 30], [30, h - 12], [8, h]], S, c, 'flat');
  const m = Math.max(4, Math.round((TAU * R) / 640)), tones = ['#b5452f', '#e3b341', '#2f6c8f', '#f1ece0', '#3f7d5a', '#7a4f86', '#dd7f4a', '#23323f'];
  for (let i = 0; i < m; i++) for (let row = 0; row < 2; row++) {
    // A sheet that follows the curve: its ground, a picture and some lines of print.
    const a0 = ((i + 0.07 + q() * 0.05) / m) * TAU, wide = (0.8 + q() * 0.06) * (TAU / m), zh = (z1 - z0) / 2, lo = z0 + row * zh + 20 + q() * 30, hi = lo + zh - 70 - q() * 50, K = 4 + n * 5, ground = linear(tones[Math.floor(q() * 8)]), ink = linear(tones[Math.floor(q() * 8)]);
    const sheet = (u0: number, u1: number, v0: number, v1: number, off: number, col: V3) => { for (let j = 0; j < K; j++) { const P = (u: number, v: number): V3 => { const g = a0 + wide * (u0 + (u1 - u0) * u); return [(R + off) * Math.cos(g), (R + off) * Math.sin(g), lo + (hi - lo) * v]; }; k.quad([P(j / K, v0), P((j + 1) / K, v0), P((j + 1) / K, v1), P(j / K, v1)], col, 'flat'); } };
    sheet(0, 1, 0, 1, 7, ground);
    if (n) { sheet(0.12, 0.88, 0.42, 0.9, 11, ink); sheet(0.12, 0.72, 0.28, 0.34, 11, WHITE); sheet(0.12, 0.6, 0.18, 0.22, 11, WHITE); sheet(0.12, 0.66, 0.1, 0.14, 11, WHITE); }
  }
};

/** A floor with water that springs from it. */
const splash: Make = (k, { p, c, n }) => {
  const R = p('dia') / 2, h = p('h'), S = 32 + n * 24;
  k.plate(circle(R, S), 0, 20, c, 'gravel', { soft: true });
  for (const [r0, r1, t] of [[0.2, 0.34, 1.35], [0.62, 0.74, 0.72], [0.9, 0.98, 1.3]]) k.lathe([0, 0, 0], [[R * r1, 21], [R * r0, 21]], S, [Math.min(1, c[0] * t), Math.min(1, c[1] * t), Math.min(1, c[2] * t)], 'gravel');
  for (let i = 0; i < 7; i++) {
    const x = i ? Math.cos(i * 1.05) * R * 0.6 : 0, y = i ? Math.sin(i * 1.05) * R * 0.6 : 0;
    k.lathe([x, y, 20], [[90, 2], [70, 6]], 12 + n * 4, STEEL, 'metal', 't');
    jet(k, [x, y, 22], h * (i ? 0.8 : 1.3) - 22, n);
  }
};

export const PARK: Partial<Record<string, Make>> = {
  fountain, 'fountain-tiered': tiers, gazebo, 'bus-shelter': stop, 'bike-shelter': bikes, 'sign-info': sign, 'bin-recycle': bins, 'info-pillar': pillar, 'splash-pad': splash,
};
