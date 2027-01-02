// Version 6.1: detailed kitchens: fronts with real gaps, frames or slats, handles, a worktop in one piece with a set-in
// steel sink, a bent tap, a hob, a built-in oven, wall units with doors, glass or open shelves with dishes. The division
// into units comes from src/building/kitchen61.ts, which also feeds the plan, the sections and the elevations.

import * as THREE from 'three';
import { inset, rrect, sinkBowls, type P2, type SinkSpec, type TapStyle } from '../../building/fixtures';
import {
  baseFronts, BOARD, FACE, GAP, gripsOf, HOOD_STRIP, kitchenLook, kitchenPlan, PLINTH, runHob, runModules, runSink, shelfCount, tallFronts, topHoles, TOP, turnPoint, upperFronts, upperModules, UPPER,
  type Front, type Grip, type HandleStyle, type KitchenKind, type KitchenLook, type Run, type TallKind,
} from '../../building/kitchen61';
import { block, cyl, knob, lathe, loft, Placed, rbox, rod, slab, sweep } from './kit';
import { blackGlassMat, ceramicMat, displayMat, glowMat, ironMat, matteMat, polishedMat, steelMat, type ItemMats } from './mats';
import { thinGlass } from '../pbr';
import { rng } from '../noise';
import { tapBody, tapShape } from './taps61';
import type { Ctx, Model } from './living';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type Mat = THREE.Material;

// ---------------------------------------------------------------- fronts

/** Half-round upright slats on a board. */
function ribs(x0: number, x1: number, z0: number, z1: number, y: number): THREE.BufferGeometry {
  const n = Math.max(1, Math.round((x1 - x0) / 24)), p = (x1 - x0) / n, a = p / 2 - 1.6, dep = 9, K = 6, pos: number[] = [], nor: number[] = [];
  for (let i = 0; i < n; i++) {
    const cx = x0 + p * (i + 0.5), pt = (k: number) => { const t = (k / K) * Math.PI, c = -Math.cos(t), s = Math.sin(t), l = Math.hypot(c / a, s / dep); return { x: cx + a * c, y: y + dep - dep * s, nx: c / a / l, ny: -s / dep / l }; };
    for (let k = 0; k < K; k++) {
      const u = pt(k), v = pt(k + 1);
      pos.push(u.x, u.y, z0, v.x, v.y, z0, v.x, v.y, z1, u.x, u.y, z0, v.x, v.y, z1, u.x, u.y, z1);
      nor.push(u.nx, u.ny, 0, v.nx, v.ny, 0, v.nx, v.ny, 0, u.nx, u.ny, 0, v.nx, v.ny, 0, u.nx, u.ny, 0);
      pos.push(cx, y + dep, z1, u.x, u.y, z1, v.x, v.y, z1, cx, y + dep, z0, v.x, v.y, z0, u.x, u.y, z0);
      nor.push(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, -1, 0, 0, -1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

export interface Adds { add(m: Mat, ...gs: THREE.BufferGeometry[]): unknown }
/** The frame of a panelled front or of a glass door. */
function frame(p: Adds, m: Mat, f: Pick<Front, 'x0' | 'x1' | 'z0' | 'z1'>, y: number, s: number) {
  p.add(m, rbox(f.x0, y, f.z0, f.x0 + s, y + BOARD, f.z1, 1.4, 1), rbox(f.x1 - s, y, f.z0, f.x1, y + BOARD, f.z1, 1.4, 1), rbox(f.x0 + s, y, f.z0, f.x1 - s, y + BOARD, f.z0 + s, 1.4, 1), rbox(f.x0 + s, y, f.z1 - s, f.x1 - s, y + BOARD, f.z1, 1.4, 1));
}

/** One front in the chosen style; y = its outer face. */
export function frontBoard(p: Adds, m: Mat, f: Pick<Front, 'x0' | 'x1' | 'z0' | 'z1'>, y: number, style: KitchenLook['front']) {
  const w = f.x1 - f.x0, h = f.z1 - f.z0;
  if (style === 'shaker' && w > 210 && h > 210) {
    const s = Math.min(68, w * 0.2, h * 0.2);
    frame(p, m, f, y, s);
    p.add(m, block(f.x0 + s - 1, y + 9, f.z0 + s - 1, f.x1 - s + 1, y + BOARD, f.z1 - s + 1));
  } else if (style === 'slats' && w > 60) p.add(m, block(f.x0, y + 9, f.z0, f.x1, y + BOARD, f.z1), ribs(f.x0, f.x1, f.z0, f.z1, y));
  else p.add(m, rbox(f.x0, y, f.z0, f.x1, y + BOARD, f.z1, 1.6, 1));
}

/** A handle on the face y. */
export function grip(p: Adds, m: Mat, g: Grip, y: number, place: 'base' | 'upper' | 'tall' = 'base') {
  const cx = (g.x0 + g.x1) / 2, cz = (g.z0 + g.z1) / 2, o = y - 13;
  if (g.kind === 'bar') {
    const len = g.upright ? g.z1 - g.z0 : g.x1 - g.x0, at = len / 2 - Math.min(28, len * 0.14);
    if (g.upright) p.add(m, cyl(cx, o, 5.5, g.z0, g.z1, 14), ...[-1, 1].map((s) => rod(V(cx, o, cz + s * at), V(cx, y + 1, cz + s * at), 4, 8)));
    else p.add(m, rod(V(g.x0, o, cz), V(g.x1, o, cz), 5.5, 14), ...[-1, 1].map((s) => rod(V(cx + s * at, o, cz), V(cx + s * at, y + 1, cz), 4, 8)));
  } else if (g.kind === 'edge') {
    if (g.upright) { const e = g.at === -1 ? g.x0 : g.x1 - 2; p.add(m, rbox(g.x0, y - 16, g.z0, g.x1, y - 13.4, g.z1, 0.8, 1), block(e, y - 15, g.z0, e + 2, y + 8, g.z1)); }
    else if (place === 'upper') p.add(m, rbox(g.x0, y - 16, g.z0, g.x1, y - 13.4, g.z0 + 15, 0.8, 1), block(g.x0, y - 15, g.z0, g.x1, y + 8, g.z0 + 2));
    else p.add(m, rbox(g.x0, y - 16, g.z1 - 15, g.x1, y - 13.4, g.z1, 0.8, 1), block(g.x0, y - 15, g.z1 - 2, g.x1, y + 8, g.z1));
  } else if (g.kind === 'knob') p.add(m, knob(cx, y, cz, [[8, 0], [5.5, 3], [5.5, 8], [11, 12], [15, 16], [14, 19], [9, 20.6], [0.1, 21]], 22));
  else {
    // A cup: a quarter of an egg, open below, with a thin rim against the front.
    const s = new THREE.SphereGeometry(1, 20, 8, Math.PI, Math.PI, 0, Math.PI / 2);
    s.rotateX(Math.PI / 2); s.scale((g.x1 - g.x0) / 2 - 2, 20, g.z1 - g.z0 - 3); s.translate(cx, y, g.z0);
    p.add(m, s, rbox(g.x0, y - 1.6, g.z1 - 7, g.x1, y, g.z1, 0.6, 1));
  }
}

/** All fronts of a row with their handles, and dark gaps behind them. */
function frontRow(p: Adds, c: Ctx, fs: Front[], y: number, k: KitchenLook, place: 'base' | 'upper' | 'tall', hm: Mat) {
  const m = c.m.slot(1);
  for (const f of fs) {
    if (f.kind === 'oven') { oven(p, f, y); continue; }
    if (f.kind === 'micro') { micro(p, f, y); continue; }
    if (place === 'upper' && k.upper === 'glass' && f.kind === 'door') { frame(p, m, f, y, 46); p.add(thinGlass('clear'), block(f.x0 + 45, y + 8, f.z0 + 45, f.x1 - 45, y + 12, f.z1 - 45)); }
    else frontBoard(p, m, f, y, k.front);
    for (const g of gripsOf(f, k.handle, place)) grip(p, hm, g, y, place);
    // The groove for the fingers: a profile in the colour of the handles behind the edge of the front.
    if (k.handle === 'groove' && f.kind !== 'panel' && place !== 'tall') {
      if (place === 'upper') p.add(hm, block(f.x0, y + BOARD - 2, f.z0 - 2.4, f.x1, y + 60, f.z0 - 0.4));
      else p.add(hm, block(f.x0, y + BOARD + 14, f.z1 - 10, f.x1, y + BOARD + 16, f.z1 + 27), block(f.x0, y + BOARD - 1, f.z1 - 11, f.x1, y + BOARD + 16, f.z1 - 9));
    }
  }
}
/** What is seen in the gaps between fronts. */
const GAPS = () => matteMat('#0c0d0e', 1);

// ---------------------------------------------------------------- built-in appliances

/** The door of a built-in oven: black glass, a steel handle, two dials and a clock. */
export function oven(p: Adds, f: Pick<Front, 'x0' | 'x1' | 'z0' | 'z1'>, y: number) {
  const st = steelMat(), gl = blackGlassMat(), cx = (f.x0 + f.x1) / 2, bar = f.z1 - 96, w = f.x1 - f.x0;
  p.add(gl, rbox(f.x0, y, f.z0, f.x1, y + BOARD, bar - 2, 3, 2), rbox(f.x0, y, bar + 1, f.x1, y + BOARD, f.z1, 3, 2));
  p.add(st, block(f.x0 + 1, y + 3, bar - 2, f.x1 - 1, y + BOARD, bar + 1), rod(V(f.x0 + 48, y - 14, bar - 32), V(f.x1 - 48, y - 14, bar - 32), 7, 16), ...[f.x0 + 78, f.x1 - 78].map((x) => rod(V(x, y - 14, bar - 32), V(x, y + 2, bar - 32), 5, 10)));
  for (const s of [-1, 1]) p.add(st, knob(cx + s * w * 0.33, y, (bar + f.z1) / 2, [[21, 0], [21, 3], [18.5, 4], [17.5, 17], [16, 18.5], [0.1, 18.8]], 28));
  p.add(displayMat(), block(cx - 36, y - 0.4, (bar + f.z1) / 2 - 9, cx + 36, y + 1, (bar + f.z1) / 2 + 9));
  // The window: a lighter field in the black glass, with the lines of the racks.
  const z0 = f.z0 + 55, z1 = bar - 75;
  if (z1 - z0 > 90) p.add(matteMat('#26282b', 0.35), block(f.x0 + 62, y - 0.35, z0, f.x1 - 62, y + 1, z0 + 1.6), block(f.x0 + 62, y - 0.35, z1 - 1.6, f.x1 - 62, y + 1, z1), block(f.x0 + 62, y - 0.35, z0, f.x0 + 63.6, y + 1, z1), block(f.x1 - 63.6, y - 0.35, z0, f.x1 - 62, y + 1, z1));
}
export function micro(p: Adds, f: Pick<Front, 'x0' | 'x1' | 'z0' | 'z1'>, y: number) {
  const gl = blackGlassMat(), split = f.x1 - 118;
  p.add(gl, rbox(f.x0, y, f.z0, split - 1.5, y + BOARD, f.z1, 3, 2), rbox(split + 1.5, y, f.z0, f.x1, y + BOARD, f.z1, 3, 2));
  p.add(steelMat(), rbox(split - 26, y - 16, f.z0 + 40, split - 16, y - 8, f.z1 - 40, 3, 2), ...[f.z0 + 60, f.z1 - 60].map((z) => rod(V(split - 21, y - 10, z), V(split - 21, y + 2, z), 4, 8)));
  p.add(displayMat(), block(split + 26, y - 0.4, f.z1 - 62, f.x1 - 26, y + 1, f.z1 - 42));
  p.add(matteMat('#5a5f66', 0.5), ...Array.from({ length: 12 }, (_, i) => block(split + 28 + (i % 3) * 24, y - 0.3, f.z0 + 40 + Math.floor(i / 3) * 30, split + 40 + (i % 3) * 24, y + 1, f.z0 + 46 + Math.floor(i / 3) * 30)));
}

const ringFlat = (x: number, y: number, z: number, r: number, t = 1.2) => { const g = new THREE.RingGeometry(r - t, r + t, 48); g.translate(x, y, z); return g; };
/** A hob on the worktop: from, to, front, back, height of the worktop. */
export function hobTop(p: Adds, x0: number, x1: number, y0: number, y1: number, z: number, kind: 'induction' | 'gas', t = 6) {
  const w = x1 - x0, d = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, top = z + t;
  if (kind === 'induction') {
    p.add(blackGlassMat(), rbox(x0, y0, z, x1, y1, top, 2.5, 2));
    const line = matteMat('#70767d', 0.5), zone = (x: number, y: number, r: number) => { p.add(line, ringFlat(x, y, top + 0.25, r), block(x - 9, y - 0.8, top, x + 9, y + 0.8, top + 0.25), block(x - 0.8, y - 9, top, x + 0.8, y + 9, top + 0.25)); };
    const q = Math.min(w, d * 1.25), off = d * 0.04;
    zone(cx - w * 0.24, cy + off - d * 0.2, q * 0.165); zone(cx - w * 0.24, cy + off + d * 0.24, q * 0.125); zone(cx + w * 0.24, cy + off - d * 0.2, q * 0.125); zone(cx + w * 0.24, cy + off + d * 0.24, q * 0.165);
    p.add(line, ...Array.from({ length: 7 }, (_, i) => ringFlat(cx + (i - 3) * 26, y0 + 24, top + 0.25, i === 3 ? 7 : 4.5, 0.8)));
    return;
  }
  const iron = ironMat(), st = steelMat();
  p.add(blackGlassMat(), rbox(x0, y0, z, x1, y1, top, 2.5, 2));
  const burner = (x: number, y: number, r: number) => { p.add(st, lathe(x, y, [[r + 9, top - 1], [r + 8, top + 5], [r + 1, top + 7], [r, top + 15], [0.1, top + 15]], 32)); p.add(iron, lathe(x, y, [[r - 3, top + 15], [r - 2, top + 19], [r - 6, top + 22], [0.1, top + 23]], 32)); };
  const five = w > 640, L = five ? cx - w * 0.31 : cx - w * 0.24, R = five ? cx + w * 0.31 : cx + w * 0.24, f = cy - d * 0.1, b = cy + d * 0.27;
  burner(L, f, 34); burner(L, b, 25); burner(R, f, 25); burner(R, b, 34); if (five) burner(cx, cy + d * 0.08, 48);
  // Cast-iron grates, one over each pair of burners.
  const h1 = top + 42, bar = (ax: number, ay: number, bx: number, by: number) => p.add(iron, rbox(Math.min(ax, bx) - 5, Math.min(ay, by) - 5, h1 - 10, Math.max(ax, bx) + 5, Math.max(ay, by) + 5, h1, 2, 1));
  const gw = five ? w * 0.3 : w * 0.45, gy0 = cy - d * 0.3, gy1 = y1 - d * 0.05;
  for (const [gx, ...at] of five ? [[L, f, b], [cx, cy + d * 0.08], [R, f, b]] : [[L, f, b], [R, f, b]]) {
    const a = gx - gw / 2 + 8, e = gx + gw / 2 - 8;
    bar(a, gy0, e, gy0); bar(a, gy1, e, gy1); bar(a, gy0, a, gy1); bar(e, gy0, e, gy1);
    if (at.length > 1) bar(a, (at[0] + at[1]) / 2, e, (at[0] + at[1]) / 2);
    for (const y of at) { bar(a, y, gx - 18, y); bar(gx + 18, y, e, y); }
    for (const y of at) { const lo = y === at[0] ? gy0 : (at[0] + at[1]) / 2, hi = at.length > 1 && y === at[0] ? (at[0] + at[1]) / 2 : gy1; bar(gx, lo, gx, y - 18); bar(gx, y + 18, gx, hi); }
    for (const x of [a, e]) for (const y of [gy0, gy1]) p.add(iron, cyl(x, y, 6, top, h1 - 6, 10));
  }
  const n = five ? 5 : 4;
  for (let i = 0; i < n; i++) p.add(st, lathe(cx + (i - (n - 1) / 2) * 62, y0 + 34, [[17, top], [17, top + 3], [14.5, top + 4], [13.5, top + 20], [12, top + 22], [0.1, top + 22.4]], 24));
}

/** Goes round a bowl's outline; a circle of the same number of points for the drain. */
export const lift = (q: P2[], z: number) => q.map(([x, y]) => [x, y, z] as [number, number, number]);
function towards(q: P2[], r: number): P2[] {
  const xs = q.map((v) => v[0]), ys = q.map((v) => v[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  return q.map(([x, y]) => { const l = Math.hypot(x - cx, y - cy) || 1; return [cx + ((x - cx) / l) * r, cy + ((y - cy) / l) * r]; });
}
/** A steel sink set into a worktop: a thin rim, bowls with round corners, and drains with strainers. */
export function sinkSet(p: Adds, s: SinkSpec, m: Mat = steelMat(), depth = s.depth ?? 200) {
  const r = 7, out = rrect(s.cx - s.w / 2, s.cy - s.d / 2, s.cx + s.w / 2, s.cy + s.d / 2, 18, r), fine = sinkBowls(s, r), z = s.z + 2.4;
  p.add(m, slab(out, s.z, z, fine.map((b) => inset(b, 1.2)), 1));
  for (const b of fine) {
    const b0 = inset(b, 1), xs = b.map((q) => q[0]), ys = b.map((q) => q[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, zb = s.z - depth;
    p.add(m, loft([lift(b0, z), lift(inset(b, 3), z - 0.8), lift(inset(b, 4), z - 6), lift(inset(b, 9), zb + 30), lift(inset(b, 12), zb + 15), lift(inset(b, 20), zb + 6), lift(inset(b, 34), zb + 2.5), lift(towards(b, 44), zb)]));
    p.add(polishedMat(), lathe(cx, cy, [[46, zb], [44, zb + 1.8], [38, zb + 0.6], [35, zb - 9], [0.1, zb - 10]], 28), lathe(cx, cy, [[7, zb - 9], [6, zb + 1], [0.1, zb + 2]], 14));
    p.add(ironMat(), ...Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2; return cyl(cx + 22 * Math.cos(a), cy + 22 * Math.sin(a), 4, zb - 9.6, zb - 8.4, 8); }));
  }
}

/** A tap standing at (x, y) on a surface of height z, its spout to -y. */
export function tapOn(p: Adds, m: Mat, style: TapStyle, x: number, y: number, z: number) {
  const t = tapShape(style), by = tapBody(style), put = (g: THREE.BufferGeometry[]) => g.map((q) => q.translate(x, y - by, z));
  p.add(m, ...put(t.main));
  if (t.dark.length) p.add(matteMat('#1d1f22', 0.5), ...put(t.dark));
  if (t.white.length) p.add(ceramicMat(), ...put(t.white));
}

// ---------------------------------------------------------------- wall units

const PLATES = ['#f3f0e9', '#e7e1d6', '#cfd6d2', '#b9a58c'];
/** Dishes on a shelf: plates, bowls, glasses, cups and jars, different on every shelf. */
export function dishes(p: Adds, x0: number, x1: number, y: number, z: number, room: number, r: () => number) {
  let x = x0 + 14;
  while (x < x1 - 60) {
    const k = r(), cer = ceramicMat(PLATES[Math.floor(r() * PLATES.length)]);
    if (k < 0.22 && x + 230 < x1) {
      const n = 4 + Math.floor(r() * 4), R = 105 + r() * 15;
      for (let i = 0; i < n; i++) p.add(cer, lathe(x + R, y, [[R * 0.55, z + i * 9], [R * 0.6, z + i * 9 + 3], [R, z + i * 9 + 14], [R - 2, z + i * 9 + 16], [R * 0.56, z + i * 9 + 6], [0.1, z + i * 9 + 5.5]], 28));
      x += 2 * R + 26;
    } else if (k < 0.42 && x + 160 < x1) {
      const n = 2 + Math.floor(r() * 3), R = 68;
      for (let i = 0; i < n; i++) p.add(cer, lathe(x + R, y, [[R * 0.45, z + i * 22], [R * 0.5, z + i * 22 + 4], [R * 0.85, z + i * 22 + 30], [R, z + i * 22 + 58], [R - 3, z + i * 22 + 58], [R * 0.8, z + i * 22 + 30], [0.1, z + i * 22 + 8]], 26));
      x += 2 * R + 24;
    } else if (k < 0.66) {
      const n = 2 + Math.floor(r() * 3), g = thinGlass('clear');
      for (let i = 0; i < n && x + 70 < x1; i++) { for (const dy of [-42, 42]) p.add(g, lathe(x + 34, y + dy, [[0.1, z], [27, z], [28, z + 4], [33, z + 118], [31.4, z + 118], [26.5, z + 6], [0.1, z + 6]], 18)); x += 78; }
      x += 16;
    } else if (k < 0.84) {
      const n = 1 + Math.floor(r() * 3);
      for (let i = 0; i < n && x + 100 < x1; i++) { p.add(cer, lathe(x + 40, y, [[30, z], [34, z + 4], [38, z + 88], [36, z + 88], [31, z + 8], [0.1, z + 8]], 22), sweep([V(x + 76, y, z + 70), V(x + 96, y, z + 66), V(x + 98, y, z + 34), V(x + 74, y, z + 22)], 5, 8)); x += 112; }
    } else if (room > 210 && x + 110 < x1) {
      const h = Math.min(room - 40, 150 + r() * 50);
      p.add(cer, lathe(x + 50, y, [[44, z], [47, z + 5], [47, z + h * 0.8], [40, z + h * 0.88], [0.1, z + h * 0.88]], 26)); p.add(matteMat('#a47c50', 0.7), lathe(x + 50, y, [[38, z + h * 0.88], [41, z + h * 0.9], [41, z + h], [0.1, z + h]], 24));
      x += 118;
    } else x += 40;
    x += 14 + r() * 26;
  }
}

/** Wall units from x0 to x1: y = their front, d = depth. */
export function wallUnits(p: Adds, c: Ctx, x0: number, x1: number, y: number, d: number, z0: number, z1: number, hob: number | null, k: KitchenLook, hm: Mat) {
  const m = c.m.slot(1), mods = upperModules(x0, x1, hob), back = y + d, r = rng(c.seed + 7), dark = GAPS(), open = k.upper === 'shelves', glass = k.upper === 'glass';
  if (!open) {
    p.add(m, block(x0, y + BOARD + 1, z0, x0 + 18, back, z1), block(x1 - 18, y + BOARD + 1, z0, x1, back, z1), block(x0, y + BOARD + 1, z1 - 18, x1, back, z1), block(x0, y + BOARD + 1, z0, x1, back, z0 + 18));
    frontRow(p, c, upperFronts(mods, z0, z1, k.handle), y, k, 'upper', hm);
  }
  for (const u of mods) {
    if (u.kind === 'hood') {
      if (open) p.add(m, rbox(u.x0, y, z0 + HOOD_STRIP, u.x1, back, z1, 2, 1)); else p.add(dark, block(u.x0, y + BOARD + 1, z0 + 18, u.x1, y + BOARD + 3, z1 - 18));
      p.add(steelMat(), rbox(u.x0 + 1, y - 1, z0, u.x1 - 1, y + 14, z0 + HOOD_STRIP, 1.5, 1), block(u.x0 + 1, y + 12, z0 - 0.6, u.x1 - 1, back - 4, z0 + 2));
      p.add(ironMat(), ...Array.from({ length: 9 }, (_, i) => block(u.x0 + 50, y + 70 + i * 24, z0 - 1.4, u.x1 - 50, y + 82 + i * 24, z0)));
      p.add(glowMat('#fff0d6', 0.8), ...[-1, 1].map((s) => cyl((u.x0 + u.x1) / 2 + s * 170, y + 40, 24, z0 - 2, z0 + 1, 24)));
      p.add(matteMat('#3b3f44', 0.5), ...[-1, 0, 1].map((s) => knob((u.x0 + u.x1) / 2 + s * 30, y - 1, z0 + HOOD_STRIP / 2, [[6, 0], [6, 2], [0.1, 2.4]], 14)));
      continue;
    }
    if (!open && !glass) { p.add(dark, block(u.x0, y + BOARD + 1, z0 + 18, u.x1, y + BOARD + 3, z1 - 18)); continue; }
    const n = shelfCount(z1 - z0), yb = open ? back - Math.min(d, 260) : y + BOARD + 2, step = (z1 - z0 - 30) / Math.max(1, n - 1);
    if (open) for (let i = 0; i < n; i++) { const z = z0 + step * i; p.add(m, rbox(u.x0, yb, z, u.x1, back, z + 30, 1.6, 1)); if (i + 1 < n) dishes(p, u.x0 + 10, u.x1 - 10, (yb + back) / 2, z + 30, step - 30, r); }
    else {
      const s = Math.max(1, Math.round((z1 - z0) / 340)), h = (z1 - z0 - 18) / s;
      p.add(m, block(u.x0, back - 8, z0, u.x1, back, z1), block(Math.max(x0, u.x0 - 9), yb + 4, z0, u.x0 + 9, back, z1));
      for (let i = 0; i < s; i++) { const z = z0 + (i ? i * h : 18); if (i) p.add(thinGlass('clear'), block(u.x0 + 10, yb + 24, z - 8, u.x1 - 10, back - 8, z)); dishes(p, u.x0 + 22, u.x1 - 22, (yb + back) / 2 + 10, z, h - 30, r); }
    }
  }
}

// ---------------------------------------------------------------- runs, islands, tall units

/** The frame of a run as a matrix (the same turns as turnPoint). */
function turnMatrix(r: Run): THREE.Matrix4 {
  const M = turnPoint(r), [ox, oy] = M(0, 0), [ax, ay] = M(1, 0), [bx, by] = M(0, 1);
  return new THREE.Matrix4().set(ax - ox, bx - ox, 0, ox, ay - oy, by - oy, 0, oy, 0, 0, 1, 0, 0, 0, 0, 1);
}

function run3(c: Ctx, r: Run, k: KitchenLook, hm: Mat) {
  const p = new Placed(c.b, turnMatrix(r)), m = c.m.slot(1), face = r.y + FACE, back = r.y + r.d, zt = r.h - TOP, leg = r.turn === 'yl' || r.turn === 'yr', at0 = r.corner?.at0, at1 = r.corner?.at1;
  p.add(c.m.fixed('dark'), block(r.x0 - (at0 && leg ? 60 : 0) + 2, r.y + 60, 0, r.x1 + (at1 && leg ? 60 : 0) - 2, r.y + 76, PLINTH), ...(at0 ? [] : [block(r.x0 + 2, r.y + 60, 0, r.x0 + 18, back, PLINTH)]), ...(at1 ? [] : [block(r.x1 - 18, r.y + 60, 0, r.x1 - 2, back, PLINTH)]));
  // The box: side boards, floor, back, and a dark sheet behind the gaps of the fronts.
  p.add(m, block(r.x0, face + BOARD + 4, PLINTH, r.x1, back, PLINTH + 18), block(r.x0, back - 12, PLINTH, r.x1, back, zt));
  if (!at0) p.add(m, block(r.x0, face + BOARD + 1, PLINTH, r.x0 + 18, back, zt));
  if (!at1) p.add(m, block(r.x1 - 18, face + BOARD + 1, PLINTH, r.x1, back, zt));
  p.add(GAPS(), block(r.x0 + 1, face + BOARD + 16, PLINTH + 1, r.x1 - 1, face + BOARD + 18, zt - 1));
  frontRow(p, c, baseFronts(runModules(r), r.h, k.handle), face, k, 'base', hm);
  for (const [a, b] of [[at0 ? r.f0 - 50 : NaN, r.f0], [r.f1, at1 ? r.f1 + 50 : NaN]]) if (b - a > 0) p.add(m, block(a, face, PLINTH + 2, b, face + BOARD, zt - GAP));
  const sink = runSink(r, k), hob = runHob(r);
  if (sink) { sinkSet(p, sink); tapOn(p, hm, k.tap, sink.cx, sink.cy + sink.d / 2 - 45, r.h + 2.4); }
  if (hob) hobTop(p, ...hob, r.h, k.hob);
  if (k.splash !== 'none') p.add(c.m.slot(2), rbox(r.x0, back - (k.splash === 'low' ? 20 : 12), r.h, r.x1, back, k.splash === 'low' ? r.h + 100 : UPPER.z0, 1.5, 1));
  if (r.upper && k.upper !== 'none') wallUnits(p, c, r.x0, r.x1, back - UPPER.d, UPPER.d, UPPER.z0, UPPER.z1, r.hob, k, hm);
}

/** The handles of a kitchen: their own slot, or steel for items without one. */
const kitchen = (kind: KitchenKind, slot: 2 | 3 | 0): Model => (c) => {
  const { w, d, h, m, b } = c, k = kitchenLook(c.opt), { runs, top } = kitchenPlan(kind, w, d, h, c.opt), hm = slot ? m.slot(slot) : steelMat();
  for (const r of runs) run3(c, r, k, hm);
  b.add(m.slot(2), slab(top, h - TOP, h, [...topHoles(runs, k), ...(c.cuts ?? [])], 2.5));
  if (kind !== 'island' && kind !== 'peninsula') return;
  const xs = top.map((q) => q[0]), ys = top.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), r = runs[0], y = -(r.y + r.d);
  // The side people sit at: panels in the style of the fronts.
  const n = Math.max(1, Math.round((r.x1 - r.x0) / 600));
  for (let i = 0; i < n; i++) frontBoard(b, m.slot(1), { x0: r.x0 + ((r.x1 - r.x0) * i) / n + GAP / 2, x1: r.x0 + ((r.x1 - r.x0) * (i + 1)) / n - GAP / 2, z0: PLINTH, z1: h - TOP }, y - 0.5, k.front);
  if (c.opt.ends === 'waterfall') b.add(m.slot(2), rbox(x0, y0, 0, x0 + TOP, y1, h - TOP + 1, 2.5, 1), rbox(x1 - TOP, y0, 0, x1, y1, h - TOP + 1, 2.5, 1));
};

const tall = (kind?: TallKind): Model => (c) => {
  const { w, d, h, m, b } = c, k = kitchenLook(c.opt), y = -d / 2 + FACE, s = m.slot(1);
  b.add(m.fixed('dark'), block(-w / 2 + 2, -d / 2 + 60, 0, w / 2 - 2, d / 2, PLINTH));
  b.add(s, block(-w / 2, y + BOARD + 1, PLINTH, -w / 2 + 18, d / 2, h), block(w / 2 - 18, y + BOARD + 1, PLINTH, w / 2, d / 2, h), block(-w / 2, y + BOARD + 1, h - 18, w / 2, d / 2, h), block(-w / 2, d / 2 - 10, PLINTH, w / 2, d / 2, h), block(-w / 2, y + BOARD + 1, PLINTH, w / 2, d / 2, PLINTH + 18));
  b.add(GAPS(), block(-w / 2 + 1, y + BOARD + 4, PLINTH + 1, w / 2 - 1, y + BOARD + 6, h - 1));
  frontRow(b, c, tallFronts(-w / 2, w / 2, h, kind ?? ((c.opt.tall ?? 'oven') as TallKind)), y, k, 'tall', m.slot(2));
};

const upperUnit: Model = (c) => { const k = kitchenLook(c.opt); wallUnits(c.b, c, -c.w / 2, c.w / 2, -c.d / 2, c.d, 0, c.h, null, k, steelMat()); };
const counter: Model = (c) => { const { w, d, h } = c; c.b.add(c.m.slot(1), slab([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], 0, h, c.cuts ?? [], 2.5)); };

/** A sink with its tap, set into a worktop. */
const sinkItem = (bowls: 'single' | 'double', tap: TapStyle, tapSlot: (m: ItemMats) => Mat): Model => (c) => {
  const s: SinkSpec = { cx: 0, cy: 0, w: c.w, d: c.d, z: 0, bowls };
  sinkSet(c.b, s, c.m.slot(1)); tapOn(c.b, tapSlot(c.m), tap, 0, c.d / 2 - 45, 2.4);
};
const tapItem = (style: TapStyle): Model => (c) => {
  const t = tapShape(style, { w: c.w, d: c.d, h: c.h });
  c.b.add(c.m.slot(1), ...t.main); if (t.dark.length) c.b.add(matteMat('#1d1f22', 0.5), ...t.dark); if (t.white.length) c.b.add(ceramicMat(), ...t.white);
};
const TAPS: TapStyle[] = ['modern', 'arc', 'pullout', 'minimal', 'classic', 'square', 'round', 'basin', 'bath-wall', 'bath-floor'];

export const KITCHEN61: Record<string, Model> = {
  'kitchen-straight': kitchen('kitchen-straight', 3), 'kitchen-l': kitchen('kitchen-l', 3), 'kitchen-u': kitchen('kitchen-u', 3), 'kitchen-drawers': kitchen('kitchen-drawers', 3),
  'kitchen-base': kitchen('kitchen-base', 0), island: kitchen('island', 0), peninsula: kitchen('peninsula', 0),
  'kitchen-upper': upperUnit, 'kitchen-tall': tall(), pantry: tall('pantry'), counter,
  'kitchen-sink': sinkItem('single', 'modern', () => polishedMat()), 'sink-double': sinkItem('double', 'arc', (m) => m.slot(1)),
  cooktop: (c) => hobTop(c.b, -c.w / 2, c.w / 2, -c.d / 2, c.d / 2, 0, (c.opt.hob ?? 'induction') as 'induction' | 'gas', Math.max(5, Math.min(c.h, 12))),
  faucet: tapItem('modern'), ...Object.fromEntries(TAPS.map((t) => [`tap-${t}`, tapItem(t)])),
};
/** Kinds whose worktop can be cut by a sink or a basin set into it. */
export const CUTTABLE = new Set(['kitchen-straight', 'kitchen-l', 'kitchen-u', 'kitchen-drawers', 'kitchen-base', 'island', 'peninsula', 'counter']);
export type { HandleStyle };
