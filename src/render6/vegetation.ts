// 6.0: leafy vegetation for the 3D views. The plan, the sections and the 5.0 look keep the simple crown shapes; these
// meshes are drawn instead of them in the 6.0 look and stay inside the same envelope (crown diameter, height, trunk
// height and width), so no plant changes size: only how it looks.

import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { withLight } from './light/attach';
import { roomKey } from './light/roomShader';
import { rng } from './noise';
import { WIND_TIME } from './wind';

// ------------------------------------------------------------------ small 3D value noise (deterministic)

function hash3(i: number, j: number, k: number, s: number): number {
  let h = (i * 374761393 + j * 668265263 + k * 2147483647 + s * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function vnoise3(x: number, y: number, z: number, s: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const fx = x - i, fy = y - j, fz = z - k;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const L = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (a: number, b: number, d: number) => hash3(i + a, j + b, k + d, s);
  return L(
    L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v),
    L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v),
    w,
  );
}

/** A stable number from an id (seeds the shape of each plant, so it looks the same every time). */
export function seedOf(id: string, k = 0): number {
  let h = 2166136261 ^ k;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (h >>> 0) % 100000;
}

// ------------------------------------------------------------------ attributes shared by every foliage mesh

/** Every mesh drawn with the foliage material carries a colour (shade) and a sway (wind amplitude, mm). */
export function foliageAttrs(g: THREE.BufferGeometry, shade = 1, sway = 0): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  const n = geo.getAttribute('position').count;
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  if (geo.getAttribute('uv')) geo.deleteAttribute('uv');
  if (!geo.getAttribute('color')) geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(shade), 3));
  if (!geo.getAttribute('sway')) geo.setAttribute('sway', new THREE.Float32BufferAttribute(new Float32Array(n).fill(sway), 1));
  return geo;
}

/** Wind amplitude at the top of a crown of this height (a light breeze: about 1 cm per metre). */
const swayOf = (crownH: number) => Math.min(140, crownH * 0.011);

/** Scales and moves a geometry built in unit space (crown radius 1, height -1..1) so it stays inside the envelope. */
function fitInside(g: THREE.BufferGeometry, cx: number, cy: number, zc: number, r: number, rz: number) {
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  let maxH = 0, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < p.count; i++) {
    maxH = Math.max(maxH, Math.hypot(p.getX(i), p.getY(i)));
    minZ = Math.min(minZ, p.getZ(i)); maxZ = Math.max(maxZ, p.getZ(i));
  }
  const sh = 1 / Math.max(1e-6, maxH);
  const sz = 2 / Math.max(1e-6, maxZ - minZ), oz = -(maxZ + minZ) / 2;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, cx + p.getX(i) * sh * r, cy + p.getY(i) * sh * r, zc + (p.getZ(i) + oz) * sz * rz);
  p.needsUpdate = true;
}

// ------------------------------------------------------------------ crowns

export interface CrownSpec { cx: number; cy: number; zc: number; r: number; rz: number; seed: number; clipped?: boolean }

/**
 * A crown of leafy clumps filling the ellipsoid (cx, cy, zc; r, r, rz). A clipped crown (topiary, a trimmed ball)
 * is one clump with a gentle ripple. Colours: darker inside and below, lighter at the sunny top.
 */
export function crownGeometry(c: CrownSpec): THREE.BufferGeometry | null {
  if (c.r <= 0 || c.rz <= 0) return null;
  const R = rng(c.seed + 11);
  // Built in true proportions (radius 1, half height A), so a tall crown is a stack of round clumps, not stretched ones.
  const A = Math.max(0.3, Math.min(4, c.rz / c.r));
  const tall = !c.clipped && A > 1.6;
  const n = c.clipped ? 1 : tall ? Math.max(4, Math.min(12, Math.round(2 + 2.2 * A))) : Math.max(5, Math.min(12, Math.round(4 + c.r / 900)));
  const det = c.r > 1400 ? 2 : 1;
  const amp = c.clipped ? 0.05 : 0.2;
  const parts: THREE.BufferGeometry[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let k = 0; k < n; k++) {
    let px = 0, py = 0, pz = 0, cr = 1;
    if (tall) {
      const t = n === 1 ? 0.5 : k / (n - 1), a = k * golden;
      pz = -A + 0.6 + (2 * A - 1.2) * t; px = Math.cos(a) * 0.3; py = Math.sin(a) * 0.3;
      cr = 0.58 + R() * 0.12 - 0.12 * Math.abs(t - 0.4);
    } else if (n > 1 && k === 0) { pz = 0.05 * A; cr = 0.62; }
    else if (n > 1) {
      // Clumps on a shell (a spiral of points), a little random, flattened like the crown.
      const t = (k - 0.5) / (n - 1);
      const z = 0.85 - 1.55 * t, rr = Math.sqrt(Math.max(0, 1 - z * z)), a = k * golden + R() * 0.6;
      const d = 0.4 + R() * 0.08;
      px = Math.cos(a) * rr * d; py = Math.sin(a) * rr * d; pz = z * d * 0.85 * A;
      cr = 0.46 + R() * 0.14;
    }
    let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, det);
    g.deleteAttribute('uv');
    g = mergeVertices(g);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const off = R() * 50;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const nn = vnoise3(x * 2.3 + off, y * 2.3, z * 2.3, c.seed) * 0.65 + vnoise3(x * 5 + off, y * 5, z * 5, c.seed + 3) * 0.35;
      const s = cr * (1 + amp * (nn - 0.5) * 2);
      p.setXYZ(i, px + x * s, py + y * s, pz + z * s * (c.clipped ? A : tall ? 1 : 0.92 * Math.min(1, A)));
    }
    parts.push(g);
  }
  const merged = n === 1 ? parts[0] : mergeGeometries(parts, false);
  if (!merged) return null;
  fitInside(merged, c.cx, c.cy, c.zc, c.r, c.rz);
  merged.computeVertexNormals();
  const geo = merged.index ? merged.toNonIndexed() : merged;
  // Shade and sway per vertex.
  const p = geo.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(p.count * 3), sw = new Float32Array(p.count);
  const amp2 = swayOf(c.rz * 2);
  for (let i = 0; i < p.count; i++) {
    const zn = (p.getZ(i) - c.zc) / c.rz, out = Math.min(1, Math.hypot(p.getX(i) - c.cx, p.getY(i) - c.cy) / c.r);
    const sh = Math.min(1.08, 0.5 + 0.28 * (zn * 0.5 + 0.5) + 0.3 * Math.max(out, (zn + 1) / 2));
    col[i * 3] = sh * 0.97; col[i * 3 + 1] = sh; col[i * 3 + 2] = sh * 0.93;
    sw[i] = amp2 * Math.max(0, Math.min(1, (zn + 1) / 2));
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('sway', new THREE.BufferAttribute(sw, 1));
  return geo;
}

/** A conifer: tiers of drooping, ragged branches inside the cone (radius r at z0, the tip at z1). */
export function coniferGeometry(cx: number, cy: number, z0: number, z1: number, r: number, seed: number): THREE.BufferGeometry | null {
  const H = z1 - z0;
  if (H <= 0 || r <= 0) return null;
  const nT = Math.max(4, Math.min(9, Math.round(H / 900)));
  const parts: THREE.BufferGeometry[] = [];
  const seg = 16;
  for (let i = 0; i < nT; i++) {
    const zb = z0 + (H * i) / nT * 0.92, zt = Math.min(z1, zb + (H * 1.7) / nT);
    const rb = r * (1 - (zb - z0) / H);
    const droop = Math.min((zt - zb) * 0.12, zb - z0 + (i === 0 ? 0 : 1e9));
    const pos: number[] = [];
    const rim = (k: number) => {
      const a = (k / seg) * Math.PI * 2;
      const rr = rb * (0.82 + 0.18 * vnoise3(Math.cos(a) * 2, Math.sin(a) * 2, i * 1.7, seed));
      return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, zb + (i === 0 ? 0 : -droop * 0.5) + droop * 0.5 * (k % 2)];
    };
    const tip = [cx, cy, zt];
    const under = [cx, cy, zb + (zt - zb) * 0.18];
    for (let k = 0; k < seg; k++) {
      const a = rim(k), b = rim(k + 1);
      pos.push(...a, ...b, ...tip, ...b, ...a, ...under);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const col = new Float32Array(p.count * 3), sw = new Float32Array(p.count);
    for (let v = 0; v < p.count; v++) {
      const t = (p.getZ(v) - zb) / Math.max(1, zt - zb);
      const sh = 0.55 + 0.45 * Math.min(1, t * 0.8 + (v % 6 >= 3 ? 0 : 0.25)) * (0.75 + 0.25 * (i / nT));
      col[v * 3] = sh * 0.95; col[v * 3 + 1] = sh; col[v * 3 + 2] = sh * 0.92;
      sw[v] = swayOf(H) * Math.max(0, (p.getZ(v) - z0) / H);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('sway', new THREE.BufferAttribute(sw, 1));
    parts.push(g);
  }
  return mergeGeometries(parts, false);
}

/** A trunk that narrows towards the top, with a few limbs rising into the crown (targets in world mm). */
export function trunkGeometry(cx: number, cy: number, z0: number, z1: number, r: number, limbs: THREE.Vector3[]): THREE.BufferGeometry | null {
  const h = z1 - z0;
  if (h <= 0 || r <= 0) return null;
  const g = new THREE.CylinderGeometry(r * 0.72, r, h, 14, 3);
  g.rotateX(Math.PI / 2);
  g.translate(cx, cy, z0 + h / 2);
  const parts: THREE.BufferGeometry[] = [g.toNonIndexed()];
  for (const t of limbs) {
    const a = new THREE.Vector3(cx, cy, z1 - h * 0.12);
    const m = a.clone().lerp(t, 0.5); m.z += (t.z - a.z) * 0.15;
    const tb = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([a, m, t]), 8, r * 0.32, 7, false);
    parts.push(tb.toNonIndexed());
  }
  for (const p of parts) { p.deleteAttribute('uv'); }
  return mergeGeometries(parts, false);
}

// ------------------------------------------------------------------ materials

const folCache = new Map<string, THREE.MeshStandardMaterial>();
const barkCache = new Map<string, THREE.MeshStandardMaterial>();

/**
 * Foliage: the plant's colour, shaded per vertex, with a leafy break-up of light and colour that fades out with
 * distance (no shimmer), and a gentle sway in the wind (when the quality has wind).
 */
export function foliageMaterial(color: string, wind: boolean): THREE.MeshStandardMaterial {
  const key = `${color}|${wind ? 1 : 0}`;
  let m = folCache.get(key);
  if (m) return m;
  m = new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0, vertexColors: true });
  m.userData.foliage = true;
  m.userData.wind = wind;
  m.customProgramCacheKey = () => (wind ? 'foliage6-w' : 'foliage6') + roomKey();
  m.onBeforeCompile = (sh) => {
    withLight(sh);
    sh.uniforms.uWindT = WIND_TIME;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float sway;\nuniform float uWindT;\nvarying vec3 vFolW;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${wind ? `{
          vec4 w0 = modelMatrix * vec4(position, 1.0);
          float ph = dot(w0.xy, vec2(0.00031, 0.00047));
          transformed.x += sway * (0.7 * sin(uWindT * 1.3 + ph) + 0.3 * sin(uWindT * 2.9 + ph * 2.3));
          transformed.y += sway * 0.5 * sin(uWindT * 1.1 + ph * 1.7);
        }` : ''}
        vFolW = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vFolW;
        float folH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float folN(vec3 x) {
          vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(folH(i), folH(i + vec3(1, 0, 0)), f.x), mix(folH(i + vec3(0, 1, 0)), folH(i + vec3(1, 1, 0)), f.x), f.y),
                     mix(mix(folH(i + vec3(0, 0, 1)), folH(i + vec3(1, 0, 1)), f.x), mix(folH(i + vec3(0, 1, 1)), folH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 folP = vFolW / 150.0;
        float folFade = clamp(1.4 - length(fwidth(folP)) * 1.6, 0.0, 1.0);
        float folV = folN(folP) * 0.6 + folN(folP * 2.7 + 5.0) * 0.4;
        float folBig = folN(vFolW / 900.0);
        diffuseColor.rgb *= mix(0.86 + 0.28 * folBig, 0.66 + 0.62 * folV, folFade);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(normal + folFade * 0.6 * (vec3(folN(folP + 3.1), folN(folP + 7.7), folN(folP + 11.3)) - 0.5));`);
  };
  folCache.set(key, m);
  return m;
}

/** Bark: smooth shading (the 5.0 trunk is flat-shaded), rough and matte. */
export function barkMaterial(color: string): THREE.MeshStandardMaterial {
  let m = barkCache.get(color);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0 }); barkCache.set(color, m); }
  return m;
}
