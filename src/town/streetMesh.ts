// 6.1: the kerb stones, the ramps and the painted lines of the streets, laid on the drawn ground of a plan.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Vec2 } from '../geometry/vec';
import { finishRepeat } from '../materials/three';
import type { GroundGrid } from '../site/drape';
import { offsetPath } from '../site/poly';
import type { StreetSolid } from '../site/prims';
import { KERB } from '../site/streets';

/** The picture of the kerb: eight stones of a metre, from the foot of their front to the back of their top. */
const STONES = 8, W = 1024, H = 64;
let picture: THREE.DataTexture | null = null;
function stonePicture(): THREE.DataTexture {
  if (picture) return picture;
  const px = new Uint8Array(W * H * 4), each = W / STONES;
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const tone = Array.from({ length: STONES }, () => 214 + (rnd() - 0.5) * 24);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = Math.floor(x / each), e = Math.min(x - k * each, (k + 1) * each - 1 - x), v = y / (H - 1);
    // A dark joint, worn edges beside it, and dirt that gathers at the foot of the stone.
    let g = tone[k] + (rnd() - 0.5) * 22 + (e < 1 ? -105 : e < 3 ? -16 : 0) - 46 * Math.max(0, 1 - v / 0.28) ** 1.5;
    if (Math.abs(v - 0.46) < 0.05) g += 9;
    g = Math.max(30, Math.min(255, g));
    px.set([g, g * 0.988, g * 0.955, 255], (y * W + x) * 4);
  }
  picture = new THREE.DataTexture(px, W, H, THREE.RGBAFormat);
  picture.colorSpace = THREE.SRGBColorSpace;
  picture.wrapS = THREE.RepeatWrapping;
  picture.magFilter = THREE.LinearFilter; picture.minFilter = THREE.LinearMipmapLinearFilter;
  picture.generateMipmaps = true; picture.anisotropy = 4; picture.needsUpdate = true;
  return picture;
}

let stoneMat: THREE.Material | null = null, paintMat: THREE.Material | null = null;
const kerbMaterial = () => (stoneMat ??= new THREE.MeshStandardMaterial({ map: stonePicture(), vertexColors: true, roughness: 0.88 }));
/** White paint on the ground, drawn a few steps of depth in front of what is under it (see ON_GROUND in site/three.ts). */
export const roadPaint = () => (paintMat ??= new THREE.MeshStandardMaterial({ color: '#e6e5df', roughness: 0.62, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -12 }));

const rgb = (hex: string) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const STONE = rgb('#d6d2c7'), WHITE = rgb('#f3f1ea'), RED = rgb('#c22d22'), BLUE = rgb('#2a62b4');

function kerbGeometry(s: StreetSolid, grid: GroundGrid, lift: number): THREE.BufferGeometry | null {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  for (const k of s.kerbs) {
    // More points where the ground bends, and at every joint when the stones are painted.
    const pts: Vec2[] = [], top: number[] = [], along: number[] = [];
    let run = 0;
    for (let i = 0; i + 1 < k.pts.length; i++) {
      const a = k.pts[i], b = k.pts[i + 1], L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L < 0.5) continue;
      const ts = grid.breaks(a, b).map((p) => Math.hypot(p.x - a.x, p.y - a.y) / L);
      if (s.paint) for (let m = Math.ceil((run + 1) / 1000) * 1000; m < run + L - 1; m += 1000) ts.push((m - run) / L);
      ts.sort((x, y) => x - y);
      for (const t of ts) {
        if (along.length && run + t * L - along[along.length - 1] < 0.5) continue;
        pts.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); top.push(k.top[i] + (k.top[i + 1] - k.top[i]) * t); along.push(run + t * L);
      }
      run += L;
    }
    if (pts.length < 2) continue;
    const bevel = offsetPath(pts, -20), back = offsetPath(pts, -KERB);
    for (let i = 0; i + 1 < pts.length; i++) {
      const mid = { x: (pts[i].x + pts[i + 1].x) / 2, y: (pts[i].y + pts[i + 1].y) / 2 };
      const shut = s.paint?.some((q) => Math.hypot(q.c.x - mid.x, q.c.y - mid.y) < q.r);
      const c = !s.paint ? STONE : Math.floor((along[i] + along[i + 1]) / 2000) % 2 ? WHITE : shut ? RED : BLUE;
      const v = (j: number, p: Vec2, z: number, n: [number, number, number], h: number) => { pos.push(p.x, p.y, z); nor.push(...n); uv.push(along[j] / (1000 * STONES), h); col.push(...c); };
      const quad = (f: (j: number) => void) => { const o = pos.length / 3; f(i); f(i + 1); idx.push(o, o + 1, o + 3, o, o + 3, o + 2); };
      const out = (j: number) => { const x = pts[j].x - bevel[j].x, y = pts[j].y - bevel[j].y, l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
      const z = [i, i + 1].map((j) => grid.z(pts[j]) + lift), zt = (j: number) => z[j - i] + top[j];
      quad((j) => { const n = out(j); v(j, pts[j], z[j - i] - s.drop - 50, [n[0], n[1], 0], 0); v(j, pts[j], zt(j) - 20, [n[0], n[1], 0], 0.42); });
      quad((j) => { const n = out(j), h = Math.SQRT1_2; v(j, pts[j], zt(j) - 20, [n[0] * h, n[1] * h, h], 0.42); v(j, bevel[j], zt(j), [n[0] * h, n[1] * h, h], 0.5); });
      quad((j) => { v(j, bevel[j], zt(j), [0, 0, 1], 0.5); v(j, back[j], zt(j), [0, 0, 1], 1); });
    }
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** The ramps, and the outer edges of the sidewalks down to the ground. */
function rampGeometry(s: StreetSolid, grid: GroundGrid, lift: number): THREE.BufferGeometry | null {
  const pos: number[] = [], uv: number[] = [], { w, h } = finishRepeat(s.paving);
  for (const o of s.outer) for (let i = 0; i + 1 < o.length; i++) {
    const b = grid.breaks(o[i], o[i + 1]);
    for (let k = 0; k + 1 < b.length; k++) {
      const p = b[k], q = b[k + 1], zp = grid.z(p) + lift, zq = grid.z(q) + lift, d = 110;
      pos.push(p.x, p.y, zp - d, q.x, q.y, zq - d, q.x, q.y, zq, p.x, p.y, zp - d, q.x, q.y, zq, p.x, p.y, zp);
      const L = Math.hypot(q.x - p.x, q.y - p.y) / Math.max(w, 1), H = d / Math.max(h, 1);
      uv.push(0, 0, L, 0, L, H, 0, 0, L, H, 0, H);
    }
  }
  for (const r of s.ramps) for (const f of r.faces) {
    const p = f.p.map((q, i) => new THREE.Vector3(q.x, q.y, grid.z(q) + lift + f.h[i]));
    for (let i = 1; i + 1 < p.length; i++) {
      const up = (p[i].x - p[0].x) * (p[i + 1].y - p[0].y) - (p[i].y - p[0].y) * (p[i + 1].x - p[0].x) > 0;
      for (const q of up ? [p[0], p[i], p[i + 1]] : [p[0], p[i + 1], p[i]]) { pos.push(q.x, q.y, q.z); uv.push(q.x / Math.max(w, 1), q.y / Math.max(h, 1)); }
    }
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** The kerbs and ramps of a street; lift = how far the sidewalks lie above the drawn ground. */
export function streetMeshes(s: StreetSolid, grid: GroundGrid, lift: number, paving: THREE.Material): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  const put = (g: THREE.BufferGeometry | null, m: THREE.Material) => { if (g) { const o = new THREE.Mesh(g, m); o.receiveShadow = true; out.push(o); } };
  put(kerbGeometry(s, grid, lift), kerbMaterial());
  put(rampGeometry(s, grid, lift), paving);
  return out;
}

/** Painted lines on the ground as one mesh. */
export function markMesh(marks: { poly: Vec2[]; drop: number }[], grid: GroundGrid, lift: number): THREE.Mesh | null {
  const list = marks.map((m) => grid.surface(m.poly, lift - m.drop)).filter((g): g is THREE.BufferGeometry => !!g);
  if (!list.length) return null;
  const m = new THREE.Mesh(list.length === 1 ? list[0] : mergeGeometries(list, false), roadPaint());
  m.receiveShadow = true;
  return m;
}
