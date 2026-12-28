// Version 6.1: detailed bathroom fittings: china with thin rims and soft curves, tubs with a sloping back and a drain,
// showers with hinged glass, rails and a rain head, vanity units with drawers, real bowls and taps, a lit mirror, a
// heated rail with towels. Each stays inside its item's box and keeps the outline its plan and elevations show.

import * as THREE from 'three';
import { basinOutline, type P2 } from '../../building/fixtures';
import { BOARD, GAP } from '../../building/kitchen61';
import { ball, bendPath, block, cyl, knob, lathe, loft, rbox, rod, slab, sweep } from './kit';
import { ceramicMat, fabricMat, matteMat, mirrorMat, polishedMat } from './mats';
import { frontBoard, grip, lift, tapOn, type Adds } from './kitchen61';
import { tapShape } from './taps61';
import { thinGlass } from '../pbr';
import { rng } from '../noise';
import type { Ctx, Model } from './living';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type Mat = THREE.Material;
type P3 = [number, number, number];
const pw = (v: number, p: number) => Math.sign(v) * Math.pow(Math.abs(v), 2 / p);
/** A closed ring: p = 2 is an ellipse, higher is squarer; cx, cy = its middle. */
const ring = (a: number, b: number, z: number, p = 2, cx = 0, cy = 0, n = 64): P3[] => Array.from({ length: n }, (_, i) => { const t = (i / n) * Math.PI * 2; return [cx + a * pw(Math.cos(t), p), cy + b * pw(Math.sin(t), p), z]; });
/** The outline of a lavatory: long and round at the front, short and squarer at the back. */
const egg = (a: number, front: number, back: number, z: number, cy: number, n = 60): P3[] => Array.from({ length: n }, (_, i) => { const t = (i / n) * Math.PI * 2, s = Math.sin(t); return [a * pw(Math.cos(t), 2.25), cy + (s < 0 ? front * pw(s, 2.05) : back * pw(s, 3.4)), z]; });

/** A chrome waste in the floor of a bowl. */
const drain = (b: Adds, x: number, y: number, z: number, r = 30) => b.add(polishedMat(), lathe(x, y, [[r, z], [r - 1.5, z + 2.4], [r * 0.72, z + 2.8], [r * 0.7, z + 1], [r * 0.62, z + 1], [r * 0.6, z + 5], [0.1, z + 6.4]], 28));

/** Seat and lid, closed: two thin layers with a shadow between them. */
function lid(b: Adds, m: Mat, a: number, front: number, back: number, cy: number, z: number) {
  const layer = (k: number, z0: number, z1: number, r: number) => loft([egg(a - k, front - k, back - k, z0, cy), egg(a - k, front - k, back - k, z1 - r, cy), egg(a - k - r * 0.35, front - k - r * 0.35, back - k - r * 0.35, z1 - r * 0.35, cy), egg(a - k - r, front - k - r, back - k - r, z1, cy), egg((a - k) * 0.5, (front - k) * 0.5, (back - k) * 0.5, z1 + 1, cy), egg(0.5, 0.5, 0.5, z1 + 1.4, cy)]);
  b.add(m, layer(2, z + 2, z + 15, 5), layer(0, z + 17, z + 34, 9));
  b.add(polishedMat(), ...[-1, 1].map((s) => cyl(s * a * 0.42, cy + back - 14, 10, z, z + 19, 16)));
}

const toilet: Model = (c) => {
  const { w, d, h, m, b } = c, cer = ceramicMat(m.color(1)), a = w / 2, T = 172, cy = -d / 2 + 290, back = d / 2 - T + 34 - cy, rim = 392;
  b.add(cer, loft([egg(a * 0.6, 190, back, 0, cy), egg(a * 0.62, 194, back, 10, cy), egg(a * 0.6, 188, back, 60, cy), egg(a * 0.62, 196, back, 170, cy), egg(a * 0.76, 232, back, 268, cy), egg(a * 0.93, 272, back, 338, cy), egg(a * 0.99, 288, back, rim - 16, cy), egg(a, 290, back, rim - 6, cy), egg(a - 6, 284, back - 6, rim, cy), egg(a * 0.6, 170, back * 0.5, rim, cy)]));
  lid(b, ceramicMat('#fdfdfc'), a, 290, back - 26, cy, rim);
  // The cistern leans on the bowl; its lid stands out a little, with a double button.
  b.add(cer, loft([ring(a * 0.8, T / 2 - 16, rim - 30, 7, 0, d / 2 - T / 2 + 6), ring(a * 0.86, T / 2 - 9, rim + 40, 7, 0, d / 2 - T / 2 + 4), ring(a * 0.95, T / 2 - 6, h - 40, 7, 0, d / 2 - T / 2 + 2), ring(a * 0.95, T / 2 - 6, h - 27, 7, 0, d / 2 - T / 2 + 2)]));
  b.add(cer, loft([ring(a * 0.93, T / 2 - 8, h - 27, 7, 0, d / 2 - T / 2 + 2), ring(a - 1, T / 2 - 1, h - 26, 7, 0, d / 2 - T / 2), ring(a - 1, T / 2 - 1, h - 9, 7, 0, d / 2 - T / 2), ring(a - 4, T / 2 - 4, h - 2.5, 7, 0, d / 2 - T / 2), ring(a - 12, T / 2 - 12, h - 0.6, 7, 0, d / 2 - T / 2), ring(1, 1, h - 0.4, 7, 0, d / 2 - T / 2)]));
  b.add(polishedMat(), lathe(0, d / 2 - T / 2, [[25, h - 1], [25, h + 1.5], [22, h + 2], [21, h + 4], [0.1, h + 4]], 32)); b.add(matteMat('#5f666d', 0.4), block(-1, d / 2 - T / 2 - 21, h + 4, 1, d / 2 - T / 2 + 21, h + 4.3));
};

const toiletWall: Model = (c) => {
  const { w, d, h, m, b } = c, cer = ceramicMat(m.color(1)), a = w / 2, wall = d / 2 - 150, front = 215, cy = -d / 2 + front, back = wall - cy, rim = 398;
  b.add(m.slot(2), rbox(-a - 100, wall, 0, a + 100, d / 2, h + 300, 2, 1));
  b.add(cer, loft([egg(a * 0.42, 60, back, 226, cy), egg(a * 0.62, 108, back, 230, cy), egg(a * 0.8, 160, back, 262, cy), egg(a * 0.94, 198, back, 320, cy), egg(a * 0.99, 213, back, rim - 18, cy), egg(a, 215, back, rim - 6, cy), egg(a - 6, 209, back, rim, cy), egg(a * 0.6, 130, back * 0.6, rim, cy)]), loft([egg(a * 0.42, 60, back, 226, cy), egg(1, 1, 1, 226, cy)].reverse()));
  lid(b, ceramicMat('#fdfdfc'), a, 215, back - 30, cy, rim);
  // The flush plate in the wall.
  b.add(polishedMat(), rbox(-110, wall - 7, h + 100, 110, wall + 2, h + 250, 5, 2)); b.add(matteMat('#b9bfc5', 0.25), rbox(-92, wall - 9.5, h + 118, 24, wall - 5, h + 232, 4, 2), rbox(32, wall - 9.5, h + 118, 92, wall - 5, h + 232, 4, 2));
};

/** A bowl of china going down from an outline at height z. */
function chinaBowl(b: Adds, m: Mat, o: P2[], z: number, depth: number) {
  const xs = o.map((q) => q[0]), ys = o.map((q) => q[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, k = (s: number): P2[] => o.map(([x, y]) => [cx + (x - cx) * s, cy + (y - cy) * s]);
  b.add(m, loft([lift(o, z), lift(k(0.985), z - 3), lift(k(0.955), z - depth * 0.3), lift(k(0.87), z - depth * 0.68), lift(k(0.7), z - depth * 0.9), lift(k(0.42), z - depth * 0.985), lift(k(0.12), z - depth)]));
  drain(b, cx, cy, z - depth, 24);
}

const basin: Model = (c) => {
  const { w, d, h, m, b } = c, cer = ceramicMat(m.color(1)), A = w / 2, B = d / 2, y0 = -24, ia = A - 26, ib = B - 52, p = 4.6;
  b.add(cer, loft([ring(A * 0.62, B * 0.6, 0, p, 0, B * 0.3), ring(A * 0.8, B * 0.8, h * 0.12, p, 0, B * 0.14), ring(A * 0.94, B * 0.94, h * 0.42, p, 0, B * 0.03), ring(A, B, h * 0.72, p), ring(A, B, h - 9, p), ring(A - 2.5, B - 2.5, h - 2.5, p), ring(A - 8, B - 8, h, p), ring(ia + 6, ib + 6, h, p, 0, y0), ring(ia, ib, h - 5, p, 0, y0), ring(ia - 8, ib - 7, h * 0.6, p, 0, y0), ring(ia - 30, ib - 26, h * 0.3, p, 0, y0), ring(ia * 0.62, ib * 0.6, h * 0.17, 3.4, 0, y0), ring(26, 26, h * 0.14, 2, 0, y0)]));
  drain(b, 0, y0, h * 0.14, 24); b.add(polishedMat(), lathe(0, 0, [[11, 0], [11, 2], [8, 2.6], [7.4, 0.6], [0.1, 0.4]], 20).rotateX(Math.PI / 2).translate(0, y0 + ib - 5, h * 0.68));
  tapOn(b, polishedMat(), 'basin', 0, B - 34, h);
};

/** The inside of a tub: a steep end at the drain, a slope to lean on at the other. */
function tubInside(a: number, bb: number, z: number, floor: number, p: number): P3[][] {
  const D = z - floor, at = (t: number, l: number, s: number, q: number) => ring(a - l / 2 - s / 2, bb - q, z - D * t, p, l / 2 - s / 2);
  return [ring(a, bb, z, p), at(0.03, 6, 5, 4), at(0.25, 44, 14, 14), at(0.6, 128, 32, 34), at(0.86, 210, 58, 62), at(0.96, 262, 96, 96), at(1, 330, 150, 138), ring(34, 34, floor - 1, 2, a - 190)];
}
/** Waste, overflow and its ring. */
function tubMetal(b: Adds, a: number, z: number, floor: number) { drain(b, a - 190, 0, floor - 1, 34); b.add(polishedMat(), lathe(0, 0, [[34, 0], [34, 7], [30, 10], [0.1, 10.6]], 32).rotateY(-Math.PI / 2).translate(a - 12, 0, z - (z - floor) * 0.3)); }

const bathtub: Model = (c) => {
  const { w, d, h, m, b } = c, cer = ceramicMat(m.color(1)), A = w / 2, B = d / 2, ia = A - 58, ib = B - 58, floor = 96, box: P2[] = [[-A, -B], [A, -B], [A, B], [-A, B]];
  b.add(cer, rbox(-A + 6, -B + 6, 0, A - 6, -B + 26, h - 20, 2, 1), block(-A + 6, -B + 20, 0, -A + 24, B - 1, h - 20), block(A - 24, -B + 20, 0, A - 6, B - 1, h - 20), block(-A + 20, B - 14, 0, A - 20, B - 1, h - 20));
  b.add(cer, slab(box, h - 34, h, [ring(ia, ib, 0, 7).map(([x, y]) => [x, y] as P2)], 9), loft(tubInside(ia + 7, ib + 7, h - 2, floor, 7)));
  tubMetal(b, ia, h, floor);
};

const bathFree: Model = (c) => {
  const { w, d, h, m, b } = c, cer = ceramicMat(m.color(1)), A = w / 2, B = d / 2, feet = c.opt.feet !== 'floor', z0 = feet ? 60 : 0, H = h - z0, p = 2.3, floor = z0 + Math.min(110, H * 0.24);
  const out = feet ? [ring(A * 0.34, B * 0.34, z0, p), ring(A * 0.62, B * 0.6, z0 + 8, p), ring(A * 0.8, B * 0.78, z0 + H * 0.16, p), ring(A * 0.92, B * 0.91, z0 + H * 0.46, p), ring(A * 0.955, B * 0.945, z0 + H * 0.8, p), ring(A * 0.965, B * 0.95, h - 24, p), ring(A * 0.99, B * 0.975, h - 20, p), ring(A, B, h - 10, p), ring(A * 0.99, B * 0.98, h - 1.5, p), ring(A * 0.97, B * 0.945, h, p)]
    : [ring(A * 0.8, B * 0.74, 0, p), ring(A * 0.82, B * 0.765, 8, p), ring(A * 0.87, B * 0.84, H * 0.35, p), ring(A * 0.945, B * 0.93, H * 0.72, p), ring(A * 0.99, B * 0.985, h - 16, p), ring(A, B, h - 7, p), ring(A - 3, B - 3, h - 1.5, p), ring(A - 8, B - 8, h, p)];
  const ia = A - (feet ? 44 : 22), ib = B - (feet ? 44 : 22);
  b.add(cer, loft([...out, ...tubInside(ia, ib, h - 0.5, floor, p + 0.4)])); tubMetal(b, ia - 26, h, floor);
  if (feet) for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = (sx * w) / 3, y = (sy * d) / 4, g = m.fixed('gold');
    b.add(g, sweep([V(x - sx * 26, y - sy * 34, z0 + 70), V(x - sx * 6, y - sy * 8, z0 + 34), V(x + sx * 8, y + sy * 10, 34), V(x + sx * 10, y + sy * 14, 20)], [17, 19, 12, 10], 12), ball(x + sx * 10, y + sy * 14, 15, 18, 18, 15, 18));
  }
};

const bathCorner: Model = (c) => {
  const { w, d, h, m, b } = c, cer = ceramicMat(m.color(1)), N = 40, k = w / d, floor = 96;
  const O: P2[] = [[-w / 2, d / 2], ...Array.from({ length: N + 1 }, (_, i): P2 => { const a = -Math.PI / 2 + (i * Math.PI) / 2 / N; return [-w / 2 + Math.cos(a) * d * k, d / 2 + Math.sin(a) * d]; })];
  // The bowl is an oval across the corner.
  const turn = (q: P3[]): P3[] => q.map(([x, y, z]) => { const s = Math.SQRT1_2; return [-w / 2 + (0.43 * d + (x - y) * s) * k, d / 2 - 0.43 * d + (x + y) * s, z]; }), a = d * 0.45, bb = d * 0.29, I = turn(ring(a, bb, 0, 2.5)).map(([x, y]) => [x, y] as P2);
  b.add(cer, slab(O.map(([x, y]): P2 => [-w / 2 + (x + w / 2) * 0.99, d / 2 + (y - d / 2) * 0.99]), 0, h - 28, [I], 0.5), slab(O, h - 32, h, [I], 9), loft(tubInside(a + 7, bb + 7, h - 2, floor, 2.5).map(turn)));
  const [dx, dy] = turn([[a - 190, 0, 0]])[0]; drain(b, dx, dy, floor - 1, 34);
};

/** The column of a shower on the wall y: a mixer, a rail with a hand shower and a rain head. */
function showerSet(b: Adds, m: Mat, x: number, wall: number, h: number, out: number) {
  const y = wall - 52, zm = Math.min(1080, h * 0.54), top = h - 60, head = V(x, Math.max(wall - out, wall - 460), top);
  b.add(m, rod(V(x - 135, y, zm), V(x + 135, y, zm), 21, 24), ...[-1, 1].flatMap((s) => [rod(V(x + s * 137, y, zm), V(x + s * 178, y, zm), 23, 24), knob(x + s * 74, wall, zm, [[28, 0], [28, 4], [18, 10], [15, 32], [15, 50]], 24)]));
  b.add(m, sweep(bendPath([V(x, y, zm + 14), V(x, y, top), head.clone().setZ(top), head.clone().setZ(top - 26)], [46, 18], 8), 11, 16), lathe(head.x, head.y, [[14, top - 22], [18, top - 28], [112, top - 34], [114, top - 40], [112, top - 44]], 44), knob(x, wall, zm + (top - zm) * 0.86, [[17, 0], [15, 6], [9, 10], [9, 48]], 20));
  b.add(matteMat('#8d949a', 0.5), lathe(head.x, head.y, [[111, top - 43.6], [0.1, top - 43]], 40));
  const zs = zm + (top - zm) * 0.46;
  b.add(m, rbox(x - 18, y - 30, zs - 16, x + 18, y + 16, zs + 16, 6, 2), sweep([V(x, y - 34, zs - 120), V(x, y - 38, zs), V(x, y - 48, zs + 70), V(x, y - 74, zs + 108)], [9, 11, 11, 14], 14), lathe(0, 0, [[14, 0], [48, 12], [50, 18], [48, 24], [0.1, 24]], 32).rotateX(Math.PI * 0.72).translate(x, y - 72, zs + 112));
  b.add(matteMat('#a4abb1', 0.35), sweep(Array.from({ length: 29 }, (_, i) => { const t = i / 28; return V(x + 62 * Math.sin(Math.PI * t), y - 34 + 28 * t, zs - 118 - 330 * Math.sin(Math.PI * t) * (1 - t * 0.35) + (zm - 24 - zs + 118) * t); }), 7, 8));
}
const pane = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number) => block(x0, y0, z0, x1, y1, z1);

/** A shower between two walls (behind and on the right): a fixed pane and a hinged door in front, a pane on the left. */
const shower: Model = (c) => {
  const { w, d, h, m, b } = c, met = c.m.material(3) ? m.slot(3) : polishedMat(), gl = thinGlass('clear'), A = w / 2, B = d / 2, t = 8, fix = Math.min(w * 0.36, 460), xd = -A + fix;
  b.add(ceramicMat(m.color(1)), slab([[-A, -B], [A, -B], [A, B], [-A, B]], 0, 34, [[[A - 90, -B + 70], [A - 90, B - 70], [A - 62, B - 70], [A - 62, -B + 70]]], 5), block(-A + 2, -B + 2, 0, A - 2, B - 2, 12)); b.add(polishedMat(), block(A - 88, -B + 72, 12, A - 64, B - 72, 30));
  b.add(gl, pane(-A + 4, -B + 6, xd - 2, -B + 6 + t, 38, h - 4), pane(xd + 2, -B + 6, A - 8, -B + 6 + t, 44, h - 4), pane(-A + 4, -B + 16, -A + 4 + t, B - 4, 38, h - 4));
  b.add(met, rbox(-A, -B + 2, 34, xd, -B + 18, 42, 1.5, 1), rbox(-A, -B + 2, 34, -A + 16, B, 42, 1.5, 1), rbox(-A, B - 14, 34, -A + 16, B, h, 1.5, 1), rbox(-A, -B + 2, h - 14, -A + 14, B, h, 1.5, 1), rbox(-A, -B + 2, h - 14, A, -B + 16, h, 1.5, 1), rbox(A - 12, -B + 2, 34, A, -B + 18, h, 1.5, 1));
  for (const z of [260, h - 300]) b.add(met, rbox(A - 70, -B + 1, z, A - 6, -B + 20, z + 62, 3, 1));
  for (const s of [-1, 1]) b.add(met, sweep(bendPath([V(xd + 60, -B + 10, 880), V(xd + 60, -B + 10 + s * 44, 880), V(xd + 60, -B + 10 + s * 44, 1220), V(xd + 60, -B + 10, 1220)], 16, 5), 8, 12));
  showerSet(b, met, A - 150 > 60 ? A - Math.min(300, w * 0.32) : 0, B, h, d * 0.42);
};

/** A quarter-round shower: curved glass with two sliding doors, open to the corner behind on the right. */
const showerRound: Model = (c) => {
  const { w, d, h, m, b } = c, N = 40, met = polishedMat(), A = w / 2, B = d / 2, P = (a: number, r = 1): P2 => [A + Math.cos(a) * w * r, B + Math.sin(a) * d * r], O: P2[] = [[A, B], ...Array.from({ length: N + 1 }, (_, i) => P(Math.PI + (i * Math.PI) / 2 / N))];
  b.add(ceramicMat(m.color(1)), slab(O, 0, 40, [], 6));
  const sheet = (a0: number, a1: number, r: number, z0: number, z1: number) => { const n = 20, g = new THREE.PlaneGeometry(1, 1, n, 1), q = g.getAttribute('position') as THREE.BufferAttribute; for (let i = 0; i < q.count; i++) { const [x, y] = P(a0 + (a1 - a0) * (q.getX(i) + 0.5), r); q.setXYZ(i, x, y, z0 + (z1 - z0) * (q.getY(i) + 0.5)); } g.computeVertexNormals(); return g; };
  const q = Math.PI / 2, at = (t: number) => Math.PI + q * t, arc = (z: number, r: number, rad: number) => sweep(Array.from({ length: 29 }, (_, i) => { const [x, y] = P(at(0.014 + (0.972 * i) / 28), r); return V(x, y, z); }), rad, 8);
  b.add(thinGlass('clear'), sheet(at(0), at(0.24), 0.99, 46, h - 14), sheet(at(0.76), at(1), 0.99, 46, h - 14), sheet(at(0.2), at(0.5), 0.965, 48, h - 14), sheet(at(0.5), at(0.8), 0.965, 48, h - 14));
  b.add(met, arc(44, 0.98, 9), arc(h - 10, 0.98, 10));
  for (const t of [0.013, 0.24, 0.76, 0.987]) { const [x, y] = P(at(t), 0.985); b.add(met, cyl(x, y, 8, 40, h - 8, 12)); }
  for (const t of [0.485, 0.515]) { const [x, y] = P(at(t), 0.985), [ix, iy] = P(at(t), 0.965); b.add(met, cyl(x, y, 9, 900, 1200, 14), rod(V(x, y, 940), V(ix, iy, 940), 6, 10), rod(V(x, y, 1160), V(ix, iy, 1160), 6, 10)); }
  showerSet(b, met, A - Math.min(300, w * 0.34), B, h, d * 0.42);
};

/** Drawers of a vanity unit: n columns, two rows. y = face. */
function drawers(c: Ctx, x0: number, x1: number, y: number, z0: number, z1: number, n: number, handles: Mat | null) {
  const { b, m } = c, s = m.slot(1), rows = 2, H = (z1 - z0) / rows, W = (x1 - x0) / n;
  for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
    const f = { x0: x0 + W * i + GAP / 2, x1: x0 + W * (i + 1) - GAP / 2, z0: z0 + H * r + GAP / 2, z1: z0 + H * (r + 1) - (handles ? GAP / 2 : 14) };
    frontBoard(b, s, f, y, 'flat');
    if (handles) { const cx = (f.x0 + f.x1) / 2, L = Math.min(200, W * 0.4); grip(b, handles, { x0: cx - L / 2, x1: cx + L / 2, z0: f.z1 - 44, z1: f.z1 - 33, kind: 'bar' }, y); }
  }
  b.add(matteMat('#0c0d0e', 1), block(x0 + 1, y + BOARD + 12, z0 + 1, x1 - 1, y + BOARD + 14, z1 - 1));
}
/** The box of a hanging unit, open above for the bowls. */
function unitBox(c: Ctx, x0: number, x1: number, y: number, yb: number, z0: number, z1: number) { const s = c.m.slot(1); c.b.add(s, block(x0, y, z0, x0 + 18, yb, z1), block(x1 - 18, y, z0, x1, yb, z1), block(x0, y, z0, x1, yb, z0 + 18), block(x0, yb - 10, z0, x1, yb, z1)); }

const basinDouble: Model = (c) => {
  const { w, d, h, m, b } = c, y = -d / 2 + 14, z0 = Math.min(300, h * 0.4), zt = h - 30, bowls = [-1, 1].map((k) => basinOutline((k * w) / 4, -20, Math.max(60, Math.min(w / 4 - 70, 220)), Math.max(60, Math.min(d / 2 - 90, 160)))), cer = ceramicMat(m.color(2));
  unitBox(c, -w / 2, w / 2, y + BOARD, d / 2, z0, zt); drawers(c, -w / 2, w / 2, y, z0, zt, w > 1100 ? 2 : 1, null);
  b.add(m.slot(2), slab([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], zt, h, [...bowls, ...(c.cuts ?? [])], 2.5));
  for (const [i, o] of bowls.entries()) {
    chinaBowl(b, cer, o, h - 1, 140);
    const t = tapShape('basin', { w: 50, d: 150, h: 215 }), x = ((i ? 1 : -1) * w) / 4, put = (g: THREE.BufferGeometry[]) => g.map((q) => q.translate(x, d / 2 - 50 - 45, h));
    b.add(m.slot(3), ...put(t.main)); b.add(matteMat('#1d1f22', 0.5), ...put(t.dark));
  }
};
const vanityCabinet: Model = (c) => {
  const { w, d, h, m, b } = c, y = -d / 2 + 15, z0 = Math.min(330, h * 0.4), zt = h - 30;
  unitBox(c, -w / 2, w / 2, y + BOARD, d / 2, z0, zt); drawers(c, -w / 2, w / 2, y, z0, zt, w > 1000 ? 2 : 1, m.slot(3));
  b.add(m.slot(2), slab([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], zt, h, c.cuts ?? [], 2.5));
};
const basinInset: Model = (c) => {
  const { w, d, m, b } = c, cer = ceramicMat(m.color(1)), o = basinOutline(0, -15, Math.max(60, w / 2 - 30), Math.max(60, d / 2 - 60)), rimO = basinOutline(0, -15, w / 2 - 15, d / 2 - 45);
  const up = (q: P2[], z: number) => lift(q, z), k = (s: number): P2[] => rimO.map(([x, y]) => [x * s, -15 + (y + 15) * s]);
  b.add(cer, loft([up(rimO, 0), up(rimO, 6), up(k(0.99), 9), up(k(0.965), 10), up(o, 8)])); chinaBowl(b, cer, o, 8, 158); tapOn(b, m.slot(2), 'basin', 0, d / 2 - 30, 1);
};

/** A mirror in a thin frame. */
const mirror: Model = (c) => {
  const { w, d, h, m, b } = c, t = 14, f = m.slot(2), y = -d / 2;
  b.add(mirrorMat(), block(-w / 2 + t - 2, y + 4, t - 2, w / 2 - t + 2, y + 8, h - t + 2)); b.add(matteMat('#6d7277', 0.8), block(-w / 2 + t - 2, y + 8, t - 2, w / 2 - t + 2, d / 2, h - t + 2));
  b.add(f, rbox(-w / 2, y, 0, w / 2, d / 2, t, 2, 1), rbox(-w / 2, y, h - t, w / 2, d / 2, h, 2, 1), rbox(-w / 2, y, 0, -w / 2 + t, d / 2, h, 2, 1), rbox(w / 2 - t, y, 0, w / 2, d / 2, h, 2, 1));
};
const mirrorRound: Model = (c) => {
  const { w, d, h, m, b } = c, r = Math.min(w, h) / 2, y = d / 2, at = (g: THREE.BufferGeometry) => g.rotateX(Math.PI / 2).translate(0, y, h / 2);
  b.add(m.slot(2), at(lathe(0, 0, [[r - 16, 8], [r, 8], [r, d - 2], [r - 2, d], [r - 11, d], [r - 13, d - 2], [r - 13, d - 8]], 72))); b.add(mirrorMat(), at(lathe(0, 0, [[r - 12, d - 7], [0.1, d - 7]], 72)));
};
/** A mirror with a band of light around it. */
const mirrorLit: Model = (c) => {
  const { w, d, h, m, b } = c, s = 32;
  b.add(m.fixed('lamp'), rbox(-w / 2, -d / 2 + 4, 0, w / 2, d / 2 - 14, h, 3, 1)); b.add(mirrorMat(), block(-w / 2 + s, -d / 2 + 1, s, w / 2 - s, -d / 2 + 5, h - s)); b.add(matteMat('#d5d9dc', 0.5), block(-w / 2 + 30, d / 2 - 14, 30, w / 2 - 30, d / 2, h - 30));
};

/** Cloth hanging over a bar: down in front and behind. */
export function towel(b: Adds, m: Mat, x0: number, x1: number, y: number, z: number, front: number, back: number, r = 13, t = 9) {
  const path: [number, number][] = [[y - r - t / 2, z - front]];
  for (let i = 1; i < 8; i++) path.push([y - r - t / 2 - Math.sin((i / 8) * Math.PI) * 2, z - front * (1 - i / 8)]);
  for (let i = 0; i <= 8; i++) { const a = Math.PI - (i / 8) * Math.PI; path.push([y + Math.cos(a) * (r + t / 2), z + Math.sin(a) * (r + t / 2)]); }
  for (let i = 1; i <= 8; i++) path.push([y + r + t / 2, z - (back * i) / 8]);
  const n = 5, rings = path.map(([py, pz], i): P3[] => {
    const a = path[Math.max(0, i - 1)], e = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(e[0] - a[0], e[1] - a[1]) || 1, ny = -(e[1] - a[1]) / l, nz = (e[0] - a[0]) / l, out: P3[] = [];
    for (let k = 0; k <= n; k++) { const q = (k / n) * Math.PI - Math.PI / 2; out.push([x1 - t / 2 + Math.cos(q) * (t / 2), py + ny * Math.sin(q) * (t / 2), pz + nz * Math.sin(q) * (t / 2)]); }
    for (let k = 0; k <= n; k++) { const q = (k / n) * Math.PI + Math.PI / 2; out.push([x0 + t / 2 + Math.cos(q) * (t / 2), py + ny * Math.sin(q) * (t / 2), pz + nz * Math.sin(q) * (t / 2)]); }
    return out;
  });
  const end = (q: P3[]): P3[] => { const cx = (x0 + x1) / 2, cy = q.reduce((s, v) => s + v[1], 0) / q.length, cz = q.reduce((s, v) => s + v[2], 0) / q.length; return q.map((v) => [cx + (v[0] - cx) * 0.02, cy + (v[1] - cy) * 0.02, cz]); };
  b.add(m, loft([end(rings[0]), ...rings, end(rings[rings.length - 1])]));
}
const rail: Model = (c) => {
  const { w, d, h, m, b } = c, s = m.slot(1), y = -d / 2 + 15;
  b.add(s, ...[-1, 1].map((q) => cyl(q * (w / 2 - 14), y, 13, 0, h, 18)), ...[-1, 1].flatMap((q) => [ball(q * (w / 2 - 14), y, h, 13, 13, 7, 16), ...[0.12, 0.88].map((t) => rod(V(q * (w / 2 - 14), y, h * t), V(q * (w / 2 - 14), d / 2, h * t), 8, 12))]));
  const at = [0.06, 0.13, 0.2, 0.32, 0.39, 0.46, 0.58, 0.65, 0.72, 0.86, 0.94]; b.add(s, ...at.map((t) => rod(V(-w / 2 + 14, y, h * t), V(w / 2 - 14, y, h * t), 10, 14)));
  const tint = rng(c.seed)() > 0.5 ? '#e9e4da' : '#c9cfc9'; towel(b, fabricMat(tint, 0.96), -w * 0.34, w * 0.3, y, h * 0.94, Math.min(420, h * 0.46), Math.min(300, h * 0.34), 10.5, 8);
};

/** Shelves with rolled towels, bottles and a jar. */
const shelves: Model = (c) => {
  const { w, d, h, m, b } = c, r = rng(c.seed + 3), n = Math.max(2, Math.round(h / 350) + 1), step = (h - 25) / (n - 1);
  for (let i = 0; i < n; i++) {
    const z = step * i; b.add(m.slot(1), rbox(-w / 2, -d / 2, z, w / 2, d / 2, z + 25, 2, 1));
    if (i === n - 1) break;
    const room = step - 25, z0 = z + 25; let x = -w / 2 + 26;
    while (x < w / 2 - 70) {
      const k = r();
      if (k < 0.45 && x + 130 < w / 2) { const R = Math.min(52, room / 3), q = fabricMat(['#ece7dd', '#c8cec7', '#b9a48c'][Math.floor(r() * 3)], 0.96); for (const [ox, oz] of [[R, R], [3 * R + 2, R], [2 * R + 1, R * 2.74]] as const) if (x + ox + R < w / 2) { b.add(q, sweep([V(x + ox, -d / 2 + 14, z0 + oz), V(x + ox, -d / 2 + 18, z0 + oz), V(x + ox, d / 2 - 14, z0 + oz)], [R - 4, R, R], 20)); b.add(matteMat('#a89c8a', 0.95), ...[0.3, 0.6].map((s) => { const g = new THREE.TorusGeometry(R * s, 0.9, 4, 24); g.rotateX(Math.PI / 2); g.translate(x + ox, -d / 2 + 13.8, z0 + oz); return g; })); } x += 4 * R + 26; }
      else { const g = ['#d9c7a8', '#7f9a8c', '#f1eee7', '#3a3f45'][Math.floor(r() * 4)], R = 26 + r() * 10, H = Math.min(room - 30, 120 + r() * 60); b.add(ceramicMat(g), lathe(x + R, 0, [[R, z0], [R, z0 + H * 0.74], [R * 0.86, z0 + H * 0.82], [R * 0.36, z0 + H * 0.86], [0.1, z0 + H * 0.86]], 24)); b.add(polishedMat(), cyl(x + R, 0, R * 0.3, z0 + H * 0.86, z0 + H * 0.95, 14), rbox(x + R - 6, -34, z0 + H * 0.95, x + R + 6, 8, z0 + H, 3, 1)); x += 2 * R + 22; }
    }
  }
};

export const BATH61: Record<string, Model> = {
  toilet, 'toilet-wall': toiletWall, basin, bathtub, 'bath-free': bathFree, 'bath-corner': bathCorner, shower, 'shower-rect': shower, 'shower-corner': showerRound,
  'basin-double': basinDouble, 'vanity-cabinet': vanityCabinet, 'basin-inset': basinInset, mirror, 'mirror-round': mirrorRound, 'mirror-lit': mirrorLit, 'towel-rail': rail, 'bath-shelves': shelves,
};
export const CUTTABLE_BATH = ['vanity-cabinet', 'basin-double'];
