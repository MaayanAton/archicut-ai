// 6.1: fewer things for the graphics card to be told. A furnished house is more than a thousand small meshes; drawn one
// by one, most of a frame is spent on telling the card about them. Here the meshes of all elements that share a material
// are joined into one. The elements' own meshes stay in place, unseen, for picking, selecting and measuring.
//
// An edit costs little: what changed is blanked out in the joined mesh and drawn by itself at once, and a moment after
// the last edit only the joined meshes of the materials it touched are made again, one at a time.

import * as THREE from 'three';

interface Place { batch: Batch; /** Its part of the joined index. */ from: number; count: number }
interface Batch { key: string; mesh: THREE.Mesh; first: THREE.Mesh | null; sources: Set<THREE.Mesh>; index: Uint32Array }

/** Joined meshes smaller than this are not worth making. */
const FEWEST = 2;

/** Can this mesh be joined with others of its material? See-through ones are sorted one by one; moving ones move. */
export function joins(m: THREE.Mesh): boolean {
  const mat = m.material as THREE.Material;
  if (!m.isMesh || Array.isArray(m.material) || (m as unknown as { isInstancedMesh?: boolean }).isInstancedMesh || (m as unknown as { isSkinnedMesh?: boolean }).isSkinnedMesh) return false;
  // Curtains sway in their own frame, so their place must stay outside the geometry. Lawns are looked for by their marks.
  if (mat.transparent || (mat as THREE.MeshPhysicalMaterial).transmission > 0 || mat.userData.cloth || mat.userData.moving || m.userData.alone || m.userData.lawn) return false;
  const g = m.geometry;
  return !!g.getAttribute('position') && !!g.getAttribute('normal') && !Object.keys(g.morphAttributes).length;
}

const names = (g: THREE.BufferGeometry) => Object.keys(g.attributes).sort();
const keys = new WeakMap<THREE.Mesh, string>();
/** Meshes with the same key can be one mesh ('' = this one stays by itself). The elements' meshes never change after they were made. */
function keyOf(m: THREE.Mesh): string {
  let k = keys.get(m);
  if (k === undefined) { k = joins(m) ? `${(m.material as THREE.Material).uuid}|${kindOf(m)}` : ''; keys.set(m, k); }
  return k;
}

/** Materials with holes (leaves) bring their own way of writing depth. */
export const depthOf = new WeakMap<THREE.Material, THREE.Material>();
/** Materials that only write depth, one per side: see `first`. Slightly further away, so the real surface always passes. */
const depthOnly = new Map<THREE.Side, THREE.Material>();
const depthMat = (side: THREE.Side) => { let m = depthOnly.get(side); if (!m) { m = new THREE.MeshBasicMaterial({ colorWrite: false, side, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }); depthOnly.set(side, m); } return m; };

export class Batcher {
  /** The joined meshes; the view adds this group to its scene. */
  readonly group = new THREE.Group();
  /** The same meshes as plain depth, drawn before everything else: only what is really seen is then coloured. */
  readonly first = new THREE.Group();
  private content: THREE.Object3D;
  private batches = new Map<string, Batch>();
  private places = new Map<THREE.Mesh, Place>();
  /** Materials whose joined mesh no longer matches the elements. */
  private stale = new Set<string>();
  /** Everything joinable now, by key. */
  private wanted = new Map<string, THREE.Mesh[]>();
  /** Elements that are not shown for a while, with their part of the joined meshes. */
  private lent = new Map<THREE.Object3D, { mesh: THREE.Mesh; place: Place | undefined; part: Uint32Array | null }[]>();

  /** content: a group of elements (their meshes may lie deeper). */
  constructor(content: THREE.Object3D) {
    this.content = content;
    this.group.userData.batch = true;
    this.first.visible = false;
    this.group.matrixAutoUpdate = this.first.matrixAutoUpdate = false;
  }

  /** The elements changed: hides what is gone, shows what is new, and notes what must be joined again. */
  sync() {
    this.content.updateMatrixWorld();
    const wanted = new Map<string, THREE.Mesh[]>(), here = new Set<THREE.Mesh>();
    for (const g of this.lent.keys()) if (g.parent !== this.content) this.lent.delete(g);
    this.content.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const k = keyOf(m);
      if (!k) return;
      here.add(m);
      const list = wanted.get(k);
      if (list) list.push(m); else wanted.set(k, [m]);
    });
    this.wanted = wanted;
    for (const [m, p] of this.places) if (!here.has(m)) { this.blank(p); p.batch.sources.delete(m); this.places.delete(m); m.visible = true; this.stale.add(p.batch.key); }
    for (const m of here) m.visible = !this.places.has(m);
    for (const [k, list] of wanted) if (list.length >= FEWEST && list.some((m) => !this.places.has(m))) this.stale.add(k);
    for (const k of this.batches.keys()) if (!wanted.has(k)) this.stale.add(k);
    this.fold();
  }

  /** Elements with nothing left to draw by themselves are skipped as a whole. */
  private fold() {
    for (const g of this.content.children) {
      if (this.lent.has(g)) { g.visible = false; continue; }
      if ((g as THREE.Mesh).isMesh) continue;
      let any = false;
      g.traverse((o) => { if (o !== g && o.visible && !(o as THREE.Group).isGroup) any = true; });
      g.visible = any || !g.children.length;
    }
  }

  /**
   * Takes an element out of the picture for a while (a door that is drawn while it opens) without making anything anew.
   * It is still there for the pointer.
   */
  lend(g: THREE.Object3D) {
    if (this.lent.has(g)) return;
    const l: { mesh: THREE.Mesh; place: Place | undefined; part: Uint32Array | null }[] = [];
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) l.push({ mesh: o as THREE.Mesh, place: undefined, part: null }); });
    this.lent.set(g, l);
    this.hide(l);
    g.visible = false;
  }
  private hide(l: { mesh: THREE.Mesh; place: Place | undefined; part: Uint32Array | null }[], of?: Batch) {
    for (const e of l) {
      const p = this.places.get(e.mesh);
      if (!p || (of && p.batch !== of)) continue;
      e.place = p; e.part = p.batch.index.slice(p.from, p.from + p.count);
      this.blank(p);
    }
  }

  /** Shows it again. */
  back(g: THREE.Object3D) {
    const l = this.lent.get(g);
    if (!l) return;
    this.lent.delete(g);
    g.visible = true;
    for (const { mesh, place: p, part } of l) {
      if (!p || !part || this.places.get(mesh) !== p) continue;
      p.batch.index.set(part, p.from);
      const ix = p.batch.mesh.geometry.index!;
      ix.addUpdateRange(p.from, p.count);
      ix.needsUpdate = true;
    }
  }

  /** True while there is something to join. */
  get pending() { return this.stale.size > 0; }

  /** Joins stale materials for about `ms` milliseconds (at least one). Returns true when all is done. */
  work(ms: number): boolean {
    const t0 = performance.now();
    for (const k of this.stale) {
      this.stale.delete(k);
      this.join(k);
      if (performance.now() - t0 > ms) break;
    }
    this.fold();
    return !this.stale.size;
  }

  private blank(p: Place) {
    p.batch.index.fill(0, p.from, p.from + p.count);
    const ix = p.batch.mesh.geometry.index!;
    ix.addUpdateRange(p.from, p.count);
    ix.needsUpdate = true;
  }

  private drop(b: Batch) {
    this.group.remove(b.mesh);
    if (b.first) this.first.remove(b.first);
    b.mesh.geometry.dispose();
    this.batches.delete(b.key);
    for (const m of b.sources) { this.places.delete(m); m.visible = true; }
  }

  private join(key: string) {
    const old = this.batches.get(key), list = this.wanted.get(key) ?? [];
    if (old) this.drop(old);
    if (list.length < FEWEST) return;
    const mat = list[0].material as THREE.Material, { g, index, from } = joined(list);
    const batch: Batch = { key, mesh: null as unknown as THREE.Mesh, first: null, sources: new Set(list), index };
    list.forEach((m, n) => {
      this.places.set(m, { batch, from: from[n], count: from[n + 1] - from[n] });
      m.visible = false;
      // The card no longer needs the element's own copy (it is sent again if the element is drawn by itself).
      m.geometry.dispose();
    });
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = list[0].castShadow; mesh.receiveShadow = list[0].receiveShadow; mesh.renderOrder = list[0].renderOrder;
    mesh.matrixAutoUpdate = false;
    batch.mesh = mesh;
    // Pictures with holes, swaying plants and surfaces that lie on others are not drawn ahead.
    const own = depthOf.get(mat);
    if (own || (!mat.alphaTest && !(mat as THREE.MeshStandardMaterial).alphaMap && !mat.userData.wind && !mat.polygonOffset && mat.depthWrite)) {
      const f = (batch.first = new THREE.Mesh(g, own ?? depthMat(mat.side)));
      f.renderOrder = -1000;
      f.matrixAutoUpdate = false;
      this.first.add(f);
    }
    this.batches.set(key, batch);
    this.group.add(mesh);
    for (const l of this.lent.values()) this.hide(l, batch);
  }

  /** Shows the elements' own meshes again and forgets the joined ones. */
  clear() {
    for (const b of [...this.batches.values()]) this.drop(b);
    this.stale.clear(); this.wanted.clear(); this.places.clear();
    this.fold();
  }

  /** Numbers for tests and for the performance report: joined meshes, elements' meshes inside them. */
  get stats() { return { joined: this.batches.size, inside: this.places.size, stale: this.stale.size }; }
}

/** What meshes must have in common to be one (their material aside): shadows, order, and the numbers of their corners. */
export const kindOf = (m: THREE.Mesh) => `${m.castShadow ? 1 : 0}${m.receiveShadow ? 1 : 0}|${m.renderOrder}|${names(m.geometry).map((n) => `${n}${m.geometry.getAttribute(n).itemSize}`).join(',')}`;

/**
 * One geometry, in the coordinates of the world, of meshes that have the same numbers at their corners. from: where each
 * of them begins in the index (and last, its end). What the graphics card has got is not kept a second time, except the index.
 */
export function joined(list: THREE.Mesh[]): { g: THREE.BufferGeometry; index: Uint32Array; from: number[] } {
  const first = list[0].geometry, attrs = names(first), from: number[] = [];
  let nv = 0, ni = 0;
  for (const m of list) { const n = m.geometry.getAttribute('position').count; nv += n; ni += m.geometry.index ? m.geometry.index.count : n; }
  const out = attrs.map((a) => { const s = first.getAttribute(a) as THREE.BufferAttribute; return { a, size: s.itemSize, norm: s.normalized, data: new (s.array.constructor as Float32ArrayConstructor)(nv * s.itemSize) }; });
  const index = new Uint32Array(ni);
  let v = 0, i = 0;
  for (const m of list) {
    const g = m.geometry, n = g.getAttribute('position').count, e = m.matrixWorld.elements;
    const flat = e[0] === 1 && e[5] === 1 && e[10] === 1 && !e[1] && !e[2] && !e[4] && !e[6] && !e[8] && !e[9] && !e[12] && !e[13] && !e[14];
    for (const o of out) {
      const src = g.getAttribute(o.a) as THREE.BufferAttribute, arr = src.array as Float32Array, at = v * o.size;
      if (flat || (o.a !== 'position' && o.a !== 'normal' && o.a !== 'tangent')) { o.data.set((src as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute ? plain(src) : arr.length === n * o.size ? arr : arr.subarray(0, n * o.size), at); continue; }
      if (o.a === 'position') for (let k = 0, q = at; k < n; k++, q += 3) { const x = arr[k * 3], y = arr[k * 3 + 1], z = arr[k * 3 + 2]; o.data[q] = e[0] * x + e[4] * y + e[8] * z + e[12]; o.data[q + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; o.data[q + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; }
      else {
        const N = new THREE.Matrix3().getNormalMatrix(m.matrixWorld).elements, s = o.size;
        for (let k = 0, q = at; k < n; k++, q += s) {
          const x = arr[k * s], y = arr[k * s + 1], z = arr[k * s + 2], a = N[0] * x + N[3] * y + N[6] * z, b = N[1] * x + N[4] * y + N[7] * z, c = N[2] * x + N[5] * y + N[8] * z, l = 1 / (Math.hypot(a, b, c) || 1);
          o.data[q] = a * l; o.data[q + 1] = b * l; o.data[q + 2] = c * l;
          if (s === 4) o.data[q + 3] = arr[k * 4 + 3];
        }
      }
    }
    const src = g.index?.array, cnt = src ? g.index!.count : n, turned = m.matrixWorld.determinant() < 0;
    if (src) for (let k = 0; k < cnt; k++) index[i + k] = src[k] + v; else for (let k = 0; k < cnt; k++) index[i + k] = k + v;
    if (turned) for (let k = 0; k + 2 < cnt; k += 3) { const t = index[i + k]; index[i + k] = index[i + k + 1]; index[i + k + 1] = t; }
    from.push(i);
    v += n; i += cnt;
  }
  from.push(i);
  const g = new THREE.BufferGeometry();
  for (const o of out) {
    const a = new THREE.BufferAttribute(o.data, o.size, o.norm);
    // Once the card has them, the numbers are not kept here a second time.
    a.onUpload(freed);
    g.setAttribute(o.a, a);
  }
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.boundingSphere = around(out[attrs.indexOf('position')].data);
  return { g, index, from };
}

function freed(this: THREE.BufferAttribute) { (this as unknown as { array: unknown }).array = new (this.array.constructor as Float32ArrayConstructor)(0); }

/** A sphere around the points (the middle of their box). */
function around(p: Float32Array): THREE.Sphere {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < p.length; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
  let r = 0;
  for (let i = 0; i < p.length; i += 3) r = Math.max(r, (p[i] - cx) ** 2 + (p[i + 1] - cy) ** 2 + (p[i + 2] - cz) ** 2);
  return new THREE.Sphere(new THREE.Vector3(cx, cy, cz), Math.sqrt(r));
}

function plain(a: THREE.BufferAttribute): Float32Array {
  const out = new Float32Array(a.count * a.itemSize);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
  return out;
}
