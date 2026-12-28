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

/** 6.1: a plain box (parts that are hardly seen). */
export function block(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(Math.max(0.2, x1 - x0), Math.max(0.2, y1 - y0), Math.max(0.2, z1 - z0));
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}

/** 6.1: a flat board of any outline, with holes, its edges slightly broken (worktops, decks, shelves). */
export function slab(pts: [number, number][], z0: number, z1: number, holes: [number, number][][] = [], bevel = 2): THREE.BufferGeometry {
  const v = (q: [number, number][]) => q.map(([x, y]) => new THREE.Vector2(x, y)), s = new THREE.Shape(v(pts)), b = Math.min(bevel, (z1 - z0) / 2 - 0.1);
  for (const h of holes) s.holes.push(new THREE.Path(v(h)));
  const g = new THREE.ExtrudeGeometry(s, { depth: z1 - z0 - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2, steps: 1, curveSegments: 4 });
  g.translate(0, 0, z0 + b);
  return g;
}

/** 6.1: a path of straight pieces with round bends (radius per inner corner). */
export function bendPath(c: THREE.Vector3[], radii: number | number[], n = 8): THREE.Vector3[] {
  const out = [c[0].clone()];
  for (let i = 1; i + 1 < c.length; i++) {
    const p = c[i], a = c[i - 1].clone().sub(p), b = c[i + 1].clone().sub(p), la = a.length(), lb = b.length();
    a.normalize(); b.normalize();
    const half = a.angleTo(b) / 2, R0 = typeof radii === 'number' ? radii : radii[i - 1], cut = Math.min(R0 / Math.tan(half), la * 0.5, lb * 0.5), R = cut * Math.tan(half);
    if (half > 1.55 || R < 0.5) { out.push(p.clone()); continue; }
    const o = a.clone().add(b).normalize().multiplyScalar(R / Math.sin(half)).add(p), s = p.clone().addScaledVector(a, cut).sub(o), e = p.clone().addScaledVector(b, cut).sub(o), w = s.angleTo(e);
    for (let k = 0; k <= n; k++) { const t = k / n; out.push(s.clone().multiplyScalar(Math.sin((1 - t) * w) / Math.sin(w)).addScaledVector(e, Math.sin(t * w) / Math.sin(w)).add(o)); }
  }
  out.push(c[c.length - 1].clone());
  return out;
}

/** 6.1: a round tube along a path of points (one radius, or one per point), with closed ends. */
export function sweep(path: THREE.Vector3[], r: number | number[], radial = 12): THREE.BufferGeometry {
  const N = path.length, pos: number[] = [], nor: number[] = [], idx: number[] = [], rad = (i: number) => (typeof r === 'number' ? r : r[i]);
  const T = path.map((_, i) => path[Math.min(N - 1, i + 1)].clone().sub(path[Math.max(0, i - 1)]).normalize());
  const u = new THREE.Vector3(Math.abs(T[0].x) < 0.9 ? 1 : 0, Math.abs(T[0].x) < 0.9 ? 0 : 1, 0).cross(T[0]).normalize(), w = new THREE.Vector3(), q = new THREE.Quaternion(), d = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    if (i) { q.setFromUnitVectors(T[i - 1], T[i]); u.applyQuaternion(q); }
    w.crossVectors(T[i], u).normalize();
    for (let k = 0; k < radial; k++) {
      const a = (k / radial) * Math.PI * 2;
      d.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(w, Math.sin(a));
      nor.push(d.x, d.y, d.z); d.multiplyScalar(rad(i)).add(path[i]); pos.push(d.x, d.y, d.z);
      if (i) { const p0 = (i - 1) * radial + k, p1 = (i - 1) * radial + ((k + 1) % radial), q0 = p0 + radial, q1 = p1 + radial; idx.push(p0, p1, q1, p0, q1, q0); }
    }
  }
  for (const [e, s] of [[0, -1], [N - 1, 1]] as const) {
    const o = pos.length / 3;
    for (let k = 0; k < radial; k++) { const j = (e * radial + k) * 3; pos.push(pos[j], pos[j + 1], pos[j + 2]); nor.push(T[e].x * s, T[e].y * s, T[e].z * s); }
    for (let k = 1; k + 1 < radial; k++) if (s > 0) idx.push(o, o + k, o + k + 1); else idx.push(o, o + k + 1, o + k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}

/** 6.1: a turned shape whose axis points to -y, standing on the plane y (knobs, dials); profile = [radius, how far out]. */
export function knob(cx: number, y: number, cz: number, profile: [number, number][], seg = 20): THREE.BufferGeometry {
  const g = lathe(0, 0, profile, seg);
  g.rotateX(Math.PI / 2);
  g.translate(cx, y, cz);
  return g;
}

/** 6.1: adds geometries described in a frame of their own (a kitchen run on a side wall) to a builder. */
export class Placed {
  readonly b: Builder;
  readonly at: THREE.Matrix4;
  constructor(b: Builder, at: THREE.Matrix4) { this.b = b; this.at = at; }
  add(m: Mat, ...gs: THREE.BufferGeometry[]) { for (const g of gs) g.applyMatrix4(this.at); this.b.add(m, ...gs); return this; }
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
      // 6.1: see-through things too: a sheer curtain behind a wall is not lit by the sun.
      mesh.receiveShadow = true;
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
