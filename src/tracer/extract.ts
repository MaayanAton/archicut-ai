// 6.1: takes what the 3D view shows and writes it as plain arrays for the light simulation: triangles, materials,
// pictures, lamps, windows and the sky. Nothing is made up here: shapes, sizes, colours, the hour, the lamps and the
// landscape are exactly the ones on the screen.

import * as THREE from 'three';
import type { GroundHole } from '../render6/groundHoles';
import { MAT, octNormal, packInst, packLamps, packMats, packPortals, type TraceInst, type TraceLamp, type TraceMat, type TracePortal, type TraceScene } from './core';

export interface TraceInput {
  /** The objects to draw (the project and the ground around it). */
  roots: THREE.Object3D[];
  lamps: (Omit<TraceLamp, 'obj'> & { id?: string })[];
  portals: TracePortal[];
  holes: GroundHole[];
  inside: TraceScene['inside'];
  env: TraceScene['env'];
  sun: TraceScene['sun'];
  /** How strongly lamps glow now (0 = day, switched off). */
  lampK: number;
}

export interface ExtractOpts {
  /** Longest side of a picture, px, and the most memory all pictures may take, bytes. */
  texMax: number; texBudget: number;
}

interface Draw { g: THREE.BufferGeometry; m: THREE.Material; start: number; count: number; mw: THREE.Matrix4; obj: number; }

const triCount = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position')?.count ?? 0);

/** Small bubbles on the water of a spa tub: their positions live in the geometry's own instance attribute. */
function bubbleInstances(o: THREE.Mesh): THREE.Matrix4[] {
  const a = o.geometry.getAttribute('aB') as THREE.BufferAttribute | undefined;
  const out: THREE.Matrix4[] = [];
  if (a) for (let i = 0; i < a.count; i++) {
    // Each bubble is caught at another moment of its life.
    const life = (3.7 * (0.22 + 0.4 * ((a.getZ(i) * 7.13) % 1)) + a.getZ(i)) % 1, r = a.getW(i) * Math.min(1, life / 0.3) * (life > 0.94 ? (1 - life) / 0.06 : 1);
    if (r > 0.5) out.push(new THREE.Matrix4().makeScale(r, r, r).setPosition(a.getX(i), a.getY(i), r * 0.2).premultiply(o.matrixWorld));
  }
  return out;
}

class Textures {
  private at = new Map<string, number>();
  private list: { px: Uint8Array; w: number; h: number; kind: number }[] = [];
  private max: number;
  bytes = 0;
  constructor(max: number) { this.max = max; }

  /** kind 0 = colour, 1 = plain RGBA, 2 = relief, 3 = one channel (green). */
  add(t: THREE.Texture | null | undefined, kind: number): number {
    const img = t?.image as (HTMLCanvasElement & HTMLImageElement & ImageBitmap & { data?: Uint8Array | Uint8ClampedArray }) | undefined;
    if (!t || !img) return -1;
    if (kind === 0 && t.colorSpace !== THREE.SRGBColorSpace) kind = 1;
    const key = `${t.source.uuid}|${kind}|${t.flipY}`;
    const hit = this.at.get(key);
    if (hit !== undefined) return hit;
    const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
    if (!w0 || !h0) return -1;
    const lim = kind === 2 ? Math.min(this.max, 1024) : this.max, k = Math.min(1, lim / Math.max(w0, h0));
    let w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
    let src: Uint8Array | Uint8ClampedArray;
    if (img.data && k === 1) src = img.data;
    else {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.imageSmoothingQuality = 'high';
      try {
        if (img.data) { const d = new ImageData(new Uint8ClampedArray(img.data), w0, h0), c2 = document.createElement('canvas'); c2.width = w0; c2.height = h0; c2.getContext('2d')!.putImageData(d, 0, 0); g.drawImage(c2, 0, 0, w, h); }
        else g.drawImage(img, 0, 0, w, h);
        src = g.getImageData(0, 0, w, h).data;
      } catch { return -1; }
    }
    const n = kind === 2 ? 2 : kind === 3 ? 1 : 4, out = new Uint8Array(w * h * n);
    for (let y = 0; y < h; y++) {
      const from = (t.flipY ? h - 1 - y : y) * w * 4, to = y * w * n;
      if (n === 4) out.set(src.subarray(from, from + w * 4), to);
      else if (n === 2) for (let x = 0; x < w; x++) { out[to + x * 2] = src[from + x * 4]; out[to + x * 2 + 1] = src[from + x * 4 + 1]; }
      else for (let x = 0; x < w; x++) out[to + x] = src[from + x * 4 + 1];
    }
    if (w < 2) { w = 1; } if (h < 2) { h = 1; }
    this.list.push({ px: out, w, h, kind });
    this.bytes += out.length;
    this.at.set(key, this.list.length - 1);
    return this.list.length - 1;
  }

  /** Halves the largest pictures until all of them fit. */
  fit(budget: number) {
    while (this.bytes > budget) {
      let big = this.list[0];
      for (const t of this.list) if (t.px.length > big.px.length) big = t;
      if (!big || big.w * big.h < 4096) return;
      const n = big.px.length / (big.w * big.h), w = Math.max(1, big.w >> 1), h = Math.max(1, big.h >> 1), out = new Uint8Array(w * h * n);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < n; k++) {
        const a = (y * 2 * big.w + x * 2) * n + k;
        out[(y * w + x) * n + k] = (big.px[a] + big.px[a + n] + big.px[a + big.w * n] + big.px[a + big.w * n + n] + 2) >> 2;
      }
      this.bytes -= big.px.length - out.length;
      big.px = out; big.w = w; big.h = h;
    }
  }

  pack(): { info: Int32Array; px: Uint8Array } {
    const info = new Int32Array(this.list.length * 4), px = new Uint8Array(this.bytes + 16);
    let off = 0;
    this.list.forEach((t, i) => { info.set([off, t.w, t.h, t.kind], i * 4); px.set(t.px, off); off += t.px.length; });
    return { info, px };
  }
}

/** Colour let through by one pane surface, mirror reflection straight on and roughness, for each kind of glass. */
const GLASS: Record<string, { t: [number, number, number]; f0: number; rough: number; tint?: boolean }> = {
  clear: { t: [0.975, 0.985, 0.98], f0: 0.04, rough: 0 },
  frosted: { t: [0.93, 0.94, 0.94], f0: 0.04, rough: 0.62 },
  textured: { t: [0.95, 0.96, 0.96], f0: 0.045, rough: 0.34 },
  tinted: { t: [0.6, 0.64, 0.66], f0: 0.045, rough: 0 },
  colored: { t: [1, 1, 1], f0: 0.04, rough: 0, tint: true },
  reflective: { t: [0.62, 0.67, 0.71], f0: 0.3, rough: 0 },
};

function matOf(m0: THREE.Material, tex: Textures, lampObj: boolean, lampK: number): TraceMat | null {
  const m = m0 as THREE.MeshPhysicalMaterial & { isMeshBasicMaterial?: boolean };
  const u = m.userData as Record<string, unknown>;
  if (u.tint) return null;
  const col = m.color ?? new THREE.Color(1, 1, 1);
  const rgb = (c: THREE.Color, k = 1): [number, number, number] => [c.r * k, c.g * k, c.b * k];
  if (typeof u.glass === 'string') {
    const g = GLASS[u.glass] ?? GLASS.clear;
    // Coloured glass: each of the two faces of the pane takes half of the colour.
    const t: [number, number, number] = g.tint ? [Math.sqrt(0.15 + 0.85 * col.r), Math.sqrt(0.15 + 0.85 * col.g), Math.sqrt(0.15 + 0.85 * col.b)] : g.t;
    return { base: t, rough: g.rough, f0: g.f0, flags: MAT.GLASS | (g.rough > 0.1 ? MAT.FROST : 0) };
  }
  if (u.bubbles) return { base: [0.97, 0.98, 0.99], f0: 0.06, flags: MAT.GLASS };
  if (u.water) {
    const spa = u.spa as { bubbles: number; color: string; glow: string; power: number } | undefined;
    const c = spa ? new THREE.Color(spa.color) : col;
    // How much of each colour is lost per mm, so that two and a half metres of water show the chosen colour.
    const loss = (v: number) => -Math.log(Math.max(0.02, Math.min(0.995, v))) / 2600;
    const murk = spa ? 0.04 + 0.5 * spa.bubbles * spa.bubbles : Math.max(0, (m.opacity - 0.4) * 1.2);
    return { base: rgb(c), opacity: Math.min(0.9, murk), rough: 0.4, f0: 0.02, emis: [loss(c.r), loss(c.g), loss(c.b)], bump: spa ? 1 + 3 * spa.bubbles : 1, flags: MAT.WATER };
  }
  if (m.isMeshBasicMaterial) return { base: [0, 0, 0], spec: 0, emis: rgb(col, 0.6), tex: -1 };
  if (!m.isMeshStandardMaterial) return null;
  const out: TraceMat = { base: rgb(col), rough: m.roughness, metal: m.metalness };
  let flags = 0;
  if (m.isMeshPhysicalMaterial) {
    out.f0 = Math.min(1, ((m.ior - 1) / (m.ior + 1)) ** 2); out.spec = m.specularIntensity;
    out.cc = m.clearcoat; out.ccRough = m.clearcoatRoughness;
    if (m.sheen > 0) { out.sheen = m.sheen; out.sheenRough = m.sheenRoughness; out.sheenC = rgb(m.sheenColor); }
  }
  out.tex = tex.add(m.map, 0);
  out.ntex = tex.add(m.normalMap, 2);
  if (out.ntex >= 0) out.nscale = m.normalScale.x;
  out.rtex = tex.add(m.roughnessMap, 3);
  out.etex = tex.add(m.emissiveMap, 0);
  const src = m.map ?? m.normalMap ?? m.roughnessMap;
  if (src) { if (src.matrixAutoUpdate) src.updateMatrix(); const e = src.matrix.elements; out.uvm = [e[0], e[3], e[6], e[1], e[4], e[7]]; }
  const ei = m.emissiveIntensity * Math.max(m.emissive.r, m.emissive.g, m.emissive.b);
  if (ei > 0.001) { out.emis = rgb(m.emissive, m.emissiveIntensity); if (lampObj && lampK > 0) out.lamp = 1; flags |= MAT.GLOW; if (lampObj) flags |= MAT.NOSHADOW; }
  if (m.vertexColors) flags |= MAT.VCOL;
  if (u.foliage) { flags |= MAT.FOLIAGE; out.trans = 0.25; }
  if (u.leaf) out.trans = 0.35;
  if (u.holes) flags |= MAT.HOLES;
  if (u.shade) { out.trans = 0.5; }
  if (u.screen) { out.opacity = 0.34; flags |= MAT.ALPHA; }
  else if (m.alphaTest > 0 || u.cutout) { flags |= MAT.CUT; out.atex = tex.add(m.alphaMap, 1); }
  else if (m.transparent && (m.opacity < 0.995 || m.alphaMap)) { out.opacity = m.opacity; out.atex = tex.add(m.alphaMap, 1); flags |= MAT.ALPHA; if (u.cloth || u.sheer) out.trans = 0.45; }
  else if (u.cloth) out.trans = 0.3;
  if (m.flatShading) flags |= MAT.FLAT;
  out.flags = flags;
  return out;
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/** The scene as arrays. Runs in small steps so the page stays responsive. */
export async function extractScene(input: TraceInput, o: ExtractOpts): Promise<TraceScene> {
  const ids = new Map<string, number>();
  const objOf = (o3: THREE.Object3D): number => {
    for (let p: THREE.Object3D | null = o3; p; p = p.parent) { const id = p.userData.id as string | undefined; if (id) { let n = ids.get(id); if (n === undefined) { n = ids.size + 1; ids.set(id, n); } return n; } }
    return 0;
  };
  const lampIds = new Set(input.lamps.map((l) => l.id).filter(Boolean) as string[]);
  const placed: { key: string; d: Draw; tint?: THREE.Color }[] = [];
  const uses = new Map<string, number>();
  const bubble = new THREE.IcosahedronGeometry(1, 2);
  const keyOf = (g: THREE.BufferGeometry, m: THREE.Material, start: number) => `${g.uuid}|${m.uuid}|${start}`;
  const visit = (n: THREE.Object3D) => {
    if (!n.visible || n.userData.helper) return;
    const mesh = n as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry?.getAttribute('position')) {
      const g = mesh.geometry, mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material], obj = objOf(mesh);
      const groups = Array.isArray(mesh.material) && g.groups.length ? g.groups : [{ start: 0, count: triCount(g), materialIndex: 0 }];
      if ((mats[0].userData as { bubbles?: boolean }).bubbles) {
        for (const mw of bubbleInstances(mesh)) placed.push({ key: keyOf(bubble, mats[0], 0), d: { g: bubble, m: mats[0], start: 0, count: triCount(bubble), mw, obj } });
        uses.set(keyOf(bubble, mats[0], 0), 99);
      } else for (const gr of groups) {
        const m = mats[gr.materialIndex ?? 0], count = Math.min(gr.count === Infinity ? triCount(g) : gr.count, triCount(g) - gr.start);
        if (!m || !m.visible || count < 3) continue;
        const key = keyOf(g, m, gr.start), im = mesh as unknown as THREE.InstancedMesh;
        if (im.isInstancedMesh) {
          for (let i = 0; i < im.count; i++) {
            const mw = new THREE.Matrix4(); im.getMatrixAt(i, mw); mw.premultiply(mesh.matrixWorld);
            let tint: THREE.Color | undefined; if (im.instanceColor) { tint = new THREE.Color(); im.getColorAt(i, tint); }
            placed.push({ key, d: { g, m, start: gr.start, count, mw, obj }, tint });
          }
          uses.set(key, (uses.get(key) ?? 0) + im.count + (im.instanceColor ? 99 : 0));
        } else { placed.push({ key, d: { g, m, start: gr.start, count, mw: mesh.matrixWorld, obj } }); uses.set(key, (uses.get(key) ?? 0) + 1); }
      }
    }
    for (const c of n.children) visit(c);
  };
  for (const r of input.roots) { r.updateMatrixWorld(true); visit(r); }

  // A shape that appears several times is stored once and placed many times; the rest becomes one world mesh.
  const tex = new Textures(o.texMax);
  const mats: TraceMat[] = [], matIx = new Map<string, number>();
  const lampObjs = new Set([...lampIds].map((id) => ids.get(id)).filter((n) => n !== undefined));
  const matIndex = (d: Draw): number => {
    const lampObj = lampObjs.has(d.obj);
    const key = `${d.m.uuid}|${lampObj ? 1 : 0}`;
    let i = matIx.get(key);
    if (i === undefined) {
      const t = matOf(d.m, tex, lampObj, input.lampK);
      i = t ? mats.push(t) - 1 : -1;
      matIx.set(key, i);
    }
    return i;
  };
  const shared = new Map<string, { d: Draw; mesh: number; mat: number }>();
  const inst: TraceInst[] = [];
  const sharedList: { d: Draw; mat: number }[] = [];
  const world: { d: Draw; mat: number }[] = [];
  for (const p of placed) {
    const mi = matIndex(p.d);
    if (mi < 0) continue;
    if ((uses.get(p.key) ?? 1) > 1 && p.d.count >= 180) {
      let s = shared.get(p.key);
      if (!s) { sharedList.push({ d: p.d, mat: mi }); s = { d: p.d, mesh: sharedList.length, mat: mi }; shared.set(p.key, s); }
      const e = p.d.mw.elements;
      inst.push({ m: [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]], mesh: s.mesh, obj: p.d.obj, tint: p.tint ? [p.tint.r, p.tint.g, p.tint.b] : undefined });
    } else world.push({ d: p.d, mat: mi });
  }
  await tick();

  const all = [...world, ...sharedList];
  let nIdx = 0;
  for (const a of all) nIdx += a.d.count - (a.d.count % 3);
  const nt = nIdx / 3;
  // Corner points are welded: equal position, normal, texture coordinates and colour are stored once.
  let cap = Math.max(1024, Math.min(nIdx, Math.ceil(nIdx * 0.75)));
  let pos = new Float32Array(cap * 3), nrm = new Int16Array(cap * 2), uv = new Float32Array(cap * 2), col = new Uint8Array(cap * 4);
  const tri = new Uint32Array(nIdx), tmat = new Uint16Array(nt), tobj = new Uint16Array(nt);
  let bits = 12; while (1 << bits < nIdx * 1.5) bits++;
  const mask = (1 << bits) - 1, table = new Int32Array(1 << bits).fill(-1);
  const fv = new Float32Array(6), iv = new Int32Array(fv.buffer), on = new Int16Array(2), oi = new Int32Array(on.buffer);
  let nv = 0, at = 0, mark = performance.now();
  const meshes: number[] = [];
  const v = new THREE.Vector3(), nm = new THREE.Matrix3(), c = new THREE.Color();
  for (let k = 0; k < all.length; k++) {
    if (k === 0 || k >= world.length) meshes.push(at / 3, 0);
    const { d, mat } = all[k], g = d.g, ix = g.index, inWorld = k < world.length;
    const P = g.getAttribute('position'), N = g.getAttribute('normal'), U = g.getAttribute('uv'), C = mats[mat].flags! & MAT.VCOL ? g.getAttribute('color') : undefined;
    const mw = d.mw.elements;
    if (inWorld) nm.getNormalMatrix(d.mw);
    const flat = !N || !!(mats[mat].flags! & MAT.FLAT);
    const n3 = d.count - (d.count % 3);
    for (let i = 0; i < n3; i++) {
      const vi = ix ? ix.getX(d.start + i) : d.start + i;
      let x = P.getX(vi), y = P.getY(vi), z = P.getZ(vi);
      if (inWorld) { const a = mw[0] * x + mw[4] * y + mw[8] * z + mw[12], b = mw[1] * x + mw[5] * y + mw[9] * z + mw[13], e = mw[2] * x + mw[6] * y + mw[10] * z + mw[14]; x = a; y = b; z = e; }
      if (flat) { on[0] = -32768; on[1] = 0; } else { v.set(N.getX(vi), N.getY(vi), N.getZ(vi)); if (inWorld) v.applyMatrix3(nm); octNormal(v.x, v.y, v.z, on, 0); }
      fv[0] = x; fv[1] = y; fv[2] = z; fv[3] = U ? U.getX(vi) : 0; fv[4] = U ? U.getY(vi) : 0;
      let cc = -1;
      if (C) { c.fromBufferAttribute(C as THREE.BufferAttribute, vi); const q = (t: number) => Math.round(Math.sqrt(Math.max(0, Math.min(2, t)) / 2) * 255); cc = (q(c.r) | (q(c.g) << 8) | (q(c.b) << 16) | (255 << 24)); }
      iv[5] = cc;
      let h = Math.imul(iv[0], 73856093) ^ Math.imul(iv[1], 19349663) ^ Math.imul(iv[2], 83492791) ^ Math.imul(oi[0], 2654435761 | 0) ^ Math.imul(iv[3], 39916801) ^ Math.imul(iv[4], 479001599) ^ cc;
      h = (h ^ (h >>> 15)) & mask;
      let id = -1;
      for (;;) {
        const e = table[h];
        if (e < 0) break;
        if (pos[e * 3] === fv[0] && pos[e * 3 + 1] === fv[1] && pos[e * 3 + 2] === fv[2] && uv[e * 2] === fv[3] && uv[e * 2 + 1] === fv[4] && nrm[e * 2] === on[0] && nrm[e * 2 + 1] === on[1]) { const q = col[e * 4] | (col[e * 4 + 1] << 8) | (col[e * 4 + 2] << 16) | (col[e * 4 + 3] << 24); if (q === cc) { id = e; break; } }
        h = (h + 1) & mask;
      }
      if (id < 0) {
        if (nv === cap) {
          cap = Math.min(nIdx, Math.ceil(cap * 1.4));
          const g2 = <T extends Float32Array | Int16Array | Uint8Array>(a: T, n: number): T => { const b = new (a.constructor as new (n: number) => T)(cap * n); b.set(a as never); return b; };
          pos = g2(pos, 3); nrm = g2(nrm, 2); uv = g2(uv, 2); col = g2(col, 4);
        }
        id = nv++;
        pos.set([fv[0], fv[1], fv[2]], id * 3); uv[id * 2] = fv[3]; uv[id * 2 + 1] = fv[4]; nrm[id * 2] = on[0]; nrm[id * 2 + 1] = on[1];
        col[id * 4] = cc & 255; col[id * 4 + 1] = (cc >> 8) & 255; col[id * 4 + 2] = (cc >> 16) & 255; col[id * 4 + 3] = (cc >>> 24) & 255;
        table[h] = id;
      }
      tri[at + i] = id;
    }
    tmat.fill(mat, at / 3, (at + n3) / 3); tobj.fill(inWorld ? d.obj : 65535, at / 3, (at + n3) / 3);
    at += n3;
    meshes[meshes.length - 1] += n3 / 3;
    if ((k & 15) === 15 && performance.now() - mark > 40) { await tick(); mark = performance.now(); }
  }
  if (!all.length || !world.length) meshes.unshift(0, 0);
  bubble.dispose();

  tex.fit(o.texBudget);
  const packed = tex.pack();
  const objFlag = new Uint8Array(65536);
  for (const id of lampIds) { const n = ids.get(id); if (n !== undefined) objFlag[n] = 1; }
  if (inst.some((q) => objFlag[q.obj])) objFlag[65535] = 1;
  const holes = new Float32Array(input.holes.length * 8);
  input.holes.forEach((h, i) => holes.set([h.cx, h.cy, h.hw, h.hh, Math.cos(h.rot), Math.sin(h.rot), h.round ? 1 : 0, h.r], i * 8));
  return {
    pos: pos.slice(0, nv * 3), nrm: nrm.slice(0, nv * 2), uv: uv.slice(0, nv * 2), col: col.slice(0, nv * 4), tri, tmat, tobj,
    meshes: new Uint32Array(meshes), inst: packInst(inst), mats: packMats(mats), objFlag,
    lamps: packLamps(input.lamps.map((l) => ({ ...l, obj: (l.id && ids.get(l.id)) || -1 }))), portals: packPortals(input.portals),
    texInfo: packed.info, texPx: packed.px, holes, inside: input.inside, env: input.env, sun: input.sun,
  };
}

/** Copies for a worker: every array in its own buffer, so they can be handed over without copying again. */
export function sceneBuffers(s: TraceScene): ArrayBuffer[] {
  return [s.pos, s.nrm, s.uv, s.col, s.tri, s.tmat, s.tobj, s.meshes, s.inst, s.mats, s.lamps, s.portals, s.objFlag, s.texInfo, s.texPx, s.holes, s.env.px].map((a) => a.buffer as ArrayBuffer);
}
export function cloneScene(s: TraceScene): TraceScene {
  const o = { ...s, env: { ...s.env, px: s.env.px.slice() } } as TraceScene;
  for (const k of ['pos', 'nrm', 'uv', 'col', 'tri', 'tmat', 'tobj', 'meshes', 'inst', 'mats', 'lamps', 'portals', 'objFlag', 'texInfo', 'texPx', 'holes'] as const) (o as unknown as Record<string, unknown>)[k] = s[k].slice();
  return o;
}
export const sceneBytes = (s: TraceScene) => sceneBuffers(s).reduce((a, b) => a + b.byteLength, 0);
