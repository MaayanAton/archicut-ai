// 6.0: detailed models of the garden items: trees with leafy crowns, a clipped hedge, pools (tiled basin and a water
// surface that reflects the sky), a parasol and a garden lamp. Each fills exactly its item's box.

import * as THREE from 'three';
import { ball, cushion, cyl, lathe, leafGeom, rbox, rod, tube } from './kit';
import { fabricMat, glowMat, leafMat, matteMat, metalMat } from './mats';
import { doubleSided } from './generic';
import { rng } from '../noise';
import type { Ctx, Model } from './living';
import { POOL_WATER } from '../../building/furniture6';
import { waterMaterial } from '../water';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const tone = (hex: string, k: number) => { const c = new THREE.Color(hex); c.offsetHSL(0, 0, k); return `#${c.getHexString()}`; };

/** Pool water: clear and slightly blue, reflecting the sky, with small moving ripples (shared 6.0 water). */
const poolWaterMat = (): THREE.Material => waterMaterial('#2f9fbf', 0.38, true);

function pool(round: boolean): Model {
  return (c) => {
    const { w, d, h, m, b } = c;
    const coping = round ? 300 : (c.opt.coping as number) || (w > 10000 && d < 3000 ? 250 : 300);
    const wall = 200;
    if (round) {
      const r = w / 2, ri = r - coping;
      b.add(m.slot(2), lathe(0, 0, [[ri, 0], [ri, 40], [r, 40], [r, 0]], 64));
      b.add(m.slot(1), lathe(0, 0, [[0.1, -h + 150], [ri - wall, -h + 150], [ri - wall, 0], [ri, 0], [ri, -h], [0.1, -h]], 64));
      const wg = new THREE.CircleGeometry(ri - wall, 64);
      wg.translate(0, 0, -POOL_WATER);
      b.add(poolWaterMat(), wg);
      return;
    }
    const iw = w / 2 - coping, id = d / 2 - coping;
    // Coping slabs with a rounded front edge.
    b.add(m.slot(2), rbox(-w / 2, -d / 2, 0, w / 2, -id, 40, 8), rbox(-w / 2, id, 0, w / 2, d / 2, 40, 8), rbox(-w / 2, -id, 0, -iw, id, 40, 8), rbox(iw, -id, 0, w / 2, id, 40, 8));
    // Basin: the inner faces of the walls and the floor, tiled, seen from inside (double-sided).
    const a = iw - wall, e = id - wall, H = h - 150;
    const tiles = doubleSided(m.slot(1));
    const fl = new THREE.PlaneGeometry(2 * a, 2 * e); fl.translate(0, 0, -H);
    const wy = (y: number) => { const g = new THREE.PlaneGeometry(2 * a, H); g.rotateX(Math.PI / 2); g.translate(0, y, -H / 2); return g; };
    const wx = (x: number) => { const g = new THREE.PlaneGeometry(2 * e, H); g.rotateX(Math.PI / 2); g.rotateZ(Math.PI / 2); g.translate(x, 0, -H / 2); return g; };
    b.add(tiles, fl, wy(-e), wy(e), wx(-a), wx(a));
    // The top band of the walls between the coping and the basin.
    b.add(m.slot(1), rbox(-iw, -id, -60, iw, -e, 0, 2), rbox(-iw, e, -60, iw, id, 0, 2), rbox(-iw, -e, -60, -a, e, 0, 2), rbox(a, -e, -60, iw, e, 0, 2));
    // Steps in a corner.
    for (let k = 0; k < 3; k++) b.add(m.slot(1), rbox(-a, e - 400 * (3 - k), -h + 150, -a + 1400, e, -h + 150 + ((h - 150) * (k + 1)) / 4, 6));
    const wg = new THREE.PlaneGeometry(2 * a, 2 * e);
    wg.translate(0, 0, -POOL_WATER);
    b.add(poolWaterMat(), wg);
  };
}

/** A tree: a trunk and a crown of leafy clumps. */
function tree(kind: 'olive' | 'citrus' | 'palm'): Model {
  return (c) => {
    const { w, h, m, b } = c;
    const r = rng(c.seed);
    const bark = matteMat(m.color(2), 0.95);
    if (kind === 'palm') {
      const top = h - 1100;
      const pts = [V(0, 0, 0), V(60, 20, top * 0.35), V(160, 60, top * 0.7), V(220, 90, top)];
      b.add(bark, tube(pts, 150, 24, 12));
      for (let i = 0; i < 4; i++) b.add(bark, cyl(pts[3].x * (i / 4), pts[3].y * (i / 4), 175, top * (i / 4), top * (i / 4) + 40, 14));
      // Fronds: arched blades from the top of the trunk, rising a little and falling at their tips.
      const frond = leafMat(m.color(1)), frond2 = leafMat(tone(m.color(1), 0.08));
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + r() * 0.2, len = (w / 2) * (0.82 + r() * 0.16), rise = len * (0.18 + r() * 0.2), wid = 320 + r() * 120;
        const pos: number[] = [];
        const N = 12;
        const P = (t: number, s: number) => {
          const half = wid * Math.sin(Math.PI * Math.min(1, t * 1.05)) * 0.5 * s;
          const along = len * t, z = top + 80 + rise * 4 * t * (1 - t) - len * 0.35 * t * t;
          return [pts[3].x + Math.cos(a) * along - Math.sin(a) * half, pts[3].y + Math.sin(a) * along + Math.cos(a) * half, z - Math.abs(half) * 0.35];
        };
        for (let k = 0; k < N; k++) {
          const t0 = k / N, t1 = (k + 1) / N;
          const q = [P(t0, -1), P(t0, 0), P(t1, 0), P(t1, -1), P(t0, 1), P(t1, 1)];
          pos.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3], ...q[1], ...q[4], ...q[5], ...q[1], ...q[5], ...q[2]);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.computeVertexNormals();
        b.add(i % 3 ? frond : frond2, g);
      }
      return;
    }
    const trunkH = h * (kind === 'olive' ? 0.36 : 0.28);
    const tw = kind === 'olive' ? 150 : 80;
    b.add(bark, tube([V(0, 0, 0), V(40, -20, trunkH * 0.4), V(-30, 25, trunkH * 0.75), V(10, 0, trunkH + 150)], tw, 20, 10));
    if (kind === 'olive') { b.add(bark, tube([V(-20, 10, trunkH * 0.6), V(-260, 120, trunkH * 0.95), V(-420, 180, trunkH + 500)], 60, 12, 8)); b.add(bark, tube([V(20, -10, trunkH * 0.7), V(240, -150, trunkH + 200), V(380, -220, trunkH + 650)], 55, 12, 8)); }
    const clumps = kind === 'olive' ? 9 : 7;
    const leaf = leafMat(m.color(1)), leaf2 = leafMat(tone(m.color(1), kind === 'olive' ? 0.12 : 0.06));
    const crownH = h - trunkH, cz = trunkH + crownH * 0.55;
    for (let k = 0; k < clumps; k++) {
      const a = r() * Math.PI * 2, rr = (w / 2) * (0.25 + 0.45 * r());
      const cx = Math.cos(a) * rr * 0.75, cy = Math.sin(a) * rr * 0.75, z = cz + (r() - 0.4) * crownH * 0.5;
      const cr = Math.min(w / 2 - rr * 0.75, crownH * 0.4) * (0.75 + r() * 0.3) + 250;
      // Inner volume (shade) and leaves on its surface.
      b.add(matteMat(tone(m.color(1), -0.06), 0.9), ball(cx, cy, z, cr * 0.78, cr * 0.78, cr * 0.6, 14));
      const nLeaves = kind === 'olive' ? 120 : 90;
      for (let i = 0; i < nLeaves; i++) {
        const u = r() * Math.PI * 2, v = Math.acos(2 * r() - 1);
        const px = cx + Math.cos(u) * Math.sin(v) * cr * 0.85, py = cy + Math.sin(u) * Math.sin(v) * cr * 0.85, pz = z + Math.cos(v) * cr * 0.68;
        const len = kind === 'olive' ? 150 + r() * 80 : 130 + r() * 60;
        const g = leafGeom(len, len * (kind === 'olive' ? 0.22 : 0.42), 0.2);
        g.rotateX(-0.5 - r() * 1.2); g.rotateZ(u - Math.PI / 2 + (r() - 0.5));
        g.translate(px, py, pz);
        b.add(r() < 0.35 ? leaf2 : leaf, g);
      }
      if (kind === 'citrus') for (let i = 0; i < 5; i++) { const u = r() * Math.PI * 2; b.add(matteMat('#e8c234', 0.5), ball(cx + Math.cos(u) * cr * 0.8, cy + Math.sin(u) * cr * 0.8, z - cr * 0.2 + r() * cr * 0.4, 45, 45, 50, 10)); }
    }
  };
}

/** A clipped hedge: a rounded block of foliage with a leafy, uneven surface. */
const hedge: Model = (c) => {
  const { w, d, h, m, b } = c;
  const r = rng(c.seed);
  b.add(matteMat(tone(m.color(1), -0.12), 0.95), rbox(-w / 2 + 40, -d / 2 + 40, 0, w / 2 - 40, d / 2 - 40, h - 40, Math.min(d, h) * 0.3, 4));
  const leaf = leafMat(m.color(1)), leaf2 = leafMat(tone(m.color(1), 0.08));
  const n = Math.min(1600, Math.round((w * h) / 9000 + (w * d) / 15000));
  for (let i = 0; i < n; i++) {
    const face = r();
    let x: number, y: number, z: number, nx = 0, ny = 0, nz = 0;
    if (face < 0.42) { x = (r() - 0.5) * w; y = -d / 2; z = r() * h; ny = -1; }
    else if (face < 0.84) { x = (r() - 0.5) * w; y = d / 2; z = r() * h; ny = 1; }
    else { x = (r() - 0.5) * w; y = (r() - 0.5) * d; z = h; nz = 1; }
    const g = leafGeom(70 + r() * 40, 30 + r() * 15, 0.3);
    g.rotateX(nz ? -0.3 - r() : ny < 0 ? -1.3 - r() * 0.4 : -1.3 - r() * 0.4);
    g.rotateZ(ny > 0 ? Math.PI + (r() - 0.5) : nx ? Math.PI / 2 : (r() - 0.5) + (nz ? r() * 6 : 0));
    g.translate(x, y + ny * 10, z - (nz ? 10 : 0));
    b.add(r() < 0.3 ? leaf2 : leaf, g);
  }
};

const parasol: Model = (c) => {
  const { w, h, m, b } = c;
  b.add(m.slot(2), lathe(0, 0, [[0.1, 0], [280, 0], [280, 40], [80, 70], [30, 80], [0.1, 80]], 40), cyl(0, 0, 24, 60, h, 16));
  const R = w / 2, n = 8;
  const prof: [number, number][] = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10; prof.push([Math.max(0.1, R * (1 - t)), h - 380 + 300 * Math.pow(t, 0.7)]); }
  const canopy = lathe(0, 0, prof.reverse() as [number, number][], n);
  b.add(m.slot(1), canopy);
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; b.add(m.slot(2), rod(V(0, 0, h - 90), V(Math.cos(a) * R * 0.98, Math.sin(a) * R * 0.98, h - 385), 8, 6)); }
};

const gardenLamp: Model = (c) => {
  const { h, m, b } = c;
  b.add(metalMat(m.color(1), 0.45), cyl(0, 0, 90, 0, h - 230, 24), cyl(0, 0, 125, h - 45, h, 24), cyl(0, 0, 70, h - 230, h - 215, 24));
  b.add(m.lampOn ? glowMat(m.lampColor, 0.6) : matteMat('#e8e4da', 0.4), cyl(0, 0, 105, h - 215, h - 45, 24));
};

/** Sun lounger: a slatted wooden frame on legs, a thick padded mattress and a raised back. */
const lounger: Model = (c) => {
  const { w, d, h, m, b } = c;
  const seat = h * 0.85, back = 650, lift = 380;
  const wood = m.slot(2), pad = m.slot(1);
  b.add(wood, rbox(-w / 2, -d / 2 + 60, 0, -w / 2 + 40, d / 2 - 60, 60, 6), rbox(w / 2 - 40, -d / 2 + 60, 0, w / 2, d / 2 - 60, 60, 6));
  for (const y of [-d / 2 + 120, 0, d / 2 - 200]) b.add(wood, rbox(-w / 2 + 10, y - 25, 50, w / 2 - 10, y + 25, seat - 60, 4));
  b.add(wood, rbox(-w / 2, -d / 2 + 40, seat - 90, w / 2, d / 2 - back, seat - 50, 6));
  b.add(pad, cushion(-w / 2 + 25, -d / 2 + 50, seat - 50, w / 2 - 25, d / 2 - back + 20, seat + 40, 0.25));
  // Back rest: tilted, with its own cushion.
  const tilt = Math.atan2(lift, back);
  const bk = cushion(-w / 2 + 25, 0, -45, w / 2 - 25, Math.hypot(back, lift) - 40, 45, 0.25);
  bk.rotateX(tilt); bk.translate(0, d / 2 - back, seat);
  b.add(pad, bk);
};

/** Garden sofa and armchair: a frame of square tubes, a back and sides of stretched rope, and loose cushions. */
const gardenSeat = (seats: number): Model => (c) => {
  const { w, d, h, m, b } = c, f = m.slot(2), pad = m.slot(1), rope = matteMat(tone(m.color(2), 0.16), 0.95);
  const t = 40, seat = Math.min(420, h * 0.6), low = seat - 170, armH = h * 0.8, X = w / 2, Y = d / 2;
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -X : X - t, x1 = x0 + t;
    b.add(f, rbox(x0, -Y, 0, x1, -Y + t, armH - 12, 4), rbox(x0, Y - t, 0, x1, Y, h - t, 4), rbox(x0, -Y + t, low, x1, Y - t, low + t, 4));
    // The arm: a wide flat board.
    b.add(f, rbox(s < 0 ? -X : X - 75, -Y, armH - 14, s < 0 ? -X + 75 : X, Y - t, armH + 8, 5));
    for (let y = -Y + t + 24; y < Y - t - 10; y += 34) b.add(rope, rod(V(x0 + t / 2, y, low + t), V(x0 + t / 2, y, armH - 14), 6, 6));
  }
  b.add(f, rbox(-X, Y - t, h - t, X, Y, h, 4), rbox(-X + t, Y - t, low, X - t, Y, low + t, 4), rbox(-X + t, -Y, low, X - t, -Y + t, low + t, 4));
  const n = Math.max(6, Math.round((w - 2 * t) / 34));
  for (let i = 1; i < n; i++) { const x = -X + t + ((w - 2 * t) * i) / n; b.add(rope, rod(V(x, Y - t / 2, low + t), V(x, Y - t / 2, h - t), 6, 6)); }
  // The seat rests on boards across the frame.
  for (let y = -Y + t + 20; y < Y - t - 60; y += 95) b.add(f, rbox(-X + t, y, low + 8, X - t, y + 70, low + 28, 3, 1));
  const inner = w - 2 * 78, sw = inner / seats, top = Math.min(h - 6, seat + 400) - seat;
  for (let i = 0; i < seats; i++) {
    const x0 = -X + 78 + i * sw + 3, x1 = x0 + sw - 6;
    b.add(pad, cushion(x0, -Y + 12, low + 30, x1, Y - t - 30, seat, 0.18, 45));
    const back = cushion(x0 + 4, -70, 0, x1 - 4, 70, top, 0.26, 55);
    back.rotateX(-0.14); back.translate(0, Y - t - 92 - top * 0.07, seat - 6);
    b.add(pad, back);
  }
  if (seats > 1) {
    const second = fabricMat(tone(m.color(1), -0.16));
    for (const s of [-1, 1]) { const p = cushion(-200, -50, 0, 200, 50, Math.min(380, h - seat - 8), 0.45, 80); p.rotateX(-0.3); p.rotateZ(s * 0.3); p.translate(s * (X - 78 - 190), Y - t - 235, seat - 4); b.add(second, p); }
  }
};

/** Garden table: a top of boards with narrow gaps in a frame, and square legs under an apron. */
const gardenTable: Model = (c) => {
  const { w, d, h, m, b } = c, wood = m.slot(1), leg = m.slot(2), X = w / 2, Y = d / 2, e = 90, n = Math.max(3, Math.round((d - 8) / 100)), bw = d / n;
  for (const s of [-1, 1]) b.add(wood, rbox(s < 0 ? -X : X - e, -Y, h - 34, s < 0 ? -X + e : X, Y, h, 4));
  for (let i = 0; i < n; i++) b.add(wood, rbox(-X + e + 4, -Y + i * bw + (i ? 3 : 0), h - 32, X - e - 4, -Y + (i + 1) * bw - (i < n - 1 ? 3 : 0), h - 1, 3));
  for (const s of [-1, 1]) b.add(leg, rbox(-X + 85, s < 0 ? -Y + 60 : Y - 85, h - 95, X - 85, s < 0 ? -Y + 85 : Y - 60, h - 34, 3), rbox(s < 0 ? -X + 60 : X - 85, -Y + 60, h - 95, s < 0 ? -X + 85 : X - 60, Y - 60, h - 34, 3));
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const x = sx * (X - 85), y = sy * (Y - 85); b.add(leg, rbox(x - 32, y - 32, 0, x + 32, y + 32, h - 34, 5)); }
  b.add(leg, rbox(-35, -Y + 60, h - 70, 35, Y - 60, h - 34, 3));
};

export const OUTDOOR: Record<string, Model> = {
  'garden-sofa': gardenSeat(3), 'garden-armchair': gardenSeat(1), 'garden-table': gardenTable,
  'sun-lounger': lounger,
  'pool-rect': pool(false), 'pool-lap': pool(false), 'pool-round': pool(true),
  'tree-olive': tree('olive'), 'tree-citrus': tree('citrus'), 'tree-palm': tree('palm'),
  hedge, parasol, 'outdoor-lamp': gardenLamp,
};
export type { Ctx };
