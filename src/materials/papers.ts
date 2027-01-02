// Wallpapers with plants and ornaments (6.1), drawn by code the way a block printer cuts them: everything grows along
// bending lines. Sizes are millimetres of one repeat, y downwards; what crosses an edge goes on at the other side.

import { css, mix, rng, shade, type Ctx, type G } from './ink';

type P = [number, number];
type RGB = [number, number, number];
const TAU = Math.PI * 2, UP = -Math.PI / 2;

// ---------------------------------------------------------------- lines and shapes

/** A line that bends more and more (or less and less), as stems and scrolls do. Bends are turns over its whole length. */
export function curl(x: number, y: number, dir: number, len: number, k0 = 0, k1 = k0, pow = 1, n = 28): P[] {
  const out: P[] = [[x, y]], d = len / n;
  for (let i = 0; i < n; i++) {
    dir += (k0 + (k1 - k0) * ((i + 0.5) / n) ** pow) / n;
    x += Math.cos(dir) * d; y += Math.sin(dir) * d;
    out.push([x, y]);
  }
  return out;
}
/** Where a line is at t (0..1), and the way it goes there. */
function onLine(l: P[], t: number): { x: number; y: number; dir: number } {
  const s = Math.max(0, Math.min(0.9999, t)) * (l.length - 1), i = Math.floor(s), f = s - i, a = l[i], b = l[i + 1];
  return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, dir: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}
type Width = (t: number) => number;
/** The outline of what grows along a line: how far it reaches to each side, leaning forward by `lean`. */
export function grown(l: P[], left: Width, right: Width, lean = 0): P[] {
  const n = l.length - 1, a: P[] = [], b: P[] = [];
  for (let i = 0; i <= n; i++) {
    const p = l[i], q = l[Math.max(0, i - 1)], r = l[Math.min(n, i + 1)], dx = r[0] - q[0], dy = r[1] - q[1], d = Math.hypot(dx, dy) || 1, tx = dx / d, ty = dy / d, u = left(i / n), v = right(i / n);
    a.push([p[0] + ty * u + tx * u * lean, p[1] - tx * u + ty * u * lean]);
    b.push([p[0] - ty * v + tx * v * lean, p[1] + tx * v + ty * v * lean]);
  }
  return [...a, ...b.reverse()];
}
/** Half the width of a leaf along its length: nothing at both ends, `w` at its widest. */
const lens = (w: number, a = 0.6, b = 0.9): Width => { const m = a / (a + b), top = m ** a * (1 - m) ** b; return (t) => (w * Math.max(0, t) ** a * Math.max(0, 1 - t) ** b) / top; };
/** The same with lobes cut into its edge. */
const lobed = (w: number, n: number, deep: number, a = 0.55, b = 0.7): Width => { const f = lens(w, a, b); return (t) => f(t) * (1 - deep * (1 - Math.abs(Math.sin(Math.PI * n * t)) ** 0.55)); };
const none: Width = () => 0;

/** Places for n motifs, one in every row and column of the repeat (a "sateen"): even everywhere, and no rows to be seen. */
export const sateen = (n: number, step: number, w: number, h: number): P[] => Array.from({ length: n }, (_, i) => [((i + 0.5) * w) / n, ((((i * step) % n) + 0.5) * h) / n] as P);

function trace(g: G, pts: P[]) { pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); }
function fill(g: G, pts: P[], c: RGB) { g.fillStyle = css(c); g.beginPath(); trace(g, pts); g.closePath(); g.fill(); }
function ink(g: G, pts: P[], c: RGB, w: number) { g.strokeStyle = css(c); g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.beginPath(); trace(g, pts); g.stroke(); }
function dot(g: G, x: number, y: number, r: number, c: RGB) { g.fillStyle = css(c); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }

interface Board { g: G; w: number; h: number }
/** Draws a motif at a place, turned and sized, and again wherever it crosses an edge of the repeat. */
function put(b: Board, [x, y]: P, reach: number, turn: number, size: number, draw: (g: G) => void, flip = false) {
  const r = reach * size;
  for (const ox of [0, -b.w, b.w]) for (const oy of [0, -b.h, b.h]) {
    if (x + ox + r < 0 || x + ox - r > b.w || y + oy + r < 0 || y + oy - r > b.h) continue;
    b.g.save(); b.g.translate(x + ox, y + oy); b.g.rotate(turn); b.g.scale(flip ? -size : size, size);
    draw(b.g);
    b.g.restore();
  }
}
/** Both halves of something that is the same on its left and right. */
function both(g: G, draw: (g: G) => void) { draw(g); g.save(); g.scale(-1, 1); draw(g); g.restore(); }

// ---------------------------------------------------------------- leaves and flowers

/** A leaf along a line, one half a little lighter, with its veins. */
function leaf(g: G, l: P[], w: number, c: RGB, vein?: RGB, veins = 0, a = 0.6, b = 0.9) {
  const f = lens(w, a, b);
  fill(g, grown(l, f, f), c);
  fill(g, grown(l, f, none), shade(c, 0.1));
  if (!vein) return;
  ink(g, l.slice(0, Math.ceil(l.length * 0.94)), vein, w * 0.1);
  for (let i = 1; i <= veins; i++) for (const s of [-1, 1]) {
    const t = (i / (veins + 1)) * 0.86, p = onLine(l, t), q = onLine(l, Math.min(1, t + 0.16)), r = f(Math.min(1, t + 0.16)) * 0.82;
    ink(g, [[p.x, p.y], [q.x - Math.sin(q.dir) * r * s, q.y + Math.cos(q.dir) * r * s]], vein, w * 0.05);
  }
}
/** Small leaves on both sides of a stem (a fern, a palm frond). */
function feather(g: G, l: P[], n: number, size: Width, w: number, open: number, c: RGB, stem: RGB, stemW: number, droop = 0.5) {
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, p = onLine(l, t), len = size(t), k = curl(p.x, p.y, p.dir + s * open * (1.1 - 0.35 * t), len, 0, -s * droop, 1, 9), f = lens(w * (0.55 + 0.45 * Math.min(1, (len / size(0.35)) || 0)), 0.5, 0.85);
    fill(g, grown(k, f, f), s < 0 ? c : shade(c, 0.12));
  }
  ink(g, l, stem, stemW);
}
/** The leaf of a monstera, one unit long, growing upwards from its stalk: lobes that are cut deep, and holes beside the rib. */
function monstera(g: G, c: RGB, vein: RGB, seed: number) {
  const r = rng(seed), edge: P[] = [];
  const bez = (a: P, b: P, c0: P, d: P) => { for (let i = edge.length ? 1 : 0; i <= 26; i++) { const t = i / 26, u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; edge.push([a[0] * k[0] + b[0] * k[1] + c0[0] * k[2] + d[0] * k[3], a[1] * k[0] + b[1] * k[1] + c0[1] * k[2] + d[1] * k[3]]); } };
  bez([0, 0], [0.06, 0.2], [0.42, 0.34], [0.62, 0.08]);
  bez([0.62, 0.08], [0.84, -0.2], [0.72, -0.62], [0.38, -0.84]);
  bez([0.38, -0.84], [0.22, -0.95], [0.08, -0.98], [0, -1.08]);
  const n = edge.length - 1, at = (s: number) => { const q = Math.min(n - 0.001, s * n), i = Math.floor(q); return [edge[i][0] + (edge[i + 1][0] - edge[i][0]) * (q - i), edge[i][1] + (edge[i + 1][1] - edge[i][1]) * (q - i)] as P; };
  const side = () => {
    const cuts = [0.33, 0.45, 0.56, 0.67, 0.78, 0.88].map((s) => s + (r() - 0.5) * 0.03), out: P[] = [], ribs: P[][] = [], holes: [number, number, number, number][] = [];
    let s = 0;
    cuts.forEach((c0, j) => {
      for (; s < c0 - 0.014; s += 0.012) out.push(at(s));
      const E = at(c0), m: P = [0, -0.02 - 0.84 * (c0 - 0.2)], dx = m[0] - E[0], dy = m[1] - E[1], d = Math.hypot(dx, dy), ux = dx / d, uy = dy / d, nx = -uy, ny = ux, deep = d * (0.5 + r() * 0.16), e = 0.016 + r() * 0.012;
      const way = (k: number, q: number): P => [E[0] + ux * deep * k + nx * q, E[1] + uy * deep * k + ny * q];
      // (The edge runs from the stalk to the tip, so the near side of a cut comes first.)
      const sgn = (at(c0 - 0.02)[0] - E[0]) * nx + (at(c0 - 0.02)[1] - E[1]) * ny > 0 ? 1 : -1;
      out.push(way(0, sgn * e * 1.5), way(0.5, sgn * e), way(0.92, sgn * e * 0.9), way(1, 0), way(0.92, -sgn * e * 0.9), way(0.5, -sgn * e), way(0, -sgn * e * 1.5));
      const next = cuts[j + 1] ?? 0.96, M = at((c0 + next) / 2), b: P = [0, -0.02 - 0.84 * ((c0 + next) / 2 - 0.24)];
      ribs.push([b, [b[0] + (M[0] - b[0]) * 0.86, b[1] + (M[1] - b[1]) * 0.86]]);
      if (j < 4) holes.push([b[0] + (M[0] - b[0]) * 0.27, b[1] + (M[1] - b[1]) * 0.27 + 0.035, 0.05 - j * 0.005, Math.atan2(M[1] - b[1], M[0] - b[0])]);
      s = c0 + 0.014;
    });
    for (; s < 1; s += 0.012) out.push(at(s));
    out.push(edge[n]);
    return { out, ribs, holes };
  };
  const R = side(), L = side(), flip = (p: P): P => [-p[0], p[1]];
  const half = (q: typeof R, f: (p: P) => P, col: RGB) => {
    g.fillStyle = css(col); g.beginPath(); trace(g, [...q.out.map(f), f([0, 0])]); g.closePath();
    for (const [hx, hy, hr, a] of q.holes) { const p = f([hx, hy]), m = f([1, 0])[0]; g.moveTo(p[0] + Math.cos(a) * m * hr, p[1] + Math.sin(a) * hr); g.ellipse(p[0], p[1], hr, hr * 0.42, m < 0 ? Math.PI - a : a, 0, TAU); }
    g.fill('evenodd');
  };
  half(R, (p) => p, c); half(L, flip, shade(c, 0.1));
  for (const [q, f] of [[R, (p: P) => p], [L, flip]] as const) for (const k of q.ribs) ink(g, k.map(f), vein, 0.011);
  ink(g, [[0, 0.02], [0, -1]], vein, 0.02);
}
/** A long leaf with slits (banana), along a line. */
function banana(g: G, l: P[], w: number, c: RGB, vein: RGB, seed: number) {
  const r = rng(seed), n = 96, fine: P[] = Array.from({ length: n + 1 }, (_, i) => { const p = onLine(l, i / n); return [p.x, p.y] as P; });
  const side = () => { const cuts = Array.from({ length: 8 }, (_, i) => ({ t: 0.16 + i * 0.095 + (r() - 0.5) * 0.05, d: 0.3 + r() * 0.55, w: 0.006 + r() * 0.008 })), f = lens(w, 0.42, 0.62); return (t: number) => { let k = 1; for (const q of cuts) k = Math.min(k, 1 - q.d * Math.max(0, 1 - Math.abs(t - q.t) / q.w)); return f(t) * k; }; };
  const a = side(), b = side();
  fill(g, grown(fine, a, none, 0.35), shade(c, 0.1)); fill(g, grown(fine, none, b, 0.35), c);
  for (let i = 3; i < 46; i++) for (const s of [-1, 1]) { const t = i / 48, p = onLine(l, t), q = (s < 0 ? a : b)(t) * 0.94, x = Math.cos(p.dir), y = Math.sin(p.dir); ink(g, [[p.x, p.y], [p.x - y * q * s + x * q * 0.35, p.y + x * q * s + y * q * 0.35]], mix(c, vein, 0.3), w * 0.02); }
  ink(g, l, vein, w * 0.085);
}
/** The round leaf of a fan palm, one unit long, folded like a fan. */
function fan(g: G, c: RGB, vein: RGB, n = 19, open = 2.3) {
  const far = (a: number) => 1 - 0.3 * (a / open) ** 2, pt = (a: number, r: number): P => [Math.cos(UP + a) * r, Math.sin(UP + a) * r];
  const tips: { a: P; t: P; b: P }[] = [];
  for (let i = 0; i < n; i++) { const a0 = open * ((2 * i) / n - 1), a1 = open * ((2 * (i + 1)) / n - 1), m = (a0 + a1) / 2; tips.push({ a: pt(a0, far(a0) * 0.58), t: pt(m + 0.05 * (m / open), far(m) * (i % 2 ? 0.94 : 1)), b: pt(a1, far(a1) * 0.58) }); }
  fill(g, [[0, 0], ...tips.flatMap((q) => [q.a, q.t, q.b])], c);
  for (const q of tips) fill(g, [[0, 0], q.a, q.t], shade(c, 0.14));
  for (const q of tips) ink(g, [[0, 0], [q.a[0] * 1, q.a[1] * 1]], shade(c, -0.22), 0.008);
  dot(g, 0, 0, 0.035, vein);
}

// ---------------------------------------------------------------- ornaments

/** An acanthus leaf along a line: lobes on its outer side (`s` = -1 left, 1 right), cuts between them, and its rib. */
function acanthus(g: G, l: P[], w: number, n: number, s: number, c: RGB, cut: RGB, line: number) {
  const out = lobed(w, n, 0.42), inn = lobed(w * 0.5, n, 0.3);
  fill(g, grown(l, s < 0 ? out : inn, s < 0 ? inn : out, 0.55), c);
  ink(g, l.slice(1, Math.ceil(l.length * 0.9)), cut, line);
  for (let i = 1; i < n; i++) for (const [q, f] of [[s, out], [-s, inn]] as const) {
    const t = i / n, p = onLine(l, t - 0.07), e = onLine(l, t), r = f(t) * 1.02, x = Math.cos(e.dir), y = Math.sin(e.dir);
    ink(g, [[p.x, p.y], [e.x - y * r * q + x * r * 0.55, e.y + x * r * q + y * r * 0.55]], cut, line * 0.75);
  }
}
/** A scroll that gets thinner and ends in a ball. */
function scroll(g: G, l: P[], w0: number, w1: number, c: RGB, ball = 1.5) {
  const f: Width = (t) => w0 + (w1 - w0) * t;
  fill(g, grown(l, f, f), c);
  const e = l[l.length - 1]; dot(g, e[0], e[1], w1 * ball, c); dot(g, l[0][0], l[0][1], w0, c);
}
function rosette(g: G, r: number, n: number, c: RGB, cut: RGB) {
  for (let i = 0; i < n; i++) { const a = (i * TAU) / n; fill(g, grown(curl(Math.cos(a) * r * 0.16, Math.sin(a) * r * 0.16, a, r * 0.84, 0, 0, 1, 10), lens(r * (2.1 / n), 0.9, 0.45), lens(r * (2.1 / n), 0.9, 0.45)), c); }
  dot(g, 0, 0, r * 0.3, cut); dot(g, 0, 0, r * 0.2, c);
}

/** Damask: a large leafy ornament in each field of a net of leaves, every second row set between the others. */
function damask(b: Board, c1: RGB, c2: RGB) {
  const { g, w, h } = b, u = Math.min(w / 530, h / 640), soft = mix(c1, c2, 0.62);
  // The net: two waves that touch at the sides of each field.
  const side = (s: number): P[] => Array.from({ length: 65 }, (_, i) => { const y = h / 2 - (h * i) / 64; return [(s * w * (1 + Math.cos((TAU * y) / h))) / 4, y] as P; });
  put(b, [w / 2, h / 2], Math.hypot(w, h), 0, 1, () => {
    for (const s of [-1, 1]) {
      const l = side(s);
      ink(g, l, soft, 2.6 * u);
      for (let i = 0; i < 18; i++) for (const q of [-1, 1]) {
        const t = (i + (q > 0 ? 0.25 : 0.75)) / 18, p = onLine(l, t);
        if (Math.min(t, 1 - t, Math.abs(t - 0.5)) < 0.035) continue;
        const k = curl(p.x, p.y, p.dir + q * 0.75, 27 * u, 0, -q * 0.9, 1, 12), f = lens(5.6 * u, 0.7, 0.9);
        fill(g, grown(k, f, f), soft);
      }
    }
  });
  for (const p of [[0, h / 2], [w / 2, 0]] as P[]) put(b, p, 26, 0, u, () => { dot(g, 0, 0, 22, c1); rosette(g, 20, 8, c2, c1); });
  for (const p of [[w / 2, h / 2], [0, 0]] as P[]) put(b, p, 260, 0, u, () => {
    both(g, () => {
      // Flowers on thin stems, behind the leaves.
      const st = curl(14, 60, UP + 0.35, 190, 1.6, 0.2, 1);
      ink(g, st, c2, 2.8);
      for (const [t, q] of [[0.66, -1], [0.8, 1]]) { const p0 = onLine(st, t), f = lens(6, 0.7, 0.8); fill(g, grown(curl(p0.x, p0.y, p0.dir + q * 0.8, 27, 0, -q, 1, 10), f, f), c2); }
      const e = st[st.length - 1];
      g.save(); g.translate(e[0], e[1]); rosette(g, 17, 7, c2, c1); g.restore();
      scroll(g, curl(6, 168, 0.2, 152, -1.2, -11, 1.25, 44), 5, 2.4, c2);
      acanthus(g, curl(3, 150, -0.55, 250, -3.6, 7.6, 1.1, 60), 40, 6, 1, c2, c1, 2.2);
      acanthus(g, curl(2, 112, -1.05, 176, -2.4, 5.2, 1.2, 50), 24, 5, 1, c2, c1, 1.8);
    });
    // The fruit, with a net of seeds.
    const f = lens(50, 0.72, 0.82), body = (k: number): P[] => grown(Array.from({ length: 33 }, (_, i) => [0, 86 * k - 8 - (172 * k * i) / 32] as P), (t) => f(t) * k, (t) => f(t) * k);
    fill(g, body(1.12), c1); fill(g, body(1), c2); fill(g, body(0.82), c1);
    g.save(); g.beginPath(); trace(g, body(0.76)); g.closePath(); g.clip();
    for (let i = -7; i <= 7; i++) for (const s of [-1, 1]) ink(g, [[i * 15 - s * 90, -98], [i * 15 + s * 90, 82]], c2, 2.2);
    for (let j = -8; j <= 8; j++) for (let i = -6; i <= 6; i++) dot(g, i * 15 + (j % 2 ? 7.5 : 0), -8 + j * 7.5 + 3.75, 2.1, c2);
    g.restore();
    // The crown above it and the drop below.
    both(g, () => { for (const [a, len, wd, k] of [[0.3, 104, 12, 0.5], [0.68, 84, 11, 1.1], [1.12, 62, 10, 1.9]]) { const q = curl(2, -88, UP + a, len, -0.3, k, 1, 18), fl = lens(wd, 0.75, 0.7); fill(g, grown(q, fl, fl), c2); ink(g, q.slice(2, 14), c1, 1.6); } });
    const top = curl(0, -86, UP, 124, 0, 0, 1, 18), ft = lens(13, 0.8, 0.75);
    fill(g, grown(top, ft, ft), c2); ink(g, top.slice(2, 14), c1, 1.8);
    dot(g, 0, -90, 9, c1); dot(g, 0, -90, 6.5, c2);
    both(g, () => { for (const [a, len, wd] of [[0.42, 62, 9], [0.92, 44, 8]]) { const q = curl(2, 172, -UP - a, len, 0.2, -1.2, 1, 14), fl = lens(wd, 0.75, 0.7); fill(g, grown(q, fl, fl), c2); } });
    const low = curl(0, 168, -UP, 84, 0, 0, 1, 14), fb = lens(11, 0.7, 0.8);
    fill(g, grown(low, fb, fb), c2); ink(g, low.slice(2, 11), c1, 1.6);
    dot(g, 0, 168, 9.5, c1); dot(g, 0, 168, 7, c2); dot(g, 0, 262, 3.6, c2);
  });
}

/** Art deco: scales that overlap, each with a fan of rays. */
function deco(b: Board, c1: RGB, c2: RGB) {
  const { g, w, h } = b, R = w / 4, rows = Math.max(2, 2 * Math.round(h / (2 * R))), dy = h / rows, dark = shade(c1, -0.16), pale = shade(c2, 0.28);
  g.save(); g.scale(1, dy / R);
  for (let j = -1; j <= rows + 1; j++) for (let i = -1; i <= 2; i++) {
    const cx = i * 2 * R + (j & 1 ? R : 0), cy = j * R, tip = cy + R;
    g.save(); g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fillStyle = css(c1); g.fill(); g.clip();
    g.fillStyle = css(dark); g.beginPath(); g.moveTo(cx, tip); g.arc(cx, cy, R * 0.8, Math.PI, TAU); g.closePath(); g.fill();
    // The rays start at the tip below and end under the two arcs.
    for (let a = -5; a <= 5; a++) {
      const t = a * 0.142, x = Math.sin(t), y = -Math.cos(t), reach = R * (Math.cos(t) + Math.sqrt(Math.max(0, 0.72 ** 2 - Math.sin(t) ** 2))), thin = a % 2 !== 0, f: Width = (s) => R * (thin ? 0.012 : 0.006 + 0.046 * s ** 1.6);
      const l: P[] = Array.from({ length: 9 }, (_, q) => { const s = (0.2 + 0.8 * (q / 8)) * reach * (thin ? 0.9 : 0.96); return [cx + x * s, tip + y * s] as P; });
      fill(g, grown(l, f, f), a % 2 ? c2 : pale);
      const e = l[8]; dot(g, e[0], e[1], R * (thin ? 0.026 : 0.052), a % 2 ? c2 : pale);
    }
    for (const [r, q, c] of [[0.985, 0.03, c2], [0.915, 0.014, c2], [0.8, 0.022, pale]] as [number, number, RGB][]) { g.strokeStyle = css(c); g.lineWidth = R * q; g.beginPath(); g.arc(cx, cy, R * r, Math.PI * 0.98, TAU * 1.01); g.stroke(); }
    for (let q = 0; q < 19; q++) { const a = Math.PI + ((q + 0.5) * Math.PI) / 19; dot(g, cx + Math.cos(a) * R * 0.858, cy + Math.sin(a) * R * 0.858, R * 0.014, c2); }
    g.fillStyle = css(c2); g.beginPath(); g.moveTo(cx, tip + R * 0.02); g.lineTo(cx - R * 0.09, tip - R * 0.24); g.arc(cx, tip - R * 0.24, R * 0.09, Math.PI, TAU); g.closePath(); g.fill();
    g.restore();
  }
  g.restore();
}

// ---------------------------------------------------------------- plants

function tropical(b: Board, c1: RGB, c2: RGB) {
  const { w, h } = b, u = Math.min(w, h) / 700, far = mix(c1, c2, 0.24), mid = mix(mix(c1, c2, 0.62), [176, 190, 96], 0.14), deep = shade(c2, -0.16), r = rng(71);
  const pale = (c: RGB) => mix(c, c1, 0.55);
  // Far away: pale fronds. Then long leaves, and the cut leaves in front.
  for (const p of sateen(7, 3, w, h)) { const a = r() * TAU, k = r() - 0.5; put(b, p, 190, a, u, (g) => feather(g, curl(0, 165, UP, 340, k, -k * 2, 1, 30), 22, (t) => 92 * Math.sin(Math.PI * Math.min(1, 0.12 + 0.9 * t)) ** 0.7, 6.5, 0.95, far, far, 3)); }
  sateen(5, 2, w, h).forEach((p, i) => { const a = [0.5, -0.9, 2.5, -2.2, 1.4][i], k = i % 2 ? 0.9 : -0.8; put(b, [p[0] + w * 0.08, p[1] + h * 0.05], 190, a, u, (g) => banana(g, curl(0, 170, UP, 345, k, -k * 0.4, 1, 30), 58, i % 2 ? mid : mix(mid, c2, 0.35), pale(mid), 31 + i)); });
  sateen(5, 2, w, h).forEach((p, i) => { const a = [-0.5, 0.7, -2.4, 2.1, -1.3][i], s = [150, 128, 142, 120, 136][i]; put(b, [p[0] + w * 0.17, p[1] - h * 0.06], 1.3, a, u * s, (g) => { ink(g, curl(0, 0, -UP, 0.5, 0.5, -1, 1, 10), c2, 0.03); monstera(g, i % 2 ? deep : c2, pale(c2), 7 + i * 5); }); });
}
function palms(b: Board, c1: RGB, c2: RGB) {
  const { w, h } = b, u = Math.min(w, h) / 700, far = mix(c1, c2, 0.26), mid = mix(c1, c2, 0.66), r = rng(19);
  for (const p of sateen(8, 3, w, h)) { const a = r() * TAU, k = r() - 0.5; put(b, p, 190, a, u, (g) => feather(g, curl(0, 160, UP, 325, k, -k * 2.4, 1, 30), 26, (t) => 84 * Math.sin(Math.PI * Math.min(1, 0.14 + 0.88 * t)) ** 0.7, 5.2, 0.9, far, far, 2.6)); }
  sateen(8, 3, w, h).forEach((p, i) => {
    const a = (i % 2 ? 1 : -1) * (0.25 + r() * 0.75), s = (i % 3 === 0 ? 124 : i % 3 === 1 ? 104 : 88) * u, c = i % 3 === 2 ? mid : i % 3 === 1 ? c2 : shade(c2, -0.14);
    put(b, [p[0] + w * 0.05, p[1] + h * 0.1], 1.75, a, s, (g) => { ink(g, curl(0, 0, -UP, 0.68, 0, i % 2 ? 0.9 : -0.9, 1, 12), shade(c, -0.1), 0.03); fan(g, c, shade(c, -0.25), i % 2 ? 17 : 19); });
  });
}
function leaves(b: Board, c1: RGB, c2: RGB) {
  const { w, h } = b, u = Math.min(w, h) / 530, mid = mix(c1, c2, 0.62), far = mix(c1, c2, 0.3);
  const sprig = (g: G, n: number, c: RGB, k: number, berry: boolean) => {
    const l = curl(0, 118, UP, 228, k, -k * 1.8, 1, 30);
    ink(g, l, shade(c, -0.12), 1.9);
    for (let i = 0; i < n; i++) { const t = 0.16 + (0.8 * i) / n, s = i % 2 ? 1 : -1, p = onLine(l, t), len = 58 - 30 * t; leaf(g, curl(p.x, p.y, p.dir + s * (0.95 - 0.25 * t), len, 0, -s * 0.7, 1, 14), len * 0.19, i % 3 === 1 ? shade(c, -0.08) : c, mix(c, c1, 0.5), 0, 0.7, 0.95); }
    const e = l[l.length - 2]; leaf(g, curl(e[0], e[1], UP - k * 0.5, 34, 0, 0, 1, 12), 6.4, c, mix(c, c1, 0.5), 0, 0.7, 0.95);
    if (berry) for (const [t, s] of [[0.28, 1], [0.46, -1], [0.64, 1]]) { const p = onLine(l, t), q = curl(p.x, p.y, p.dir + s * 1.2, 24, 0, -s, 1, 8), z = q[q.length - 1]; ink(g, q, shade(c, -0.12), 1.1); dot(g, z[0], z[1], 3.9, mix(c, c1, 0.25)); }
  };
  const P5 = sateen(5, 2, w, h);
  P5.forEach((p, i) => put(b, [p[0] + w * 0.1, p[1] + h * 0.1], 150, [0.9, -0.5, 0.35, -1, 0.1][i], u, (g) => sprig(g, 11, far, i % 2 ? 0.9 : -0.9, false), i % 2 === 1));
  P5.forEach((p, i) => put(b, p, 150, [-0.45, 0.4, -0.12, 0.62, -0.75][i], u, (g) => sprig(g, 12, i % 2 ? mid : c2, i % 2 ? -1 : 0.9, i % 2 === 0), i % 2 === 0));
}
function ferns(b: Board, c1: RGB, c2: RGB) {
  const { w, h } = b, u = Math.min(w, h) / 530, far = mix(c1, c2, 0.3), mid = mix(c1, c2, 0.68);
  const frond = (g: G, c: RGB, k: number) => feather(g, curl(0, 112, UP, 240, k * 0.3, -k * 2.2, 1.4, 34), 24, (t) => 50 * Math.sin(Math.PI * Math.min(1, 0.2 + 0.8 * t)) ** 0.8 * (1 - 0.25 * t), 4.2, 1.1, c, shade(c, -0.15), 1.7, 0.6);
  const P5 = sateen(5, 2, w, h);
  P5.forEach((p, i) => put(b, [p[0] + w * 0.1, p[1] + h * 0.1], 150, [0.8, -0.7, 2.6, -2.2, 0.2][i], u * 0.95, (g) => frond(g, far, i % 2 ? 1 : -1)));
  P5.forEach((p, i) => put(b, p, 150, [-0.4, 0.55, -0.15, 0.75, -0.8][i], u, (g) => frond(g, i % 2 ? mid : c2, i % 2 ? -1 : 1)));
}

// ---------------------------------------------------------------- flowers

/** An open flower of radius 1 with broad petals, seen from the front. */
function bloom(g: G, c: RGB, heart: RGB, n: number, turn: number, seeds: RGB) {
  const petal = (a: number, r: number, k: number, col: RGB) => {
    const out: P[] = [[0, 0]], H = (Math.PI / n) * k;
    for (let i = 0; i <= 18; i++) { const u = i / 9 - 1, rr = r * (1 - 0.16 * Math.abs(u) ** 3 - 0.1 * Math.exp(-((u / 0.2) ** 2))) * (1 - 0.42 * u ** 8); out.push([Math.cos(a + u * H) * rr, Math.sin(a + u * H) * rr]); }
    fill(g, out, col);
    for (const u of [-0.5, -0.2, 0.15, 0.5]) ink(g, [[Math.cos(a + u * H) * r * 0.24, Math.sin(a + u * H) * r * 0.24], [Math.cos(a + u * H * 0.95) * r * 0.66, Math.sin(a + u * H * 0.95) * r * 0.66]], mix(col, heart, 0.35), 0.016);
  };
  for (let i = 0; i < n; i++) petal(turn + (i * TAU) / n, 1, 1.24, i % 2 ? c : shade(c, 0.12));
  for (let i = 0; i < n; i++) petal(turn + ((i + 0.5) * TAU) / n, 0.64, 1.1, shade(c, i % 2 ? 0.2 : 0.3));
  dot(g, 0, 0, 0.2, heart);
  for (let i = 0; i < 12; i++) { const a = (i * TAU) / 12 + turn, r = i % 2 ? 0.3 : 0.25; ink(g, [[Math.cos(a) * 0.12, Math.sin(a) * 0.12], [Math.cos(a) * r, Math.sin(a) * r]], seeds, 0.014); dot(g, Math.cos(a) * r, Math.sin(a) * r, 0.026, seeds); }
}
/** A rose from above, radius 1: petals wound around each other, darker inside. */
function rose(g: G, c: RGB) {
  for (const [n, r, k, o, d] of [[5, 1, 0, 0.1, 0.62], [5, 0.78, -0.12, 0.72, 0.5], [4, 0.56, -0.24, 0.3, 0.38], [3, 0.36, -0.36, 0.9, 0.25]]) {
    for (let i = 0; i < n; i++) { const a = o + (i * TAU) / n, x = Math.cos(a) * r * 0.42, y = Math.sin(a) * r * 0.42; dot(g, x, y, r * d + 0.03, shade(c, k - 0.2)); dot(g, x, y, r * d, shade(c, k + (i % 2 ? 0.06 : 0.16))); }
  }
  ink(g, curl(0.02, 0.02, 0.4, 1.05, 9, 4, 1, 30), shade(c, -0.55), 0.05);
}
const GREEN: RGB = [104, 142, 98];

function floral(b: Board, c1: RGB, c2: RGB) {
  const { w, h } = b, u = Math.min(w, h) / 530, green = mix(GREEN, c1, 0.12), pale = mix(GREEN, c1, 0.5), heart = shade(c2, -0.35), gold = mix([222, 176, 84], c1, 0.1);
  const spray = (g: G, c: RGB, sgn: number) => {
    const l = curl(0, 0, UP + 0.3 * sgn, 118, 0.6 * sgn, 1.6 * sgn, 1, 22);
    ink(g, l, c, 1.9);
    for (let i = 0; i < 6; i++) { const t = 0.3 + i * 0.115, s = i % 2 ? 1 : -1, p = onLine(l, t); leaf(g, curl(p.x, p.y, p.dir + s * 0.85, 34 - 12 * t, 0, -s * 0.6, 1, 12), 6.2, c, mix(c, c1, 0.5), 0, 0.7, 0.95); }
    const e = l[l.length - 1]; g.save(); g.translate(e[0], e[1]); g.rotate(l.length); for (const q of [-0.5, 0, 0.5]) { const k = curl(0, 0, UP + q + sgn, 17, 0, 0, 1, 8), f = lens(4.6, 0.8, 0.5); fill(g, grown(k, f, f), shade(c2, q ? 0.2 : 0.35)); } g.restore();
  };
  const big = [[0.25, 0.25, 0.2], [0.75, 0.75, 1.1]], small = [[0.72, 0.2, 0.5], [0.22, 0.7, 2]];
  for (const [x, y, t] of [...big, ...small]) for (const [a, s] of [[0.5, 1], [-1.35, -1], [2.5, 1]]) put(b, [x * w, y * h], 140, a + t * 0.4, u * (small.some((q) => q[0] === x) ? 0.72 : 1), (g) => spray(g, a > 1 ? pale : green, s));
  for (const [x, y, t] of big) { for (const a of [0.9, 2.1, 4.1, 5.3]) put(b, [x * w, y * h], 90, a + t, u, (g) => leaf(g, curl(0, -18, UP, 62, 0.2, 0.6, 1, 16), 13, green, mix(green, c1, 0.45), 4, 0.7, 0.95)); put(b, [x * w, y * h], 1.1, t, u * 46, (g) => bloom(g, shade(c2, 0.16), heart, 6, 0, gold)); }
  for (const [x, y, t] of small) { for (const a of [1.2, 4.4]) put(b, [x * w, y * h], 60, a + t, u, (g) => leaf(g, curl(0, -10, UP, 40, 0.2, 0.6, 1, 14), 8.5, green, mix(green, c1, 0.45), 3, 0.7, 0.95)); put(b, [x * w, y * h], 1.1, t, u * 27, (g) => bloom(g, shade(c2, 0.34), heart, 5, 0, gold)); }
}
function roses(b: Board, c1: RGB, c2: RGB) {
  const { w, h } = b, u = Math.min(w, h) / 300, green = mix([92, 132, 88], c1, 0.08), vein = mix(green, c1, 0.5);
  const sprig = (x: number, y: number, t: number) => put(b, [x * w, y * h], 62, t, u, (g) => {
    for (const s of [-1, 1]) {
      const l = curl(0, 0, s > 0 ? 0.35 : Math.PI - 0.35, 50, -s * 0.9, -s * 0.5, 1, 16);
      ink(g, l, shade(green, -0.15), 1.1);
      for (const [v, q] of [[0.55, 1], [0.72, -1]]) { const p = onLine(l, v); leaf(g, curl(p.x, p.y, p.dir + q * 0.8, 17, 0, -q * 0.5, 1, 10), 4.2, green, vein, 3, 0.65, 0.9); }
      const e = l[l.length - 1], d = onLine(l, 0.99).dir;
      for (const q of [-0.45, 0.45, 0]) fill(g, grown(curl(e[0], e[1], d + q, 10.5, 0, 0, 1, 8), lens(3.1, 0.7, 0.5), lens(3.1, 0.7, 0.5)), shade(c2, q ? 0.05 : 0.25));
      leaf(g, curl(s * 10, 8, s > 0 ? 0.95 : Math.PI - 0.95, 27, 0, -s * 0.5, 1, 12), 7, green, vein, 4, 0.65, 0.9);
    }
    g.save(); g.scale(21, 21); rose(g, c2); g.restore();
  });
  sprig(0.25, 0.25, -0.15); sprig(0.75, 0.75, 0.2);
  for (const [x, y, t] of [[0.75, 0.25, 0.5], [0.25, 0.75, -0.6]]) put(b, [x * w, y * h], 24, t, u, (g) => {
    const l = curl(-13, 9, -0.5, 30, -0.5, 0.6, 1, 12); ink(g, l, shade(green, -0.15), 1);
    for (const [v, q] of [[0.25, 1], [0.45, -1], [0.65, 1]]) { const p = onLine(l, v); leaf(g, curl(p.x, p.y, p.dir + q * 0.8, 11, 0, -q * 0.5, 1, 8), 2.7, green, undefined, 0, 0.65, 0.9); }
    const e = l[l.length - 1]; for (const q of [-0.5, 0.5, 0]) fill(g, grown(curl(e[0], e[1], -0.5 + q, 9, 0, 0, 1, 8), lens(2.8, 0.7, 0.5), lens(2.8, 0.7, 0.5)), shade(c2, q ? 0.12 : 0.34));
  });
}
function blossom(b: Board, c1: RGB, c2: RGB) {
  const { w, h } = b, u = Math.min(w, h) / 640, r = rng(37);
  const branch = (x: number, y: number, t: number, flip: boolean, far = 0) => {
    const c = (q: RGB) => mix(q, c1, far), wood = c(mix([92, 70, 58], c1, 0.12)), petal = c(shade(c2, 0.3)), heart = c(shade(c2, -0.32)), gold = c([226, 184, 96]);
    // (The same branch has to come out wherever it crosses an edge, so its chances are drawn once.)
    const main = curl(-250, 60, -0.1, 520, -0.9, 0.7, 1, 40), twigs = Array.from({ length: 9 }, (_, i) => { const v = 0.1 + i * 0.1, p = onLine(main, v), s = i % 2 ? 1 : -1, len = 44 + r() * 52; return { l: curl(p.x, p.y, p.dir + s * (0.55 + r() * 0.35), len, s * -0.9, s * 0.3, 1, 14), v }; });
    const flowers = [...twigs.flatMap(({ l }) => [{ p: l[l.length - 1], s: 15 + r() * 5, o: 1 }, ...(r() > 0.35 ? [{ p: [l[8][0] + (r() - 0.5) * 22, l[8][1] + (r() - 0.5) * 22] as P, s: 11 + r() * 4, o: 1 }] : []), { p: [l[11][0] + (r() - 0.5) * 34, l[11][1] + (r() - 0.5) * 34] as P, s: 5.2, o: 0 }]), ...[0.18, 0.38, 0.62, 0.86].map((v) => { const p = onLine(main, v); return { p: [p.x + (r() - 0.5) * 12, p.y + (r() - 0.5) * 12] as P, s: 14 + r() * 5, o: 1 }; })].map((f) => ({ ...f, a: r() * TAU, k: r() }));
    put(b, [x * w, y * h], 300, t, u, (g) => {
      const f: Width = (v) => 4.6 - 3.5 * v; fill(g, grown(main, f, f), wood); ink(g, main.slice(0, 30).map(([a, c]) => [a, c - 1.4] as P), shade(wood, 0.22), 0.9);
      for (const { l, v } of twigs) { const q: Width = (z) => (2.5 - 1.2 * v) * (1 - 0.65 * z); fill(g, grown(l, q, q), wood); }
      for (const q of flowers) {
        g.save(); g.translate(q.p[0], q.p[1]); g.rotate(q.a); g.scale(q.s, q.s);
        if (q.o) {
          for (let i = 0; i < 5; i++) { const a = (i * TAU) / 5, k = curl(Math.cos(a) * 0.08, Math.sin(a) * 0.08, a, 0.95, 0, 0, 1, 10), z = lens(0.42, 0.75, 0.38); fill(g, grown(k, z, z), shade(petal, (i % 2 ? 0.12 : 0) + q.k * 0.3)); ink(g, [[Math.cos(a) * 0.16, Math.sin(a) * 0.16], [Math.cos(a) * 0.55, Math.sin(a) * 0.55]], mix(petal, heart, 0.4), 0.03); }
          dot(g, 0, 0, 0.17, heart);
          for (let i = 0; i < 9; i++) { const a = (i * TAU) / 9 + 0.3; ink(g, [[0, 0], [Math.cos(a) * 0.36, Math.sin(a) * 0.36]], mix(heart, petal, 0.3), 0.022); dot(g, Math.cos(a) * 0.38, Math.sin(a) * 0.38, 0.042, gold); }
        } else { dot(g, 0, 0, 1, c(shade(c2, 0.08))); dot(g, 0.2, -0.25, 0.55, petal); }
        g.restore();
      }
    }, flip);
  };
  // (Pale branches behind, so that the paper between the others is not empty.)
  branch(0.84, 0.3, 0.5, true, 0.68); branch(0.34, 0.8, 0.42, true, 0.68);
  branch(0.3, 0.27, -0.28, false); branch(0.8, 0.78, -0.42, false);
}

// ---------------------------------------------------------------- small patterns

function dots(b: Board, c2: RGB) {
  const n = 4, r = b.w / 70;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) dot(b.g, ((i + (j % 2 ? 0.75 : 0.25)) * b.w) / n, ((j + 0.5) * b.h) / n, r, c2);
}
function kids(b: Board, c1: RGB, c2: RGB) {
  const { w, h } = b, u = Math.min(w, h) / 400, cols: RGB[] = [c2, [94, 154, 214], [233, 109, 125], [120, 190, 120]], r = rng(5);
  sateen(10, 3, w, h).forEach((p, i) => {
    const R = (11 + r() * 8) * u, c = cols[i % 4], q: P = [p[0] + (r() - 0.5) * w * 0.03, p[1] + (r() - 0.5) * h * 0.03];
    put(b, q, 1.1, r() * 1.2 - 0.6, R, (g) => {
      if (i % 3 === 2) { dot(g, 0, 0, 0.66, c); dot(g, -0.2, -0.22, 0.16, mix(c, c1, 0.5)); return; }
      // A star with soft points.
      g.fillStyle = g.strokeStyle = css(c); g.lineWidth = 0.22; g.lineJoin = 'round'; g.beginPath();
      for (let a = 0; a < 10; a++) { const k = a % 2 ? 0.46 : 0.9, t = UP + (a * Math.PI) / 5; g.lineTo(k * Math.cos(t), k * Math.sin(t)); }
      g.closePath(); g.fill(); g.stroke();
    });
  });
  for (const p of sateen(10, 3, w, h)) put(b, [p[0] + w * 0.15, p[1] + h * 0.05], 3, 0, u, (g) => dot(g, 0, 0, 2.6, mix(c1, c2, 0.5)));
}

/** Draws a wallpaper of this file over one repeat of w × h mm; false for any other pattern. */
export function paper61(x: Ctx, w: number, h: number): boolean {
  const draw = ({ 'wp-damask': damask, 'wp-luxury': deco, 'wp-tropical': tropical, 'wp-palms': palms, 'wp-leaves': leaves, 'wp-ferns': ferns, 'wp-floral': floral, 'wp-roses': roses, 'wp-blossom': blossom, 'wp-kids': kids, 'wp-minimal': (b: Board, _: RGB, c2: RGB) => dots(b, c2) } as Partial<Record<string, (b: Board, c1: RGB, c2: RGB) => void>>)[x.s.pattern];
  if (!draw) return false;
  x.g.save(); x.g.scale(x.W / w, x.H / h);
  draw({ g: x.g, w, h }, x.c1, x.c2);
  x.g.restore();
  return true;
}
