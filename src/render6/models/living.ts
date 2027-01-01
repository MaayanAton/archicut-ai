// 6.0: detailed models of the most common furniture: sofas and armchairs with real cushions, beds with mattress,
// duvet and pillows, chairs and tables with shaped legs, cabinets with doors, gaps and handles, lamps with shades that
// glow, plants with leaves, rugs, books, art and decorations. Each model fills exactly the item's box (w × d × h),
// so plans, sections and the 3D view keep the same sizes and positions.

import * as THREE from 'three';
import { ball, Builder, cushion, cyl, lathe, leafGeom, rbox, rod, tube } from './kit';
import { bedMeshes } from './bedding';
import { fabricMat, glowMat, leafMat, matteMat, metalMat, shadeMat, soilMat, type ItemMats } from './mats';
import { rng } from '../noise';

export interface Ctx { /** 6.1: bowls that other items cut out of its worktop, in its own frame. */ cuts?: [number, number][][]; w: number; d: number; h: number; m: ItemMats; b: Builder; seed: number; opt: Record<string, number | string>; /** Water, bubbles and curtains move. */ wind?: boolean; /** 6.1: the finest shapes (final render). */ fine?: boolean; /** 6.1: the plainest ones (lowest quality). */ far?: boolean }
export type Model = (c: Ctx) => void;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const tone = (hex: string, k: number) => { const c = new THREE.Color(hex); c.offsetHSL(0, 0, k); return `#${c.getHexString()}`; };

// ---------------------------------------------------------------- shared pieces

/** Tapered legs at the four corners (wood or metal), inset from the edges. */
function legs4(c: Ctx, h: number, inset: number, r0: number, r1: number, mat: THREE.Material, x = c.w / 2, y = c.d / 2) {
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) c.b.add(mat, cyl(sx * (x - inset), sy * (y - inset), r0, 0, h, 14, r1));
}

/** A row of cabinet fronts with 3 mm gaps and bar handles. */
function fronts(c: Ctx, x0: number, x1: number, y: number, z0: number, z1: number, n: number, mat: THREE.Material, handle: THREE.Material, drawers = false, rows = 1) {
  const gap = 3, wEach = (x1 - x0) / n, hEach = (z1 - z0) / rows;
  for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
    const a = x0 + i * wEach + gap / 2, b = x0 + (i + 1) * wEach - gap / 2;
    const za = z0 + r * hEach + gap / 2, zb = z0 + (r + 1) * hEach - gap / 2;
    c.b.add(mat, rbox(a, y - 19, za, b, y, zb, 2, 2));
    if (drawers || rows > 1) c.b.add(handle, rbox((a + b) / 2 - Math.min(80, (b - a) * 0.3), y - 32, zb - 45, (a + b) / 2 + Math.min(80, (b - a) * 0.3), y - 19, zb - 33, 4, 2));
    else {
      const hx = i % 2 === 0 ? b - 40 : a + 40;
      c.b.add(handle, rbox(hx - 6, y - 32, zb - Math.min(260, (zb - za) * 0.45), hx + 6, y - 19, zb - 40, 4, 2));
    }
  }
}

// ---------------------------------------------------------------- sofas and armchairs

function sofaModel(seats: number, style: 'classic' | 'modern' = 'modern'): Model {
  return (c) => {
    const { w, d, h, m, b } = c;
    const fab = m.slot(1), base = m.isFabric(2) ? m.slot(2) : m.slot(1);
    const legH = Math.min(120, h * 0.14);
    const arm = Math.min(seats === 1 ? 150 : 190, w * 0.14);
    const seatTop = Math.min(460, h * 0.55);
    const backT = Math.min(200, d * 0.22);
    // Legs (dark wood or black metal), the frame, arms and the back frame.
    legs4(c, legH + 10, 70, style === 'modern' ? 18 : 24, style === 'modern' ? 14 : 16, style === 'modern' ? metalMat('#2a2c2f', 0.4) : m.fixed('dark'));
    b.add(base, cushion(-w / 2, -d / 2 + 10, legH, w / 2, d / 2, seatTop - 130, 0.06, 40));
    b.add(fab, cushion(-w / 2, -d / 2 + 20, legH, -w / 2 + arm, d / 2, h * (style === 'classic' ? 0.74 : 0.68), 0.12, arm * 0.45));
    b.add(fab, cushion(w / 2 - arm, -d / 2 + 20, legH, w / 2, d / 2, h * (style === 'classic' ? 0.74 : 0.68), 0.12, arm * 0.45));
    b.add(base, cushion(-w / 2 + arm - 20, d / 2 - backT, seatTop - 140, w / 2 - arm + 20, d / 2, h * 0.86, 0.08, 50));
    // Seat cushions (one per seat) and back cushions leaning back.
    const inner = w - 2 * arm, sw = inner / seats;
    for (let i = 0; i < seats; i++) {
      const x0 = -w / 2 + arm + i * sw + 4, x1 = x0 + sw - 8;
      b.add(fab, cushion(x0, -d / 2 + 25, seatTop - 135, x1, d / 2 - backT + 10, seatTop, 0.22, 55));
      const bc = cushion(x0 + 6, -90, -Math.min(h - seatTop - 20, 380) / 2, x1 - 6, 90, Math.min(h - seatTop - 20, 380) / 2, 0.25, 60);
      bc.rotateX(-0.2);
      bc.translate(0, d / 2 - backT - 70, seatTop + Math.min(h - seatTop - 20, 380) / 2 + 10);
      b.add(fab, bc);
    }
    // Two throw pillows on wider sofas.
    if (seats >= 2) {
      const pc = fabricMat(tone(m.color(1), 0.14));
      for (const s of [-1, 1]) {
        const p = cushion(-210, -55, -210, 210, 55, 210, 0.45, 90);
        p.rotateX(-0.35); p.rotateZ(s * 0.25);
        p.translate(s * (w / 2 - arm - 240), d / 2 - backT - 190, seatTop + 190);
        b.add(pc, p);
      }
    }
  };
}

const cornerSofa: Model = (c) => {
  const { w, d, h, m, b } = c;
  const fab = m.slot(1), base = m.isFabric(2) ? m.slot(2) : m.slot(1);
  const depth = Math.min(950, d * 0.5), seatTop = Math.min(450, h * 0.55), back = 200, legH = 110;
  legs4(c, legH, 60, 18, 14, metalMat('#2a2c2f', 0.4));
  // Long run along the back (+y) and the return along the left side.
  b.add(base, cushion(-w / 2, d / 2 - depth, legH, w / 2, d / 2, seatTop - 130, 0.05, 40));
  b.add(base, cushion(-w / 2, -d / 2, legH, -w / 2 + depth, d / 2 - depth + 20, seatTop - 130, 0.05, 40));
  b.add(base, cushion(-w / 2, d / 2 - back, seatTop - 140, w / 2, d / 2, h * 0.86, 0.08, 50));
  b.add(base, cushion(-w / 2, -d / 2, seatTop - 140, -w / 2 + back, d / 2 - back + 10, h * 0.86, 0.08, 50));
  b.add(fab, cushion(w / 2 - 190, d / 2 - depth, legH, w / 2, d / 2 - back + 20, h * 0.66, 0.12, 80));
  const run = w - back - 190, n = Math.max(2, Math.round(run / 800));
  for (let i = 0; i < n; i++) {
    const x0 = -w / 2 + back + (i * run) / n + 4, x1 = -w / 2 + back + ((i + 1) * run) / n - 4;
    b.add(fab, cushion(x0, d / 2 - depth + 25, seatTop - 135, x1, d / 2 - back + 10, seatTop, 0.22, 55));
    const bc = cushion(x0 + 6, -90, -170, x1 - 6, 90, 170, 0.25, 60); bc.rotateX(-0.2); bc.translate(0, d / 2 - back - 70, seatTop + 180); b.add(fab, bc);
  }
  const ret = d - depth - 20, k = Math.max(1, Math.round(ret / 800));
  for (let i = 0; i < k; i++) {
    const y0 = -d / 2 + 20 + (i * ret) / k, y1 = -d / 2 + 20 + ((i + 1) * ret) / k - 8;
    b.add(fab, cushion(-w / 2 + back - 10, y0, seatTop - 135, -w / 2 + depth - 25, y1, seatTop, 0.22, 55));
  }
};

const ottoman: Model = (c) => { c.b.add(c.m.slot(1), cushion(-c.w / 2, -c.d / 2, 60, c.w / 2, c.d / 2, c.h, 0.18, 60)); legs4(c, 70, 60, 14, 10, c.m.fixed('dark')); };

// ---------------------------------------------------------------- beds

function bedModel(pillows: number): Model {
  return (c) => {
    const { w, d, h, m, b } = c;
    const head = 80, matTop = Math.min(h, 540), frameTop = matTop * 0.55;
    const frame = m.slot(2);
    b.add(frame, rbox(-w / 2, -d / 2, 60, w / 2, d / 2 - head, frameTop, 12, 3));
    legs4(c, 70, 60, 22, 18, m.fixed('dark'), w / 2, d / 2 - head);
    // Headboard: an upholstered panel.
    b.add(m.isFabric(2) ? frame : fabricMat(tone(m.color(2), 0.05)), cushion(-w / 2, d / 2 - head, 80, w / 2, d / 2, Math.max(h, matTop + 380), 0.08, 30));
    // Mattress, then the duvet hanging over the sides and folded back at the top.
    b.add(fabricMat('#f4f2ee', 0.95), cushion(-w / 2 + 12, -d / 2 + 12, frameTop - 5, w / 2 - 12, d / 2 - head - 8, matTop - 30, 0.12, 50));
    // The linen: a duvet and pillows of real cloth; while they are on their way, soft blocks.
    const cotton = m.finish(1) ?? { material: 'cu-cotton', color: m.color(1) };
    const box = { x0: -w / 2 + 12, x1: w / 2 - 12, y0: -d / 2 + 12, y1: d / 2 - head - 8, top: matTop - 30, side: Math.max(60, matTop - 36 - frameTop), foot: Math.max(60, matTop - 36 - frameTop) };
    const made = bedMeshes([box], { linen: String(c.opt.linen ?? 'made'), accent: String(c.opt.accent ?? 'auto'), sheet: cotton, cover: m.color(2), seed: c.seed, fine: !!c.fine }, '');
    if (made) { for (const q of made) b.addMesh(q); return; }
    const duv = m.isFabric(1) ? m.slot(1) : fabricMat(m.color(1), 0.95);
    const dl = d - head - 420;
    b.add(duv, cushion(-w / 2 - 6, -d / 2 + 4, frameTop + 60, w / 2 + 6, -d / 2 + 4 + dl, matTop + 10, 0.2, 60));
    b.add(fabricMat('#f7f6f2', 0.95), cushion(-w / 2 + 2, -d / 2 + dl - 120, matTop - 40, w / 2 - 2, -d / 2 + dl + 60, matTop + 30, 0.3, 40));
    // A throw across the foot of the bed.
    b.add(fabricMat(tone(m.color(1), -0.12)), cushion(-w / 2 - 10, -d / 2 + 60, frameTop + 40, w / 2 + 10, -d / 2 + 520, matTop + 22, 0.2, 40));
    // Pillows.
    const pw = (w - 80 - (pillows - 1) * 40) / pillows;
    for (let i = 0; i < pillows; i++) {
      const x0 = -w / 2 + 40 + i * (pw + 40);
      const p = cushion(x0, -170, -60, x0 + pw, 170, 60, 0.5, 70);
      p.rotateX(-0.25);
      p.translate(0, d / 2 - head - 220, matTop + 55);
      b.add(fabricMat('#fbfaf7', 0.95), p);
    }
  };
}

/** 6.1: two beds, one over the other, with guard rails and a ladder. */
const bunk: Model = (c) => {
  const { w, d, h, m, b } = c, f = m.slot(1), sheet = m.finish(2) ?? { material: 'cu-cotton', color: m.color(2) }, white = fabricMat('#f4f2ee', 0.95);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) b.add(f, rbox(sx * (w / 2 - 30) - 30, sy * (d / 2 - 30) - 30, 0, sx * (w / 2 - 30) + 30, sy * (d / 2 - 30) + 30, h, 6, 2));
  const beds = [200, 1150].map((z) => {
    b.add(f, ...[-1, 1].flatMap((s) => [rbox(s * (w / 2 - 16) - 12, -d / 2 + 50, z, s * (w / 2 - 16) + 12, d / 2 - 50, z + 130, 4, 2), rbox(-w / 2 + 50, s * (d / 2 - 16) - 12, z, w / 2 - 50, s * (d / 2 - 16) + 12, z + 130, 4, 2)]), ...Array.from({ length: 12 }, (_, i) => rbox(-w / 2 + 28, -d / 2 + 60 + (i * (d - 200)) / 11, z + 60, w / 2 - 28, -d / 2 + 140 + (i * (d - 200)) / 11, z + 78, 2, 1)));
    b.add(white, cushion(-w / 2 + 32, -d / 2 + 32, z + 80, w / 2 - 32, d / 2 - 32, z + 250, 0.06, 40));
    return { x0: -w / 2 + 36, x1: w / 2 - 36, y0: -d / 2 + 40, y1: d / 2 - 40, top: z + 250, side: 90, foot: 90, rails: true };
  });
  const guard = m.slot(3); for (const z of [1470, 1560]) if (z + 60 < h + 40) b.add(guard, rbox(w / 2 - 24, -d / 2 + 50, z, w / 2 - 4, d / 2 - 50, Math.min(h, z + 60), 4, 2), rbox(-w / 2 + 4, -d / 2 + 50, z, -w / 2 + 24, d / 2 - 700, Math.min(h, z + 60), 4, 2));
  b.add(f, rbox(-w / 2, d / 2 - 700, 1150, -w / 2 + 40, d / 2 - 660, h, 4, 2), rbox(-w / 2, d / 2 - 700, 0, -w / 2 + 40, d / 2 - 660, 1160, 4, 2), ...[400, 650, 900].map((z) => rbox(-w / 2 + 2, d / 2 - 665, z, -w / 2 + 38, d / 2 - 55, z + 30, 6, 2)));
  for (const q of bedMeshes(beds, { linen: String(c.opt.linen ?? 'made') === 'throw' ? 'made' : String(c.opt.linen ?? 'made'), accent: String(c.opt.accent ?? 'auto'), sheet, cover: m.color(3), seed: c.seed, fine: !!c.fine }, '') ?? []) b.addMesh(q);
};

// ---------------------------------------------------------------- chairs and tables

function chairModel(uph: boolean): Model {
  return (c) => {
    const { w, d, h, m, b } = c;
    const seat = Math.min(470, h * 0.55);
    const wood = m.isFabric(2) || !m.isFabric(1) ? m.slot(2) : m.slot(2);
    const legMat = uph ? wood : m.slot(m.isFabric(1) ? 2 : 1);
    legs4(c, seat - 40, 35, 17, 13, legMat);
    const seatMat = uph || m.isFabric(1) ? m.slot(1) : m.slot(1);
    b.add(seatMat, uph ? cushion(-w / 2, -d / 2, seat - 70, w / 2, d / 2 - 30, seat, 0.15, 30) : rbox(-w / 2, -d / 2, seat - 35, w / 2, d / 2 - 30, seat, 10, 3));
    // Back posts and a slightly reclined, curved back.
    for (const s of [-1, 1]) b.add(legMat, rod(V(s * (w / 2 - 35), d / 2 - 40, seat - 40), V(s * (w / 2 - 30), d / 2 - 15, h), 15, 10));
    const back = uph ? cushion(-w / 2 + 10, -30, -((h - seat) * 0.42), w / 2 - 10, 30, (h - seat) * 0.42, 0.2, 25) : rbox(-w / 2 + 25, -14, -(h - seat) * 0.22, w / 2 - 25, 14, (h - seat) * 0.22, 8, 3);
    back.rotateX(-0.12);
    back.translate(0, d / 2 - 30, uph ? seat + (h - seat) * 0.52 : h - (h - seat) * 0.3);
    b.add(seatMat, back);
  };
}

const officeChair: Model = (c) => {
  const { w, d, h, m, b } = c;
  const dark = metalMat('#2b2d30', 0.35);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    b.add(dark, rod(V(0, 0, 60), V(Math.cos(a) * (w / 2 - 30), Math.sin(a) * (w / 2 - 30), 45), 14, 8));
    b.add(matteMat('#18191b', 0.6), ball(Math.cos(a) * (w / 2 - 30), Math.sin(a) * (w / 2 - 30), 25, 25, 25, 25, 10));
  }
  b.add(metalMat('#c8ccd0', 0.2), cyl(0, 0, 22, 60, 420));
  b.add(m.slot(1), cushion(-w / 2 + 40, -d / 2 + 40, 420, w / 2 - 40, d / 2 - 60, 500, 0.2, 40));
  const back = cushion(-w / 2 + 70, -30, -(h - 520) / 2, w / 2 - 70, 30, (h - 520) / 2, 0.15, 60); back.rotateX(-0.15); back.translate(0, d / 2 - 70, 520 + (h - 520) / 2 + 20); b.add(m.slot(1), back);
};

function tableModel(round = false, top = 38): Model {
  return (c) => {
    const { w, d, h, m, b } = c;
    const tm = m.slot(1), lm = m.slot(2);
    if (round) {
      const r = Math.min(w, d) / 2;
      b.add(tm, lathe(0, 0, [[0.1, h - top], [r - 6, h - top], [r, h - top + 6], [r, h - 6], [r - 6, h], [0.1, h]], 64));
      const g = lathe(0, 0, [[0.1, 0], [r * 0.42, 0], [r * 0.42, 18], [r * 0.12, 40], [70, h * 0.25], [55, h * 0.6], [80, h - top]], 40);
      g.scale(w / (2 * r), d / (2 * r), 1);
      b.add(lm, g);
      return;
    }
    b.add(tm, rbox(-w / 2, -d / 2, h - top, w / 2, d / 2, h, 6, 3));
    // Slim legs leaning very slightly outward.
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) b.add(lm, rod(V(sx * (w / 2 - 80), sy * (d / 2 - 70), 0), V(sx * (w / 2 - 95), sy * (d / 2 - 85), h - top), 24, 12));
    if (h > 500) b.add(lm, rbox(-w / 2 + 110, -d / 2 + 90, h - top - 70, w / 2 - 110, -d / 2 + 108, h - top, 3, 2), rbox(-w / 2 + 110, d / 2 - 108, h - top - 70, w / 2 - 110, d / 2 - 90, h - top, 3, 2));
  };
}

// ---------------------------------------------------------------- storage

function cabinetModel(kind: 'tv' | 'dresser' | 'night' | 'wardrobe' | 'side' | 'bath'): Model {
  return (c) => {
    const { w, d, h, m, b } = c;
    const body = m.slot(1), handle = metalMat('#b9bec3', 0.25);
    const plinth = kind === 'bath' ? 0 : kind === 'wardrobe' ? 80 : 60;
    const top = h;
    if (plinth) b.add(matteMat('#2a2c2f', 0.6), rbox(-w / 2 + 40, -d / 2 + 60, 0, w / 2 - 40, d / 2 - 10, plinth, 2, 1));
    b.add(body, rbox(-w / 2, -d / 2 + 22, plinth, w / 2, d / 2, top, 3, 2));
    const n = kind === 'night' ? 1 : kind === 'wardrobe' ? Math.max(2, Math.round(w / 500)) : kind === 'tv' ? Math.max(2, Math.round(w / 500)) : Math.max(1, Math.round(w / 450));
    const rows = kind === 'dresser' ? 3 : kind === 'night' ? 2 : 1;
    fronts(c, -w / 2, w / 2, -d / 2 + 22, plinth, top, n, body, handle, kind === 'dresser' || kind === 'night' || kind === 'tv', rows);
  };
}

const bookcaseModel: Model = (c) => {
  const { w, d, h, m, b } = c;
  const mat = m.slot(1), t = 24;
  b.add(mat, rbox(-w / 2, d / 2 - 12, 0, w / 2, d / 2, h, 2, 1), rbox(-w / 2, -d / 2, 0, -w / 2 + t, d / 2, h, 3, 2), rbox(w / 2 - t, -d / 2, 0, w / 2, d / 2, h, 3, 2));
  const n = Math.max(2, Math.round(h / 380));
  const r = rng(c.seed);
  for (let i = 0; i <= n; i++) {
    const z = (h - t) * (i / n);
    b.add(mat, rbox(-w / 2, -d / 2, z, w / 2, d / 2, z + t, 3, 2));
    if (i < n) books(c, -w / 2 + t + 10, w / 2 - t - 10, -d / 2 + 25, d / 2 - 20, z + t, Math.min(330, (h - t) / n - t - 20), r);
  }
};

const BOOK_COLORS = ['#8b2f2f', '#2f4a6b', '#d9cfb8', '#3f5d45', '#b88a3e', '#5a4a6b', '#e8e2d4', '#272b30', '#9c5b3b', '#6b8f9c'];
export function books(c: Ctx, x0: number, x1: number, y0: number, y1: number, z: number, maxH: number, r: () => number) {
  let x = x0;
  while (x < x1 - 30) {
    if (r() < 0.12) { x += 60 + r() * 120; continue; }
    const t = 18 + r() * 30, hh = maxH * (0.62 + r() * 0.36), dd = (y1 - y0) * (0.7 + r() * 0.25);
    if (x + t > x1) break;
    c.b.add(matteMat(BOOK_COLORS[Math.floor(r() * BOOK_COLORS.length)], 0.7), rbox(x, y0 + (y1 - y0 - dd), z, x + t, y1, z + hh, 2, 1));
    x += t + 1;
  }
}

// ---------------------------------------------------------------- lamps

const floorLamp: Model = (c) => {
  const { w, h, m, b } = c;
  const metal = metalMat('#2d2f33', 0.35);
  b.add(metal, lathe(0, 0, [[0.1, 0], [w * 0.34, 0], [w * 0.34, 12], [w * 0.3, 25], [0.1, 25]], 40));
  b.add(metal, cyl(0, 0, 11, 25, h - 300));
  b.add(shadeMat(m.color(1), m.lampOn), lathe(0, 0, [[w * 0.5, h - 330], [w * 0.36, h]], 40));
  if (m.lampOn) b.add(glowMat(m.lampColor, 1.2), ball(0, 0, h - 190, 40));
};

const pendantLamp: Model = (c) => {
  const { w, h, m, b } = c;
  const shadeH = Math.min(h * 0.45, 320), r = w / 2;
  b.add(matteMat('#1d1f22', 0.5), cyl(0, 0, 4, shadeH, h));
  b.add(m.slot(1), lathe(0, 0, [[r, 0], [r * 0.98, shadeH * 0.25], [r * 0.8, shadeH * 0.65], [r * 0.35, shadeH * 0.95], [40, shadeH], [0.1, shadeH]], 48));
  b.add(m.lampOn ? glowMat(m.lampColor, 1.6) : matteMat('#e8e4da', 0.4), ball(0, 0, shadeH * 0.25, Math.min(55, r * 0.3)));
};

const tableLamp: Model = (c) => {
  const { w, h, m, b } = c;
  b.add(m.slot(2), lathe(0, 0, [[0.1, 0], [w * 0.22, 0], [w * 0.3, h * 0.12], [w * 0.25, h * 0.35], [w * 0.08, h * 0.5], [w * 0.05, h * 0.56]], 32));
  b.add(shadeMat(m.color(1), m.lampOn), lathe(0, 0, [[w * 0.5, h * 0.55], [w * 0.38, h]], 40));
  if (m.lampOn) b.add(glowMat(m.lampColor, 1), ball(0, 0, h * 0.68, 30));
};

const chandelier: Model = (c) => {
  const { w, h, m, b } = c;
  const metal = m.slot(1);
  b.add(metal, cyl(0, 0, 8, h * 0.45, h));
  b.add(metal, lathe(0, 0, [[0.1, h * 0.28], [60, h * 0.3], [70, h * 0.4], [30, h * 0.48]], 24));
  const arms = 8, R = w / 2 - 40;
  for (let i = 0; i < arms; i++) {
    const a = (i / arms) * Math.PI * 2;
    b.add(metal, tube([V(0, 0, h * 0.34), V(Math.cos(a) * R * 0.5, Math.sin(a) * R * 0.5, h * 0.2), V(Math.cos(a) * R, Math.sin(a) * R, h * 0.18), V(Math.cos(a) * R, Math.sin(a) * R, h * 0.25)], 8, 16, 6));
    b.add(metal, cyl(Math.cos(a) * R, Math.sin(a) * R, 26, h * 0.25, h * 0.27, 16));
    b.add(m.lampOn ? glowMat(m.lampColor, 1.3) : matteMat('#f2efe6', 0.4), lathe(Math.cos(a) * R, Math.sin(a) * R, [[12, h * 0.27], [14, h * 0.32], [6, h * 0.36], [0.1, h * 0.37]], 12));
  }
};

const sconce: Model = (c) => {
  const { w, d, h, m, b } = c;
  b.add(m.slot(2), rbox(-w * 0.2, d / 2 - 15, h * 0.2, w * 0.2, d / 2, h * 0.8, 6, 2));
  b.add(shadeMat(m.color(1), m.lampOn), lathe(0, 0, [[w * 0.45, h * 0.15], [w * 0.38, h * 0.85]], 32).translate(0, -d * 0.05, 0));
};

// ---------------------------------------------------------------- plants

function plantModel(kind: 'bush' | 'ficus' | 'snake' | 'small' | 'flowers'): Model {
  return (c) => {
    const { w, h, m, b } = c;
    const r = rng(c.seed);
    const potH = kind === 'flowers' ? h * 0.35 : kind === 'ficus' ? h * 0.22 : h * 0.3;
    const potR = w * (kind === 'flowers' ? 0.22 : 0.33);
    b.add(kind === 'flowers' ? m.slot(2) : m.slot(2), lathe(0, 0, [[potR * 0.75, 0], [potR, potH * 0.92], [potR * 1.04, potH], [potR * 0.92, potH], [0.1, potH * 0.9]], 32));
    if (kind !== 'flowers') b.add(soilMat(), cyl(0, 0, potR * 0.9, potH * 0.82, potH * 0.88, 24));
    const leaf = leafMat(m.color(1));
    const stem = matteMat('#5a4632', 0.8);
    if (kind === 'snake') {
      for (let i = 0; i < 11; i++) {
        const a = r() * Math.PI * 2, len = (h - potH) * (0.55 + r() * 0.45);
        const g = leafGeom(len, 55 + r() * 25, 0.05);
        g.rotateX(-0.08 - r() * 0.12); g.rotateZ(a); g.translate(Math.cos(a) * potR * 0.3 * r(), Math.sin(a) * potR * 0.3 * r(), potH * 0.85);
        b.add(leafMat(tone(m.color(1), -0.05)), g);
      }
      return;
    }
    if (kind === 'flowers') {
      const pal = ['#e8b4c8', '#f4e1a1', '#f3f0ea', '#d96c6c', '#b9a6d8'];
      for (let i = 0; i < 13; i++) {
        const a = r() * Math.PI * 2, tilt = 0.15 + r() * 0.35, len = (h - potH) * (0.75 + r() * 0.25);
        const top = V(Math.cos(a) * Math.sin(tilt) * len, Math.sin(a) * Math.sin(tilt) * len, potH + Math.cos(tilt) * len);
        b.add(stem, rod(V(0, 0, potH * 0.7), top, 3, 5));
        b.add(matteMat(pal[i % pal.length], 0.7), ball(top.x, top.y, top.z, 28 + r() * 12, 28 + r() * 12, 20, 10));
        const lg = leafGeom(90, 30, 0.2); lg.rotateX(-1.1); lg.rotateZ(a + 1); lg.translate(top.x * 0.5, top.y * 0.5, potH + (top.z - potH) * 0.45); b.add(leaf, lg);
      }
      return;
    }
    // Bushy plants and the ficus: stems and many leaves facing out and up.
    const crownZ0 = kind === 'ficus' ? h * 0.42 : potH + (h - potH) * 0.1;
    if (kind === 'ficus') b.add(stem, tube([V(0, 0, potH * 0.8), V(10, 5, h * 0.3), V(-12, 8, h * 0.45), V(5, -4, h * 0.6)], 18, 16, 6));
    const n = kind === 'small' ? 45 : kind === 'ficus' ? 180 : 110;
    const cr = w / 2;
    for (let i = 0; i < n; i++) {
      const u = r(), a = r() * Math.PI * 2;
      const z = crownZ0 + (h - crownZ0) * Math.pow(u, 0.8);
      const rr = cr * Math.sin(Math.PI * Math.min(1, 0.15 + u * 0.9)) * (0.5 + 0.5 * r());
      const len = kind === 'ficus' ? 110 + r() * 50 : kind === 'small' ? 90 + r() * 60 : 160 + r() * 140;
      const g = leafGeom(len, len * (kind === 'ficus' ? 0.45 : 0.3), 0.35);
      g.rotateX(-0.6 - r() * 0.9);
      g.rotateZ(a - Math.PI / 2);
      g.translate(Math.cos(a) * rr * 0.6, Math.sin(a) * rr * 0.6, z - len * 0.4);
      b.add(r() < 0.3 ? leafMat(tone(m.color(1), 0.06)) : leaf, g);
      if (kind !== 'ficus' && i % 6 === 0) b.add(stem, rod(V(0, 0, potH * 0.85), V(Math.cos(a) * rr * 0.6, Math.sin(a) * rr * 0.6, z - len * 0.4), 4, 5));
    }
  };
}

// ---------------------------------------------------------------- rugs, textiles, decor

function rugModel(shape: 'rect' | 'round' | 'oval'): Model {
  return (c) => {
    const { w, d, h, m, b } = c;
    const t = Math.max(6, Math.min(h, 16));
    if (shape === 'rect') { b.add(m.slot(1), rbox(-w / 2, -d / 2, 0, w / 2, d / 2, t, Math.min(t / 2, 4), 2)); return; }
    const g = lathe(0, 0, [[0.1, t], [w / 2 - 6, t], [w / 2, t * 0.5], [w / 2 - 6, 0], [0.1, 0]], 64);
    g.scale(1, d / w, 1);
    b.add(m.slot(1), g);
  };
}

const tvModel: Model = (c) => {
  const { w, d, h, b } = c;
  const bez = matteMat('#16181b', 0.35);
  b.add(bez, rbox(-w / 2, -d / 2 + d * 0.4, 0, w / 2, d / 2, h, 6, 2));
  b.add(screenMatLocal(), rbox(-w / 2 + 10, -d / 2 + d * 0.4 - 2, 10, w / 2 - 10, -d / 2 + d * 0.4 + 2, h - 10, 1, 1));
};
let scr: THREE.Material | null = null;
const screenMatLocal = () => (scr ??= new THREE.MeshPhysicalMaterial({ color: '#06080a', roughness: 0.06, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.02 }));

const cushionsModel: Model = (c) => {
  const { w, d, h, m, b } = c;
  const n = Math.max(1, Math.round(w / 420));
  for (let i = 0; i < n; i++) {
    const x0 = -w / 2 + (i * w) / n, x1 = -w / 2 + ((i + 1) * w) / n - 20;
    const g = cushion(x0, -d / 2, 0, x1, d / 2, h, 0.45, Math.min(d, h) * 0.4);
    b.add(i % 2 ? fabricMat(tone(m.color(1), 0.12)) : m.slot(1), g);
  }
};

const artModel: Model = (c) => {
  const { w, d, h, m, b } = c;
  b.add(m.slot(2), rbox(-w / 2, -d / 2, 0, w / 2, d / 2, h, 3, 2));
  b.add(artMaterial(c.seed, m.color(1), w, h), rbox(-w / 2 + 35, -d / 2 - 1, 35, w / 2 - 35, -d / 2 + 4, h - 35, 0.5, 1));
};

const artCache = new Map<string, THREE.Material>();
/** An abstract painting drawn by code (soft shapes in the item's colour family), unique per item. */
export function artMaterial(seed: number, color: string, w: number, h: number): THREE.Material {
  const key = `${seed}|${color}|${Math.round(w)}|${Math.round(h)}`;
  const hit = artCache.get(key);
  if (hit) return hit;
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  const r = rng(seed);
  const base = new THREE.Color(color);
  g.fillStyle = `#${base.clone().lerp(new THREE.Color('#f5f1ea'), 0.75).getHexString()}`;
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 9; i++) {
    const col = base.clone().offsetHSL((r() - 0.5) * 0.25, (r() - 0.5) * 0.3, (r() - 0.5) * 0.4);
    g.fillStyle = `#${col.getHexString()}`;
    g.globalAlpha = 0.55 + r() * 0.4;
    g.beginPath();
    g.ellipse(r() * S, r() * S, 40 + r() * 160, 30 + r() * 120, r() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 0.8;
  g.strokeStyle = '#2b2b2b';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(r() * S, r() * S);
  for (let i = 0; i < 4; i++) g.quadraticCurveTo(r() * S, r() * S, r() * S, r() * S);
  g.stroke();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  // The canvas covers the picture exactly: the model's coordinates (centred in x, from 35 mm up) map to 0..1.
  const pw = Math.max(1, w - 70), ph = Math.max(1, h - 70);
  t.offset.set(0.5, -35 / ph);
  const m = new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.8 });
  m.userData.rep = { w: pw, h: ph };
  artCache.set(key, m);
  return m;
}

const vaseModel: Model = (c) => {
  const { w, h, m, b } = c;
  const r = w / 2;
  b.add(m.slot(1), lathe(0, 0, [[0.1, 0], [r * 0.6, 0], [r * 0.95, h * 0.35], [r * 0.7, h * 0.72], [r * 0.38, h * 0.86], [r * 0.45, h], [r * 0.38, h], [r * 0.3, h * 0.9]], 40));
};

const sculptureModel: Model = (c) => {
  const { w, h, m, b } = c;
  b.add(m.slot(2), rbox(-w * 0.35, -w * 0.35, 0, w * 0.35, w * 0.35, h * 0.08, 6, 2));
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(V(Math.sin(t * 5) * w * 0.22, Math.cos(t * 4) * w * 0.12, h * 0.08 + t * h * 0.9)); }
  b.add(m.slot(1), tube(pts, w * 0.08, 64, 16));
};

// ---------------------------------------------------------------- the registry

export const LIVING: Record<string, Model> = {
  'sofa-3': sofaModel(3), 'sofa-2': sofaModel(2), armchair: sofaModel(1), 'armchair-modern': sofaModel(1), 'armchair-classic': sofaModel(1, 'classic'), 'sofa-modular': sofaModel(3),
  'sofa-corner': cornerSofa, ottoman,
  'bed-single': bedModel(1), 'bed-double': bedModel(2), 'bed-queen': bedModel(2), 'bed-king': bedModel(2), 'bed-kids': bedModel(1), 'bed-bunk': bunk,
  chair: chairModel(false), 'dining-chair': chairModel(false), 'dining-chair-uph': chairModel(true), 'office-chair': officeChair,
  'dining-table': tableModel(false, 40), 'coffee-table': tableModel(false, 40), 'coffee-square': tableModel(false, 40), desk: tableModel(false, 30), 'work-desk': tableModel(false, 30), 'side-table': tableModel(true, 30),
  'coffee-round': tableModel(true, 40), 'dining-round': tableModel(true, 40),
  'tv-unit': cabinetModel('tv'), dresser: cabinetModel('dresser'), nightstand: cabinetModel('night'), wardrobe: cabinetModel('wardrobe'), sideboard: cabinetModel('side'),
  'bath-cabinet': cabinetModel('bath'),
  bookcase: bookcaseModel,
  'floor-lamp': floorLamp, 'ceiling-lamp': pendantLamp, pendant: pendantLamp, 'lamp-table': tableLamp, chandelier, sconce,
  plant: plantModel('bush'), 'plant-large': plantModel('ficus'), 'plant-small': plantModel('small'), 'plant-snake': plantModel('snake'), 'flowers-vase': plantModel('flowers'),
  rug: rugModel('rect'), 'rug-round': rugModel('round'), 'rug-oval': rugModel('oval'),
  tv: tvModel, cushions: cushionsModel, 'wall-art': artModel, poster: artModel, vase: vaseModel, 'sculpture-floor': sculptureModel, 'sculpture-table': sculptureModel,
};
