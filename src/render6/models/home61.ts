// Version 6.1: detailed models of the living room, bedroom and office items that had only a simple shape: a U-shaped
// sofa, a fireplace with logs and flames, a display cabinet, wardrobes and a walk-in closet with clothes, desks, a
// monitor, lamps. Each stays inside its item's box and keeps the outline its plan and elevations show.

import * as THREE from 'three';
import { BOARD, GAP } from '../../building/kitchen61';
import { ball, bendPath, block, cushion, cyl, lathe, loft, rbox, rod, slab, sweep, tube } from './kit';
import { emberMat, fabricMat, glowMat, ironMat, lacquerMat, matteMat, metalMat, polishedMat, screenMat } from './mats';
import { dishes, frontBoard, type Adds } from './kitchen61';
import { artMaterial, books, tone, type Model } from './living';
import { thinGlass } from '../pbr';
import { rng } from '../noise';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type Mat = THREE.Material;
type P2 = [number, number];
type P3 = [number, number, number];

// ---------------------------------------------------------------- living room

/** Seats along three sides, open in front. */
const sofaU: Model = (c) => {
  const { w, d, h, m, b } = c, fab = m.slot(1), base = m.isFabric(2) ? m.slot(2) : fab, D = Math.min(900, w * 0.3, d * 0.45), B = 200, top = Math.min(440, h * 0.55), leg = 95;
  for (const sx of [-1, 1]) for (const y of [-d / 2 + 60, 0, d / 2 - 60]) b.add(metalMat('#2a2c2f', 0.4), cyl(sx * (w / 2 - 60), y, 13, 0, leg + 8, 14), cyl(sx * (w / 2 - D + 50), Math.min(y, d / 2 - D - 40), 13, 0, leg + 8, 14));
  b.add(base, cushion(-w / 2, d / 2 - D, leg, w / 2, d / 2, top - 125, 0.04, 36), cushion(-w / 2, -d / 2, leg, -w / 2 + D, d / 2 - D + 24, top - 125, 0.04, 36), cushion(w / 2 - D, -d / 2, leg, w / 2, d / 2 - D + 24, top - 125, 0.04, 36));
  // Low backs behind, loose cushions leaning on them.
  const H = h * 0.84;
  b.add(base, cushion(-w / 2, d / 2 - B, top - 135, w / 2, d / 2, H, 0.06, 55), cushion(-w / 2, -d / 2, top - 135, -w / 2 + B, d / 2 - B + 20, H, 0.06, 55), cushion(w / 2 - B, -d / 2, top - 135, w / 2, d / 2 - B + 20, H, 0.06, 55));
  const run = w - 2 * D, n = Math.max(1, Math.round(run / 850)), side = d - D - 24, k = Math.max(1, Math.round(side / 850)), t = 230, hc = Math.min(430, h - top - 58);
  const back = (cx: number, cy: number, len: number, ang: number) => { const g = cushion(-len / 2 + 4, -t / 2, -hc / 2, len / 2 - 4, t / 2, hc / 2, 0.26, 78); g.rotateX(-0.2); g.rotateZ(ang); g.translate(cx, cy, top + hc / 2 - 16); b.add(fab, g); };
  for (let i = 0; i < n; i++) { const L = run / n, x = -run / 2 + L * i; b.add(fab, cushion(x + 3, d / 2 - D + 16, top - 130, x + L - 3, d / 2 - B + 12, top, 0.2, 52)); back(x + L / 2, d / 2 - B - 88, L, 0); }
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -w / 2 + B - 12 : w / 2 - D + 16, x1 = s < 0 ? -w / 2 + D - 16 : w / 2 - B + 12;
    b.add(fab, cushion(x0, d / 2 - D + 16, top - 130, x1, d / 2 - B + 12, top, 0.2, 52));
    for (let i = 0; i < k; i++) { const L = side / k, y = -d / 2 + 20 + L * i; b.add(fab, cushion(x0, y + 3, top - 130, x1, y + L - 3, top, 0.2, 52)); back(s * (w / 2 - B - 88), y + L / 2, L, s * Math.PI / 2 * -1); }
    back(s * (w / 2 - B - 330), d / 2 - B - 88, 560, 0);
    const q = Math.min(215, (h - top) * 0.51), p = cushion(-q, -58, -q, q, 58, q, 0.46, q * 0.43); p.rotateX(-0.42); p.rotateZ(s * -1.1); p.translate(s * (w / 2 - B - 270), d / 2 - B - 330, top + q * 0.91); b.add(fabricMat(tone(m.color(1), s < 0 ? 0.16 : -0.14)), p);
  }
};

/** Flames: tongues of light that stand among the logs, brighter inside. */
function flames(b: Adds, x0: number, x1: number, y: number, z: number, H: number, r: () => number) {
  const n = Math.max(4, Math.round((x1 - x0) / 62)), out = emberMat('#ff7a1f', 0.75), inn = emberMat('#ffc766', 1.7);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t + (r() - 0.5) * 26, hh = H * (0.42 + 0.58 * Math.sin(Math.PI * t)) * (0.72 + r() * 0.5), R = 17 + r() * 13, a = r() * 6.28, lean = (r() - 0.5) * 34, yy = y + (r() - 0.5) * 70;
    const tongue = (k: number, up: number) => sweep(Array.from({ length: 9 }, (_, j) => { const s = j / 8; return V(x + Math.sin(a + s * 4.2) * 11 * s + lean * s * s, yy + Math.cos(a + s * 3.4) * 9 * s, z + hh * up * s); }), Array.from({ length: 9 }, (_, j) => { const s = j / 8; return Math.max(0.4, R * k * Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, s + 0.06), 0.62)), 0.9)); }), 10);
    b.add(out, tongue(1, 1)); b.add(inn, tongue(0.56, 0.62));
  }
}
const fireplace: Model = (c) => {
  const { w, d, h, m, b } = c, s1 = m.slot(1), f = -d / 2 + 60, xi = w / 2 - 300, zi = h - 380, r = rng(c.seed + 5), dark = m.slot(2);
  // Hearth, posts with a sunk panel, the lintel and a stepped mantel.
  b.add(s1, rbox(-w / 2, -d / 2, 0, w / 2, d / 2, 120, 6, 2), rbox(-w / 2, f, 120, -xi, d / 2, h - 120, 3, 1), rbox(xi, f, 120, w / 2, d / 2, h - 120, 3, 1), rbox(-xi, f, zi, xi, d / 2, h - 120, 3, 1));
  for (const s of [-1, 1]) b.add(s1, rbox(s * (w / 2 - 150) - 104, f - 12, 175, s * (w / 2 - 150) + 104, f + 4, h - 176, 5, 2)); b.add(s1, rbox(-xi + 46, f - 12, zi + 50, xi - 46, f + 4, h - 176, 5, 2));
  b.add(s1, rbox(-w / 2 - 22, f - 22, h - 120, w / 2 + 22, d / 2, h - 88, 7, 2), rbox(-w / 2 - 42, f - 42, h - 90, w / 2 + 42, d / 2, h - 56, 9, 3), rbox(-w / 2 - 60, -d / 2, h - 58, w / 2 + 60, d / 2, h, 7, 2));
  // The firebox: dark brick courses, a grate with logs, embers and fire.
  const brick = matteMat('#2b2927', 0.95), y1 = d / 2 - 14, z0 = 120, zt = zi;
  b.add(dark, block(-xi, y1 - 6, z0, xi, y1, zt), block(-xi, f + 8, z0, -xi + 14, y1, zt), block(xi - 14, f + 8, z0, xi, y1, zt), block(-xi, f + 8, zt - 12, xi, y1, zt));
  for (let i = 0; i * 74 < zt - z0 - 20; i++) for (let j = -1; j * 226 < 2 * xi; j++) { const x = -xi + 16 + j * 226 + (i % 2) * 113, a = Math.max(-xi + 16, x), e = Math.min(xi - 16, x + 220); if (e - a > 20) b.add(brick, rbox(a, y1 - 18, z0 + i * 74 + 3, e, y1 - 4, Math.min(zt - 12, z0 + i * 74 + 71), 3, 1)); }
  b.add(dark, rbox(-xi, f - 6, z0, -xi + 16, f + 10, zt, 2, 1), rbox(xi - 16, f - 6, z0, xi, f + 10, zt, 2, 1), rbox(-xi, f - 6, zt - 16, xi, f + 10, zt, 2, 1));
  const L = Math.min(xi * 1.25, w * 0.32), yc = (f + y1) / 2 + 6, g = ironMat(); for (let i = 0; i < 7; i++) b.add(g, rbox(-L / 2 + (L * i) / 6 - 5, yc - 82, z0 + 34, -L / 2 + (L * i) / 6 + 5, yc + 82, z0 + 46, 3, 1)); for (const s of [-1, 1]) b.add(g, rbox(-L / 2 - 14, yc + s * 74 - 6, z0 + 24, L / 2 + 14, yc + s * 74 + 6, z0 + 36, 3, 1), ...[-1, 1].map((q) => cyl(q * (L / 2 - 6), yc + s * 74, 6, z0, z0 + 28, 10)));
  const bark = matteMat('#3a2a1f', 0.95), cut = matteMat('#b48a5c', 0.85), log = (x: number, y: number, z: number, l: number, R: number, a: number, up: number) => { const u = V(Math.cos(a) * Math.cos(up), Math.sin(a) * Math.cos(up), Math.sin(up)), p = V(x, y, z).addScaledVector(u, -l / 2), q = V(x, y, z).addScaledVector(u, l / 2); b.add(bark, sweep(Array.from({ length: 6 }, (_, i) => p.clone().lerp(q, i / 5).add(V(0, (r() - 0.5) * 5, (r() - 0.5) * 5))), Array.from({ length: 6 }, () => R * (0.92 + r() * 0.14)), 12)); b.add(cut, rod(p.clone().addScaledVector(u, -1.5), p, R * 0.9, 14), rod(q, q.clone().addScaledVector(u, 1.5), R * 0.9, 14)); };
  log(0, yc - 38, z0 + 78, L * 0.92, 33, 0.05, 0.01); log(8, yc + 36, z0 + 76, L * 0.86, 31, -0.07, 0); log(-20, yc, z0 + 134, L * 0.72, 28, 0.26, 0.05);
  if (m.lampOn) { flames(b, -L * 0.36, L * 0.36, yc, z0 + 96, Math.min(330, zt - z0 - 170), r); b.add(emberMat('#ff5a1a', 0.8), rbox(-L * 0.4, yc - 60, z0 + 6, L * 0.4, yc + 60, z0 + 20, 6, 1)); }
  else b.add(matteMat('#4b4643', 1), rbox(-L * 0.42, yc - 62, z0, L * 0.42, yc + 62, z0 + 16, 6, 1));
};

const vitrine: Model = (c) => {
  const { w, d, h, m, b } = c, f = m.slot(1), y = -d / 2, r = rng(c.seed), n = w > 700 ? 2 : 1, g = thinGlass('clear'), base = 80;
  b.add(f, rbox(-w / 2, y, 0, w / 2, d / 2, base, 3, 1), rbox(-w / 2, y, h - 40, w / 2, d / 2, h, 3, 1));
  for (const s of [-1, 1]) b.add(f, rbox(s * (w / 2) - (s > 0 ? 30 : 0), y, base, s * (w / 2) + (s > 0 ? 0 : 30), d / 2, h - 40, 2, 1));
  b.add(m.slot(2), block(-w / 2 + 28, d / 2 - 20, base, w / 2 - 28, d / 2, h - 40));
  const W = (w - 60) / n; for (let i = 0; i < n; i++) {
    const a = -w / 2 + 30 + W * i + 2, e = a + W - 4, z0 = base + 3, z1 = h - 43;
    b.add(f, rbox(a, y, z0, a + 22, y + 20, z1, 2, 1), rbox(e - 22, y, z0, e, y + 20, z1, 2, 1), rbox(a, y, z0, e, y + 20, z0 + 22, 2, 1), rbox(a, y, z1 - 22, e, y + 20, z1, 2, 1));
    b.add(g, block(a + 20, y + 8, z0 + 20, e - 20, y + 13, z1 - 20));
    const hx = n === 1 ? e - 11 : i ? a + 11 : e - 11; b.add(polishedMat(), rod(V(hx, y - 14, h * 0.48), V(hx, y - 14, h * 0.48 + 150), 5, 12), ...[12, 138].map((q) => rod(V(hx, y - 14, h * 0.48 + q), V(hx, y + 2, h * 0.48 + q), 3.5, 8)));
  }
  const H = h - 40 - base; for (let i = 0; i < 4; i++) { const z = base + (H * i) / 4; if (i) b.add(g, block(-w / 2 + 31, y + 30, z, w / 2 - 31, d / 2 - 21, z + 8)); dishes(b, -w / 2 + 50, w / 2 - 46, 8, z + (i ? 8 : 0), H / 4 - 20, r); }
  b.add(m.lampOn ? glowMat(m.lampColor, 0.5) : glowMat('#fff2d8', 0.35), block(-w / 2 + 40, y + 34, h - 44, w / 2 - 40, y + 46, h - 40));
};

const partition: Model = (c) => {
  const { w, d, h, m, b } = c, n = Math.max(2, Math.round(w / 500)), W = w / n, fr = m.slot(2), inn = m.slot(1);
  for (let i = 0; i < n; i++) {
    const a = -w / 2 + W * i + 2, e = a + W - 4, y0 = -d / 2 + 14, y1 = d / 2 - 14;
    b.add(fr, rbox(a, y0, 0, a + 32, y1, h, 4, 2), rbox(e - 32, y0, 0, e, y1, h, 4, 2), ...[60, h * 0.36, h - 40].map((z) => rbox(a + 30, y0 + 3, z, e - 30, y1 - 3, z + 40, 3, 1)));
    b.add(inn, rbox(a + 30, -5, 98, e - 30, 5, h * 0.36 + 2, 2, 1));
    const k = Math.max(3, Math.round((W - 70) / 58)); for (let j = 1; j < k; j++) b.add(fr, rbox(a + 32 + ((W - 68) * j) / k - 7, -9, h * 0.36 + 38, a + 32 + ((W - 68) * j) / k + 7, 9, h - 38, 3, 1));
    if (i) for (const z of [h * 0.16, h * 0.5, h * 0.84]) b.add(m.fixed('gold'), cyl(a - 2, y0 - 2, 5, z - 34, z + 34, 12));
  }
};

// ---------------------------------------------------------------- bedroom

const headboard: Model = (c) => {
  const { w, d, h, m, b } = c, n = Math.max(3, Math.round(w / 300)), W = w / n, fab = m.slot(1);
  b.add(m.slot(2), rbox(-w / 2 - 20, -d / 2 + 10, h, w / 2 + 20, d / 2, h + 30, 4, 2)); b.add(matteMat(tone(m.color(1), -0.2), 0.95), block(-w / 2 + 4, 6, 4, w / 2 - 4, d / 2, h));
  for (let i = 0; i < n; i++) b.add(fab, cushion(-w / 2 + W * i + 3, -d / 2 + 8, 0, -w / 2 + W * (i + 1) - 3, d / 2 - 6, h - 2, 0.12, 24));
};

/** Doors of a wardrobe on the plane y, in the frame of its run: n leaves with slim handles where two meet. */
function leaves(b: Adds, s: Mat, hm: Mat, x0: number, x1: number, y: number, z0: number, z1: number, n: number, first = 1) {
  const W = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const a = x0 + W * i + GAP / 2, e = x0 + W * (i + 1) - GAP / 2; frontBoard(b, s, { x0: a, x1: e, z0: z0 + GAP / 2, z1: z1 - GAP / 2 }, y, 'flat');
    const left = (i + first) % 2 === 0, x = left ? a + 34 : e - 34, zc = (z0 + z1) / 2 - 60; b.add(hm, rbox(x - 6, y - 26, zc - 170, x + 6, y - 15, zc + 170, 4, 2), ...[-140, 140].map((q) => rod(V(x, y - 18, zc + q), V(x, y + 1, zc + q), 4, 8)));
  }
  b.add(matteMat('#0c0d0e', 1), block(x0 + 1, y + BOARD + 4, z0 + 1, x1 - 1, y + BOARD + 6, z1 - 1));
}

const wardrobeSliding: Model = (c) => {
  const { w, d, h, m, b } = c, body = m.slot(2), front = m.slot(1), rail = m.slot(3), y = -d / 2;
  b.add(body, rbox(-w / 2, y + 60, 0, w / 2, d / 2, h, 2, 1), block(-w / 2, y, 0, -w / 2 + 22, y + 62, h - 40), block(w / 2 - 22, y, 0, w / 2, y + 62, h - 40));
  b.add(rail, rbox(-w / 2, y, h - 40, w / 2, y + 60, h, 2, 1), rbox(-w / 2 + 22, y + 2, 0, w / 2 - 22, y + 58, 26, 2, 1)); b.add(matteMat('#141516', 1), block(-w / 2 + 22, y + 58, 26, w / 2 - 22, y + 60, h - 40));
  const door = (a: number, e: number, y0: number) => {
    b.add(front, rbox(a + 18, y0 + 3, 40, e - 18, y0 + 20, h - 44, 1.5, 1)); b.add(rail, rbox(a, y0, 30, a + 20, y0 + 24, h - 42, 3, 1), rbox(e - 20, y0, 30, e, y0 + 24, h - 42, 3, 1), rbox(a + 18, y0 + 1, 30, e - 18, y0 + 23, 46, 2, 1), rbox(a + 18, y0 + 1, h - 56, e - 18, y0 + 23, h - 42, 2, 1), rbox(a + 18, y0 + 0.5, h * 0.42, e - 18, y0 + 21, h * 0.42 + 12, 1.5, 1));
  };
  door(-w / 2 + 22, 30, y + 32); door(-30, w / 2 - 22, y + 4);
};

const wardrobeCorner: Model = (c) => {
  const { w, d, h, m, b } = c, s = m.slot(1), t = 600, f = BOARD + 8, hm = metalMat('#2b2d30', 0.4), z0 = 80;
  const O: P2[] = [[-w / 2, d / 2], [-w / 2, -d / 2], [-w / 2 + t - f, -d / 2], [-w / 2 + t - f, d / 2 - t + f], [w / 2, d / 2 - t + f], [w / 2, d / 2]];
  b.add(s, slab(O, z0, h, [], 2)); b.add(m.slot(2), slab([[-w / 2 + 40, d / 2 - 40], [-w / 2 + 40, -d / 2 + 40], [-w / 2 + t - 60, -d / 2 + 40], [-w / 2 + t - 60, d / 2 - t + 60], [w / 2 - 40, d / 2 - t + 60], [w / 2 - 40, d / 2 - 40]], 0, z0, [], 1));
  const L1 = w - t, L2 = d - t, n1 = Math.max(1, Math.round(L1 / 480)), n2 = Math.max(1, Math.round(L2 / 480));
  leaves(b, s, hm, -w / 2 + t, w / 2, d / 2 - t, z0, h, n1);
  // The side run faces +x: its frame is turned a quarter to the left.
  const q = new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(-w / 2 + t, 0, 0), at: Adds = { add: (mm: Mat, ...g: THREE.BufferGeometry[]) => { for (const e of g) e.applyMatrix4(q); return b.add(mm, ...g); } };
  leaves(at, s, hm, -d / 2, d / 2 - t, 0, z0, h, n2, 0);
};

const CLOTHES = ['#26303c', '#e9e5dc', '#8c2f39', '#c9b28e', '#4e6b5d', '#1d1f22', '#7b8ea6', '#d8d2c6', '#5b3f33', '#b7a6b8'];
/** A garment on a hanger; the rail runs along x at (y, z), the garment hangs across it. */
function garment(b: Adds, x: number, y: number, z: number, len: number, wide: number, color: string, r: () => number) {
  const H = 26, T = 11 + r() * 8, rows = 7, n = 20, rings: P3[][] = [], ph = r() * 6.28, tilt = (r() - 0.5) * 0.12;
  for (let k = 0; k <= rows; k++) {
    const t = k / rows, zz = z - 62 - len * (1 - t), sh = t > 0.9 ? 1 - (t - 0.9) * 6.4 : 1, half = (wide / 2) * (0.9 + 0.13 * (1 - t)) * sh, th = T * (1 + 0.7 * (1 - t));
    rings.push(Array.from({ length: n }, (_, i): P3 => { const a = (i / n) * Math.PI * 2, cy = Math.cos(a), sx = Math.sin(a), yy = half * Math.sign(cy) * Math.pow(Math.abs(cy), 0.7), wav = (1 - t) * 6 * Math.sin((yy / wide) * 21 + ph); return [x + sx * th * Math.pow(1 - Math.pow(Math.abs(yy) / half, 4) * 0.6, 1) + wav + yy * tilt, y + yy, zz]; }));
  }
  const neck = rings[rings.length - 1].map(([px, py]): P3 => [x + (px - x) * 0.4, y + (py - y) * 0.32, z - 50]);
  b.add(fabricMat(color, 0.93), loft([...rings, neck]));
  b.add(polishedMat(), sweep([V(x, y, z - 56), V(x, y, z - 26), V(x, y + 9, z - 10), V(x, y + 6, z + H * 0.4), V(x, y - 8, z + H * 0.45), V(x, y - 12, z + 2)], 1.9, 6));
}
/** Folded clothes in a pile. */
function pile(b: Adds, x: number, y: number, z: number, wd: number, dp: number, n: number, r: () => number) { let q = z; for (let i = 0; i < n; i++) { const t = 24 + r() * 14; b.add(fabricMat(CLOTHES[Math.floor(r() * CLOTHES.length)], 0.93), rbox(x - wd / 2 + r() * 8, y - dp / 2 + r() * 8, q, x + wd / 2 - r() * 8, y + dp / 2, q + t, 11, 2)); q += t + 0.5; } }
const shoe = (b: Adds, x: number, y: number, z: number, m: Mat) => { const P = (k: number): P3[] => Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2, s = Math.sin(a), c0 = Math.cos(a), t = (1 - s) / 2, half = (28 + 11 * Math.sin(Math.PI * Math.min(1, t * 1.15))) * (1 - k * 0.24); return [x + c0 * half, y + s * 132 * (1 - k * 0.05) + k * 6, z + k * (34 + 34 * (1 - t))]; }); b.add(m, loft([P(0), P(0.35), P(0.8), P(1), P(1).map(([a, e, f]): P3 => [x + (a - x) * 0.5, y + 44 + (e - y) * 0.42, f - 8])])); };

const walkin: Model = (c) => {
  const { w, d, h, m, b } = c, t = 550, s = m.slot(1), hm = m.slot(3), r = rng(c.seed + 11), BT = 25;
  // One side: x = along, y = front (0) to back (t).
  const side = (a: Adds, x0: number, x1: number, corner: [boolean, boolean]) => {
    a.add(matteMat('#26282a', 0.7), block(x0 + 2, 40, 0, x1 - 2, t - 10, 80)); a.add(m.slot(2), block(x0, t - 20, 0, x1, t, h)); a.add(s, rbox(x0, 0, h - 30, x1, t, h, 2, 1));
    const usable0 = x0 + (corner[0] ? t : 0), usable1 = x1 - (corner[1] ? t : 0), n = Math.max(1, Math.round((usable1 - usable0) / 850)), W = (usable1 - usable0) / n;
    for (const z of [80, 900, 1600]) a.add(s, rbox(x0, 0, z, x1, t - 18, z + BT, 2, 1));
    for (let i = 0; i <= n; i++) { const x = usable0 + W * i; a.add(s, rbox(Math.max(x0, x - BT / 2), 0, 80, Math.min(x1, x + BT / 2), t - 18, h - 30, 2, 1)); }
    for (let i = 0; i < n; i++) {
      const p = usable0 + W * i + BT, q = usable0 + W * (i + 1) - BT, k = (i + Math.floor(r() * 2)) % 2;
      // Shoes and boxes below, clothes on a rail above, piles and bags on top.
      if (k) { for (let x = p + 62; x < q - 130; x += 205) { const sm = matteMat(['#2a2623', '#8b5a3c', '#e6e1d7', '#3b4a5c'][Math.floor(r() * 4)], 0.5); shoe(a, x, 170, 105, sm); shoe(a, x + 86, 170, 105, sm); } }
      a.add(hm, rod(V(p - 6, t * 0.5, k ? 1560 : 850), V(q + 6, t * 0.5, k ? 1560 : 850), 12, 16));
      const top = k ? 1560 : 850, len = k ? 560 : 610; for (let x = p + 46; x < q - 30; x += 44 + r() * 34) garment(a, x, t * 0.5, top, len * (0.8 + r() * 0.2), 390 + r() * 40, CLOTHES[Math.floor(r() * CLOTHES.length)], r);
      if (k) for (let x = p + 150; x < q - 120; x += 330) pile(a, x, t * 0.46, 925, 270, 330, 1, r); else for (let x = p + 160; x < q - 120; x += 330) pile(a, x, t * 0.46, 925, 280, 330, 5 + Math.floor(r() * 5), r);
      for (let x = p + 170; x < q - 140; x += 350) { const u = r(); if (u < 0.55) { a.add(fabricMat(['#b9ab93', '#8d8a80', '#d9d3c5'][Math.floor(r() * 3)]), rbox(x - 150, 60, 1626, x + 150, t - 60, 1626 + 210, 8, 2)); a.add(matteMat('#5b4a38', 0.8), rbox(x - 34, 55, 1760, x + 34, 62, 1784, 4, 1)); } else if (u < 0.85) pile(a, x, t * 0.46, 1625, 280, 330, 4 + Math.floor(r() * 4), r); }
    }
  };
  const frame = (mm: THREE.Matrix4): Adds => ({ add: (q: Mat, ...g: THREE.BufferGeometry[]) => { for (const e of g) e.applyMatrix4(mm); return b.add(q, ...g); } });
  side(frame(new THREE.Matrix4().makeTranslation(0, d / 2 - t, 0)), -w / 2, w / 2, [true, true]);
  side(frame(new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(-w / 2 + t, 0, 0)), -d / 2, d / 2 - t, [false, false]);
  side(frame(new THREE.Matrix4().makeRotationZ(-Math.PI / 2).setPosition(w / 2 - t, 0, 0)), -d / 2 + t, d / 2, [false, false]);
};

/** A light blanket lying over the seat or bed, hanging down on the left, with a fringe. */
const throwCloth: Model = (c) => {
  const { w, d, h, m, b } = c, drop = 350, t = 9, nx = 46, ny = 26, r = rng(c.seed), ph = r() * 6, path: P2[] = [];
  const L = w + drop, at = (s: number): P2 => { const R = 34, a = L - drop - R + (R * Math.PI) / 2; if (s <= L - drop - R) return [w / 2 - s, h - t]; if (s <= a) { const q = ((s - (L - drop - R)) / ((R * Math.PI) / 2)) * (Math.PI / 2); return [-w / 2 + R - Math.sin(q) * R, h - t - R + Math.cos(q) * R]; } return [-w / 2, h - t - R - (s - a)]; };
  const S = L - 34 * (1 - Math.PI / 2) - 12; for (let i = 0; i <= nx; i++) path.push(at((S * i) / nx));
  const pos: number[] = [], idx: number[] = [], add = (z: number) => { for (let i = 0; i <= nx; i++) { const [x, zz] = path[i], [ax, az] = path[Math.max(0, i - 1)], [bx, bz] = path[Math.min(nx, i + 1)], l = Math.hypot(bx - ax, bz - az) || 1, ux = (bz - az) / l, uz = -(bx - ax) / l; for (let j = 0; j <= ny; j++) { const v = j / ny, hang = Math.max(0, (i / nx) * 1.25 - 0.45), wave = (4 + 13 * hang) * Math.sin(v * 21 + ph + i * 0.05) * (0.55 + 0.45 * Math.sin(v * 7 + ph * 2)) + 2.4 * Math.sin(i * 0.6 + v * 9), y = -d / 2 + 12 + (d - 24) * v; pos.push(x - ux * (z + wave * 0.5 + 6), y + Math.sin(i * 0.3 + ph) * 5 * hang, zz - uz * (z + wave * 0.5 + 6)); } } };
  add(0); add(t); const M = (nx + 1) * (ny + 1), q = (o: number, i: number, j: number) => o + i * (ny + 1) + j;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { idx.push(q(0, i, j), q(0, i + 1, j), q(0, i + 1, j + 1), q(0, i, j), q(0, i + 1, j + 1), q(0, i, j + 1)); idx.push(q(M, i, j), q(M, i + 1, j + 1), q(M, i + 1, j), q(M, i, j), q(M, i, j + 1), q(M, i + 1, j + 1)); }
  const rim: [number, number][] = [...Array.from({ length: nx }, (_, i): [number, number] => [i, 0]), ...Array.from({ length: ny }, (_, j): [number, number] => [nx, j]), ...Array.from({ length: nx }, (_, i): [number, number] => [nx - i, ny]), ...Array.from({ length: ny }, (_, j): [number, number] => [0, ny - j])];
  rim.forEach(([i, j], k) => { const [i1, j1] = rim[(k + 1) % rim.length], a = q(0, i, j), e = q(0, i1, j1); idx.push(a, e, e + M, a, e + M, a + M, a, e + M, e, a, a + M, e + M); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); b.add(m.slot(1), g);
  const fr = m.slot(1), P = (i: number, j: number) => V(...(pos.slice(q(0, i, j) * 3, q(0, i, j) * 3 + 3) as P3)); for (let j = 0; j <= ny; j++) { const a = P(nx, j), e = P(0, j); b.add(fr, sweep([a, a.clone().add(V((r() - 0.5) * 6, (r() - 0.5) * 8, -26)), a.clone().add(V((r() - 0.5) * 10, (r() - 0.5) * 14, -52))], [2.6, 2.6, 1.4], 6), sweep([e, e.clone().add(V(20, (r() - 0.5) * 8, -2)), e.clone().add(V(40, (r() - 0.5) * 14, -4))], [2.6, 2.4, 1.4], 6)); }
};

// ---------------------------------------------------------------- tables and office

const diningOval: Model = (c) => {
  const { w, d, h, m, b } = c, O = (k: number, n = 80): P2[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, q = 2 / 2.5; return [(w / 2 - k) * Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), q), (d / 2 - k) * Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), q)]; }), up = (q: P2[], z: number): P3[] => q.map(([x, y]) => [x, y, z]);
  // A thin edge: the underside falls away to the middle.
  b.add(m.slot(1), loft([up(O(150), h - 35), up(O(40), h - 26), up(O(6), h - 16), up(O(0.5), h - 9), up(O(1.5), h - 3), up(O(5), h), up(O(5).map(([x, y]): P2 => [x * 0.5, y * 0.5]), h), up(O(5).map(([x, y]): P2 => [x * 0.004, y * 0.004]), h)]), loft([up(O(150).map(([x, y]): P2 => [x * 0.004, y * 0.004]), h - 35), up(O(150), h - 35)]));
  const s = m.slot(2); for (const q of [-1, 1]) { const x = (q * w) / 4, D = d * 0.5; b.add(s, rbox(x - 40, -D / 2, 0, x + 40, D / 2, 26, 6, 2), rbox(x - 34, -D * 0.44, h - 60, x + 34, D * 0.44, h - 34, 5, 2), ...[-1, 1].map((e) => sweep([V(x, e * D * 0.42, 20), V(x, e * D * 0.2, h * 0.4), V(x, e * D * 0.2, h * 0.6), V(x, e * D * 0.38, h - 46)].flatMap((p, i, l) => (i + 1 < l.length ? [p, p.clone().lerp(l[i + 1], 0.5)] : [p])), 22, 14))); }
  b.add(s, rbox(-w / 4, -17, h * 0.46, w / 4, 17, h * 0.54, 8, 2));
};

const deskCorner: Model = (c) => {
  const { w, d, h, m, b } = c, t = 650, l = m.slot(2), O: P2[] = [[-w / 2, d / 2], [-w / 2, -d / 2], [-w / 2 + t, -d / 2], [-w / 2 + t, d / 2 - t - 60], [-w / 2 + t + 60, d / 2 - t], [w / 2, d / 2 - t], [w / 2, d / 2]], leg = (x: number, y: number) => rbox(x - 20, y - 20, 0, x + 20, y + 20, h - 30, 4, 2), bar = (x0: number, y0: number, x1: number, y1: number) => rbox(x0, y0, h - 66, x1, y1, h - 30, 3, 1);
  b.add(m.slot(1), slab(O, h - 30, h, [], 3)); b.add(l, leg(-w / 2 + 30, -d / 2 + 30), leg(-w / 2 + t - 30, -d / 2 + 30), leg(-w / 2 + 30, d / 2 - 30), leg(w / 2 - 30, d / 2 - 30), leg(w / 2 - 30, d / 2 - t + 30));
  b.add(l, bar(-w / 2 + 50, -d / 2 + 16, -w / 2 + t - 50, -d / 2 + 44), bar(-w / 2 + 16, -d / 2 + 50, -w / 2 + 44, d / 2 - 50), bar(-w / 2 + 50, d / 2 - 44, w / 2 - 50, d / 2 - 16), bar(w / 2 - 44, d / 2 - t + 50, w / 2 - 16, d / 2 - 50));
  b.add(matteMat('#1b1d1f', 0.6), lathe(-w / 2 + 110, d / 2 - 110, [[32, h - 1], [34, h + 1.5], [30, h + 2.6], [0.1, h + 2.6]], 28));
};

const fileCabinet: Model = (c) => {
  const { w, d, h, m, b } = c, s = m.slot(1), hm = m.slot(2), y = -d / 2, n = 4, z0 = 34, H = (h - z0 - 12) / n;
  b.add(s, rbox(-w / 2, y + 24, 0, w / 2, d / 2, h, 4, 2)); b.add(matteMat('#131416', 1), block(-w / 2 + 6, y + 21, z0, w / 2 - 6, y + 25, h - 8));
  for (let i = 0; i < n; i++) { const a = z0 + H * i + 2, e = a + H - 4; b.add(s, rbox(-w / 2 + 5, y + 2, a, w / 2 - 5, y + 22, e, 4, 2)); b.add(hm, sweep(bendPath([V(-64, y + 2, e - 62), V(-64, y - 15, e - 62), V(64, y - 15, e - 62), V(64, y + 2, e - 62)], 9, 5), 5, 10), rbox(-38, y - 0.6, e - 34, 38, y + 3, e - 12, 2, 1)); b.add(matteMat('#f2efe8', 0.8), block(-33, y - 1.2, e - 30, 33, y, e - 16)); }
  b.add(polishedMat(), lathe(0, 0, [[9, 0], [9, 3], [7, 4], [0.1, 4]], 18).rotateX(Math.PI / 2).translate(w / 2 - 40, y + 24, h - 9));
};

const whiteboard: Model = (c) => {
  const { w, d, h, m, b } = c, y = -d / 2, al = m.slot(2);
  b.add(lacquerMat('#fbfcfc', 0.12), block(-w / 2 + 14, y, 14, w / 2 - 14, d / 2, h - 14)); b.add(al, rbox(-w / 2, y - 4, 0, w / 2, d / 2, 20, 3, 1), rbox(-w / 2, y - 4, h - 20, w / 2, d / 2, h, 3, 1), rbox(-w / 2, y - 4, 0, -w / 2 + 20, d / 2, h, 3, 1), rbox(w / 2 - 20, y - 4, 0, w / 2, d / 2, h, 3, 1));
  b.add(al, rbox(-w * 0.3, y - 60, 0, w * 0.3, y - 2, 6, 2, 1), rbox(-w * 0.3, y - 60, 0, w * 0.3, y - 55, 14, 2, 1));
  ['#1f4e9e', '#b3262b', '#1d1f22', '#2c7a45'].forEach((k, i) => { const x = -w * 0.24 + i * 150; b.add(matteMat('#f4f4f2', 0.5), rod(V(x, y - 26, 16), V(x + 92, y - 26, 16), 8, 12)); b.add(matteMat(k, 0.5), rod(V(x + 92, y - 26, 16), V(x + 126, y - 26, 16), 8.6, 12)); });
  b.add(matteMat('#2a2d31', 0.9), rbox(w * 0.18, y - 52, 6, w * 0.18 + 130, y - 8, 18, 3, 1)); b.add(matteMat('#3f6fb0', 0.8), rbox(w * 0.18, y - 52, 18, w * 0.18 + 130, y - 8, 42, 6, 2));
};

/** A thin screen on a stand; y = its front face. */
function screen(b: Adds, m: Mat, cx: number, y: number, z: number, W: number, H: number, foot: number, low: number) {
  b.add(m, rbox(cx - W / 2, y, z, cx + W / 2, y + 9, z + H, 4, 2), rbox(cx - W * 0.3, y + 8, z + H * 0.2, cx + W * 0.3, y + 28, z + H * 0.8, 8, 2)); b.add(screenMat(), rbox(cx - W / 2 + 6, y - 0.8, z + 14, cx + W / 2 - 6, y + 2, z + H - 6, 1, 1));
  b.add(m, rbox(cx - 24, y + 28, low + 8, cx + 24, y + 42, z + H * 0.55, 5, 2), rbox(cx - 110, y + 30 - foot / 2 - 10, low, cx + 110, y + 30 + foot / 2 - 10, low + 9, 5, 2));
}
const monitor: Model = (c) => { const { w, h, m, b } = c, H = Math.min(360, w * 0.58, h - 70); screen(b, m.slot(1), 0, 30, h - H, w, H, 150, 0); };
const deskComputer: Model = (c) => {
  const { w, d, h, m, b } = c, l = m.slot(2), k = matteMat(m.color(3), 0.45);
  b.add(m.slot(1), rbox(-w / 2, -d / 2, h - 30, w / 2, d / 2, h, 4, 2)); for (const sx of [-1, 1]) { b.add(l, ...[-1, 1].map((sy) => rbox(sx * (w / 2 - 50) - 20, sy * (d / 2 - 50) - 20, 0, sx * (w / 2 - 50) + 20, sy * (d / 2 - 50) + 20, h - 30, 4, 2)), rbox(sx * (w / 2 - 50) - 16, -d / 2 + 60, h - 66, sx * (w / 2 - 50) + 16, d / 2 - 60, h - 30, 3, 1)); } b.add(l, rbox(-w / 2 + 60, d / 2 - 66, h - 66, w / 2 - 60, d / 2 - 34, h - 30, 3, 1));
  screen(b, k, 0, d / 2 - 150, h + 60, 620, 340, 160, h);
  const y0 = -d / 2 + 150; b.add(k, rbox(-225, y0, h, 225, y0 + 140, h + 14, 5, 2)); const key = matteMat(tone(m.color(3), 0.12), 0.6); for (let r = 0; r < 5; r++) for (let i = 0; i < 14; i++) if (r || i) b.add(key, block(-215 + i * 31, y0 + 10 + r * 25, h + 14, -215 + i * 31 + 27, y0 + 10 + r * 25 + 21, h + 18));
  b.add(k, ball(300, y0 + 66, h + 6, 30, 52, 24, 24)); b.add(matteMat('#23262a', 0.95), rbox(250, y0 - 40, h, 470, y0 + 180, h + 3, 8, 1));
};

const wallShelving: Model = (c) => {
  const { w, d, h, m, b } = c, r = rng(c.seed + 2), rail = m.slot(2), n = 5;
  for (const x of [-w / 2 + 15, 0, w / 2 - 15]) b.add(rail, rbox(x - 13, d / 2 - 18, 0, x + 13, d / 2, h, 2, 1));
  for (let i = 0; i < n; i++) {
    const z = 200 + ((h - 230) * i) / (n - 1), room = (h - 230) / (n - 1) - 40; b.add(m.slot(1), rbox(-w / 2, -d / 2, z, w / 2, d / 2 - 18, z + 30, 3, 2));
    for (const x of [-w / 2 + 15, 0, w / 2 - 15]) b.add(rail, rbox(x - 4, -d / 2 + 30, z - 26, x + 4, d / 2 - 10, z, 2, 1));
    if (i === n - 1) continue;
    const side = r() < 0.5 ? -1 : 1, a = side < 0 ? -w / 2 + 30 : 20, e = side < 0 ? -20 : w / 2 - 30; books(c, a, e, -d / 2 + 40, d / 2 - 30, z + 30, Math.min(300, room), r);
    const ox = side < 0 ? w * 0.2 : -w * 0.3, col = ['#d9c7a8', '#7f9a8c', '#f1eee7', '#3a3f45', '#b0643f'][Math.floor(r() * 5)], H = Math.min(room, 190 + r() * 60), R = 46 + r() * 20;
    b.add(matteMat(col, 0.5), lathe(ox, 0, [[0.1, z + 30], [R * 0.6, z + 30], [R, z + 30 + H * 0.4], [R * 0.72, z + 30 + H * 0.74], [R * 0.34, z + 30 + H * 0.9], [R * 0.4, z + 30 + H], [R * 0.33, z + 30 + H], [R * 0.26, z + 30 + H * 0.88]], 32)); if (r() < 0.6) b.add(matteMat('#cbb89a', 0.8), rbox(ox + 90, -60, z + 30, ox + 230, 80, z + 30 + 110, 5, 2));
  }
};

// ---------------------------------------------------------------- pictures and lamps

const frameTable: Model = (c) => {
  const { w, d, h, m, b } = c, tilt = Math.atan2(d - 24, h * 1.9), put = (g: THREE.BufferGeometry) => { g.rotateX(-tilt); g.translate(0, -d / 2 + 6, 1); return g; }, f = m.slot(2);
  b.add(f, put(rbox(-w / 2, 0, 0, w / 2, 14, 16, 3, 2)), put(rbox(-w / 2, 0, h - 16, w / 2, 14, h, 3, 2)), put(rbox(-w / 2, 0, 0, -w / 2 + 16, 14, h, 3, 2)), put(rbox(w / 2 - 16, 0, 0, w / 2, 14, h, 3, 2)));
  b.add(matteMat('#f6f3ec', 0.9), put(block(-w / 2 + 14, 5, 14, w / 2 - 14, 11, h - 14))); b.add(artMaterial(c.seed, m.color(1) === '#e9e2d3' ? '#7d9bb0' : m.color(1), w, h), put(rbox(-w / 2 + 35, 3.6, 35, w / 2 - 35, 6, h - 35, 0.4, 1)));
  b.add(matteMat('#2b2d30', 0.8), rod(V(0, -d / 2 + 14 + h * 0.6 * Math.sin(tilt), h * 0.6), V(0, d / 2 - 6, 2), 7, 10));
};

const lampArc: Model = (c) => {
  const { w, h, m, b } = c, f = m.slot(1), xb = -w / 2 + 200, xs = w / 2 - 250, zt = h - 110;
  b.add(f, lathe(xb, 0, [[0.1, 0], [168, 0], [174, 5], [174, 34], [168, 40], [30, 41], [22, 60], [15, 62]], 48));
  const path = new THREE.CatmullRomCurve3([V(xb, 0, 40), V(xb - 4, 0, h * 0.42), V(xb + 46, 0, h * 0.78), V(xb + (xs - xb) * 0.42, 0, h - 34), V(xb + (xs - xb) * 0.8, 0, h - 48), V(xs, 0, zt - 4)], false, 'centripetal').getPoints(60);
  b.add(f, sweep(path, path.map((_, i) => 13 - (4 * i) / 60), 14), cyl(xs, 0, 5, zt - 40, zt, 10));
  // A dome, white inside, with a glowing bulb.
  const z0 = h - 450, H = zt - 40 - z0, R = 200, P = (k: number): [number, number][] => Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI * 0.5; return [Math.max(0.1, (R - k) * Math.cos(a)), z0 + (H - k) * Math.sin(a)]; });
  b.add(f, lathe(xs, 0, P(0), 48), cyl(xs, 0, 20, zt - 46, zt - 22, 20)); b.add(m.lampOn ? glowMat(m.lampColor, 0.32) : matteMat('#f4f1ea', 0.7), lathe(xs, 0, [...P(3)].reverse(), 48)); b.add(m.fixed('lamp'), ball(xs, 0, z0 + 110, 46, 46, 46, 24)); b.add(polishedMat(), cyl(xs, 0, 17, z0 + 148, z0 + H - 6, 16));
};

const globeLights: Model = (c) => {
  const { w, h, m, b } = c, s = m.slot(2), g = m.lampOn ? glowMat(m.lampColor, 0.75) : thinGlass('frosted');
  b.add(s, lathe(0, 0, [[0.1, h - 30], [w * 0.17, h - 30], [w * 0.18, h - 25], [w * 0.18, h], [0.1, h]], 36));
  for (const [x, y, t] of [[0, 0, 0.3], [-0.3, 0.1, 0.55], [0.28, -0.12, 0.45], [0.05, 0.3, 0.7]]) {
    const R = 88, px = x * w, py = y * w, z = h * t - 90, top = V(Math.max(-w * 0.13, Math.min(w * 0.13, px * 0.4)), Math.max(-w * 0.13, Math.min(w * 0.13, py * 0.4)), h - 30);
    b.add(matteMat('#1f2022', 0.8), tube([top, V(px * 0.8, py * 0.8, h - 48), V(px, py, h * t + 90 > h - 60 ? h - 70 : h * t + 90), V(px, py, z + R + 22)], 2.6, 24, 6)); b.add(s, lathe(px, py, [[24, z + R - 8], [24, z + R + 16], [14, z + R + 26], [0.1, z + R + 26]], 24)); b.add(g, ball(px, py, z, R, R, R, 32));
  }
};

const downlight: Model = (c) => { const { w, h, m, b } = c, R = w / 2; b.add(m.slot(1), lathe(0, 0, [[R - 13, h], [R - 12, 3.4], [R - 9, 0.4], [R - 2, 0.6], [R, 2.5], [R, 5], [R - 3, 6]], 44)); b.add(m.fixed('lamp'), lathe(0, 0, [[R - 12, h * 0.55], [0.1, h * 0.55]], 40)); };

export const HOME61: Record<string, Model> = {
  'sofa-u': sofaU, fireplace, 'vitrine-cab': vitrine, partition, headboard, 'wardrobe-sliding': wardrobeSliding, 'wardrobe-corner': wardrobeCorner, walkin, throw: throwCloth,
  'dining-oval': diningOval, 'desk-corner': deskCorner, 'desk-computer': deskComputer, 'file-cabinet': fileCabinet, whiteboard, monitor, 'wall-shelving': wallShelving,
  'frame-table': frameTable, 'lamp-arc': lampArc, 'globe-lights': globeLights, downlight,
};
