// 6.1: the detailed spa tub: a moulded shell with a place for each person, headrests, massage jets, lamps under the
// water, a rounded rim, cladding (boards when it is wood), and moving water with bubbles.

import * as THREE from 'three';
import { cushion, cyl, lathe, loft, rbox } from './kit';
import { glowMat, matteMat, metalMat } from './mats';
import type { Ctx, Model } from './living';
import { rng } from '../noise';
import { spaBubbles, spaTintMaterial, spaWaterMaterial, type SpaWaterLook } from '../spaWater';
import { spaAt, spaGirth, spaOf, spaSeats, spaSteps, type Spa } from '../../building/spa';

type P3 = [number, number, number];

const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** The tub's inside: how far in and how high the shell is at each step of its profile, at a place around the tub. */
function shellProfile(s: Spa) {
  const seats = spaSeats(s), n = seats.length, P = spaGirth(s), each = P / n, dw = s.water - s.seat, half = Math.min(s.w, s.d) / 2;
  const out = Math.min(140, half - s.bench - 20), k = Math.min(1, each / 520);
  return (u: number): [number, number][] => {
    // 1 on the border between two seats, 0 in the middle of a seat.
    const off = Math.min(...seats.map((c) => { const q = Math.abs(((u - c) % 1 + 1.5) % 1 - 0.5); return q; }));
    const ridge = Math.exp(-((((0.5 / n - off) * P) / 95) ** 2)) * k, dip = Math.cos(Math.min(1, off * n * 2) * (Math.PI / 2)) ** 2;
    return [
      [s.rim + 3, s.top - 42],
      [s.rim + 8 + 14 * ridge, s.water + 8],
      [s.rim + 20 + 42 * ridge - 10 * dip, s.water - 0.25 * dw],
      [s.rim + 38 + 66 * ridge - 16 * dip, s.water - 0.55 * dw],
      [s.rim + 58 + 82 * ridge - 8 * dip, s.seat + 0.24 * dw],
      [s.rim + 84 + 86 * ridge, s.seat + 26 + 40 * ridge],
      [s.rim + 122 + 66 * ridge, s.seat + 4 + 58 * ridge],
      [mix(s.rim, s.bench, 0.58), s.seat - 10 * dip + 60 * ridge],
      [s.bench - 46, s.seat + 48 * ridge],
      [s.bench - 14, s.seat - 7 + 36 * ridge],
      [s.bench + 2, s.seat - 32 + 18 * ridge],
      [s.bench + 12, s.seat - 90],
      [s.bench + 24, s.floor + 90],
      [s.bench + 44, s.floor + 34],
      [s.bench + 40 + out * 0.4, s.floor + 8],
      [s.bench + 40 + out, s.floor],
    ];
  };
}

/** Where the shell is at a height below the water, going down its back rest. */
function onWall(prof: [number, number][], z: number): { inset: number; slope: number } {
  for (let i = 1; i < 6; i++) if (z <= prof[i][1] && z >= prof[i + 1][1]) {
    const [i0, z0] = prof[i], [i1, z1] = prof[i + 1], k = (z0 - z) / Math.max(1, z0 - z1);
    return { inset: mix(i0, i1, k), slope: Math.atan2(i1 - i0, z0 - z1) };
  }
  return { inset: prof[4][0], slope: 0.2 };
}

/** A part made around the z axis, set on the shell at p so that it looks along the direction n (level) tilted up. */
function facing(g: THREE.BufferGeometry, p: P3, n: [number, number], up: number): THREE.BufferGeometry {
  const dir = new THREE.Vector3(n[0] * Math.cos(up), n[1] * Math.cos(up), Math.sin(up));
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir));
  return g.translate(p[0], p[1], p[2]) as THREE.BufferGeometry;
}

const tub = (kind: string): Model => (c: Ctx) => {
  const { m, b } = c, s = spaOf(kind, c.w, c.d, c.h, c.opt), us = spaSteps(s, 112), P = spaGirth(s);
  const at = (u: number, inset: number, z: number): P3 => { const q = spaAt(s, u, inset).p; return [q[0], q[1], z]; };
  const ring = (inset: number, z: number) => us.map((u) => at(u, inset, z));
  const shell = m.slot(2), rimMat = m.slot(s.rimSlot), clad = m.slot(1);
  const half = Math.min(s.w, s.d) / 2;

  // The moulded shell, down to its floor, and the outside of the part below the floor (seen from the storey under it).
  const prof = shellProfile(s), rows = us.map(prof);
  const deep = Math.max(...rows.map((r) => r[r.length - 1][0]));
  b.add(shell, loft([...rows[0].map((_, k) => us.map((u, i) => at(u, rows[i][k][0], rows[i][k][1]))), ring(mix(deep, half, 0.5), s.floor), ring(half, s.floor)]));
  if (s.bottom < 0) b.add(shell, loft([ring(half, s.bottom), ring(s.clad, s.bottom)]), loft([ring(s.clad, s.bottom), ring(s.clad, 0)]));

  // Rim: a rounded lip outside, a soft edge towards the water.
  const e = Math.min(16, s.rim / 4), lip = s.top - 50;
  b.add(rimMat, loft([
    ring(s.clad + 6, lip), ring(3, lip), ring(0, lip + 5), ring(0, s.top - e), ring(e * 0.3, s.top - e * 0.35), ring(e, s.top),
    ring(s.rim - e * 1.6, s.top - 2), ring(s.rim - e * 0.5, s.top - 6), ring(s.rim + 1, s.top - 18), ring(s.rim + 4, s.top - 46),
  ]));

  // Cladding above the floor: boards around the tub when it is wood, one smooth face otherwise; a dark plinth.
  const z0 = Math.max(0, s.bottom);
  if (lip - z0 > 60) {
    const foot = s.bottom >= 0 ? 45 : 0;
    if (foot) b.add(matteMat('#26282b', 0.8), loft([ring(s.clad + 30, z0), ring(s.clad + 30, z0 + foot + 6), ring(s.clad + 1, z0 + foot + 6)]));
    if (m.isWood(1)) {
      const H = lip - z0 - foot, k = Math.max(1, Math.round(H / 118)), each = H / k;
      b.add(matteMat('#1d1a17', 0.9), loft([ring(s.clad + 9, z0 + foot), ring(s.clad + 9, lip)]));
      for (let i = 0; i < k; i++) { const a = z0 + foot + i * each + 3, q = z0 + foot + (i + 1) * each - 3; b.addMapped(clad, loft([ring(s.clad + 9, a), ring(s.clad + 2, a + 1), ring(s.clad, a + 4), ring(s.clad, q - 4), ring(s.clad + 2, q - 1), ring(s.clad + 9, q)], true)); }
    } else b.addMapped(clad, loft([ring(s.clad, z0 + foot), ring(s.clad, lip)], true));
  }

  // One place per person: a headrest and two columns of jets in the back rest; a jet for the feet below.
  const chrome = metalMat('#d3d8dc', 0.16), dark = matteMat('#22262b', 0.5), rest = matteMat('#3a4046', 0.62);
  const seats = spaSeats(s), dz = s.water - s.seat;
  const jet = (u: number, z: number, r: number) => {
    const w = onWall(prof(u), z), q = spaAt(s, u, w.inset - 1);
    const p: P3 = [q.p[0], q.p[1], z];
    b.add(chrome, facing(lathe(0, 0, [[r * 0.42, 9], [r * 0.6, 11], [r * 0.92, 7], [r, 0]], 16), p, q.n, w.slope));
    b.add(dark, facing(lathe(0, 0, [[0.1, 4], [r * 0.42, 5]], 12), p, q.n, w.slope));
  };
  for (const u of seats) {
    const w = Math.min(300, (P / s.seats) * 0.55), q = spaAt(s, u, s.rim + 14), t = Math.atan2(-q.n[0], q.n[1]);
    const g = cushion(-w / 2, -34, -26, w / 2, 34, 26, 0.12, 20);
    g.rotateX(-0.6); g.rotateZ(t); g.translate(q.p[0], q.p[1], s.top - 26);
    b.add(rest, g);
    const du = Math.min(105, (P / s.seats) * 0.2) / P;
    for (const [z, r] of [[0.74, 21], [0.52, 25], [0.32, 21]]) for (const sg of [-1, 1]) jet(u + sg * du, s.seat + dz * z, r);
    const f = spaAt(s, u, s.bench + 15);
    b.add(chrome, facing(lathe(0, 0, [[18, 10], [26, 13], [40, 8], [44, 0]], 18), [f.p[0], f.p[1], mix(s.floor, s.seat, 0.5)], f.n, 0.08));
    b.add(dark, facing(lathe(0, 0, [[0.1, 6], [18, 7]], 12), [f.p[0], f.p[1], mix(s.floor, s.seat, 0.5)], f.n, 0.08));
  }
  // Lamps under the water, on the borders between the seats, and a larger one in the foot well.
  const lens = m.lampOn ? glowMat(m.lampColor, 0.5 + 0.9 * m.lampDim) : matteMat('#e7eef0', 0.25);
  const lamp = (p: P3, n: [number, number], r: number) => {
    b.add(chrome, facing(lathe(0, 0, [[r, 8], [r * 1.25, 7], [r * 1.35, 0]], 20), p, n, 0.1));
    b.add(lens, facing(lathe(0, 0, [[0.1, 10], [r * 0.7, 9], [r, 6]], 18), p, n, 0.1));
  };
  for (const u of seats) {
    const e1 = u + 0.5 / s.seats, z = s.seat + dz * 0.5, q = spaAt(s, e1, onWall(prof(e1), z).inset - 1);
    lamp([q.p[0], q.p[1], z], q.n, 20);
  }
  const back = spaAt(s, seats[0] + 0.5 / s.seats, s.bench + 15);
  lamp([back.p[0], back.p[1], mix(s.floor, s.seat, 0.55)], back.n, 46);
  // Water intakes in the floor.
  for (const sg of [-1, 1]) b.add(chrome, cyl(sg * Math.min(150, (half - s.bench) * 0.4), 0, 48, s.floor, s.floor + 6, 24));
  // Controls on the rim, between two places at the back: a small screen and an air knob.
  if (s.rim >= 110) {
    const e1 = seats[Math.floor(s.seats / 2)] + 0.5 / s.seats, q = spaAt(s, e1, s.rim * 0.5), t = Math.atan2(-q.n[0], q.n[1]);
    const put = (g: THREE.BufferGeometry) => { g.rotateZ(t); g.translate(q.p[0], q.p[1], s.top); return g; };
    b.add(dark, put(rbox(-95, -32, -2, 45, 32, 7, 6, 3)));
    b.add(m.lampOn ? glowMat('#9fe0ff', 0.35) : dark, put(rbox(-82, -20, 6, 32, 20, 8, 2, 2)));
    b.add(chrome, put(lathe(95, 0, [[0.1, 20], [18, 20], [22, 16], [24, 0]], 24)));
  }

  // The water: deeper in colour over the foot well, boiling over the jets.
  const look: SpaWaterLook = { color: m.color(3), bubbles: s.bubbles, glow: m.lampColor, power: m.lampOn ? 0.55 * m.lampDim : 0, moving: !!c.wind };
  const N = 26, rings: P3[][] = [], depth: number[] = [], jets: number[] = [];
  const sources = seats.flatMap((u) => [{ p: spaAt(s, u, s.rim + 95).p, r: 190, k: 1 }, { p: spaAt(s, u, s.bench + 70).p, r: 230, k: 0.75 }]);
  for (let k = 0; k <= N; k++) {
    const inset = mix(s.rim + 7, half, k / N), r = ring(inset, 0);
    rings.push(r);
    r.forEach((p, i) => {
      const z = (() => { const pr = rows[i]; let j = 1; while (j < pr.length - 1 && pr[j][0] < inset) j++; return pr[j][1]; })();
      depth.push(Math.max(0, Math.min(1, (s.seat + 40 - z) / Math.max(1, s.seat - s.floor))));
      jets.push(Math.min(1, sources.reduce((a, q) => a + q.k * Math.exp(-((p[0] - q.p[0]) ** 2 + (p[1] - q.p[1]) ** 2) / (2 * q.r * q.r)), 0) * 0.9));
    });
  }
  const wg = loft(rings), n = us.length;
  const per = (list: number[]) => new THREE.Float32BufferAttribute(rings.flatMap((_, k) => [...list.slice(k * n, (k + 1) * n), list[k * n]]), 1);
  wg.setAttribute('aDepth', per(depth));
  wg.setAttribute('aJet', per(jets));
  const tint = new THREE.Mesh(wg, spaTintMaterial(look.color)), water = new THREE.Mesh(wg, spaWaterMaterial(look));
  tint.position.z = s.water - 2; water.position.z = s.water;
  tint.renderOrder = 1.9; water.renderOrder = 2;
  b.addMesh(tint).addMesh(water);
  if (s.bubbles > 0) {
    const r = rng(c.seed), list: { x: number; y: number; r: number; dx: number; dy: number; at: number }[] = [];
    const count = Math.round((40 + 200 * s.bubbles) * Math.min(1.6, (s.w * s.d) / 4.6e6));
    for (let i = 0; i < count; i++) {
      const q = sources[Math.floor(r() * sources.length)], a = r() * Math.PI * 2, l = Math.sqrt(r()) * q.r * 1.15;
      const x = q.p[0] + Math.cos(a) * l, y = q.p[1] + Math.sin(a) * l, dx = Math.cos(a) * 90 * r(), dy = Math.sin(a) * 90 * r();
      const inside = (px: number, py: number) => (s.round ? (px / (s.w / 2 - s.rim - 40)) ** 2 + (py / (s.d / 2 - s.rim - 40)) ** 2 < 1 : Math.abs(px) < s.w / 2 - s.rim - 60 && Math.abs(py) < s.d / 2 - s.rim - 60);
      if (inside(x, y) && inside(x + dx, y + dy)) list.push({ x, y, dx, dy, at: r(), r: 4 + 15 * r() ** 2.4 });
    }
    b.addMesh(spaBubbles(look, list, s.water));
  }
};

export const SPA: Record<string, Model> = { 'jacuzzi-round': tub('jacuzzi-round'), 'jacuzzi-square': tub('jacuzzi-square'), 'jacuzzi-rect': tub('jacuzzi-rect') };
