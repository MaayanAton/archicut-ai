// Version 6.1: detailed models of the lamps of src/building/lights61.ts, for inside and outside, and the thin profiles
// of the strips that hide in furniture. Each stays inside its item's box; the light itself comes from the item.

import * as THREE from 'three';
import type { ItemLight } from '../../building/furniture';
import { BAR, EVEN, ringRadii, sagAt, spikeHead, spotsAt, stringBulbs } from '../../building/lights61';
import { ball, block, cyl, lathe, rbox, rod, slab, sweep, tube, type Builder } from './kit';
import { emberMat, fabricMat, glowMat, matteMat, metalMat, polishedMat, type ItemMats } from './mats';
import type { Model } from './living';
import { thinGlass } from '../pbr';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const alu = () => metalMat('#c3c8cc', 0.34);
/** The lit part of a lamp, brighter where it is small. */
const lit = (m: ItemMats, k = 1) => (m.lampOn ? glowMat(m.lampColor, k) : matteMat('#e8e4da', 0.5));

/** A shape of the item's side (y, z), along x. */
function along(pts: [number, number][], x0: number, x1: number, holes: [number, number][][] = [], bevel = 1.5): THREE.BufferGeometry {
  return slab(pts, x0, x1, holes, bevel).applyMatrix4(new THREE.Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1));
}
/** A ring that lies flat: from r0 to r1, z0 to z1. */
const flatRing = (cx: number, cy: number, r0: number, r1: number, z0: number, z1: number, seg = 56, soft = 1.2) =>
  lathe(cx, cy, [[r0, z0 + soft], [r0 + soft, z0], [r1 - soft, z0], [r1, z0 + soft], [r1, z1 - soft], [r1 - soft, z1], [r0 + soft, z1], [r0, z1 - soft], [r0, z0 + soft]], seg);
/** Turns shapes that look down so that they look the way `dir` says (in the plane of y and z), around a point. */
function aim(at: THREE.Vector3, dir: [number, number, number], ...gs: THREE.BufferGeometry[]): THREE.BufferGeometry[] {
  const q = new THREE.Matrix4().makeRotationX(Math.atan2(dir[1], -dir[2]) || 0).setPosition(at);
  return gs.map((g) => g.applyMatrix4(q));
}

/** The profiles of the strips that are seen: a metal channel with a lit cover. */
export function strips(b: Builder, m: ItemMats, lights: ItemLight[]) {
  for (const l of lights) {
    if (!l.bar || !l.half) continue;
    const d = l.dir ?? [0, 0, -1], ax = l.half.map((v) => Math.abs(v)), L = Math.max(...ax), run = ax.indexOf(L), side = d.map((v, k) => (k === run ? -1 : Math.abs(v))), face = side.indexOf(Math.max(...side)), s = Math.sign(d[face]) || 1, over = 3 - run - face;
    const put = (from: number, to: number, wide: number, trim: number) => { // `from` and `to` are measured against the light, from its place.
      const lo = [0, 0, 0], hi = [0, 0, 0], a = l.at[face] - s * from, e = l.at[face] - s * to;
      lo[run] = l.at[run] - L - trim; hi[run] = l.at[run] + L + trim; lo[over] = l.at[over] - wide / 2; hi[over] = l.at[over] + wide / 2; lo[face] = Math.min(a, e); hi[face] = Math.max(a, e);
      return block(lo[0], lo[1], lo[2], hi[0], hi[1], hi[2]);
    };
    b.add(lit(m, 1.5), put(BAR - 1.5, BAR + 1.5, 9, 2));
    b.add(alu(), put(BAR + 0.5, BAR + 4, 13, 4));
  }
}

// ---------------------------------------------------------------- inside

const ledStrip: Model = (c) => {
  const { w, d, h, m, b, opt } = c, at = V(0, 0, h / 2), dir = ({ up: [0, 0, 1], room: [0, -1, 0], wall: [0, 1, 0] } as Record<string, [number, number, number]>)[opt.dir as string] ?? [0, 0, -1];
  if (opt.form === 'hidden') { b.add(matteMat('#f4f3ef', 0.6), ...aim(at, dir, block(-w / 2, -5, 0, w / 2, 5, 6))); return; }
  if (opt.form === 'profile') {
    const t = Math.min(d, 24) / 2;
    b.add(m.slot(2), ...aim(at, dir, along([[-t, -3], [-t, h / 2], [t, h / 2], [t, -3], [t - 2, -3], [t - 2, h / 2 - 3], [-t + 2, h / 2 - 3], [-t + 2, -3]], -w / 2, w / 2, [], 0.3)));
    b.add(lit(m, 1.4), ...aim(at, dir, along([[-t + 2, -3], [-t + 3, -5.5], [-t * 0.4, -7], [t * 0.4, -7], [t - 3, -5.5], [t - 2, -3], [t - 2, 0], [-t + 2, 0]], -w / 2 + 1.5, w / 2 - 1.5, [], 0.2)));
    return;
  }
  b.add(matteMat('#f4f3ef', 0.6), ...aim(at, dir, block(-w / 2, -5, 1, w / 2, 5, 2.2)));
  b.add(lit(m, 1.7), ...aim(at, dir, rbox(-w / 2 + 2, -3.4, -2.6, w / 2 - 2, 3.4, 1.4, 1.4, 2)));
};

/** A track with heads that turn: a can with a deep reflector, held by a small joint. */
const spots: Model = (c) => {
  const { w, h, m, b, opt } = c, n = Number(opt.n ?? 3), a = (Number(opt.tilt ?? 0) * Math.PI) / 180, s = opt.aim === 'back' ? 1 : -1, dir: [number, number, number] = [0, s * Math.sin(a), -Math.cos(a)];
  b.add(m.slot(1), rbox(-w / 2, -17, h - 22, w / 2, 17, h, 2.5, 2), ...[-1, 1].map((k) => rbox(k * w / 2 - 3, -18, h - 23, k * w / 2 + 3, 18, h, 2, 1)));
  b.add(matteMat('#0f1011', 0.8), block(-w / 2 + 6, -5, h - 23, w / 2 - 6, 5, h - 21.6));
  for (const x of spotsAt(w, n)) {
    const at = V(x, 0, 95);
    b.add(m.slot(1), rbox(x - 38, -14, h - 42, x + 38, 14, h - 21, 4, 2), cyl(x, 0, 6, 104, h - 40, 14), rbox(x - 4, -34, 86, x + 4, 34, 104, 2, 1));
    b.add(m.slot(1), ...aim(at, dir, lathe(0, 0, [[26, -65], [31, -65], [32, -63.5], [32, 44], [29, 49], [10, 51], [0.1, 51]], 32), ...[10, 18, 26].map((z) => flatRing(0, 0, 31.5, 33.4, z, z + 3, 32, 0.4))));
    b.add(matteMat('#141516', 0.4), ...aim(at, dir, lathe(0, 0, [[20, -40], [21, -44], [27, -64], [31, -65]], 32)));
    b.add(lit(m, 2.4), ...aim(at, dir, lathe(0, 0, [[0.1, -48], [14, -46], [20.5, -42]], 24)));
  }
};

const cornice: Model = (c) => {
  const { w, d, h, m, b, opt } = c, y0 = -d / 2, y1 = d / 2, both = opt.dir === 'both';
  /** The section for light that goes up, over a height H. */
  const up = (H: number, lip: number): [number, number][] => [[y1, 0], [y1, H], [y1 - 13, H], [y1 - 13, 16], [y0 + 13, 16], [y0 + 13, lip - 2], [y0 + 11, lip], [y0 + 2, lip], [y0, lip - 2], [y0, 22], [y0 + 5, 17], [y0 + 6, 9], [y0 + 15, 7], [y0 + 17, 0]];
  const flip = (p: [number, number][], H: number) => p.map(([y, z]): [number, number] => [y, H - z]).reverse();
  if (both) { const H = h / 2, u = up(H, H * 0.72 + 8); b.add(m.slot(1), along(u, -w / 2, w / 2, [], 0.4).translate(0, 0, H), along(flip(u, H), -w / 2, w / 2, [], 0.4)); return; }
  const u = up(h, h * 0.55 + 8);
  b.add(m.slot(1), along(opt.dir === 'down' ? flip(u, h) : u, -w / 2, w / 2, [], 0.4));
};

const litPanel: Model = (c) => {
  const { w, d, h, m, b, opt } = c, y0 = -d / 2;
  if (opt.look === 'slats') {
    const n = Math.max(4, Math.round(w / 45)), s = w / n;
    b.add(m.slot(2), block(-w / 2, y0 + 16, 0, w / 2, y0 + 24, h));
    for (let i = 0; i < n; i++) b.add(m.slot(1), rbox(-w / 2 + s * (i + 0.19), y0, 0, -w / 2 + s * (i + 0.81), y0 + 17, h, 2.2, 2));
  } else b.add(m.slot(1), rbox(-w / 2, y0, 0, w / 2, y0 + 22, h, 3, 2));
  // The battens that keep it off the wall.
  for (const z of [0.18, 0.5, 0.82]) b.add(m.slot(2), block(-w / 2 + 120, y0 + 22, h * z - 25, w / 2 - 120, d / 2, h * z + 25));
};

const linearPendant: Model = (c) => {
  const { w, d, h, m, b, opt } = c, t = Math.min(d, 90) / 2, wire = matteMat('#1d1f22', 0.5);
  b.add(m.slot(1), along([[-t, 12], [-t, 70], [-t + 2, 72], [t - 2, 72], [t, 70], [t, 12], [t - 4, 12], [t - 4, 20], [-t + 4, 20], [-t + 4, 12]], -w / 2, w / 2, [], 0.6), ...[-1, 1].map((s) => rbox(s * (w / 2 - 1.5) - 1.5, -t, 12, s * (w / 2 - 1.5) + 1.5, t, 72, 1, 1)));
  b.add(lit(m, 1.35), along([[-t + 4, 18], [-t + 4, 12], [-t + 6, 8], [-t * 0.4, 6.4], [t * 0.4, 6.4], [t - 6, 8], [t - 4, 12], [t - 4, 18]], -w / 2 + 3, w / 2 - 3, [], 0.4));
  for (const s of [-1, 1]) b.add(wire, cyl(s * w * 0.4, 0, 1.3, 72, h - 24, 8)).add(polishedMat(), cyl(s * w * 0.4, 0, 5, 72, 86, 14)).add(m.slot(1), lathe(s * w * 0.4, 0, [[0.1, h - 26], [Math.min(t, 28), h - 25], [Math.min(t, 28), h]], 28));
  if (opt.up === 'yes') b.add(alu(), block(-w / 2 + 12, -8, 70, w / 2 - 12, 8, 73));
};

const ringChandelier: Model = (c) => {
  const { w, h, m, b, opt } = c, R = ringRadii(w, Number(opt.rings ?? 3)), step = Math.min(230, (h * 0.55) / Math.max(1, R.length)), wire = matteMat('#8f8a80', 0.4), top = h - 40;
  R.forEach((r, i) => {
    const z = i * step, a0 = i * 0.7;
    b.add(m.slot(1), flatRing(0, 0, r - 22, r, z + 10, z + 50, 96, 1.6));
    b.add(lit(m, 1.3), lathe(0, 0, [[r - 19, z + 11], [r - 18, z + 5.4], [r - 11, z + 4], [r - 4, z + 5.4], [r - 3, z + 11]], 96));
    for (let k = 0; k < 3; k++) { const a = a0 + (k * 2 * Math.PI) / 3; b.add(wire, rod(V(Math.cos(a) * (r - 11), Math.sin(a) * (r - 11), z + 50), V(Math.cos(a) * 55, Math.sin(a) * 55, top + 2), 0.9, 6)).add(m.slot(1), cyl(Math.cos(a) * (r - 11), Math.sin(a) * (r - 11), 4.5, z + 49, z + 60, 12)); }
  });
  b.add(m.slot(1), lathe(0, 0, [[0.1, top], [84, top], [90, top + 5], [90, h]], 44));
};

const uplighter: Model = (c) => {
  const { w, h, m, b } = c, s = m.slot(1), R = w / 2;
  b.add(s, lathe(0, 0, [[0.1, 0], [w * 0.42, 0], [w * 0.42, 14], [w * 0.4, 20], [16, 23], [11, 32], [0.1, 32]], 48), cyl(0, 0, 10, 28, h - 74, 20));
  b.add(s, lathe(0, 0, [[0.1, h - 78], [16, h - 76], [30, h - 66], [R * 0.62, h - 44], [R * 0.9, h - 16], [R, h], [R - 3, h], [R * 0.88, h - 14], [R * 0.6, h - 38], [0.1, h - 44]], 56));
  b.add(lit(m, 1.5), lathe(0, 0, [[R * 0.84, h - 16], [R * 0.5, h - 12], [0.1, h - 10]], 44));
};

const pictureLight: Model = (c) => {
  const { w, d, h, m, b } = c, s = m.slot(1), z = h * 0.35 + 18, y = -d / 2 + 21, r = Math.min(19, d / 2 - 4);
  b.add(s, rbox(-60, d / 2 - 14, 4, 60, d / 2, h - 4, 5, 2), sweep([V(0, d / 2 - 12, h * 0.6), V(0, d / 2 - 40, h * 0.78), V(0, 0, h * 0.86), V(0, y + 30, h * 0.72), V(0, y + 4, z + 10)], 6, 12));
  // A half round hood, open below.
  const arc = (q: number): [number, number][] => Array.from({ length: 13 }, (_, i) => { const a = (Math.PI * i) / 12; return [y + Math.cos(a) * q, z + Math.sin(a) * q * 0.92 - 4]; });
  b.add(s, along([...arc(r), ...arc(r - 2.4).reverse()], -w / 2, w / 2, [], 0.3), ...[-1, 1].map((k) => along(arc(r - 0.4), k > 0 ? w / 2 - 2.5 : -w / 2, k > 0 ? w / 2 : -w / 2 + 2.5, [], 0.3)));
  b.add(lit(m, 1.6), rbox(-w / 2 + 8, y - 8, z - 4, w / 2 - 8, y + 8, z + 3, 3, 2));
};

// ---------------------------------------------------------------- outside

const bollard: Model = (c) => {
  const { w, d, h, m, b, opt } = c, s = m.slot(1), sq = opt.form === 'square', R = w / 2, front = opt.spread === 'front', bolt = metalMat('#9aa0a5', 0.4);
  const body = (k: number, z0: number, z1: number, r = 5) => (sq ? rbox(-R * k, (-d / 2) * k, z0, R * k, (d / 2) * k, z1, r, 2) : lathe(0, 0, [[0.1, z0], [R * k - 1.5, z0], [R * k, z0 + 1.5], [R * k, z1 - 1.5], [R * k - 1.5, z1], [0.1, z1]], 44));
  const foot = R - 4;
  b.add(s, body(1, 0, 10, 2), body(0.9, 10, front ? h - 12 : h - 132, 4));
  for (const [x, y] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) b.add(bolt, cyl(x * foot * (sq ? 0.84 : 0.66), y * (sq ? (d / 2 - 4) * 0.84 : foot * 0.66), 4, 9, 14, 6));
  if (front) {
    b.add(s, body(1, h - 14, h, 3));
    b.add(matteMat('#17181a', 0.5), rbox(-R * 0.62, (-d / 2) * 0.9 - 1.5, h - 128, R * 0.62, -d * 0.2, h - 44, 3, 1));
    b.add(lit(m, 1.8), rbox(-R * 0.54, (-d / 2) * 0.9 - 2.6, h - 62, R * 0.54, -d * 0.2, h - 50, 2, 1));
    return;
  }
  // Opal glass behind thin rings that keep the light off the eyes, under a flat hat.
  b.add(lit(m, 1.15), body(0.72, h - 134, h - 38, 3));
  for (let i = 0; i < 4; i++) { const z = h - 130 + i * 24; b.add(s, sq ? slab([[-R, -d / 2], [R, -d / 2], [R, d / 2], [-R, d / 2]], z, z + 4, [[[-R * 0.74, -d * 0.37], [R * 0.74, -d * 0.37], [R * 0.74, d * 0.37], [-R * 0.74, d * 0.37]]], 0.6) : flatRing(0, 0, R * 0.74, R, z, z + 4, 44, 0.8)); }
  for (const [x, y] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) b.add(s, cyl(x * R * (sq ? 0.86 : 0.61), y * (sq ? d / 2 : R) * (sq ? 0.86 : 0.61), 4, h - 134, h - 36, 10));
  b.add(s, sq ? rbox(-R, -d / 2, h - 38, R, d / 2, h, 4, 2) : lathe(0, 0, [[0.1, h - 38], [R - 2, h - 38], [R, h - 36], [R, h - 12], [R - 4, h - 7], [R * 0.6, h - 1], [0.1, h]], 44));
};

const spike: Model = (c) => {
  const { w, h, m, b, opt } = c, s = m.slot(1), { z, dir } = spikeHead(h, opt), at = V(0, 0, z), r = w * 0.4;
  b.add(s, lathe(0, 0, [[2, 0], [9, 4], [10, 14], [7, 18], [7, z - r - 16], [0.1, z - r - 16]], 16), rbox(-r - 7, -9, z - r - 20, r + 7, 9, z - r - 15, 2, 1), ...[-1, 1].map((k) => rbox(k * (r + 5) - 2, -9, z - r - 18, k * (r + 5) + 2, 9, z + 10, 1.6, 1)), ...[-1, 1].map((k) => { const g = cyl(0, 0, 9, -4, 4, 16); g.rotateY(Math.PI / 2); g.translate(k * (r + 7), 0, z); return g; }));
  // The head looks down in its own frame; the hood is longer above the light.
  const hood = lathe(0, 0, [[r, -60], [r + 2, -60], [r + 2, -30], [r, -30], [r, -60]], 32), p = hood.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) if (p.getZ(i) < -40 && p.getY(i) < 0) p.setZ(i, p.getZ(i) + Math.min(26, (-p.getY(i) / r) * 26));
  hood.computeVertexNormals();
  b.add(s, ...aim(at, dir, lathe(0, 0, [[r, -44], [r + 2, -42], [r + 2, 14], [r - 3, 20], [0.1, 24]], 32), hood, ...[-6, 2, 10].map((q) => flatRing(0, 0, r + 1, r + 4.5, q, q + 2.6, 32, 0.4))));
  b.add(thinGlass('clear'), ...aim(at, dir, cyl(0, 0, r - 1, -41, -39, 28)));
  b.add(lit(m, 2.6), ...aim(at, dir, lathe(0, 0, [[0.1, -37], [r * 0.5, -36], [r * 0.8, -30]], 28)));
  b.add(matteMat('#141516', 0.8), tube([V(0, 12, z - r - 18), V(0, 34, z * 0.4), V(4, 52, 12), V(10, w * 0.55, 4)], 3, 20, 6));
};

const groundLight: Model = (c) => {
  const { w, h, m, b } = c, R = w / 2;
  b.add(m.slot(1), lathe(0, 0, [[R, -6], [R, h - 2.5], [R - 2.5, h], [R - 19, h], [R - 20.5, h - 1.5], [R - 20.5, h - 8]], 56), ...[0, 1, 2, 3].map((i) => cyl(Math.cos(i * Math.PI / 2 + 0.785) * (R - 10), Math.sin(i * Math.PI / 2 + 0.785) * (R - 10), 3.4, h - 0.5, h + 0.8, 8)));
  b.add(lit(m, 1.9), lathe(0, 0, [[R - 20.5, h - 2.2], [(R - 20) * 0.5, h - 1.2], [0.1, h - 0.8]], 44));
};

const upDown: Model = (c) => {
  const { w, d, h, m, b, opt } = c, s = m.slot(1), r = Math.min(w, d - 30) / 2, y = -d / 2 + r, sq = opt.form === 'square', dark = matteMat('#141516', 0.45);
  b.add(s, rbox(-w * 0.35, d / 2 - 10, h * 0.28, w * 0.35, d / 2, h * 0.72, 3, 2), rbox(-12, y, h * 0.43, 12, d / 2 - 8, h * 0.57, 3, 1));
  const wall = (z0: number, z1: number) => (sq ? slab([[-r, y - r], [r, y - r], [r, y + r], [-r, y + r]], z0, z1, [[[-r + 5, y - r + 5], [r - 5, y - r + 5], [r - 5, y + r - 5], [-r + 5, y + r - 5]]], 1) : flatRing(0, y, r - 5, r, z0, z1, 40, 1));
  b.add(s, sq ? rbox(-r, y - r, 26, r, y + r, h - 26, 2, 1) : cyl(0, y, r, 26, h - 26, 40), wall(0, 27), wall(h - 27, h));
  const disc = (z: number, on: boolean) => (sq ? block(-r + 5, y - r + 5, z - 1, r - 5, y + r - 5, z + 1) : cyl(0, y, on ? r * 0.62 : r - 4, z - 1, z + 1, 32));
  b.add(dark, disc(25, false), disc(h - 25, false));
  if (opt.dir !== 'up') b.add(lit(m, 2.2), disc(22.6, true));
  if (opt.dir !== 'down') b.add(lit(m, 2.2), disc(h - 22.6, true));
};

/** A lantern: a frame with panes, a small roof and what burns inside. q: half its width; from z0 to z1. */
function lantern(b: Builder, s: THREE.Material, x: number, y: number, q: number, z0: number, z1: number) {
  const roof = z0 + (z1 - z0) * 0.76, taper = 0.84;
  b.add(s, rbox(x - q * 0.92, y - q * 0.92, z0, x + q * 0.92, y + q * 0.92, z0 + 14, 3, 1), rbox(x - q, y - q, roof - 4, x + q, y + q, roof + 9, 3, 1));
  for (const [a, e] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) b.add(s, rod(V(x + a * q * taper, y + e * q * taper, z0 + 12), V(x + a * q * 0.94, y + e * q * 0.94, roof), Math.max(3, q * 0.06), 8));
  const pane = (p: [number, number, number][]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap((i) => p[i]), 3)); g.computeVertexNormals(); return g; };
  for (let k = 0; k < 4; k++) { const f = (u: number, v: number, zz: number): [number, number, number] => { const t = v ? 0.92 : taper - 0.02, px = u * q * t, py = -q * t, a = (k * Math.PI) / 2; return [x + px * Math.cos(a) - py * Math.sin(a), y + px * Math.sin(a) + py * Math.cos(a), zz]; }; b.add(thinGlass('clear'), pane([f(-1, 0, z0 + 14), f(1, 0, z0 + 14), f(1, 1, roof - 4), f(-1, 1, roof - 4)])); }
  // A hipped roof and its vent.
  const hip = lathe(0, 0, [[q * 1.42, roof + 8], [q * 0.62, roof + (z1 - roof) * 0.5], [q * 0.5, roof + (z1 - roof) * 0.52], [q * 0.5, roof + (z1 - roof) * 0.72], [q * 0.3, roof + (z1 - roof) * 0.84], [0.1, roof + (z1 - roof) * 0.88]], 4).toNonIndexed();
  hip.rotateZ(Math.PI / 4); hip.translate(x, y, 0); hip.computeVertexNormals();
  b.add(s, hip);
}
const bulb = (x: number, y: number, z: number, r: number) => lathe(x, y, [[r * 0.42, z - r * 1.3], [r * 0.5, z - r * 0.9], [r * 0.9, z - r * 0.3], [r, z + r * 0.15], [r * 0.82, z + r * 0.75], [r * 0.4, z + r * 1.1], [0.1, z + r * 1.18]], 24);

const wallLantern: Model = (c) => {
  const { w, d, h, m, b } = c, s = m.slot(1), y = -d / 2 + w / 2;
  b.add(s, rbox(-w * 0.22, d / 2 - 12, h * 0.42, w * 0.22, d / 2, h * 0.96, 5, 2), sweep([V(0, d / 2 - 10, h * 0.62), V(0, d / 2 - 26, h * 0.8), V(0, (y + d / 2) / 2, h * 0.93), V(0, y, h * 0.95), V(0, y, h * 0.86)], 6, 12));
  lantern(b, s, 0, y, w / 2, 0, h * 0.92);
  b.add(s, cyl(0, y, w * 0.1, 12, h * 0.2, 16));
  b.add(lit(m, 1.5), bulb(0, y, h * 0.34, w * 0.15));
};

const candleLantern: Model = (c) => {
  const { w, d, h, m, b } = c, q = Math.min(w, d) / 2, top = h * 0.38;
  lantern(b, m.slot(1), 0, 0, q, 0, h * 0.9);
  b.add(m.slot(1), tube(Array.from({ length: 13 }, (_, i) => { const a = (Math.PI * i) / 12; return V(Math.cos(a) * q * 0.42, 0, h * 0.86 + Math.sin(a) * h * 0.13); }), 3, 24, 8));
  b.add(fabricMat('#f3ead6', 0.8), lathe(0, 0, [[0.1, 14], [q * 0.36, 14], [q * 0.36, top - 3], [q * 0.31, top + 2], [q * 0.12, top - 5], [0.1, top - 5]], 28));
  if (m.lampOn) b.add(emberMat('#ffd08a', 2), lathe(0, 0, [[0.1, top + 2], [5.5, top + 10], [6.5, top + 18], [4, top + 32], [0.1, top + 46]], 14));
  b.add(matteMat('#1c1a18', 0.9), cyl(0, 0, 1.2, top - 6, top + 6, 6));
};

const lightString: Model = (c) => {
  const { w, h, m, b, opt } = c, sag = (w * Number(opt.sag ?? 8)) / 100, wire = matteMat('#1d1f22', 0.7), iron = metalMat('#3b3f44', 0.5);
  b.add(wire, tube(Array.from({ length: 33 }, (_, i) => V(-w / 2 + 35 + ((w - 70) * i) / 32, 0, h - 20 - sagAt(i / 32, sag))), 3.2, 96, 7));
  const glow = lit(m, 1.25);
  for (const q of stringBulbs(w, h, opt)) b.add(wire, lathe(q.x, 0, [[0.1, q.z - 16], [13, q.z - 16], [14, q.z - 2], [10, q.z + 10], [4, q.z + 18]], 14)).add(glow, lathe(q.x, 0, [[0.1, q.z - 74], [12, q.z - 72], [24, q.z - 62], [30, q.z - 46], [26, q.z - 30], [15, q.z - 18], [12, q.z - 14]], 16));
  if (opt.posts !== 'none') for (const s of [-1, 1]) { const x = s * (w / 2 - 35); b.add(m.slot(1), rbox(x - 35, -35, 20, x + 35, 35, h, 5, 2)).add(iron, rbox(x - 42, -42, 0, x + 42, 42, 60, 3, 1), rod(V(x - s * 34, 0, h - 30), V(x - s * 52, 0, h - 20), 4, 8)); }
};

const gardenPost: Model = (c) => {
  const { w, h, m, b, opt } = c, s = m.slot(1), R = w / 2, neck = opt.head === 'disc' ? h - 62 : h - 330;
  b.add(s, lathe(0, 0, [[0.1, 0], [w * 0.3, 0], [w * 0.3, 10], [w * 0.27, 16], [44, 24], [40, 180], [34, 190], [0.1, 190]], 36), cyl(0, 0, 32, 185, neck, 24, 26));
  if (opt.head === 'globe') {
    const r = w * 0.42, z = h - 180;
    b.add(s, lathe(0, 0, [[26, neck], [62, neck + 6], [64, neck + 20], [r * 0.42, neck + 28]], 32));
    b.add(lit(m, 0.95), ball(0, 0, z, r, r, 141, 36));
  } else if (opt.head === 'lantern') {
    b.add(s, lathe(0, 0, [[26, neck], [40, neck + 5], [w * 0.2, neck + 14]], 24));
    lantern(b, s, 0, 0, R * 0.7, neck + 10, h);
    b.add(lit(m, 1.5), bulb(0, 0, h - 230, 38));
  } else {
    // A flat dish: the light looks out of its underside.
    b.add(s, lathe(0, 0, [[26, neck - 2], [40, neck], [R - 6, neck + 1], [R, neck + 6], [R - 2, neck + 14], [R * 0.6, neck + 38], [50, neck + 52], [0.1, neck + 56]], 64));
    b.add(lit(m, 1.7), lathe(0, 0, [[58, neck], [62, neck - 5], [R - 18, neck - 4], [R - 16, neck]], 64));
  }
};

const groundLine: Model = (c) => {
  const { w, d, h, m, b } = c, t = d / 2;
  b.add(m.slot(1), ...[-1, 1].map((s) => rbox(-w / 2, s > 0 ? t - 7 : -t, -4, w / 2, s > 0 ? t : -t + 7, h, 1, 1)), ...[-1, 1].map((s) => rbox(s > 0 ? w / 2 - 4 : -w / 2, -t, -4, s > 0 ? w / 2 : -w / 2 + 4, t, h, 1, 1)));
  b.add(lit(m, 1.2), block(-w / 2 + 4, -t + 7, -3, w / 2 - 4, t - 7, h - 1));
};

const lightBall: Model = (c) => {
  const { w, h, m, b } = c, r = w / 2, z = h - r;
  const g = ball(0, 0, z, r, r, r, 48), p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) if (p.getZ(i) < 4) { const k = 4 - p.getZ(i); p.setZ(i, 4 - k * 0.05); }
  g.computeVertexNormals();
  b.add(lit(m, 0.8), g).add(matteMat('#2a2c2f', 0.7), cyl(0, 0, r * 0.45, 0, 6, 36));
};

const stepLight: Model = (c) => {
  const { w, d, h, m, b } = c, y0 = -d / 2, x = w / 2 - 14, z0 = 16, z1 = h * 0.6;
  // A plate with an opening; a slanted hood sends the light down.
  b.add(m.slot(1), along([[y0 + 3, 0], [y0 + 3, z0], [d / 2, z0], [d / 2, 0]], -w / 2, w / 2, [], 0.6), along([[y0 + 3, z1], [y0 + 3, h], [d / 2, h], [d / 2, z1 + 6]], -w / 2, w / 2, [], 0.6), ...[-1, 1].map((s) => block(s > 0 ? x : -w / 2, y0 + 3, z0, s > 0 ? w / 2 : -x, d / 2, z1)), along([[y0, z1 + 2], [y0 + 3, z1 - 1], [d / 2 - 1, z1 + 5], [y0 + 3, z1 + 6]], -x, x, [], 0.3));
  b.add(matteMat('#e9e7e1', 0.5), block(-x, d / 2 - 2, z0, x, d / 2, z1)).add(lit(m, 1.8), block(-x + 4, y0 + 6, z1 - 7, x - 4, d / 2 - 2, z1 - 2));
};

export const LIGHTS: Record<string, Model> = {
  'led-strip': ledStrip, spots, 'led-cornice': cornice, 'panel-lit': litPanel, 'linear-pendant': linearPendant, 'ring-chandelier': ringChandelier, uplighter, 'picture-light': pictureLight,
  'out-bollard': bollard, 'out-spike': spike, 'out-ground': groundLight, 'out-updown': upDown, 'out-lantern': wallLantern, 'out-string': lightString, 'out-post': gardenPost, 'out-line': groundLine, 'out-sphere': lightBall, 'out-candle': candleLantern, 'step-light': stepLight,
};
for (const k of EVEN) { const f = LIGHTS[k]; LIGHTS[k] = (c) => { const s = Math.min(c.w, c.d); f({ ...c, w: s, d: s }); }; }
