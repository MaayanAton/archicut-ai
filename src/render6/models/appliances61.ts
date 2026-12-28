// Version 6.1: detailed appliances: refrigerators with real doors and gaskets, a range cooker, a chimney hood, a
// dishwasher, a microwave, a washing machine with a glass porthole and its dryer. Each stays inside its item's box.

import * as THREE from 'three';
import { block, cyl, knob, rbox, rod } from './kit';
import { blackGlassMat, displayMat, glowMat, ironMat, matteMat, polishedMat, steelMat } from './mats';
import { thinGlass } from '../pbr';
import { hobTop, micro, oven, type Adds } from './kitchen61';
import type { Ctx, Model } from './living';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type Mat = THREE.Material;

/** Appliances that are plain metal in the catalogue are brushed steel in their own colour. */
const body = (c: Ctx, n: 1 | 2 | 3 = 1): Mat => { const id = c.m.material(n); return id === null || id === 'chrome' || id === 'metal' ? steelMat(c.m.color(n)) : c.m.slot(n); };
/** A bar handle standing 34 mm out of the face y, upright or level. */
export function pull(b: Adds, m: Mat, x0: number, z0: number, x1: number, z1: number, y: number, r = 8) {
  const a = V(x0, y - 34, z0), e = V(x1, y - 34, z1), u = e.clone().sub(a).normalize(), L = a.distanceTo(e), k = Math.min(50, L * 0.14);
  b.add(m, rod(a, e, r, 16)); for (const t of [k, L - k]) { const q = a.clone().addScaledVector(u, t); b.add(m, rod(q, V(q.x, y + 2, q.z), r * 0.7, 10)); }
}

/** One door or two over a freezer; wide ones have a pair of doors over two drawers. */
const fridge = (wide: boolean): Model => (c) => {
  const { w, d, h, b } = c, m = body(c), hm = wide && c.m.material(3) ? c.m.slot(3) : polishedMat(), y = -d / 2 + 42, D = 58, foot = 45, seal = matteMat('#33373b', 0.7);
  b.add(m, rbox(-w / 2, y + D + 6, foot, w / 2, d / 2, h, 5, 2));
  b.add(seal, block(-w / 2 + 9, y + D - 1, foot + 8, w / 2 - 9, y + D + 7, h - 8), block(-w / 2 + 10, y + 34, 0, w / 2 - 10, d / 2 - 20, foot));
  const door = (x0: number, x1: number, z0: number, z1: number) => b.add(m, rbox(x0 + 1.5, y, z0 + 1.5, x1 - 1.5, y + D, z1 - 1.5, 8, 3));
  if (wide) {
    // Side by side: a freezer on the left with a water dispenser, the refrigerator on the right.
    const s = -w * 0.06; door(-w / 2, s, foot, h); door(s, w / 2, foot, h);
    pull(b, hm, s - 38, h * 0.36, s - 38, h * 0.8, y, 9); pull(b, hm, s + 38, h * 0.36, s + 38, h * 0.8, y, 9);
    const cx = (-w / 2 + s) / 2 - 14, z0 = h * 0.52, z1 = z0 + 330;
    b.add(blackGlassMat(), rbox(cx - 92, y - 2, z0, cx + 92, y + 4, z1, 6, 2)); b.add(matteMat('#141618', 0.5), rbox(cx - 74, y - 2.6, z0 + 18, cx + 74, y, z0 + 205, 8, 2));
    b.add(polishedMat(), rbox(cx - 60, y - 14, z0 + 16, cx + 60, y, z0 + 24, 3, 1), cyl(cx, y - 8, 7, z0 + 176, z0 + 206, 14)); b.add(displayMat(), block(cx - 44, y - 2.6, z1 - 66, cx + 44, y, z1 - 40));
    return;
  }
  const cut = foot + (h - foot) * 0.36;
  if (w >= 780) {
    const mid = foot + (cut - foot) * 0.5;
    door(-w / 2, 0, cut, h); door(0, w / 2, cut, h); door(-w / 2, w / 2, mid, cut); door(-w / 2, w / 2, foot, mid);
    pull(b, hm, -34, cut + 90, -34, cut + 620, y); pull(b, hm, 34, cut + 90, 34, cut + 620, y); pull(b, hm, -w * 0.3, cut - 58, w * 0.3, cut - 58, y); pull(b, hm, -w * 0.3, mid - 58, w * 0.3, mid - 58, y);
    b.add(blackGlassMat(), rbox(-w * 0.36, y - 1.2, cut + 480, -w * 0.22, y + 2, cut + 600, 3, 1)); b.add(displayMat(), block(-w * 0.33, y - 1.8, cut + 552, -w * 0.25, y, cut + 572));
  } else {
    door(-w / 2, w / 2, cut, h); door(-w / 2, w / 2, foot, cut);
    pull(b, hm, w / 2 - 44, cut + 70, w / 2 - 44, cut + 480, y); pull(b, hm, w / 2 - 44, cut - 400, w / 2 - 44, cut - 60, y);
  }
};

/** A cooker that stands by itself: a hob, an oven with dials, a drawer below. */
const range: Model = (c) => {
  const { w, d, h, b } = c, m = body(c), y = -d / 2 + 20;
  b.add(m, block(-w / 2, y + 20, 60, w / 2, d / 2, h - 8), rbox(-w / 2, y + 1, h - 30, w / 2, y + 24, h - 8, 3, 2), rbox(-w / 2 + 1.5, y, 62, w / 2 - 1.5, y + 19, 186, 3, 1));
  b.add(matteMat('#1d1f22', 0.7), block(-w / 2 + 12, y + 40, 0, w / 2 - 12, d / 2 - 10, 60));
  oven(b, { x0: -w / 2 + 1.5, x1: w / 2 - 1.5, z0: 190, z1: h - 33 }, y);
  hobTop(b, -w / 2, w / 2, y, d / 2, h - 8, 'induction', 8);
};

/** Four sloping sides between two rectangles. */
function frustum(a: [number, number, number, number], z0: number, e: [number, number, number, number], z1: number): THREE.BufferGeometry {
  const P = ([x0, y0, x1, y1]: [number, number, number, number], z: number) => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], p = P(a, z0), q = P(e, z1), pos: number[] = [];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; pos.push(...p[i], ...p[j], ...q[j], ...p[i], ...q[j], ...q[i]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
const hood: Model = (c) => {
  const { w, d, h, b } = c, m = body(c), t = Math.min(60, h * 0.12), z = h * 0.36, cw = Math.min(290, w * 0.4) / 2, cd = Math.min(270, d * 0.6);
  b.add(m, rbox(-w / 2, -d / 2, 4, w / 2, d / 2, t, 2.5, 2), frustum([-w / 2 + 4, -d / 2 + 4, w / 2 - 4, d / 2], t, [-cw, d / 2 - cd, cw, d / 2], z), rbox(-cw, d / 2 - cd, z, cw, d / 2, z + (h - z) * 0.52, 2, 1), rbox(-cw + 6, d / 2 - cd + 6, z + (h - z) * 0.5, cw - 6, d / 2, h, 2, 1));
  // Below: filters and two lamps.
  b.add(ironMat(), block(-w / 2 + 26, -d / 2 + 26, 2, w / 2 - 26, d / 2 - 20, 5)); b.add(steelMat('#aeb3b8'), ...Array.from({ length: 11 }, (_, i) => block(-w * 0.32, -d / 2 + 90 + ((d - 170) * i) / 11, 0.6, w * 0.32, -d / 2 + 90 + ((d - 170) * (i + 0.6)) / 11, 3)));
  b.add(glowMat('#fff0d6', 0.8), ...[-1, 1].map((s) => cyl(s * w * 0.36, -d / 2 + 60, 26, 0.4, 3, 24)));
  b.add(matteMat('#33373b', 0.5), ...[-2, -1, 0, 1, 2].map((s) => knob(s * 34, -d / 2, t / 2 + 2, [[7, 0], [7, 2.4], [0.1, 2.8]], 14)));
};

const dishwasher: Model = (c) => {
  const { w, d, h, b } = c, m = body(c), y = -d / 2 + 34;
  b.add(m, block(-w / 2, y + 26, 90, w / 2, d / 2, h - 28), rbox(-w / 2, y - 8, h - 28, w / 2, d / 2, h, 4, 2), rbox(-w / 2 + 2, y, 92, w / 2 - 2, y + 26, h - 104, 4, 2));
  b.add(blackGlassMat(), rbox(-w / 2 + 2, y, h - 101, w / 2 - 2, y + 26, h - 31, 4, 2)); b.add(displayMat(), block(w * 0.2, y - 0.4, h - 74, w * 0.32, y + 1, h - 56));
  b.add(matteMat('#7b8187', 0.4), ...[0, 1, 2, 3].map((i) => knob(-w * 0.36 + i * 34, y, h - 66, [[6, 0], [6, 1.4], [0.1, 1.8]], 14)));
  b.add(matteMat('#1d1f22', 0.7), block(-w / 2 + 8, y + 46, 0, w / 2 - 8, d / 2 - 10, 92));
  pull(b, c.m.material(2) ? c.m.slot(2) : polishedMat(), -w / 2 + 56, h - 146, w / 2 - 56, h - 146, y, 8);
};

const microwave: Model = (c) => {
  const { w, d, h, b } = c, y = -d / 2 + 18, dark = matteMat('#17191b', 0.6);
  b.add(body(c), rbox(-w / 2, y + 16, 12, w / 2, d / 2, h, 7, 2)); b.add(dark, ...[-1, 1].flatMap((s) => [-1, 1].map((t) => cyl(s * (w / 2 - 40), t * (d / 2 - 60) + 20, 13, 0, 13, 14))));
  b.add(dark, ...Array.from({ length: 9 }, (_, i) => block(w / 2 - 0.5, -d * 0.1 + i * 14, h * 0.6, w / 2 + 0.4, -d * 0.1 + i * 14 + 6, h * 0.82)));
  micro(b, { x0: -w / 2 + 1, x1: w / 2 - 1, z0: 13, z1: h - 1 }, y);
};

/** A washing machine (glass porthole, drawer, dial) or a dryer. */
const washer = (dry: boolean): Model => (c) => {
  const { w, d, h, b, m } = c, y = -d / 2 + 26, s = m.slot(1), R = w * (dry ? 0.33 : 0.29), cz = h * (dry ? 0.47 : 0.45), dark = matteMat('#1b1d20', 0.45), ring = c.m.material(3) ? m.slot(3) : polishedMat();
  b.add(s, rbox(-w / 2, y, 14, w / 2, d / 2, h - 26, 9, 3), rbox(-w / 2, y - 6, h - 25, w / 2, d / 2, h, 7, 3));
  b.add(dark, ...[-1, 1].flatMap((q) => [-1, 1].map((t) => cyl(q * (w / 2 - 60), t * (d / 2 - 80), 22, 0, 15, 16))), block(-w / 2 + 6, y - 0.4, 98, w / 2 - 6, y + 1, 99.6), block(-w / 2 + 6, y - 0.4, h - 146, w / 2 - 6, y + 1, h - 144.6));
  // The door: a ring, a deep glass bowl, the steel drum behind it.
  b.add(ring, knob(0, y, cz, [[R + 8, 0], [R + 8, 7], [R + 2, 17], [R - 18, 23], [R - 26, 21], [R - 30, 12]], 56)); b.add(dark, knob(0, y, cz, [[R - 28, 14], [R - 40, 4], [R - 44, -40], [0.1, -42]], 48));
  b.add(steelMat('#b9bec3'), knob(0, y, cz, [[R - 50, -30], [R - 54, -40], [0.1, -41]], 40)); b.add(ironMat(), ...Array.from({ length: 24 }, (_, i) => { const a = i * 2.4, q = Math.sqrt(i / 24) * (R - 70); return knob(Math.cos(a) * q, y, cz + Math.sin(a) * q, [[5, -40.4], [5, -39.6], [0.1, -39.5]], 8); }));
  b.add(dry ? blackGlassMat() : thinGlass('tinted'), knob(0, y, cz, [[R - 28, 16], [R - 40, 20], [R * 0.55, 13], [R * 0.3, 8], [0.1, 6]], 48));
  b.add(ring, rbox(R - 24, y - 24, cz - 44, R + 2, y - 15, cz + 44, 4, 2));
  const pz = h - 86; b.add(matteMat('#e4e6e8', 0.4), ...(dry ? [] : [block(-w / 2 + 26, y - 0.6, pz - 34, -w / 2 + 196, y + 1, pz + 34)])); b.add(s, ...(dry ? [] : [rbox(-w / 2 + 28, y - 3, pz - 32, -w / 2 + 194, y + 1, pz + 32, 3, 2)]));
  b.add(polishedMat(), knob(0, y, pz, [[31, 0], [31, 5], [27, 7], [25, 24], [22, 27], [0.1, 27.5]], 36)); b.add(dark, block(-1.4, y - 28.4, pz + 8, 1.4, y - 27, pz + 22));
  b.add(blackGlassMat(), rbox(w * 0.12, y - 1.6, pz - 28, w / 2 - 28, y + 1, pz + 28, 4, 2)); b.add(displayMat(), block(w * 0.16, y - 2, pz - 2, w * 0.25, y, pz + 14)); b.add(matteMat('#8b9198', 0.5), ...[0, 1, 2, 3].map((i) => block(w * 0.3 + i * 22, y - 2, pz - 14, w * 0.3 + i * 22 + 10, y, pz - 10)));
};

export const APPLIANCES61: Record<string, Model> = { fridge: fridge(false), 'fridge-double': fridge(true), oven: range, hood, dishwasher, microwave, washer: washer(false), dryer: washer(true) };
