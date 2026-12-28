// 6.1: the plants of the libraries as meshes. Every plant keeps the crown, height and trunk of the project; plants of the
// same kind, size and colour share a few shapes, each turned its own way.

import * as THREE from 'three';
import { linear } from '../../surface/compose';
import { hedge, plant, type Paint, type Part, type Plant, type PlantDetail, type PlantKind, type PlantSize } from './grow';
import { leafMaterial, LEAF_TOP, woodMaterial } from './leaves';

export type { PlantDetail, PlantKind, PlantSize } from './grow';

/** The site library's plants. */
export const SITE_PLANTS: Record<string, PlantKind> = {
  'tree-round': 'round', 'tree-conifer': 'conifer', 'tree-columnar': 'poplar', palm: 'date', 'tree-olive': 'olive', 'tree-oak': 'oak', 'tree-pine': 'pine', 'tree-cypress': 'cypress', 'tree-ficus': 'ficus',
  'tree-jacaranda': 'jacaranda', 'tree-citrus': 'citrus', 'tree-willow': 'willow', shrub: 'shrub', flowers: 'flowers', 'shrub-boxwood': 'clipped', 'shrub-topiary': 'cone', 'shrub-lavender': 'lavender',
  'shrub-rosemary': 'rosemary', 'shrub-oleander': 'oleander', 'shrub-bougainvillea': 'bougainvillea', 'grass-ornamental': 'grass', agave: 'agave', cactus: 'cactus', bamboo: 'bamboo',
};
const TREES = new Set<PlantKind>(['round', 'oak', 'ficus', 'olive', 'citrus', 'jacaranda', 'pine', 'poplar', 'cypress', 'conifer', 'willow']);

/** These are built to their size. */
const OWN_SIZE = new Set<PlantKind>(['cactus', 'agave', 'hedge', 'leafy']);

/** Brings the visible crown to its exact width and height: the corners of the cards are empty, so a few may stand out. */
export function fit(p: Plant, s: PlantSize, tree: boolean) {
  const a = p.leaves.pos.length ? p.leaves.pos : p.wood.pos, n = a.length / 3;
  if (n < 8) return;
  const q = (get: (i: number) => number, at: number) => { const v = new Float32Array(n); for (let i = 0; i < n; i++) v[i] = get(i); v.sort(); return v[Math.min(n - 1, Math.floor(n * at))]; };
  const r = q((i) => Math.hypot(a[i * 3], a[i * 3 + 1]), 0.975), top = q((i) => a[i * 3 + 2], 0.995), z0 = tree ? Math.min(s.trunkH, s.h * 0.9) * 0.9 : 0, clamp = (v: number) => Math.max(0.6, Math.min(1.7, v)), k = clamp(s.dia / 2 / Math.max(1, r)), kz = clamp((s.h - z0) / Math.max(1, top - z0));
  for (const part of [p.leaves, p.wood]) for (let i = 0; i < part.pos.length; i += 3) {
    // The trunk keeps its own width; the branches follow the crown.
    const z = part.pos[i + 2], f = part === p.wood && tree ? 1 + (k - 1) * Math.max(0, Math.min(1, (z - z0) / Math.max(1, (s.h - z0) * 0.3))) : k;
    part.pos[i] *= f; part.pos[i + 1] *= f; part.pos[i + 2] = Math.max(-40, z > z0 ? z0 + (z - z0) * kz : z);
  }
}

function geometry(p: Part, top: number): THREE.BufferGeometry | null {
  if (!p.idx.length) return null;
  const n = p.pos.length / 3, col = new Float32Array(n * 3), g = new THREE.BufferGeometry();
  for (let i = 0; i < n * 3; i++) col[i] = Math.min(1, p.col[i] / top);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p.pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(p.nor), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.uv), 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('sway', new THREE.BufferAttribute(new Float32Array(p.sway), 1));
  g.setIndex(n > 65535 ? new THREE.BufferAttribute(new Uint32Array(p.idx), 1) : new THREE.BufferAttribute(new Uint16Array(p.idx), 1));
  return g;
}

export interface Shapes { leaves: THREE.BufferGeometry | null; wood: THREE.BufferGeometry | null }
const shapes = new Map<string, Shapes>();
/** Shapes that are kept; the oldest go first. */
const KEEP = 90;
/** Different shapes of plants that are the same in the project. */
const VARIANTS = 5;

/**
 * The colour of a plant. The colours of the library stand for real leaves, which are browner and darker than a plan's
 * greens, so they show as they grow; any other colour that was chosen shows as chosen.
 */
export function paintOf(color: string, usual: string): Paint {
  const a = linear(color), b = linear(usual), e = (v: number) => Math.sqrt(v), d = Math.hypot(e(a[0]) - e(b[0]), e(a[1]) - e(b[1]), e(a[2]) - e(b[2]));
  return { color: a, share: Math.min(1, d / 0.16) };
}

const told = (p?: Paint) => (p ? `${p.color.map((c) => c.toFixed(4)).join()}/${p.share.toFixed(2)}` : '');
/** Lays a chosen colour over the bark; its lights and darks stay. */
function dye(p: Part, to: Paint) {
  const n = p.col.length / 3, mean = p.col.reduce((a, b) => a + b, 0) / Math.max(1, n * 3) || 1;
  for (let i = 0; i < n; i++) { const l = (p.col[i * 3] + p.col[i * 3 + 1] + p.col[i * 3 + 2]) / 3 / mean; for (let k = 0; k < 3; k++) p.col[i * 3 + k] += (to.color[k] * l - p.col[i * 3 + k]) * to.share; }
}

export function plantShapes(kind: PlantKind, s: PlantSize, seed: number, d: PlantDetail): Shapes {
  const v = seed % VARIANTS, p0 = s.paint, key = [kind, s.dia, s.h, s.trunkH, s.trunkD, v, d].map((x) => (typeof x === 'number' ? Math.round(x) : x)).join('|') + `|${s.second?.join() ?? ''}|${told(p0)}|${told(s.bark)}`, hit = shapes.get(key);
  if (hit) { shapes.delete(key); shapes.set(key, hit); return hit; }
  const p = plant(kind, s, v * 977 + 13, d);
  if (!OWN_SIZE.has(kind)) fit(p, s, TREES.has(kind));
  if (s.bark?.share) dye(p.wood, s.bark);
  const out = { leaves: geometry(p.leaves, LEAF_TOP), wood: geometry(p.wood, 1) };
  shapes.set(key, out);
  while (shapes.size > KEEP) shapes.delete(shapes.keys().next().value!);
  return out;
}

function meshes(s: Shapes, wind: boolean): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  if (s.leaves) out.push(new THREE.Mesh(s.leaves, leafMaterial(wind)));
  if (s.wood) out.push(new THREE.Mesh(s.wood, woodMaterial(wind)));
  for (const m of out) { m.castShadow = true; m.receiveShadow = true; }
  return out;
}

/** A plant standing at a point; the seed chooses its shape and turns it. */
export function plantMeshes(kind: PlantKind, s: PlantSize, seed: number, d: PlantDetail, wind: boolean, at: { x: number; y: number; z: number }): THREE.Mesh[] {
  const l = meshes(plantShapes(kind, s, seed, d), wind);
  for (const m of l) { m.position.set(at.x, at.y, at.z); m.rotation.z = ((seed >> 3) % 360) * (Math.PI / 180); }
  return l;
}

/** A clipped hedge between two points of the ground. */
export function hedgeMeshes(a: THREE.Vector3, b: THREE.Vector3, width: number, h: number, paint: Paint, seed: number, d: PlantDetail, wind: boolean): THREE.Mesh[] {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  if (L < 50 || width < 20 || h < 20) return [];
  const p = hedge(L, width, h, seed, d, paint), g = geometry(p.leaves, LEAF_TOP);
  if (!g) return [];
  // On a slope the hedge stays upright and its foot follows the ground.
  const q = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < q.count; i++) q.setZ(i, q.getZ(i) + (b.z - a.z) * (q.getX(i) / L));
  const l = meshes({ leaves: g, wood: null }, wind);
  for (const m of l) { m.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); m.rotation.z = Math.atan2(b.y - a.y, b.x - a.x); }
  return l;
}
