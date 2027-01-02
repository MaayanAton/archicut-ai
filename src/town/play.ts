// 6.1: playgrounds and sport in the 3D view and in the final render: frames of round steel, chains, moulded slides, nets, a
// little house of boards. Same rules as garden.ts: own frame, front to -y, and the sizes of the plan.

import { linear } from '../surface/compose';
import type { Detail } from './mesh';
import { add, mix, Pieces, turnedAt, type V3, vary } from './pieces';
import { alongX, arc, around, boards, DARK, dice, hut, type Make, STEEL, toFront, WHITE } from './garden';

const ROPE = linear('#cfc4ad'), SAND = linear('#d8c49a');
/** Threads of a net over a surface. */
function net(k: Pieces, P: (u: number, v: number) => V3, nu: number, nv: number, c: V3, t = 3) {
  const N = Math.max(4, nv >> 1), M = Math.max(4, nu >> 1);
  for (let i = 0; i <= nu; i++) k.tube(Array.from({ length: N + 1 }, (_, j) => P(i / nu, j / N)), t, 3, c, 'flat', false);
  for (let j = 0; j <= nv; j++) k.tube(Array.from({ length: M + 1 }, (_, i) => P(i / M, j / nv)), t, 3, c, 'flat', false);
}

const swing: Make = (k, { p, c, c2, n }) => {
  const w = p('w'), d = p('d'), h = p('h'), X = w / 2, s = around(n, 6), z = h - 50, y = d / 2 - 200;
  k.tube([[-X - 60, 0, z], [X + 60, 0, z]], 48, s, c, 'flat');
  for (const q of [-1, 1]) {
    for (const r of [-1, 1]) { k.tube([[q * X, r * y, 0], [q * X, r * 20, z]], 36, s, c, 'flat'); k.lathe([q * X, r * y, 0], [[70, 0], [70, 10]], s, DARK, 'flat', 't'); }
    k.tube([[q * X, -y * 0.62, h * 0.36], [q * X, y * 0.62, h * 0.36]], 24, s, c, 'flat'); k.pad([q * X - 62, -62, z - 62], [q * X + 62, 62, z + 62], mix(c, DARK, 0.5), 'flat', { round: 1, side: 1, nu: 8 + n * 4, nv: 5 + n * 2 });
  }
  for (const x of [-w / 4, w / 4]) {
    for (const r of [-1, 1]) {
      k.tube([[x + r * 225, 0, z - 40], [x + r * 225, 0, 470]], n === 2 ? 5 : 6, 5, STEEL, 'metal', false); k.tube([[x + r * 225, 0, z + 54], [x + r * 225, 0, z - 62]], 16, 6, STEEL, 'metal');
      if (n === 2) for (let q = 480; q < z - 80; q += 46) k.pad([x + r * 225 - 10, -5, q], [x + r * 225 + 10, 5, q + 30], STEEL, 'metal', { round: 1, side: 1, nu: 6, nv: 4 });
    }
    // A belt of rubber that bends under who sits on it.
    const at = (i: number, e: number, t: number): V3 => { const u = (i / 8) * 2 - 1; return [x + u * 236, e * 92, 462 - 40 * (1 - u * u) + t]; };
    for (const [t, side] of [[0, 1], [-20, -1]] as const) k.cloth([0, 1].map((e) => Array.from({ length: 9 }, (_, i) => at(i, side > 0 ? e * 2 - 1 : 1 - e * 2, t))), c2, 'flat', false);
    for (const e of [-1, 1]) k.cloth([-20, 0].map((t) => Array.from({ length: 9 }, (_, i) => at(e < 0 ? i : 8 - i, e, t))), c2, 'flat', false);
  }
};

/** A moulded slide from a height down to its end. Seen along +x from its start: bottom w wide, raised edges. */
function chute(k: Pieces, L: number, z0: number, z1: number, w: number, c: V3, n: Detail) {
  const N = 8 + n * 6, hw = w / 2, side = Math.min(150, w * 0.28), line = (t: number) => { const s = Math.min(1, Math.max(0, (t - 0.06) / 0.94)); return z1 + (z0 - z1) * (1 - s) ** 1.45 * (1 + 0.45 * s); };
  const cut: [number, number][] = [[-hw, side], [-hw + 8, side * 0.45], [-hw + 34, 14], [-hw * 0.5, 0], [0, -4], [hw * 0.5, 0], [hw - 34, 14], [hw - 8, side * 0.45], [hw, side]];
  const P = (i: number, j: number, t: number): V3 => { const u = i / N; return [u * L, cut[j][0], line(u) + cut[j][1] - t]; };
  k.cloth(Array.from({ length: N + 1 }, (_, i) => cut.map((_q, j) => P(i, cut.length - 1 - j, 0))), c, 'gloss', true);
  for (const j of [0, 8]) k.tube(Array.from({ length: N + 1 }, (_, i) => P(i, j, 4)), 19, 6 + n * 2, c, 'gloss');
  // Two legs under its middle and a foot at its end.
  const u = 0.56, x = u * L, z = line(u) - 10;
  for (const s of [-1, 1]) if (z > 300) k.tube([[x, s * hw * 0.72, z], [x, s * hw * 0.95, 0]], 20, 6 + n * 2, STEEL, 'metal');
  for (const s of [-1, 1]) k.tube([[L - 120, s * hw * 0.7, z1 - 6], [L - 120, s * hw * 0.7, 0]], 18, 6 + n * 2, STEEL, 'metal');
}

const slide: Make = (k, { p, c, c2, n }) => {
  const w = p('w'), d = p('d'), h = p('h'), y0 = -d / 2, s = around(n, 5), X = w / 2 - 25, P = Math.min(800, d * 0.3);
  for (const q of [-1, 1]) {
    for (const y of [y0 + 50, y0 + P - 40]) k.tube([[q * X, y, 0], [q * X, y, h + 780]], 22, s, c, 'flat');
    for (const z of [h + 330, h + 780]) k.tube([[q * X, y0 + 50, z], [q * X, y0 + P - 40, z]], 18, s, c, 'flat');
    if (n) for (let i = 1; i < 5; i++) { const y = y0 + 50 + ((P - 90) * i) / 5; k.tube([[q * X, y, h + 330], [q * X, y, h + 780]], 9, 6, c, 'flat', false); }
    k.tube([[q * X, y0 + 50, h * 0.45], [q * X, y0 + P - 40, h * 0.06]], 14, s, c, 'flat');
  }
  const m = Math.max(2, Math.round(h / 250));
  for (let i = 1; i < m; i++) k.block([-X, y0 + 6, (h * i) / m - 15], [2 * X, 0, 0], [0, 95, 0], [0, 0, 22], mix(c, STEEL, 0.5), 'flat');
  k.block([-w / 2, y0, h - 46], [w, 0, 0], [0, P, 0], [0, 0, 46], mix(c, DARK, 0.3), 'flat');
  k.within(turnedAt([0, y0 + P - 12, 0], 2, 90), () => chute(k, d - P + 12, h, 235, w - 30, c2, n));
};

const seesaw: Make = (k, { p, c, c2, n }) => {
  const w = p('w'), d = p('d'), h = p('h'), s = around(n, 6), za = 340, zb = h + 100, mid = (za + zb) / 2, deg = (Math.atan2(zb - za, w) * 180) / Math.PI;
  for (const q of [-1, 1]) k.tube([[q * 260, 0, 0], [q * 60, 0, mid - 60]], 32, s, c2, 'flat');
  k.block([-320, -d / 2, 0], [640, 0, 0], [0, d, 0], [0, 0, 14], DARK, 'flat'); k.tube([[0, -120, mid - 60], [0, 120, mid - 60]], 30, s, STEEL, 'metal');
  k.within(turnedAt([0, 0, mid], 1, -deg), () => {
    k.tube([[-w / 2, 0, 0], [w / 2, 0, 0]], 42, s, c, 'flat');
    for (const q of [-1, 1]) {
      k.pad([q * (w / 2 - 190) - 175, -d * 0.42, 42], [q * (w / 2 - 190) + 175, d * 0.42, 86], c2, 'flat', { round: 0.5, side: 0.5, nu: 12 + n * 6, nv: 4 + n * 2 });
      const x = q * (w / 2 - 440); k.tube([[x, -d * 0.4, 330], [x, -d * 0.18, 350], [x, 0, 352], [x, d * 0.18, 350], [x, d * 0.4, 330]], 16, s, c2, 'flat'); k.tube([[x, 0, 30], [x, 0, 352]], 18, s, c, 'flat'); k.pad([q * w / 2 - 45, -60, -150], [q * w / 2 + 45, 60, -36], DARK, 'flat', { round: 0.7, side: 0.7, nu: 10, nv: 6 });
    }
  });
};

const carousel: Make = (k, { p, c, c2, n }) => {
  const R = p('dia') / 2, h = p('h'), N = 18 + n * 14, s = around(n, 5);
  k.lathe([0, 0, 0], [[R * 0.4, 60], [R * 0.9, 120], [R * 0.985, 165], [R, 190], [R, 225], [R * 0.985, 242]], N, mix(c, DARK, 0.35), 'flat'); k.lathe([0, 0, 0], [[R * 0.985, 242], [R * 0.93, 247]], N, c, 'flat');
  for (let i = 0; i < 6; i++) { const a0 = (i / 6) * 6.2832 + 0.012, a1 = a0 + 1.0472 - 0.024; k.plate([[R * 0.06 * Math.cos((a0 + a1) / 2), R * 0.06 * Math.sin((a0 + a1) / 2)], ...arc(R * 0.925, a0, a1, 4 + n * 2, 0).map((q): [number, number] => [q[0], q[1]])], 238, 247, i % 2 ? c : c2, 'flat'); }
  k.lathe([0, 0, 0], [[70, 0], [70, 246], [62, 250], [55, h - 40], [55, h + 40]], s + 4, c2, 'flat', 't'); k.tube(arc(190, 0, 6.2832, 16 + n * 8, h + 70), 15, s, STEEL, 'metal', false); for (let i = 0; i < 3; i++) { const a = i * 2.0944; k.tube([[0, 0, h + 20], [Math.cos(a) * 190, Math.sin(a) * 190, h + 70]], 11, 6, STEEL, 'metal', false); }
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.2832 + 0.52, at = (r: number, z: number): V3 => [Math.cos(a) * r, Math.sin(a) * r, z]; k.tube([at(R * 0.34, 245), at(R * 0.34, h - 130), at(R * 0.37, h - 40), at(R * 0.46, h), at(R * 0.76, h), at(R * 0.86, h - 40), at(R * 0.89, h - 130), at(R * 0.89, 245)], 17, s, c2, 'flat', false); }
};

const sandbox: Make = (k, { p, c, n, seed }) => {
  const w = p('w'), d = p('d'), h = p('h'), b = 250, t = 45, q = dice(seed), I = 10 + n * 10;
  // Walls of two beams, and a mitred seat on them.
  const ring = (z0: number, z1: number, r: number, width: number, tone: number) => {
    const o: [number, number][] = [[-w / 2 + r, -d / 2 + r], [w / 2 - r, -d / 2 + r], [w / 2 - r, d / 2 - r], [-w / 2 + r, d / 2 - r]], e = o.map(([x, y]): [number, number] => [x - Math.sign(x) * width, y - Math.sign(y) * width]);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, A = o[i], B = o[j], C = e[j], D = e[i], P = (v: [number, number], z: number): V3 => [v[0], v[1], z], cc = vary(c, tone + i * 9); k.quad([P(A, z1), P(B, z1), P(C, z1), P(D, z1)], cc, 'timber'); k.quad([P(A, z0), P(B, z0), P(B, z1), P(A, z1)], cc, 'timber'); k.quad([P(C, z0), P(D, z0), P(D, z1), P(C, z1)], cc, 'timber'); k.quad([P(D, z0), P(C, z0), P(B, z0), P(A, z0)], cc, 'timber'); }
  };
  const e = (h - t) / 2;
  ring(0, e - 4, 70, 70, 1); ring(e, h - t, 70, 70, 5); ring(h - t, h, 0, b, 11);
  const X = w / 2 - 135, Y = d / 2 - 135, hill = [0, 1, 2, 3].map(() => [(q() - 0.5) * X * 1.4, (q() - 0.5) * Y * 1.4, 260 + q() * 260, 40 + q() * 70]), top = h - 130;
  const z = (x: number, y: number) => top + hill.reduce((s, [a, o, r, m]) => s + m * Math.exp(-((x - a) ** 2 + (y - o) ** 2) / (r * r)), 0) + 6 * Math.sin(x * 0.021) * Math.cos(y * 0.024) - 22;
  k.cloth(Array.from({ length: I + 1 }, (_, i) => Array.from({ length: I + 1 }, (_, j): V3 => { const x = -X + (2 * X * j) / I, y = -Y + (2 * Y * i) / I; return [x, y, Math.min(h - t - 15, z(x, y))]; })), SAND, 'gravel', false);
  if (!n) return;
  // A bucket, a spade and a castle.
  const bx = X * 0.42, by = -Y * 0.35, bz = z(bx, by) - 6, N = around(n, 7);
  k.lathe([bx, by, bz], [[72, 0], [92, 165], [98, 168], [98, 176], [88, 176], [66, 10]], N * 2, linear('#c8392e'), 'gloss'); k.lathe([bx, by, bz], [[84, 130]], N * 2, SAND, 'gravel', 't'); k.tube(Array.from({ length: 9 }, (_, i): V3 => { const a = (i / 8) * Math.PI; return [bx + Math.cos(a) * 96, by - Math.sin(a) * 70, bz + 170 - Math.sin(a) * 60]; }), 4, 5, WHITE, 'flat', false);
  const sx = -X * 0.3, sy = -Y * 0.5, sz = z(sx, sy);
  k.tube([[sx, sy, sz + 20], [sx + 190, sy + 60, sz + 34]], 11, 6, linear('#e0b04a'), 'gloss'); k.pad([sx - 130, sy - 62, sz + 6], [sx + 10, sy + 38, sz + 26], linear('#2f6e9a'), 'gloss', { round: 0.6, side: 0.5, nu: 14, nv: 5 });
  const cx = -X * 0.15, cy = Y * 0.4, cz = z(cx, cy) - 8;
  for (const [x, y, r, H] of [[0, 0, 105, 190], [-170, -60, 70, 120], [165, -40, 70, 120], [20, 165, 70, 125]]) k.lathe([cx + x, cy + y, cz], [[r, 0], [r * 0.78, H], [r * 0.8, H + 6], [r * 0.8, H + 16]], N * 2, vary(SAND, x), 'gravel', 't');
};

const dome: Make = (k, { p, c, n }) => {
  const R = p('dia') / 2, H = p('h'), N = 10, s = around(n, 5), F = [0, 21, 42, 63], rows = F.map((f, i) => Array.from({ length: N }, (_, j): V3 => { const a = ((j + (i % 2) / 2) / N) * 6.2832, q = (f * Math.PI) / 180; return [Math.cos(a) * Math.cos(q) * (R - 25), Math.sin(a) * Math.cos(q) * (R - 25), Math.sin(q) * (H - 25)]; })), top: V3 = [0, 0, H - 25];
  const rod = (a: V3, b: V3) => k.tube([a, b], 20, s, c, 'flat', false);
  rows.forEach((r, i) => r.forEach((a, j) => {
    if (i) rod(a, r[(j + 1) % N]);
    const up = rows[i + 1];
    if (up) { rod(a, up[j]); rod(a, up[(j + (i % 2 ? 1 : N - 1)) % N]); } else if (j % 2 === 0) rod(a, top);
    if (n) k.pad([a[0] - 34, a[1] - 34, a[2] - 34], [a[0] + 34, a[1] + 34, a[2] + 34], mix(c, DARK, 0.45), 'flat', { round: 1, side: 1, nu: 8 + n * 2, nv: 5 + n });
  }));
  k.pad([-40, -40, H - 65], [40, 40, H], mix(c, DARK, 0.45), 'flat', { round: 1, side: 1, nu: 10, nv: 6 });
};

/** The outline of a little horse, over its length and its height, in parts of both. */
const HORSE: [number, number][] = [[0.06, 0.3], [0.14, 0.16], [0.3, 0.1], [0.62, 0.1], [0.76, 0.18], [0.82, 0.34], [0.8, 0.5], [0.9, 0.52], [0.985, 0.58], [1, 0.68], [0.95, 0.76], [0.86, 0.84], [0.84, 0.98], [0.78, 0.9], [0.7, 0.86], [0.63, 0.72], [0.58, 0.55], [0.46, 0.47], [0.28, 0.46], [0.16, 0.5], [0.04, 0.44], [0, 0.34], [0.03, 0.2]];
const springRider: Make = (k, { p, c, c2, n }) => {
  const w = p('w'), d = p('d'), h = p('h'), s = around(n, 5), turns = 5, m = turns * (8 + n * 6);
  k.lathe([0, 0, 0], [[160, 0], [160, 14]], 16 + n * 8, DARK, 'flat', 't'); k.tube(Array.from({ length: m + 1 }, (_, i): V3 => { const a = (i / m) * turns * 6.2832, r = 78 - 8 * Math.abs(i / m - 0.5); return [Math.cos(a) * r, Math.sin(a) * r, 22 + (360 * i) / m]; }), 15, s, DARK, 'flat');
  k.block([-w * 0.24, -d * 0.2, 382], [w * 0.48, 0, 0], [0, d * 0.4, 0], [0, 0, 20], DARK, 'flat');
  for (const q of [-1, 1]) k.within(toFront([-w / 2, q * d * 0.27 + 10, 400]), () => k.plate(HORSE.map(([x, z]): [number, number] => [x * w, z * (h - 400)]), 0, 20, q > 0 ? c2 : c2, 'gloss', { under: true }));
  k.pad([-w * 0.27, -d * 0.24, 622], [w * 0.08, d * 0.24, 652], c, 'gloss', { round: 0.5, side: 0.5, nu: 12 + n * 6, nv: 5 });
  k.tube([[w * 0.22, -d / 2, h - 190], [w * 0.22, d / 2, h - 190]], 13, s, c, 'gloss'); k.tube([[w * 0.02, -d / 2, 480], [w * 0.02, d / 2, 480]], 13, s, c, 'gloss');
  if (n) for (const q of [-1, 1]) k.within(toFront([w * 0.34, q > 0 ? d * 0.27 + 11 : -d * 0.27 - 11, 400 + (h - 400) * 0.72]), () => { if (q < 0) k.lathe([0, 0, 0], [[11, 0], [11, 3]], 12, WHITE, 'gloss', 't'); });
};

const playhouse: Make = (k, { p, c, c2, n, seed }) => {
  const w = p('w'), d = p('d'), h = p('h'), wall = h * 0.65, trim = linear('#f1eee6');
  hut(k, w, d, h, { wall, c, roof: c2, door: [-w * 0.1, w * 0.2, wall * 0.78], front: 1, open: true, trim, n, eave: 100, seed });
  k.quad([[w * 0.2, d / 2 - 22, 0], [-w * 0.1, d / 2 - 22, 0], [-w * 0.1, d / 2 - 22, wall * 0.78], [w * 0.2, d / 2 - 22, wall * 0.78]], [0.03, 0.022, 0.016], 'flat');
  // A window on each side with a box of flowers under it.
  const ww = Math.min(520, d * 0.4), z = wall * 0.42, hh = Math.min(420, wall * 0.36), q = dice(seed + 2);
  for (const s of [-1, 1]) k.within({ o: [(s * w) / 2, 0, 0], x: [0, s, 0], y: [-s, 0, 0], z: [0, 0, 1] }, () => {
    k.quad([[-ww / 2, -4, z], [ww / 2, -4, z], [ww / 2, -4, z + hh], [-ww / 2, -4, z + hh]], [0.03, 0.035, 0.04], 'gloss');
    for (const [a, b, e, f] of [[-ww / 2 - 40, -40, ww + 80, 40], [-ww / 2 - 40, hh, ww + 80, 40], [-ww / 2 - 40, 0, 40, hh], [ww / 2, 0, 40, hh], [-9, 0, 18, hh], [-ww / 2, hh / 2 - 9, ww, 18]]) k.block([a, -20, z + b], [e, 0, 0], [0, 20, 0], [0, 0, f], trim, 'flat', 'V');
    k.block([-ww / 2 - 30, -140, z - 180], [ww + 60, 0, 0], [0, 124, 0], [0, 0, 120], vary(c2, 3), 'timber');
    if (n) for (let i = 0; i < 9; i++) { const x = -ww / 2 + (ww * (i + 0.5)) / 9, r = 34 + q() * 16, y = -78 + (q() - 0.5) * 40, g = z - 70 + q() * 26; k.pad([x - r, y - r, g - r * 0.8], [x + r, y + r, g + r * 0.8], linear(i % 3 ? '#56803c' : ['#d8527a', '#f0c23c', '#e9e4f4'][(i / 3) % 3 | 0]), 'flat', { round: 1, side: 1, nu: 7, nv: 4 }); }
  });
};

const balanceBeam: Make = (k, { p, c, n }) => {
  const w = p('w'), d = p('d'), h = p('h');
  k.within(alongX([-w / 2, 0, h - 100]), () => k.plate([[-d / 2 + 14, 0], [d / 2 - 14, 0], [d / 2, 14], [d / 2, 78], [d / 2 - 22, 100], [-d / 2 + 22, 100], [-d / 2, 78], [-d / 2, 14]], 0, w, c, 'timber', { under: true }));
  for (const s of [-1, 1]) { k.post([s * (w / 2 - 200), 0, 0], [1, 0], 100, d * 0.86, h - 98, vary(c, s), 'timber'); if (n) k.block([s * (w / 2 - 200) - 60, -d / 2 - 6, h - 130], [120, 0, 0], [0, d + 12, 0], [0, 0, 60], DARK, 'flat'); }
};

const trampoline: Make = (k, { p, c, c2, n }) => {
  const R = p('dia') / 2, h = Math.max(20, p('h')), N = 20 + n * 16;
  k.lathe([0, 0, 0], [[R + 200, 0], [R + 196, h * 0.55], [R + 170, h], [R + 40, h + 6], [R + 4, h * 0.7]], N, c2, 'flat'); k.lathe([0, 0, 0], [[R + 8, h * 0.72], [R * 0.9, h * 0.66], [R * 0.5, h * 0.55], [1, h * 0.5]], N, c, 'cloth');
  if (n) for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832; k.within(turnedAt([0, 0, 0], 2, (a * 180) / Math.PI), () => k.quad([[R + 30, -5, h + 8], [R + 178, -5, h + 1], [R + 178, 5, h + 1], [R + 30, 5, h + 8]], mix(c2, [0, 0, 0], 0.5), 'flat')); }
};

/** The tower with a slide of the 3.0 library. */
const tower: Make = (k, { p, c, n }) => {
  const w = p('w'), d = p('d'), h = p('h'), dk = p('deck'), tw = Math.min(w * 0.45, 1800), td = Math.min(d * 0.6, 1800), cx = -w / 2 + tw / 2, X = tw / 2 - 60, Y = td / 2 - 60, s = around(n, 5), red = linear('#c8483a'), blue = linear('#2f6e9a'), yellow = linear('#e0ae3c'), zr = h - 620;
  k.within({ o: [cx, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, () => {
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.post([a * X, b * Y, 0], [1, 0], 110, 110, zr, vary(c, a + b * 2), 'timber');
    boards(k, [-tw / 2, -td / 2, dk - 40], [tw / 2, td / 2, dk], 1, 120, 8, c, 4); for (const b of [-1, 1]) k.block([-tw / 2, b * (Y - 30) - 30, dk - 170], [tw, 0, 0], [0, 60, 0], [0, 0, 130], vary(c, b + 9), 'timber');
    // A pitched roof of coloured panels.
    for (const a of [-1, 1]) { const A: V3 = [0, 0, h - 20], B: V3 = [a * (tw / 2 + 130), 0, zr - 60], L = Math.hypot(B[0], B[2] - A[2]), u: V3 = [B[0] / L, 0, (B[2] - A[2]) / L]; for (let i = 0; i < 4; i++) { const t = (L * (i + 0.5)) / 4; k.bar([u[0] * t, -td / 2 - 130, A[2] + u[2] * t], [u[0] * t, td / 2 + 130, A[2] + u[2] * t], [u[0], 0, u[2]], L / 4 - 6, 24, i % 2 ? red : mix(red, WHITE, 0.12), 'flat'); } }
    for (const b of [-1, 1]) k.within(b > 0 ? { o: [0, Y + 50, 0], x: [-1, 0, 0], y: [0, 0, 1], z: [0, 1, 0] } : toFront([0, -Y - 50, 0]), () => k.plate([[-X - 40, zr - 20], [X + 40, zr - 20], [0, h - 60]], -18, 0, yellow, 'flat', { under: true }));
    // Rails with bars on two sides, a net to climb on the third.
    for (const b of [-1, 1]) { for (const z of [dk + 110, dk + 820]) k.beam([-X, b * Y, z], [X, b * Y, z], 60, 80, vary(c, z), 'timber'); const m = Math.max(3, Math.round((2 * X) / 130)); for (let i = 1; i < m; i++) k.tube([[-X + (2 * X * i) / m, b * Y, dk + 130], [-X + (2 * X * i) / m, b * Y, dk + 800]], 15, s, blue, 'flat', false); }
    k.beam([X, -Y, dk + 1000], [X, Y, dk + 1000], 60, 70, c, 'timber'); k.beam([-X, -Y, dk + 1000], [-X, Y, dk + 1000], 60, 70, c, 'timber');
    for (const b of [-1, 1]) k.bar([-X - 130, b * Y * 0.72, 0], [-X - 20, b * Y * 0.72, dk], [0, 1, 0], 90, 60, vary(c, b + 30), 'timber');
    net(k, (u, v) => [-X - 130 + 110 * v, (u - 0.5) * 1.44 * Y, dk * v], 6, Math.max(4, Math.round(dk / 200)), ROPE, 9);
  });
  const x = cx + tw / 2;
  k.within({ o: [x - 30, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, () => chute(k, w - tw + 30, dk, 270, Math.min(560, td * 0.6), blue, n));
};

const hoop: Make = (k, { p, c, c2, n }) => {
  const w = p('w'), d = p('d'), h = p('h'), y0 = -d / 2 + 100, yb = d / 2 - 220, s = around(n, 6), zb = h - 1050, zr = h - 750, O = linear('#d9601f');
  k.tube([[0, y0, 0], [0, y0, h - 520], [0, y0 + 70, h - 330], [0, y0 + 260, h - 250]], 85, s, c, 'flat'); k.lathe([0, y0, 0], [[190, 0], [190, 22]], 16 + n * 8, c, 'flat', 't'); k.tube([[0, y0, 120], [0, y0, 1900]], 135, 10 + n * 6, linear('#27496d'), 'cloth');
  for (const q of [-1, 1]) { k.tube([[0, y0 + 200, h - 262], [q * 260, yb - 10, h - 300]], 30, s, c, 'flat'); k.tube([[0, y0 + 20, h - 760], [q * 260, yb - 10, h - 760]], 30, s, c, 'flat'); }
  k.block([-w / 2, yb, zb], [w, 0, 0], [0, 30, 0], [0, 0, 1050], c2, 'gloss');
  const line = (x: number, z: number, a: number, b: number, t: V3) => k.block([x, yb + 29, z], [a, 0, 0], [0, 3, 0], [0, 0, b], t, 'flat', 'v');
  for (const [x, z, a, b] of [[-w / 2, zb, w, 45], [-w / 2, h - 45, w, 45], [-w / 2, zb, 45, 1050], [w / 2 - 45, zb, 45, 1050]]) line(x, z, a, b, O); for (const [x, z, a, b] of [[-295, zr + 60, 590, 40], [-295, zr + 470, 590, 40], [-295, zr + 60, 40, 450], [255, zr + 60, 40, 450]]) line(x, z, a, b, O);
  const yc = yb + 30 + 375, r = 228;
  k.tube(arc(r, 0, 6.2832, 16 + n * 10, zr, 0, yc - 110), 10, s, O, 'flat', false); k.block([-75, yb + 30, zr - 50], [150, 0, 0], [0, 40, 0], [0, 0, 62], O, 'flat');
  net(k, (u, v) => { const a = u * 6.2832, e = r * (1 - 0.42 * v ** 0.8); return [Math.cos(a) * e, yc - 110 + Math.sin(a) * e, zr - 430 * v]; }, 12, n ? 6 : 3, WHITE, 5);
};

const goal: Make = (k, { p, c, n }) => {
  const w = p('w'), d = p('d'), h = p('h'), y0 = -d / 2, y1 = d / 2, s = around(n, 6), X = w / 2, z = h - 55;
  k.tube([[-X, y0, 0], [-X, y0, z], [X, y0, z], [X, y0, 0]].map((q) => q as V3).flatMap((q, i, l): V3[] => (i === 1 ? [add(q, [0, 0, -60]), add(q, [18, 0, -18]), add(q, [60, 0, 0])] : i === 2 ? [add(q, [-60, 0, 0]), add(q, [-18, 0, -18]), add(q, [0, 0, -60])] : [l[i]])), 55, s, c, 'flat');
  for (const q of [-X, X]) { k.tube([[q, y0, z], [q, y0 + d * 0.3, z], [q, y1, 40]], 24, s, c, 'flat'); k.tube([[q, y0, 30], [q, y1, 30]], 24, s, c, 'flat'); }
  k.tube([[-X, y1, 30], [X, y1, 30]], 24, s, c, 'flat');
  const back = (v: number): V3 => (v < 0.35 ? [0, y0 + d * 0.3 * (v / 0.35), z] : [0, y0 + d * 0.3 + d * 0.7 * ((v - 0.35) / 0.65), z + (40 - z) * ((v - 0.35) / 0.65)]), e = n === 2 ? 180 : n ? 260 : 520;
  net(k, (u, v) => add(back(v), [-X + w * u, 0, 0]), Math.round(w / e), 2 * Math.round(h / e), WHITE, 4);
  for (const q of [-X, X]) net(k, (u, v) => { const a = back(v), b: V3 = [0, y0 + (d * v), 30]; return add(mix(b, a, u), [q, 0, 0]); }, Math.round(h / e), Math.round(d / e), WHITE, 4);
};

const courtNet: Make = (k, { p, c, c2, n }) => {
  const w = p('w'), h = p('h'), s = around(n, 6), e = n === 2 ? 120 : n ? 200 : 420, low = h * 0.15, dip = (u: number) => 60 * 4 * u * (1 - u);
  for (const q of [-1, 1]) { k.tube([[(q * w) / 2, 0, 0], [(q * w) / 2, 0, h + 90]], 45, s, c, 'flat'); k.lathe([(q * w) / 2, 0, h + 90], [[50, 0], [40, 20]], s, DARK, 'flat', 't'); }
  net(k, (u, v) => [-w / 2 + w * u, 0, low + (h - dip(u) - low) * v], Math.round(w / e), Math.max(3, Math.round(h / e)), DARK, 3);
  k.cloth([-60, 0].map((z) => Array.from({ length: 25 }, (_, i): V3 => [-w / 2 + (w * i) / 24, 4, h - dip(i / 24) + z])), c2, 'cloth');
};

const pingpong: Make = (k, { p, c, c2, n }) => {
  const w = p('w'), d = p('d'), h = p('h');
  k.block([-w / 2, -d / 2, h - 60], [w, 0, 0], [0, d, 0], [0, 0, 58], c, 'flat');
  for (const [x, y, a, b] of [[-w / 2, -d / 2, w, 20], [-w / 2, d / 2 - 20, w, 20], [-w / 2, -d / 2, 20, d], [w / 2 - 20, -d / 2, 20, d], [-w / 2, -2, w, 4]]) k.block([x, y, h - 2], [a, 0, 0], [0, b, 0], [0, 0, 2.5], WHITE, 'flat', 'w');
  for (const q of [-1, 1]) k.within(toFront([(q * w) / 4, d * 0.35, 0]), () => k.plate([[-170, 0], [170, 0], [95, h - 60], [-95, h - 60]], 0, d * 0.7, c2, 'gravel', { under: true }));
  const P = (u: number, v: number): V3 => [0, -d / 2 - 50 + (d + 100) * u, h + 4 + 146 * v];
  net(k, P, n ? 30 : 12, n ? 4 : 2, DARK, 2); k.block([-5, -d / 2 - 50, h + 136], [10, 0, 0], [0, d + 100, 0], [0, 0, 16], WHITE, 'flat'); for (const q of [-1, 1]) k.post([0, q * (d / 2 + 45), h - 70], [1, 0], 20, 14, 224, DARK, 'flat', '');
};

const bars: Make = (k, { p, c, n }) => {
  const w = p('w'), d = p('d'), h = p('h'), s = around(n, 6), P = (x: number, y: number, z: number, r: number) => { k.tube([[x, y, 0], [x, y, z]], r, s, c, 'flat'); k.pad([x - r * 1.05, y - r * 1.05, z - r], [x + r * 1.05, y + r * 1.05, z + r * 0.8], DARK, 'flat', { round: 1, side: 1, nu: s, nv: 5 }); };
  P(-w / 2, 0, h, 48); P(0, 0, h, 48); P(w / 2, 0, h * 0.7, 48);
  k.tube([[-w / 2, 0, h - 40], [0, 0, h - 40]], 17, s, STEEL, 'metal', false); k.tube([[0, 0, h * 0.7 - 40], [w / 2, 0, h * 0.7 - 40]], 17, s, STEEL, 'metal', false);
  for (const q of [-1, 1]) { for (const x of [-w * 0.3, w * 0.3]) P(x, (q * d) / 2, 1100, 30); k.tube([[-w * 0.3, (q * d) / 2, 1120], [w * 0.3, (q * d) / 2, 1120]], 20, s, STEEL, 'metal'); }
};

/** The training machine of the 3.0 library: a frame with a bar to pull up on and a bench. */
const fitness: Make = (k, { p, c, n }) => {
  const w = p('w'), d = p('d'), h = p('h'), s = around(n, 6), X = w / 2 - 50;
  for (const q of [-1, 1]) { k.tube([[q * X, 0, 0], [q * X, 0, h - 120], [q * (X - 30), 0, h - 50], [q * (X - 110), 0, h - 30]], 46, s, c, 'flat'); k.lathe([q * X, 0, 0], [[95, 0], [95, 14]], s * 2, DARK, 'flat', 't'); k.tube([[q * X, 0, 360], [q * w * 0.24, 0, 400]], 28, s, c, 'flat'); }
  k.tube([[-X + 100, 0, h - 30], [X - 100, 0, h - 30]], 19, s, STEEL, 'metal');
  k.pad([-w * 0.3, -d / 2, 400], [w * 0.3, d / 2, 480], linear('#c8483a'), 'flat', { round: 0.4, side: 0.16, nu: 14 + n * 8, nv: 4 + n * 2 }); for (const y of [-d * 0.36, d * 0.36]) k.tube([[0, y, 0], [0, y, 410]], 30, s, c, 'flat');
};

const bikeRack: Make = (k, { p, c, n }) => {
  const w = p('w'), d = p('d'), h = p('h'), N = Math.max(1, Math.round(p('n'))), s = around(n, 6), r = Math.min(d * 0.28, 190), y = d / 2 - 24;
  for (let i = 0; i < N; i++) {
    const x = N === 1 ? 0 : -w / 2 + 40 + (i * (w - 80)) / (N - 1), bend = (q: number): V3[] => Array.from({ length: 4 + n * 2 + 1 }, (_, j) => { const a = ((j / (4 + n * 2)) * Math.PI) / 2; return q < 0 ? [x, -y + r - r * Math.cos(a), h - 24 - r + r * Math.sin(a)] : [x, y - r + r * Math.sin(a), h - 24 - r + r * Math.cos(a)]; });
    k.tube([[x, -y, 0], ...bend(-1), ...bend(1), [x, y, 0]], 23, s, c, 'metal'); for (const q of [-y, y]) k.lathe([x, q, 0], [[60, 0], [60, 8]], s * 2, c, 'metal', 't');
  }
};

const drinking: Make = (k, { p, c, n }) => {
  const w = p('w'), d = p('d'), h = p('h'), N = 14 + n * 10;
  k.within(turnedAt([0, 0, 0], 2, 0), () => k.plate([[-w * 0.3, -d * 0.3], [w * 0.3, -d * 0.3], [w * 0.36, d * 0.42], [-w * 0.36, d * 0.42]], 0, h - 120, c, 'gravel', { bevel: 12 }));
  k.lathe([0, -d * 0.02, h - 150], [[w * 0.2, 0], [w * 0.44, 80], [w * 0.49, 140], [w * 0.49, 150], [w * 0.44, 150], [w * 0.36, 104], [w * 0.05, 84]], N, STEEL, 'metal', 't');
  k.tube([[0, d * 0.34, h - 20], [0, d * 0.34, h + 55], [0, d * 0.28, h + 88], [0, d * 0.16, h + 84], [0, d * 0.1, h + 52]], 13, around(n, 6), STEEL, 'metal');
};

export const PLAY: Record<string, Make> = {
  swing, slide, seesaw, carousel, sandbox, 'climbing-dome': dome, 'spring-rider': springRider, playhouse, 'balance-beam': balanceBeam, trampoline, play: tower,
  basketball: hoop, 'football-goal': goal, 'tennis-net': courtNet, pingpong, 'pullup-bars': bars, fitness, bike: bikeRack, drink: drinking,
};
