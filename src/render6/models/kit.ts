// 6.0: a small kit for detailed furniture models: rounded boxes, soft cushions, turned (lathe) shapes, tubes, and
// texture coordinates projected from the item's own frame (so textures keep their real size in mm). All shapes are in
// the item's local frame: x across the width (centre 0), y across the depth (front at -d/2), z up from the bottom.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export type Mat = THREE.Material;

/** Box-projected texture coordinates in mm / size (each face takes the two axes it is most parallel to). */
export function boxUV(g: THREE.BufferGeometry, rw = 1000, rh = 1000): THREE.BufferGeometry {
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  let n = g.getAttribute('normal') as THREE.BufferAttribute | undefined;
  if (!n) { g.computeVertexNormals(); n = g.getAttribute('normal') as THREE.BufferAttribute; }
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let u: number, v: number;
    if (az >= ax && az >= ay) { u = x; v = y; }
    else if (ax >= ay) { u = y; v = z; }
    else { u = x; v = z; }
    uv[i * 2] = u / rw; uv[i * 2 + 1] = v / rh;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Rounded box from its min / max corners (radius clamped to fit). */
export function rbox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r = 8, seg = 3): THREE.BufferGeometry {
  const w = Math.abs(x1 - x0), d = Math.abs(y1 - y0), h = Math.abs(z1 - z0);
  const rr = Math.max(0.1, Math.min(r, w / 2 - 0.05, d / 2 - 0.05, h / 2 - 0.05));
  const g = new RoundedBoxGeometry(Math.max(w, 0.2), Math.max(d, 0.2), Math.max(h, 0.2), seg, rr);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}

/** A soft cushion: a rounded block whose top and front bulge a little, like a filled seat or back cushion. */
export function cushion(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, puff = 0.18, r?: number): THREE.BufferGeometry {
  const w = x1 - x0, d = y1 - y0, h = z1 - z0;
  const rad = r ?? Math.min(w, d, h) * 0.32;
  const g = new RoundedBoxGeometry(w, d, h, 5, Math.max(1, Math.min(rad, w / 2 - 1, d / 2 - 1, h / 2 - 1)));
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const bulge = Math.min(w, d, h) * puff;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / (w / 2), y = p.getY(i) / (d / 2), z = p.getZ(i) / (h / 2);
    const fx = 1 - x * x, fy = 1 - y * y, fz = 1 - z * z;
    // Faces push out in their own direction, most in their middle (a filled, slightly rounded shape).
    p.setXYZ(i, p.getX(i) + Math.sign(x) * bulge * 0.35 * fy * fz * Math.abs(x) ** 6,
      p.getY(i) + Math.sign(y) * bulge * 0.6 * fx * fz * Math.abs(y) ** 6,
      p.getZ(i) + Math.sign(z) * bulge * fx * fy * Math.abs(z) ** 6);
  }
  g.computeVertexNormals();
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}

/** A turned shape around a vertical axis through (cx, cy), from a profile of [radius, z] points (bottom to top). */
export function lathe(cx: number, cy: number, profile: [number, number][], seg = 32): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(Math.max(0.01, r), z)), seg);
  g.rotateX(Math.PI / 2);
  g.translate(cx, cy, 0);
  return g;
}

/** A cylinder between two heights (vertical). */
export function cyl(cx: number, cy: number, r: number, z0: number, z1: number, seg = 24, r1?: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r1 ?? r, r, Math.max(0.1, z1 - z0), seg);
  g.rotateX(Math.PI / 2);
  g.translate(cx, cy, (z0 + z1) / 2);
  return g;
}

/** A rod between two points. */
export function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 10): THREE.BufferGeometry {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r, r, Math.max(0.1, len), seg);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  g.applyQuaternion(q);
  g.translate(a.x, a.y, a.z);
  return g;
}

/** A tube along a smooth path. */
export function tube(points: THREE.Vector3[], r: number, seg = 48, radial = 10): THREE.BufferGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), seg, r, radial, false);
}

/** A sphere (or an ellipsoid). */
export function ball(cx: number, cy: number, cz: number, rx: number, ry = rx, rz = rx, seg = 24): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, seg, Math.max(8, Math.round(seg * 0.6)));
  g.scale(rx, ry, rz);
  g.translate(cx, cy, cz);
  return g;
}

/** Leaf: a slightly curved, pointed blade (both sides), length along +z before placing. */
export function leafGeom(len: number, wid: number, curl = 0.25): THREE.BufferGeometry {
  const n = 6;
  const pos: number[] = [];
  const pt = (t: number, s: number): [number, number, number] => {
    const half = wid * Math.sin(Math.PI * Math.min(1, t * 1.05)) * 0.5;
    return [s * half, curl * len * t * t + Math.abs(s) * half * 0.3, len * t];
  };
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    const a = pt(t0, -1), b = pt(t0, 1), c = pt(t1, 1), d = pt(t1, -1), m0 = pt(t0, 0), m1 = pt(t1, 0);
    pos.push(...a, ...m0, ...m1, ...a, ...m1, ...d, ...m0, ...b, ...c, ...m0, ...c, ...m1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * 6.1: a smooth surface through closed rings of points (every ring has the same number of points, counterclockwise). Going
 * up on the outside, inwards over a top and down on the inside, the surface faces the viewer. mapped = texture
 * coordinates in mm: around the ring and along the profile.
 */
export function loft(rings: [number, number, number][][], mapped = false): THREE.BufferGeometry {
  const n = rings[0].length, m = n + 1, pos = new Float32Array(rings.length * m * 3), uv = new Float32Array(rings.length * m * 2), idx: number[] = [];
  const len = (a: [number, number, number], b: [number, number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  let v = 0;
  rings.forEach((r, k) => {
    if (k) { let s = 0; for (let i = 0; i < n; i++) s += len(r[i], rings[k - 1][i]); v += s / n; }
    let u = 0;
    for (let i = 0; i < m; i++) {
      const p = r[i % n];
      if (i) u += len(rings[0][i % n], rings[0][i - 1]);
      pos.set(p, (k * m + i) * 3);
      uv.set([u, v], (k * m + i) * 2);
      if (k && i < n) { const a = (k - 1) * m + i, c = k * m + i + 1; idx.push(a, a + 1, c, a, c, c - 1); }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // The first and the last point of a ring are the same place: one normal, no seam.
  const N = g.getAttribute('normal') as THREE.BufferAttribute;
  for (let k = 0; k < rings.length; k++) {
    const a = k * m, b = a + n, q = new THREE.Vector3(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize();
    N.setXYZ(a, q.x, q.y, q.z); N.setXYZ(b, q.x, q.y, q.z);
  }
  if (mapped) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Collects geometries by material and builds one mesh per material. */
export class Builder {
  private by = new Map<Mat, THREE.BufferGeometry[]>();
  private own: { m: Mat; g: THREE.BufferGeometry }[] = [];
  private extra: THREE.Object3D[] = [];
  private rep: (m: Mat) => { w: number; h: number };
  constructor(rep: (m: Mat) => { w: number; h: number } = () => ({ w: 1000, h: 1000 })) { this.rep = rep; }
  add(m: Mat, ...gs: THREE.BufferGeometry[]) {
    let l = this.by.get(m);
    if (!l) { l = []; this.by.set(m, l); }
    for (const g of gs) l.push(g.index ? g.toNonIndexed() : g);
    return this;
  }
  /** 6.1: a surface with its own texture coordinates (mm), such as cladding that goes around a tub. */
  addMapped(m: Mat, g: THREE.BufferGeometry) { this.own.push({ m, g }); return this; }
  /** 6.1: a ready mesh (water, bubbles). */
  addMesh(o: THREE.Object3D | null) { if (o) this.extra.push(o); return this; }
  build(id: string): THREE.Group {
    const group = new THREE.Group();
    for (const { m, g } of this.own) {
      const r = this.rep(m), uv = g.getAttribute('uv') as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / r.w, uv.getY(i) / r.h);
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.id = id;
      group.add(mesh);
    }
    for (const o of this.extra) { o.traverse((x) => { x.userData.id = id; }); group.add(o); }
    for (const [m, list] of this.by) {
      const merged = mergeList(list);
      if (!merged) continue;
      const r = this.rep(m);
      boxUV(merged, r.w, r.h);
      const mesh = new THREE.Mesh(merged, m);
      const clear = (m as THREE.MeshStandardMaterial).transparent;
      mesh.castShadow = !clear || !!m.userData.castShadow;
      mesh.receiveShadow = !clear;
      if (clear) mesh.renderOrder = 2;
      mesh.userData.id = id;
      group.add(mesh);
    }
    group.userData.id = id;
    return group;
  }
}

function mergeList(list: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (!list.length) return null;
  let total = 0;
  for (const g of list) total += g.getAttribute('position').count;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3);
  let o = 0;
  for (const g of list) {
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const p = g.getAttribute('position') as THREE.BufferAttribute, n = g.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { pos[(o + i) * 3] = p.getX(i); pos[(o + i) * 3 + 1] = p.getY(i); pos[(o + i) * 3 + 2] = p.getZ(i); nor[(o + i) * 3] = n.getX(i); nor[(o + i) * 3 + 1] = n.getY(i); nor[(o + i) * 3 + 2] = n.getZ(i); }
    o += p.count;
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
}
