// 6.1: the plants of the building library. They grow as those of a site do (plants/grow.ts): trees, palms, hedges, shrubs,
// planted boxes and pots, a bunch of flowers. Also a parasol of stretched cloth. Each fills its item's box.

import * as THREE from 'three';
import { cyl, leafGeom, lathe, rbox, rod, tube } from './kit';
import { leafMat, matteMat, metalMat, soilMat } from './mats';
import { doubleSided } from './generic';
import { rng } from '../noise';
import { hedgeMeshes, paintOf, plantMeshes, type PlantKind } from '../plants/plants';
import { GARDEN_PLANTS, type PotPlant } from '../../building/plants61';
import type { Ctx, Model } from './living';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** How finely a plant is grown: as in a final picture, in the view, or on the lowest level. */
const leavesOf = (c: Ctx) => (c.fine ? 2 : c.far ? 0 : 1);

interface Grows {
  kind: PlantKind;
  /** The colour that stands for the natural leaves; the item's slot that holds the chosen one. */
  usual: string; slot?: 1 | 2 | 3;
  /** The slot of the trunk and the colour that stands for natural bark. */
  bark?: [1 | 2 | 3, string];
  trunkH?: number; trunkD?: number; x?: number; y?: number; z?: number; seed?: number; /** Depth over width. */ sy?: number; still?: boolean; /** Colour of its fruit. */ fruit?: string;
}
/** A plant of the given width and height in the item. */
function grow(c: Ctx, dia: number, h: number, o: Grows) {
  const bark = o.bark ? paintOf(c.m.color(o.bark[0]), o.bark[1]) : undefined, g = new THREE.Group();
  const l = plantMeshes(o.kind, { dia, h, trunkH: o.trunkH ?? 0, trunkD: o.trunkD ?? 0, paint: paintOf(c.m.color(o.slot ?? 1), o.usual), ...(bark?.share ? { bark } : {}), ...(o.fruit ? { second: new THREE.Color(o.fruit).toArray() as [number, number, number] } : {}) }, c.seed + (o.seed ?? 0), leavesOf(c), !!c.wind && !o.still, { x: 0, y: 0, z: 0 });
  g.position.set(o.x ?? 0, o.y ?? 0, o.z ?? 0); g.scale.y = o.sy ?? 1;
  for (const m of l) { m.userData.shared = true; g.add(m); }
  c.b.addMesh(g);
}

/** Trees and shrubs that stand in the ground. */
const free = (kind: PlantKind, usual: string, bark: string | null, trunk?: (h: number, w: number) => [number, number]): Model => (c) => {
  const [trunkH, trunkD] = trunk?.(c.h, c.w) ?? [0, 0];
  grow(c, c.w, c.h, { kind, usual, trunkH, trunkD, sy: c.d / c.w, ...(kind === 'citrus' ? { fruit: '#efc21e' } : {}), ...(bark ? { bark: [2, bark] as [2, string] } : {}) });
};

const hedge: Model = (c) => {
  const { w, d, h, m, b } = c;
  for (const q of hedgeMeshes(V(-w / 2, 0, 0), V(w / 2, 0, 0), d, h, paintOf(m.color(1), '#4f7a3a'), c.seed, leavesOf(c), !!c.wind)) b.addMesh(q);
};

/** What grows in a pot or a box: kind, share of the height of its trunk, thickness of the trunk (share of the width), and whether it keeps its own colours. */
const IN: Record<PotPlant, { kind: PlantKind; trunk?: [number, number]; color?: string }> = {
  shrubs: { kind: 'clipped' }, areca: { kind: 'areca' }, ficus: { kind: 'ficus', trunk: [0.42, 0.05] }, olive: { kind: 'olive', trunk: [0.45, 0.07], color: '#7d8a5a' }, snake: { kind: 'snake' }, leaves: { kind: 'leafy' },
  bamboo: { kind: 'bamboo' }, grass: { kind: 'grass', color: '#b7b07a' }, lavender: { kind: 'lavender', color: '#9a8cc4' }, rosemary: { kind: 'rosemary' }, flowers: { kind: 'flowers', color: '#cf4f7f' }, agave: { kind: 'agave', color: '#7aa0a0' }, cactus: { kind: 'cactus' },
};
/** Plants in a pot take the item's leaf colour; flowers and silver leaves have their own, until another colour is chosen. */
function potted(c: Ctx, what: PotPlant, dia: number, h: number, usual: string, slot: 1 | 2 | 3, o: Partial<Grows> = {}) {
  const p = IN[what], chosen = paintOf(c.m.color(slot), usual).share > 0.02;
  const t = p.trunk;
  if (p.color && !chosen) {
    const l = plantMeshes(p.kind, { dia, h, trunkH: t ? h * t[0] : 0, trunkD: t ? dia * t[1] : 0, paint: { color: new THREE.Color(p.color).toArray() as [number, number, number], share: 0 } }, c.seed + (o.seed ?? 0), leavesOf(c), !!c.wind && !o.still, { x: o.x ?? 0, y: o.y ?? 0, z: o.z ?? 0 });
    for (const m of l) { m.userData.shared = true; c.b.addMesh(m); }
  } else grow(c, dia, h, { kind: p.kind, usual, slot, trunkH: t ? h * t[0] : 0, trunkD: t ? dia * t[1] : 0, ...o });
}

const planterBox: Model = (c) => {
  const { w, d, h, m, b } = c, z = Math.min(500, h * 0.6), t = Math.min(40, w * 0.12, d * 0.12), wall = m.slot(1);
  b.add(wall, rbox(-w / 2, -d / 2, 0, w / 2, -d / 2 + t, z, 5, 2), rbox(-w / 2, d / 2 - t, 0, w / 2, d / 2, z, 5, 2), rbox(-w / 2, -d / 2 + t - 5, 0, -w / 2 + t, d / 2 - t + 5, z, 5, 2), rbox(w / 2 - t, -d / 2 + t - 5, 0, w / 2, d / 2 - t + 5, z, 5, 2));
  b.add(soilMat(), rbox(-w / 2 + t - 4, -d / 2 + t - 4, z * 0.4, w / 2 - t + 4, d / 2 - t + 4, z - 35, 3, 1));
  const what = (c.opt.plant ?? 'shrubs') as PotPlant, iw = w - 2 * t, id = d - 2 * t, one = what === 'shrubs' || what === 'olive' || what === 'ficus' || what === 'cactus', L = Math.max(iw, id), D = Math.min(iw, id), dia = one ? D * 0.98 : Math.min(D * 1.15, 480), n = Math.max(1, Math.round(L / (dia * (one ? 1.02 : 0.62)))), rows = one ? 1 : Math.max(1, Math.round(D / (dia * 0.75)));
  for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n - 0.5) * (L - dia * (one ? 0 : 0.3)), q = rows > 1 ? ((r + 0.5) / rows - 0.5) * (D - dia * 0.4) : 0, [x, y] = iw >= id ? [a, q] : [q, a];
    potted(c, what, dia, h - z + 35, '#5b8f4a', 2, { x, y, z: z - 38, seed: (i + r * 5) * 11 });
  }
};

/** A round pot with a rim, earth in it; returns the height of the earth. */
function pot(c: Ctx, r: number, h: number, slot: 1 | 2 | 3, shape: 'cone' | 'round' | 'straight' = 'cone', x = 0): number {
  const { m, b } = c, foot = shape === 'cone' ? 0.72 : shape === 'round' ? 0.62 : 0.94, belly: [number, number][] = shape === 'round' ? [[0.86, 0.16], [0.985, 0.4], [1, 0.58], [0.95, 0.86]] : [[foot + (1 - foot) * 0.5, 0.5], [0.985, 0.9]], e = Math.min(4, r * 0.03);
  const out: [number, number][] = [[0.1, 0], [r * foot - e, 0], [r * foot, e], ...belly.map(([q, z]): [number, number] => [r * q, h * z]), [r * (shape === 'round' ? 0.9 : 1), h - e], [r * (shape === 'round' ? 0.9 : 1) - e, h]];
  const t = Math.max(6, r * 0.08), top = out[out.length - 1][0];
  b.add(m.slot(slot), lathe(x, 0, [...out, [top - t + e, h], [top - t, h - e], [top - t * 1.2, h * 0.8]], 48));
  b.add(soilMat(), lathe(x, 0, [[top - t * 0.9, h * 0.84], [top * 0.5, h * 0.87], [0.1, h * 0.88]], 32));
  return h * 0.86;
}
const potPlant = (what: PotPlant, usual: string, share: number, wide: number, shape: 'cone' | 'round' | 'straight', slot: [1 | 2 | 3, 1 | 2 | 3] = [2, 1], tall = 1): Model => (c) => {
  const { w, d, h } = c, D = Math.min(w, d), kind = (c.opt.plant as PotPlant) || what, z = pot(c, (D / 2) * wide, Math.min(h * share, 460), slot[0], shape);
  potted(c, kind, D, (h - z) * tall, usual, slot[1], { z: z - 4, still: true });
};

// ---------------------------------------------------------------- flowers

/** A flower of rings of petals around the direction it looks in. */
function bloom(at: THREE.Vector3, dir: THREE.Vector3, size: number, r: () => number, open: number): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [], q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), dir), N = 5, M = 2, p = new THREE.Vector3();
  const rings = [[3, 0.25, 0.62], [4, 0.55, 0.8], [5, 0.9, 0.95], [6, 1.25, 1.05]] as const;
  for (const [k, [n, tilt, l]] of rings.entries()) for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.2832 + k * 0.9 + r() * 0.3, L = size * l * (0.92 + r() * 0.16), W = L * (k ? 0.92 : 0.8), t0 = tilt * open * (0.85 + r() * 0.3), o = pos.length / 3;
    let x = 0, z = -size * 0.12;
    for (let j = 0; j <= N; j++) {
      const t = j / N, g = t0 * (1.55 - 0.9 * t) + (j === N ? 0.2 : 0);
      if (j) { x += (Math.sin(g) * L) / N; z += (Math.cos(g) * L) / N; }
      const half = (W / 2) * Math.sin(Math.PI * Math.min(0.97, 0.12 + 0.72 * t)) ** 0.7 * (j === N ? 0.8 : 1);
      for (let s = -M; s <= M; s++) {
        const u = s / M, cup = 0.42 * half * u * u; // The edges of a petal bend inwards.
        p.set(x - cup * Math.cos(g), u * half, z + cup * Math.sin(g)).applyAxisAngle(V(0, 0, 1), a).applyQuaternion(q).add(at); pos.push(p.x, p.y, p.z);
      }
    }
    for (let j = 0; j < N; j++) for (let s = 0; s < 2 * M; s++) { const e = o + j * (2 * M + 1) + s; idx.push(e, e + 1, e + 2 * M + 2, e, e + 2 * M + 2, e + 2 * M + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

const flowersVase: Model = (c) => {
  const { w, d, h, m, b } = c, r = rng(c.seed), D = Math.min(w, d), vh = h * 0.44, vr = D * 0.24, neck = vr * 0.56;
  b.add(m.slot(2), lathe(0, 0, [[0.1, 0], [vr * 0.6, 0], [vr * 0.66, 3], [vr * 0.93, vh * 0.26], [vr, vh * 0.44], [vr * 0.9, vh * 0.66], [neck, vh * 0.9], [neck * 1.12, vh - 2], [neck * 1.1, vh], [neck, vh], [neck * 0.86, vh * 0.92], [vr * 0.6, vh * 0.75], [0.1, vh * 0.7]], 48));
  const base = new THREE.Color(m.color(1)), tones = [0, 0.06, -0.05, 0.12].map((k) => { const q = base.clone().offsetHSL((r() - 0.5) * 0.03, -0.04, k); return `#${q.getHexString()}`; }), pale = `#${base.clone().lerp(new THREE.Color('#fbf6ee'), 0.82).getHexString()}`, stem = matteMat('#5d7a3c', 0.7), green = leafMat('#4c7034');
  const n = 11, size = D * 0.115;
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + r() * 0.3, t = Math.sqrt((i + 0.2) / n), out = (D / 2 - size * 1.05) * t, z = h - size * 0.95 - (h - vh) * 0.42 * t * t - r() * h * 0.03, head = V(Math.cos(a) * out, Math.sin(a) * out, z), foot = V(Math.cos(a) * neck * 0.55 * t, Math.sin(a) * neck * 0.55 * t, vh * 0.94), dir = V(Math.cos(a) * t * 0.85, Math.sin(a) * t * 0.85, 1).normalize(), mid = foot.clone().lerp(head, 0.55).add(V(0, 0, (h - vh) * 0.05));
    b.add(stem, tube([foot, mid, head.clone().addScaledVector(dir, -size * 0.1)], Math.max(1.6, h * 0.0042), 8, 5));
    b.add(leafMat(i % 4 === 3 ? pale : tones[i % tones.length]), bloom(head, dir, size * (0.85 + 0.3 * r()), r, 0.8 + 0.4 * r()));
    for (let k = 0; k < 2; k++) { const g = leafGeom(D * 0.26 * (0.8 + 0.4 * r()), D * 0.085, 0.35), at = foot.clone().lerp(head, 0.3 + 0.3 * k + 0.1 * r()); g.rotateX(-0.75 - 0.4 * r()); g.rotateZ(a - Math.PI / 2 + (r() - 0.5) * 2.4); g.translate(at.x, at.y, at.z); b.add(green, g); }
  }
};

// ---------------------------------------------------------------- shade

const parasol: Model = (c) => {
  const { w, d, h, m, b } = c, n = 8, R = 0.5, pole = m.slot(2), top = h - 60, low = Math.min(420, h * 0.18), cloth = doubleSided(m.slot(1)), rows = 7, cols = 6;
  b.add(pole, lathe(0, 0, [[0.1, 0], [w * 0.105, 0], [w * 0.107, 6], [w * 0.107, 46], [w * 0.1, 56], [34, 64], [30, 150], [26, 156], [0.1, 156]], 48), cyl(0, 0, 21, 60, h - 20, 20), lathe(0, 0, [[0.1, h - 22], [15, h - 20], [17, h - 10], [9, h - 1], [0.1, h]], 20));
  const P = (i: number, s: number, t: number, z1: number, out: number, sag: number) => {
    // Straight ribs; between them the cloth is drawn in a little and hangs lower.
    const a0 = ((i + 0.5) / n) * 6.28319, a1 = ((i + 1.5) / n) * 6.28319, k = out * t, x = (Math.cos(a0) * (1 - s) + Math.cos(a1) * s) * k, y = (Math.sin(a0) * (1 - s) + Math.sin(a1) * s) * k, dip = 4 * s * (1 - s) * t * sag;
    return [x * w * (1 - dip * 0.05), y * d * (1 - dip * 0.05), z1 - low * (t ** 1.12) - dip * 26];
  };
  const sheet = (t0: number, t1: number, z1: number, out: number, k = rows) => {
    for (let i = 0; i < n; i++) {
      const pos: number[] = [], idx: number[] = [];
      for (let j = 0; j <= k; j++) for (let s = 0; s <= cols; s++) pos.push(...P(i, s / cols, t0 + ((t1 - t0) * j) / k, z1, out, 1));
      for (let j = 0; j < k; j++) for (let s = 0; s < cols; s++) { const a = j * (cols + 1) + s; idx.push(a, a + cols + 1, a + cols + 2, a, a + cols + 2, a + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      b.add(cloth, g);
    }
  };
  // The cloth, a hem that hangs from its edge, and a small cap over the opening for the wind.
  sheet(0.12, 1, top, R); sheet(0.02, 0.24, top + 34, R, 2);
  for (let i = 0; i < n; i++) {
    const pos: number[] = [], idx: number[] = [];
    for (let s = 0; s <= cols; s++) { const [x, y, z] = P(i, s / cols, 1, top, R, 1); pos.push(x, y, z, x * 1.002, y * 1.002, z - 95 + 12 * Math.abs(Math.sin((s / cols) * Math.PI * 2))); }
    for (let s = 0; s < cols; s++) idx.push(s * 2, s * 2 + 1, s * 2 + 3, s * 2, s * 2 + 3, s * 2 + 2);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    b.add(cloth, g);
    const e = P(i, 0, 1, top, R, 0), q = P(i, 0, 0.5, top, R, 0);
    b.add(pole, rod(V(0, 0, top - 14), V(e[0], e[1], e[2] - 9), 7, 6), rod(V(0, 0, top - low - 170), V(q[0], q[1], q[2] - 12), 6, 6));
  }
  b.add(pole, cyl(0, 0, 32, top - low - 200, top - low - 140, 20), cyl(0, 0, 30, top - 40, top + 4, 20));
  // The crank.
  b.add(metalMat('#3a3d41', 0.4), rod(V(20, 0, h * 0.42), V(62, 0, h * 0.42), 7, 8), rod(V(60, 0, h * 0.42), V(60, 0, h * 0.42 - 85), 6, 8));
};

const gardenCorner: Model = (c) => {
  // A bench and a planted pot at its side.
  const { w, d, h, m, b } = c, L = w * 0.62, bd = Math.min(d, 420), x0 = -w / 2, wood = m.slot(1), k = 4, s = (bd - (k - 1) * 8) / k;
  for (let i = 0; i < k; i++) b.add(wood, rbox(x0, -bd / 2 + i * (s + 8), 418, x0 + L, -bd / 2 + i * (s + 8) + s, 450, 4, 2));
  for (const x of [x0 + 45, x0 + L - 105]) b.add(wood, rbox(x, -bd / 2 + 20, 0, x + 60, -bd / 2 + 80, 420, 4, 2), rbox(x, bd / 2 - 80, 0, x + 60, bd / 2 - 20, 420, 4, 2), rbox(x + 8, -bd / 2 + 60, 340, x + 52, bd / 2 - 60, 416, 4, 2));
  const r = Math.min(w * 0.16, d / 2), x = w / 2 - r, z = pot(c, r * 0.86, Math.min(330, h * 0.45), 2, 'cone', x);
  potted(c, 'leaves', r * 2, h - z, '#5e8f4e', 3, { x, z: z - 4 });
};

export const GARDEN61: Record<string, Model> = {
  ...Object.fromEntries(GARDEN_PLANTS.map((p) => [p.kind, free(p.grows, p.color, p.bark ?? null, p.trunk)])),
  hedge, 'planter-box': planterBox, parasol, 'garden-corner': gardenCorner, 'flowers-vase': flowersVase,
  plant: potPlant('areca', '#5e8f4e', 0.24, 0.66, 'cone'), 'plant-small': potPlant('leaves', '#5b8f4a', 0.42, 0.62, 'round'), 'plant-large': potPlant('ficus', '#4f7f3f', 0.2, 0.56, 'straight'),
  'plant-snake': potPlant('snake', '#3f6f3a', 0.28, 0.72, 'straight'), planter: potPlant('leaves', '#5e8f4e', 0.5, 0.86, 'cone', [1, 2]),
};
