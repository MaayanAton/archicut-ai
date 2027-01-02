// 6.0: any library item, softened: the same parts as its plan and sections (boxes, cylinders, profiles), drawn with
// slightly rounded edges, smooth round surfaces and the item's real materials. Curtains become one smooth sheet of
// cloth that follows exactly the folds of the 5.0 model (no bands, no seams), with a weighted hem.

import * as THREE from 'three';
import type { Part } from '../../building/furniture';
import { type Builder, cyl, rbox } from './kit';
import type { ItemMats } from './mats';
import { withLight } from '../light/attach';
import { roomKey } from '../light/roomShader';
import { WIND_TIME } from '../wind';
import { SurfaceMaterial } from '../../surface/material';
import { through } from '../../materials/average';

/** Softness of the edges by part size: small parts get small rounds. */
const edge = (a: number, b: number, c: number, soft: boolean) => Math.min(soft ? 22 : 5, Math.min(a, b, c) * (soft ? 0.25 : 0.12));

/** Geometry of one part in the item's frame. */
export function partGeom(p: Part, soft = false): THREE.BufferGeometry | null {
  if (p.t === 'box') {
    const w = p.x1 - p.x0, d = p.y1 - p.y0, h = p.z1 - p.z0;
    if (w < 0.5 || d < 0.5 || h < 0.5) return null;
    return rbox(p.x0, p.y0, p.z0, p.x1, p.y1, p.z1, edge(w, d, h, soft), soft ? 4 : 2);
  }
  if (p.t === 'cyl') return p.r > 0 && p.z1 > p.z0 ? cyl(p.cx, p.cy, p.r, p.z0, p.z1, Math.max(16, Math.min(48, Math.round(p.r / 6)))) : null;
  if (p.t === 'slice') {
    const v = [
      [p.x0, p.y0, p.b0], [p.x1, p.y0, p.b1], [p.x1, p.y1, p.b1], [p.x0, p.y1, p.b0],
      [p.x0, p.y0, p.t0], [p.x1, p.y0, p.t1], [p.x1, p.y1, p.t1], [p.x0, p.y1, p.t0],
    ];
    const f = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
    const pos: number[] = [];
    for (const t of f) for (const i of t) pos.push(...v[i]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }
  if (p.pts.length < 3 || p.z1 - p.z0 < 0.5) return null;
  const shape = new THREE.Shape(p.pts.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of p.holes ?? []) if (h.length >= 3) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  const g = new THREE.ExtrudeGeometry(shape, { depth: p.z1 - p.z0, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, p.z0);
  return g;
}

/** Material of a part by its colour slot. */
export const partMat = (p: Part, m: ItemMats) => (typeof p.c === 'number' ? m.slot(p.c) : m.fixed(p.c));

/** Every part of an item, softened (fabric slots get rounder edges). */
export function softParts(parts: Part[], m: ItemMats, b: Builder) {
  for (const p of parts) {
    const soft = typeof p.c === 'number' && m.isFabric(p.c);
    const g = partGeom(p, soft);
    if (g) b.add(partMat(p, m), g);
  }
}

/**
 * Curtains: the bands of one sheet (top band open at the bottom, middle bands open at both ends, hem open at the
 * top) are joined into one smooth sheet through the middle of their fold curves, with soft vertical transitions.
 */
export function clothParts(parts: Part[], m: ItemMats, b: Builder, wind: boolean) {
  const rest: Part[] = [];
  let sheet: Extract<Part, { t: 'poly' }>[] = [];
  const sheets: Extract<Part, { t: 'poly' }>[][] = [];
  for (const p of parts) {
    if (p.t === 'poly' && p.open) {
      if (p.open === 'bottom') { if (sheet.length) sheets.push(sheet); sheet = [p]; }
      else { sheet.push(p); if (p.open === 'top') { sheets.push(sheet); sheet = []; } }
    } else rest.push(p);
  }
  if (sheet.length) sheets.push(sheet);
  for (const s of sheets) {
    const mat = doubleSided(partMat(s[0], m));
    const g = clothSheet(s);
    if (g) b.add(wind ? clothWind(mat) : cloth(mat), g);
  }
  softParts(rest, m, b);
}

function clothSheet(bands: Extract<Part, { t: 'poly' }>[]): THREE.BufferGeometry | null {
  // Middle line of each band's fold curve (half way between its front and back edges).
  const rows: { z: number; line: [number, number][] }[] = [];
  for (const bd of bands) {
    const n = bd.pts.length / 2;
    if (n < 2 || n !== Math.floor(n)) return null;
    const front = bd.pts.slice(0, n), back = bd.pts.slice(n).reverse();
    const mid = front.map(([x, y], i) => [(x + back[i][0]) / 2, (y + back[i][1]) / 2] as [number, number]);
    rows.push({ z: (bd.z0 + bd.z1) / 2, line: mid });
  }
  const N = rows[0].line.length;
  if (rows.some((r) => r.line.length !== N)) return null;
  const top = bands[0].z1, bot = bands[bands.length - 1].z0;
  // Rows: the very top, every band's middle, the very bottom (the top and bottom repeat the nearest band).
  const keys = [{ z: top, line: rows[0].line }, ...rows, { z: bot, line: rows[rows.length - 1].line }];
  const V = Math.max(24, keys.length * 3);
  const pos: number[] = [];
  const idx: number[] = [];
  const at = (z: number): [number, number][] => {
    // Smooth interpolation between the key rows (smoothstep in each interval).
    let i = 0;
    while (i < keys.length - 2 && z < keys[i + 1].z) i++;
    const a = keys[i], c = keys[i + 1];
    const t0 = (a.z - z) / Math.max(1e-6, a.z - c.z), t = t0 * t0 * (3 - 2 * t0);
    return a.line.map(([x, y], k) => [x + (c.line[k][0] - x) * t, y + (c.line[k][1] - y) * t]);
  };
  for (let r = 0; r <= V; r++) {
    const z = top - ((top - bot) * r) / V;
    const line = at(z);
    // A soft weighted hem: the last few centimetres curve slightly inward.
    const hem = Math.max(0, 1 - (z - bot) / 60);
    for (let k = 0; k < N; k++) pos.push(line[k][0], line[k][1] + hem * 6, z);
  }
  for (let r = 0; r < V; r++) for (let k = 0; k < N - 1; k++) {
    const a = r * N + k, b2 = a + 1, c = a + N, d = c + 1;
    idx.push(a, c, b2, b2, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const ds = new WeakMap<THREE.Material, THREE.Material>();
/** The same material seen from both sides (a sheet of cloth). */
export function doubleSided(m: THREE.Material): THREE.Material {
  if (m.side === THREE.DoubleSide) return m;
  let c = ds.get(m);
  if (!c) { c = m.clone(); c.side = THREE.DoubleSide; c.userData = { ...m.userData }; ds.set(m, c); }
  return c;
}

/** 6.1: a curtain lets light through. */
const lets = <M extends THREE.Material>(m: M): M => { m.defines = { ...m.defines, THROUGH: through(m.transparent).toFixed(2) }; m.userData = { ...m.userData, sheet: true }; return m; };
const cloths = new WeakMap<THREE.Material, THREE.Material>();
function cloth(m: THREE.Material): THREE.Material { let c = cloths.get(m); if (!c) { c = lets(m.clone()); cloths.set(m, c); } return c; }

const windCache = new WeakMap<THREE.Material, THREE.Material>();
/**
 * 6.0: a curtain material that sways gently: the cloth moves in and out (local y) in slow waves along its width, more
 * towards the hem than at the rod. Only the look moves: the item's size and position do not change.
 */
function clothWind(m: THREE.Material): THREE.Material {
  let c = windCache.get(m);
  if (c) return c;
  const w = lets(m.clone());
  w.userData.cloth = true;
  const sway = (sh: THREE.WebGLProgramParametersWithUniforms) => {
    sh.uniforms.uWindT = WIND_TIME;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWindT;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        // The rod is at the top of the item; the sway grows towards the hem.
        float hang = clamp(1.0 - position.z / 2600.0, 0.0, 1.0);
        transformed.y += (sin(uWindT * 0.9 + position.x * 0.0035) * 0.7 + sin(uWindT * 1.7 + position.x * 0.009 + 1.3) * 0.3) * 22.0 * hang * hang;`);
  };
  if (w instanceof SurfaceMaterial) w.more = { key: 'cloth-wind', patch: sway };
  else { w.customProgramCacheKey = () => `cloth-wind${roomKey()}`; w.onBeforeCompile = (sh) => { withLight(sh); sway(sh); }; }
  windCache.set(m, w);
  return w;
}
