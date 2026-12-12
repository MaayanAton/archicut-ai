// 6.0: detailed kitchen appliances and bathroom fittings: stainless fridges with doors and handles, ovens with a glass
// door, cooktops with burners, a range hood, washers with a round door; toilets, basins and bathtubs as real hollow
// ceramic shells, showers with framed glass, mirrors that reflect. Each fills exactly the item's box (w × d × h).

import * as THREE from 'three';
import { type Builder, cyl, lathe, rbox, rod } from './kit';
import { ceramicMat, glowMat, matteMat, metalMat, mirrorMat } from './mats';
import { thinGlass } from '../pbr';
import type { Ctx, Model } from './living';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/**
 * A hollow shell with a rounded-rectangle (superellipse) outline: outer wall, rim, inner wall and a floor. Used for
 * bathtubs, basins and pools. a, b = half width / depth at the rim; wall = rim width; depth = inner depth.
 */
export function shell(a: number, b: number, h: number, wall: number, depth: number, p = 4, seg = 72, z0 = 0, taper = 0.06): THREE.BufferGeometry {
  const ring = (ra: number, rb: number, z: number) => {
    const out: [number, number, number][] = [];
    for (let i = 0; i < seg; i++) {
      const t = (i / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      out.push([Math.sign(c) * ra * Math.pow(Math.abs(c), 2 / p), Math.sign(s) * rb * Math.pow(Math.abs(s), 2 / p), z]);
    }
    return out;
  };
  const ai = a - wall, bi = b - wall;
  const floorZ = z0 + h - depth;
  const rings = [
    ring(a * (1 - taper), b * (1 - taper), z0),
    ring(a, b, z0 + h - 12),
    ring(a - 6, b - 6, z0 + h),
    ring(ai + 6, bi + 6, z0 + h),
    ring(ai, bi, z0 + h - 14),
    ring(ai * 0.97, bi * 0.97, floorZ + depth * 0.45),
    ring(ai * 0.86, bi * 0.86, floorZ + 30),
    ring(ai * 0.7, bi * 0.7, floorZ),
  ];
  const pos: number[] = [];
  const idx: number[] = [];
  for (const r of rings) for (const q of r) pos.push(...q);
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < seg; i++) {
    const a0 = k * seg + i, a1 = k * seg + ((i + 1) % seg), b0 = (k + 1) * seg + i, b1 = (k + 1) * seg + ((i + 1) % seg);
    idx.push(a0, a1, b1, a0, b1, b0);
  }
  // Floor and bottom caps.
  const cTop = pos.length / 3; pos.push(0, 0, floorZ);
  const last = (rings.length - 1) * seg;
  for (let i = 0; i < seg; i++) idx.push(cTop, last + ((i + 1) % seg), last + i);
  const cBot = pos.length / 3; pos.push(0, 0, z0);
  for (let i = 0; i < seg; i++) idx.push(cBot, i, (i + 1) % seg);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const handleBar = (b: Builder, x: number, y: number, z0: number, z1: number) => {
  b.add(metalMat('#b8bec4', 0.2), rod(V(x, y - 45, z0), V(x, y - 45, z1), 11, 12), rod(V(x, y, z0 + 20), V(x, y - 45, z0 + 20), 7, 8), rod(V(x, y, z1 - 20), V(x, y - 45, z1 - 20), 7, 8));
};

const fridge: Model = (c) => {
  const { w, d, h, m, b } = c;
  const body = m.slot(1);
  b.add(body, rbox(-w / 2, -d / 2 + 40, 0, w / 2, d / 2, h, 18, 3));
  const split = h * 0.38, gap = 6;
  b.add(body, rbox(-w / 2, -d / 2, gap, w / 2, -d / 2 + 42, split - gap / 2, 14, 3), rbox(-w / 2, -d / 2, split + gap / 2, w / 2, -d / 2 + 42, h - gap, 14, 3));
  handleBar(b, w / 2 - 60, -d / 2, split - 360, split - 60);
  handleBar(b, w / 2 - 60, -d / 2, split + 80, split + 680);
};

const fridgeDouble: Model = (c) => {
  const { w, d, h, m, b } = c;
  const body = m.slot(1);
  b.add(body, rbox(-w / 2, -d / 2 + 40, 0, w / 2, d / 2, h, 18, 3));
  for (const s of [-1, 1]) {
    b.add(body, rbox(s < 0 ? -w / 2 : 3, -d / 2, 6, s < 0 ? -3 : w / 2, -d / 2 + 42, h - 6, 14, 3));
    handleBar(b, s * 50, -d / 2, h * 0.35, h * 0.8);
  }
};

const oven: Model = (c) => {
  const { w, d, h, m, b } = c;
  b.add(m.slot(1), rbox(-w / 2, -d / 2 + 20, 0, w / 2, d / 2, h, 6, 2));
  b.add(matteMat('#1c1e21', 0.4), rbox(-w / 2 + 6, -d / 2 + 2, h * 0.1, w / 2 - 6, -d / 2 + 22, h * 0.78, 6, 2));
  b.add(thinGlass('tinted'), rbox(-w / 2 + 60, -d / 2, h * 0.2, w / 2 - 60, -d / 2 + 4, h * 0.68, 4, 1));
  b.add(metalMat('#c0c5ca', 0.2), rod(V(-w / 2 + 70, -d / 2 - 30, h * 0.73), V(w / 2 - 70, -d / 2 - 30, h * 0.73), 9, 10));
  for (let i = 0; i < 5; i++) b.add(metalMat('#9ba1a7', 0.3), rbox(-w / 2 + 64 + (i * (w - 160)) / 4, -d / 2 - 18, h * 0.82, -w / 2 + 96 + (i * (w - 160)) / 4, -d / 2 + 4, h * 0.86, 6, 2));
};

const cooktop: Model = (c) => {
  const { w, d, h, b } = c;
  b.add(new THREE.MeshPhysicalMaterial({ color: '#0d0f11', roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.03 }), rbox(-w / 2, -d / 2, 0, w / 2, d / 2, Math.max(6, h), 4, 2));
  const ring = matteMat('#3a3d41', 0.5);
  for (const [sx, sy, r] of [[-1, -1, 0.17], [1, -1, 0.13], [-1, 1, 0.13], [1, 1, 0.16]] as const) {
    const g = new THREE.TorusGeometry(Math.min(w, d) * r, 2.5, 6, 48);
    g.translate((sx * w) / 4, (sy * d) / 4, Math.max(6, h) + 0.5);
    b.add(ring, g);
  }
};

const hood: Model = (c) => {
  const { w, d, h, m, b } = c;
  const body = m.slot(1);
  b.add(body, rbox(-w / 2, -d / 2, 0, w / 2, d / 2, Math.min(90, h * 0.2), 6, 2));
  b.add(body, lathe(0, 0, [[0.1, Math.min(90, h * 0.2)], [w * 0.5, Math.min(90, h * 0.2)], [w * 0.16, h * 0.42], [0.1, h * 0.42]], 4).rotateZ(Math.PI / 4).scale(1, d / w, 1));
  b.add(body, rbox(-w * 0.14, d / 2 - w * 0.25, h * 0.42, w * 0.14, d / 2, h, 3, 2));
  b.add(glowMat('#fff3dc', 0.6), rbox(-w * 0.3, -d * 0.2, -2, w * 0.3, d * 0.1, 0, 2, 1));
};

const dishwasher: Model = (c) => {
  const { w, d, h, m, b } = c;
  b.add(m.slot(1), rbox(-w / 2, -d / 2 + 20, 0, w / 2, d / 2, h, 4, 2), rbox(-w / 2 + 3, -d / 2, 100, w / 2 - 3, -d / 2 + 22, h - 3, 4, 2));
  b.add(metalMat('#b9bec3', 0.25), rbox(-w / 2 + 60, -d / 2 - 14, h - 60, w / 2 - 60, -d / 2, h - 40, 4, 2));
};

const microwave: Model = (c) => {
  const { w, d, h, m, b } = c;
  b.add(m.slot(1), rbox(-w / 2, -d / 2, 0, w / 2, d / 2, h, 10, 2));
  b.add(thinGlass('tinted'), rbox(-w / 2 + 25, -d / 2 - 2, 25, w / 2 - 120, -d / 2 + 2, h - 25, 4, 1));
  b.add(matteMat('#1c1e21', 0.4), rbox(w / 2 - 105, -d / 2 - 2, 25, w / 2 - 20, -d / 2 + 2, h - 25, 4, 1));
};

const washer: Model = (c) => {
  const { w, d, h, m, b } = c;
  b.add(m.slot(1), rbox(-w / 2, -d / 2, 0, w / 2, d / 2, h, 16, 3));
  const r = Math.min(w, h) * 0.3, cz = h * 0.45;
  const rim = new THREE.TorusGeometry(r, 22, 12, 48); rim.rotateX(Math.PI / 2); rim.translate(0, -d / 2 - 6, cz);
  b.add(metalMat('#c9ced3', 0.25), rim);
  const glass = new THREE.CircleGeometry(r - 10, 48); glass.rotateX(Math.PI / 2); glass.translate(0, -d / 2 - 2, cz);
  b.add(thinGlass('tinted'), glass);
  b.add(matteMat('#2b2e32', 0.5), rbox(-w / 2 + 30, -d / 2 - 2, h - 110, w / 2 - 30, -d / 2 + 2, h - 30, 6, 2));
};

// ---------------------------------------------------------------- bathroom

const toilet: Model = (c) => {
  const { w, d, h, m, b } = c;
  const cer = ceramicMat(m.color(1));
  const tankD = 180;
  b.add(cer, rbox(-w / 2, d / 2 - tankD, 380, w / 2, d / 2, h, 30, 4));
  // Bowl: a hollow shell stretched along the depth, on a narrower foot.
  const bowlD = d - tankD + 40;
  const bowl = shell(w / 2, bowlD / 2, 400, 45, 230, 2.6, 64, 0, 0.32);
  bowl.translate(0, -d / 2 + bowlD / 2, 0);
  b.add(cer, bowl);
  // Seat and lid (slightly open).
  const seat = shell(w / 2 - 2, bowlD / 2 - 2, 22, 70, 22, 2.6, 64, 400, 0);
  seat.translate(0, -d / 2 + bowlD / 2, 0);
  b.add(ceramicMat('#fdfdfc'), seat);
  b.add(metalMat('#d8dce0', 0.15), rbox(-30, d / 2 - tankD / 2 - 15, h - 4, 30, d / 2 - tankD / 2 + 15, h, 6, 2));
};

const toiletWall: Model = (c) => {
  const { w, d, h, m, b } = c;
  const cer = ceramicMat(m.color(1));
  const bowl = shell(w / 2, (d - 40) / 2, 380, 45, 220, 2.6, 64, h - 380 - 20, 0.2);
  bowl.translate(0, -20, 0);
  b.add(cer, bowl);
  b.add(metalMat('#d8dce0', 0.15), rbox(-90, d / 2 - 12, h * 0.75, 90, d / 2, h * 0.75 + 140, 8, 2));
};

const basin: Model = (c) => {
  const { w, d, h, m, b } = c;
  const cer = ceramicMat(m.color(1));
  b.add(cer, shell(w / 2, d / 2, h, 30, h * 0.85, 4.5, 72, 0, 0.04));
  // Tap at the back.
  const tz = h;
  b.add(metalMat('#dfe3e7', 0.1), cyl(0, d / 2 - 50, 18, tz, tz + 130, 24), rod(V(0, d / 2 - 50, tz + 125), V(0, d / 2 - 150, tz + 110), 12, 12), cyl(0, d / 2 - 50, 10, tz + 130, tz + 160, 16));
};

const bathtub: Model = (c) => {
  const { w, d, h, m, b } = c;
  b.add(ceramicMat(m.color(1)), shell(w / 2, d / 2, h, 70, h - 60, 5.5, 96, 0, 0));
};

const bathFree: Model = (c) => {
  const { w, d, h, m, b } = c;
  b.add(ceramicMat(m.color(1)), shell(w / 2, d / 2, h, 35, h - 60, 2.8, 96, 0, 0.16));
};

const shower: Model = (c) => {
  const { w, d, h, m, b } = c;
  b.add(ceramicMat(m.color(1)), rbox(-w / 2, -d / 2, 0, w / 2, d / 2, 40, 8, 2));
  const frame = metalMat('#aeb4ba', 0.25), glass = thinGlass('clear');
  b.add(glass, rbox(-w / 2, -d / 2, 40, w / 2, -d / 2 + 8, h, 1, 1), rbox(-w / 2, -d / 2, 40, -w / 2 + 8, d / 2, h, 1, 1));
  b.add(frame, rbox(-w / 2, -d / 2, h - 20, w / 2, -d / 2 + 12, h, 2, 1), rbox(-w / 2, -d / 2, h - 20, -w / 2 + 12, d / 2, h, 2, 1), rbox(w / 2 - 15, -d / 2, 40, w / 2, -d / 2 + 15, h, 2, 1));
  b.add(metalMat('#dfe3e7', 0.1), rod(V(w / 4, d / 2 - 10, h - 100), V(w / 4, d / 2 - 140, h - 140), 10, 10), cyl(w / 4, d / 2 - 140, 80, h - 160, h - 145, 32));
  b.add(metalMat('#dfe3e7', 0.1), cyl(w / 4, d / 2 - 25, 12, 900, h - 100, 12));
};

const mirror: Model = (c) => {
  const { w, d, h, m, b } = c;
  b.add(m.slot(2), rbox(-w / 2, -d / 2 + 6, 0, w / 2, d / 2, h, 4, 2));
  b.add(mirrorMat(), rbox(-w / 2 + 20, -d / 2, 20, w / 2 - 20, -d / 2 + 8, h - 20, 1, 1));
};

const mirrorRound: Model = (c) => {
  const { w, d, h, m, b } = c;
  const r = Math.min(w, h) / 2;
  const frame = new THREE.TorusGeometry(r - 14, 14, 12, 64); frame.rotateX(Math.PI / 2); frame.translate(0, 0, h / 2);
  b.add(m.slot(2), frame);
  const g = new THREE.CircleGeometry(r - 20, 64); g.rotateX(Math.PI / 2); g.translate(0, -d / 2 + 2, h / 2);
  b.add(mirrorMat(), g);
};

export const KITCHEN_BATH: Record<string, Model> = {
  fridge, 'fridge-double': fridgeDouble, oven, cooktop, hood, dishwasher, microwave, washer, dryer: washer,
  toilet, 'toilet-wall': toiletWall, basin, bathtub, 'bath-free': bathFree, shower, 'shower-rect': shower, mirror, 'mirror-round': mirrorRound, 'mirror-lit': mirror,
};

export type { Ctx };
