// Version 6.1: taps with real shapes: bent tubes, turned bodies, levers, spray heads and aerators. They fill the same
// sizes as the simple shapes of src/building/fixtures.ts, which the plan and the elevations show, in the same frame:
// the spout points to -y and the body stands near the back.

import * as THREE from 'three';
import { TAP_SIZE, type TapStyle } from '../../building/fixtures';
import { ball, bendPath, cyl, knob, lathe, rbox, rod, sweep } from './kit';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export interface TapShape { main: THREE.BufferGeometry[]; dark: THREE.BufferGeometry[]; white: THREE.BufferGeometry[] }

/** Half a circle and more in the y-z plane, from the back over the top to the front. */
const arc = (y: number, z: number, R: number, a0: number, a1: number, n = 20) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return V(0, y + R * Math.cos(a), z + R * Math.sin(a)); });
/** The foot of a tap on its deck. */
const foot = (y: number, r: number) => lathe(0, y, [[r, 0], [r, 5], [r - 3, 8], [0.1, 8]], 28);

export function tapShape(style: TapStyle, size?: { w: number; d: number; h: number }): TapShape {
  const [W, D, H] = TAP_SIZE[style], y = D / 2 - 30, end = y - D + 40, o: TapShape = { main: [], dark: [], white: [] }, m = o.main;
  /** The nozzle under a spout and its sieve. */
  const nozzle = (py: number, z: number, r: number, h: number) => { m.push(cyl(0, py, r, z - h, z, 20)); o.dark.push(cyl(0, py, r - 2.5, z - h - 0.6, z - h + 0.5, 16)); };
  /** A side lever: a short stub and a slim handle that rises a little. */
  const lever = (z: number, r: number) => m.push(rod(V(r - 4, y, z), V(r + 20, y, z), 13, 20), sweep(bendPath([V(r + 14, y, z), V(r + 20, y - 8, z + 12), V(r + 24, y - 52, z + 30)], 10, 4), 4.2, 10));
  switch (style) {
    case 'modern':
      m.push(foot(y, 28), lathe(0, y, [[21, 6], [21, H - 30], [19, H - 27]], 28), rbox(-15, end, H - 27, 15, y + 21, H, 7, 3));
      nozzle(end + 17, H - 26, 11, 14); lever(H * 0.5, 21);
      break;
    case 'arc': case 'pullout': {
      const pull = style === 'pullout', R = (D - (pull ? 70 : 60)) / 2, top = H - R - 12, r = pull ? 14 : 11.5, low = H * (pull ? 0.42 : 0.36);
      m.push(foot(y, 27), lathe(0, y, [[20, 6], [20, low], [r + 1, low + 8], [r, low + 9]], 28));
      const drop = pull ? 40 : 46;
      m.push(sweep([V(0, y, low), ...arc(y - R, top, R, 0, Math.PI), V(0, y - 2 * R, top - drop)], r, 16));
      if (pull) { m.push(lathe(0, y - 2 * R, [[13, top - 150], [18, top - 146], [19, top - 60], [16, top - 38], [r, top - 34]], 24)); o.dark.push(lathe(0, y - 2 * R, [[0.1, top - 151], [13, top - 150.5]], 20), lathe(0, y - 2 * R, [[16.4, top - 39], [16.4, top - 35]], 24), rbox(-7, y - 2 * R - 20.5, top - 92, 7, y - 2 * R - 16, top - 66, 3, 1)); }
      else nozzle(y - 2 * R, top - drop + 4, 13.5, 24);
      lever(H * 0.26, 20);
      break;
    }
    case 'minimal':
      m.push(foot(y, 21), sweep(bendPath([V(0, y, 4), V(0, y, H - 11), V(0, end + 4, H - 11)], 26, 8), 10.5, 18));
      o.dark.push(cyl(0, end + 14, 6.5, H - 22.4, H - 20.5, 14));
      m.push(cyl(0, y, 7, H - 14, H + 6, 16), rod(V(0, y, H + 4), V(0, y + 6, H + 20), 3, 8));
      break;
    case 'classic': {
      const R = 70, z0 = 36, top = H - R - 20;
      m.push(...[-1, 1].map((s) => lathe(s * (W / 2 - 32), y, [[24, 0], [24, 4], [15, 9], [12, 30], [15, 44], [13, 58], [8, 64]], 24)));
      m.push(rod(V(-W / 2 + 32, y, z0), V(W / 2 - 32, y, z0), 9, 16), lathe(0, y, [[17, 22], [19, 28], [19, 48], [14, 56], [16, 66], [11.5, 76], [11, top]], 28));
      m.push(sweep([V(0, y, top - 10), ...arc(y - R, top, R, 0, Math.PI * 0.86, 18)], 11, 16)); nozzle(y - R + R * Math.cos(Math.PI * 0.86) - 2, top + R * Math.sin(Math.PI * 0.86), 13, 18);
      for (const s of [-1, 1]) { const x = s * (W / 2 - 32); for (const a of [0.5, 0.5 + Math.PI / 2]) { const c = Math.cos(a) * 30, q = Math.sin(a) * 30; m.push(rod(V(x - c, y - q, 72), V(x + c, y + q, 72), 4.6, 10), ball(x - c, y - q, 72, 6.5, 6.5, 6.5, 12), ball(x + c, y + q, 72, 6.5, 6.5, 6.5, 12)); } m.push(cyl(x, y, 11, 64, 79, 18)); o.white.push(lathe(x, y, [[9, 79], [8.6, 82], [5, 84], [0.1, 84.6]], 18)); }
      break;
    }
    case 'square':
      m.push(rbox(-26, y - 26, 0, 26, y + 26, 5, 2, 1), rbox(-21, y - 21, 4, 21, y + 21, H - 26, 2.5, 1), rbox(-20, end, H - 28, 20, y + 21, H, 2.5, 1), rbox(-15, y - 46, H + 2, 15, y + 18, H + 10, 2.5, 1), cyl(0, y, 9, H - 2, H + 4, 14));
      o.dark.push(rbox(-14, end + 6, H - 29.4, 14, end + 26, H - 27.5, 1, 1));
      break;
    case 'round': {
      const R = 75;
      m.push(foot(y, 30), lathe(0, y, [[25, 6], [25, H - 62], [23, H - 50], [15, H - 42], [0.1, H - 40]], 28), sweep([V(0, y, H - R - 8), ...arc(y - R, H - R, R, 0.12, Math.PI * 0.5, 14), V(0, y - R - 18, H - 1), V(0, y - R - 30, H - 9), V(0, y - R - 34, H - 24)], 12.5, 16));
      nozzle(y - R - 34, H - 22, 14, 14); lever(H * 0.42, 25);
      break;
    }
    case 'basin':
      m.push(foot(y, 24), lathe(0, y, [[18, 6], [18, H - 26], [17, H - 24]], 28), rbox(-13.5, y - D + 32, H - 27, 13.5, y + 17, H - 8, 6, 3));
      m.push(rbox(-7, y - 34, H + 1, 7, y + 22, H + 8, 3, 2), cyl(0, y, 10, H - 9, H + 4, 18)); nozzle(y - D + 47, H - 26, 9, 8);
      break;
    case 'bath-wall': {
      const yw = D / 2, zc = H / 2;
      for (const s of [-1, 1]) m.push(knob(s * (W / 2 - 34), yw, zc, [[31, 0], [31, 5], [24, 11], [14, 13], [14, 48]], 28));
      m.push(rod(V(-W / 2 + 6, yw - 56, zc), V(W / 2 - 6, yw - 56, zc), 22, 24), sweep(bendPath([V(0, yw - 56, zc), V(0, -D / 2 + 14, zc), V(0, -D / 2 + 12, zc - 34)], 18, 6), 12, 16));
      for (const s of [-1, 1]) m.push(rod(V(s * (W / 2 - 8), yw - 56, zc), V(s * (W / 2 + 26), yw - 56, zc), 19, 22));
      o.dark.push(cyl(0, -D / 2 + 12, 8.5, zc - 35, zc - 33.5, 14));
      m.push(cyl(0, yw - 56, 7, zc + 18, zc + 44, 14), ball(0, yw - 56, zc + 48, 9, 9, 7, 14));
      break;
    }
    case 'bath-floor': {
      const R = 105, r = 17;
      m.push(lathe(0, y, [[52, 0], [52, 6], [46, 12], [r + 3, 16], [r, 24]], 36), sweep([V(0, y, 12), V(0, y, H * 0.5), ...arc(y - R, H - R - 6, R, 0, Math.PI), V(0, y - 2 * R, H - R - 60)], r, 20)); nozzle(y - 2 * R, H - R - 52, 19, 22);
      // The mixer on the riser, its lever, and the hand shower on its hook with a hose.
      const zm = H * 0.62;
      m.push(rod(V(-44, y, zm), V(50, y, zm), 21, 22), sweep(bendPath([V(-38, y, zm + 10), V(-38, y, zm + 48), V(-38, y - 34, zm + 60)], 12, 4), 5, 10));
      m.push(rod(V(50, y, zm), V(50, y - 26, zm + 12), 9, 12), sweep([V(50, y - 30, zm - 50), V(50, y - 27, zm + 60), V(50, y - 30, zm + 150), V(50, y - 50, zm + 192)], [9, 10, 10, 12], 14), ball(50, y - 62, zm + 200, 17, 26, 10, 18));
      o.dark.push(sweep(Array.from({ length: 25 }, (_, i) => { const t = i / 24; return V(50 - 26 * t, y - 30 + 42 * t + 34 * Math.sin(Math.PI * t), zm - 48 - 330 * Math.sin(Math.PI * t) * (1 - 0.22 * t) + 34 * t); }), 5.5, 8));
      break;
    }
  }
  if (size) { const s = [size.w / W, size.d / D, size.h / H] as const; if (s.some((k) => Math.abs(k - 1) > 1e-6)) for (const g of [...o.main, ...o.dark, ...o.white]) g.scale(...s); }
  return o;
}

/** Where the body of a tap stands in its own box, across the depth. */
export const tapBody = (style: TapStyle) => TAP_SIZE[style][1] / 2 - 30;
