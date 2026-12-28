// 6.1: an item that carries a design, as a 3D object: the model's own shape stretched to the item's size, with its
// photographed colours and relief. A part whose colour was changed keeps the shades of its picture (seams, grain, folds)
// and takes the new colour; a part with a material of the catalogue shows that material at its real size, over the
// model's own folds. While the model is still on its way, the item is drawn from its blocks (models/index.ts).

import * as THREE from 'three';
import type { Furniture } from '../../building/types';
import { optOf, partColor } from '../../building/furniture';
import { MATTRESS } from '../../building/beds61';
import { itemLightColor, slotFinish } from '../../building/model';
import { richFinish } from '../../materials/finish';
import { fitDesign, type Design, type DesignSlot } from '../../library/designs';
import { forgetLooks, forgetModels, viewLook, type Look, type Model } from '../../library/store';
import { finishMaterial, finishRepeat, v6 } from '../../materials/three';
import { SurfaceMaterial } from '../../surface/material';
import { bedMeshes } from './bedding';
import { glowMat, matteMat, mirrorMat } from './mats';
import { thinGlass } from '../pbr';
import { withLight } from '../light/attach';
import { lampGlow } from '../light/glow';
import { roomKey } from '../light/roomShader';

export interface DesignOpts {
  /** Which pictures of the model. */
  look: Look;
  /** The shape with fewer triangles (lowest quality). */
  far: boolean;
  /** For the final render: the finest cloth. */
  fine?: boolean;
}

// ---------------------------------------------------------------- pictures

interface Maps { map: THREE.Texture | null; relief: THREE.Texture | null; relief1: THREE.Texture | null }
const maps = new WeakMap<Model, Partial<Record<Look, Maps>>>();
function texture(p: { px: Uint8Array; w: number; h: number }, srgb: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(p.px as Uint8Array<ArrayBuffer>, p.w, p.h, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = 4;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}
function mapsOf(m: Model, look: Look): Maps {
  const all = maps.get(m) ?? {};
  maps.set(m, all);
  const pics = m.pics[look]!;
  return (all[look] ??= { map: pics.color ? texture(pics.color, true) : null, relief: pics.relief ? texture(pics.relief, false) : null, relief1: null });
}
/** The same relief, read with the model's own coordinates while the colours use another set. */
function secondRelief(x: Maps): THREE.Texture | null {
  if (!x.relief1 && x.relief) { x.relief1 = x.relief.clone(); x.relief1.channel = 1; }
  return x.relief1;
}

// ---------------------------------------------------------------- materials

const lin = (hex: string) => new THREE.Color(hex);
const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

/**
 * How a new colour is laid over a picture: x = 1 / mean brightness of the part, y = how much of the picture's contrast is
 * kept (a dark part made light would otherwise look dirty). Also used by the professional render (userData.dye).
 */
export function dyeOf(from: string, to: string): { k: number; keep: number } {
  const a = lum(lin(from)), b = lum(lin(to));
  return { k: 1 / Math.max(0.004, a), keep: 1 - 0.55 * THREE.MathUtils.smoothstep(b - a, 0.05, 0.5) };
}

/** Colours through the dye, and direction and roughness from the one packed picture. */
function patch(m: THREE.Material, dye: { k: number; keep: number } | null, relief: 'own' | 'over') {
  const u = { value: new THREE.Vector4(dye?.k ?? 1, dye?.keep ?? 1, dye ? 1 : 0, 0) };
  m.userData.uDye = u;
  m.onBeforeCompile = (sh) => {
    withLight(sh);
    sh.uniforms.uDye = u;
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', 'uniform vec4 uDye;\nvoid main() {')
      .replace('#include <map_fragment>', `
        #ifdef USE_MAP
          vec4 sampledDiffuseColor = texture2D( map, vMapUv );
          if ( uDye.z > 0.5 ) sampledDiffuseColor.rgb = vec3( clamp( 1.0 + ( dot( sampledDiffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) * uDye.x - 1.0 ) * uDye.y, 0.0, 2.2 ) );
          diffuseColor *= sampledDiffuseColor;
        #endif`)
      .replace('#include <roughnessmap_fragment>', relief === 'own' ? `
        float roughnessFactor = roughness;
        #ifdef USE_NORMALMAP
          vec4 reliefTexel = texture2D( normalMap, vNormalMapUv );
          roughnessFactor *= reliefTexel.b;
        #endif` : `
        #include <roughnessmap_fragment>
        #ifdef USE_NORMALMAP
          vec4 reliefTexel = texture2D( normalMap, vNormalMapUv );
        #endif`)
      .replace('#include <normal_fragment_maps>', `
        #ifdef USE_NORMALMAP
          vec3 mapN = vec3( reliefTexel.xy * 2.0 - 1.0, 0.0 );
          mapN.z = sqrt( max( 0.05, 1.0 - dot( mapN.xy, mapN.xy ) ) );
          mapN.xy *= normalScale;
          normal = normalize( tbn * mapN );
        #endif`);
  };
  m.customProgramCacheKey = () => `design-${relief}${roomKey()}`;
}

const cache = new Map<string, THREE.Material>();
const SOFT = /^(fabric|leather|bedding|rattan)$/;

/** The material of one part of a model. `rep` = size of the catalogue material's picture, when the part has one. */
function slotMaterial(x: Design, i: number, f: Furniture, m: Model, look: Look, lit: string | null): { m: THREE.Material; rep?: { w: number; h: number } } {
  const s: DesignSlot = x.slots[i], sh = m.shape.slots[i], own = s.color;
  const color = i < 3 ? partColor((i + 1) as 1 | 2 | 3, f.color, f.color2, f.color3) : own;
  const dyed = color.toLowerCase() !== own.toLowerCase();
  if (s.family === 'mirror') return { m: mirrorMat() };
  if (s.family === 'glass') return { m: dyed ? thinGlass('colored', color) : thinGlass(sh.al < 0.93 || s.rough < 0.3 ? 'clear' : 'frosted') };
  const maps = mapsOf(m, look), relief = v6.normalMaps ? maps.relief : null, rich = v6.texPx >= 1024;
  // Sheets and covers come without a picture of cloth: they get one, over their own folds.
  const fin = s.family === 'glow' || s.family === 'art' || s.family === 'leaf' ? undefined : slotFinish(f, (i + 1) as 1 | 2 | 3, color) ?? (s.family === 'bedding' ? richFinish('cu-cotton', color) : undefined);
  if (fin) {
    const base = finishMaterial(fin, THREE.DoubleSide) as THREE.MeshPhysicalMaterial, rep = finishRepeat(fin);
    if (!relief || !base.isMeshStandardMaterial || base.transparent || !SOFT.test(s.family)) return { m: base, rep };
    // The material's own picture, over the folds and seams of the model.
    const key = `over|${base.uuid}|${x.id}|${look}`;
    let over = cache.get(key) as THREE.MeshPhysicalMaterial | undefined;
    if (!over) {
      const folds = secondRelief(maps)!;
      over = base.clone(); over.userData = { ...base.userData };
      if (over instanceof SurfaceMaterial) over.over(folds); else { over.normalMap = folds; over.normalScale.set(1, 1); patch(over, null, 'over'); }
      over.userData.uv1 = uvRange(m);
      keep(key, over);
    }
    return { m: over, rep };
  }
  const glow = s.family === 'glow', key = `${x.id}|${i}|${look}|${dyed ? color : ''}|${lit && glow ? lit : ''}|${relief ? 1 : 0}${rich ? 1 : 0}${v6.sceneEnv ? 1 : 0}`;
  const hit = cache.get(key);
  if (hit) return { m: hit };
  const metal = s.metal > 0.5 ? 1 : s.metal > 0.15 && s.family === 'metal' ? s.metal : 0;
  const o: THREE.MeshPhysicalMaterialParameters = {
    color: dyed || !maps.map ? color : '#ffffff', map: maps.map, normalMap: relief, metalness: metal, side: THREE.DoubleSide,
    roughness: relief ? 1 : Math.max(0.05, s.rough), ...(x.cut ? { alphaTest: 0.5 } : {}),
  };
  const cloth = rich && (s.family === 'fabric' || s.family === 'bedding');
  const out = cloth ? new THREE.MeshPhysicalMaterial({ ...o, sheen: 0.35, sheenRoughness: 0.6, sheenColor: lin(color).lerp(new THREE.Color('#ffffff'), 0.4) }) : new THREE.MeshStandardMaterial(o);
  // The shade of a lamp lights up with it; a shade of a floor or table lamp is lit through, a globe shines.
  if (glow && lit) { lampGlow(out).emissive.set(lit); out.emissiveIntensity = /כדור|נורות/.test(s.label) ? 1.7 : 0.95; }
  if (glow) out.userData.shade = true;
  if (s.family === 'leaf') out.userData.leaf = true;
  const dye = dyed && maps.map ? dyeOf(own, color) : null;
  out.userData.packed = true;
  if (dye) out.userData.dye = dye;
  if (!v6.sceneEnv && metal > 0.5) out.envMapIntensity = 1;
  patch(out, dye, 'own');
  keep(key, out);
  return { m: out };
}
/** Keeps a material; the oldest ones go when there are very many (their pictures are shared and stay). */
function keep(key: string, m: THREE.Material) {
  if (cache.size > 900) { let n = 0; for (const [k, v] of cache) { cache.delete(k); v.dispose(); if (++n > 200) break; } }
  cache.set(key, m);
}

/** Where the model's own picture coordinates lie: first and size, across and up (for the professional render). */
function uvRange(m: Model): [number, number, number, number] {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  const u = m.shape.uv;
  for (let i = 0; i < u.length; i += 2) { a = Math.min(a, u[i]); c = Math.max(c, u[i]); b = Math.min(b, u[i + 1]); d = Math.max(d, u[i + 1]); }
  return [a, b, Math.max(1e-6, c - a), Math.max(1e-6, d - b)];
}

// ---------------------------------------------------------------- shape

interface Part { g: THREE.BufferGeometry; slot: number }
const shapes = new Map<string, { g: Part[]; used: number }>();
let clock = 0;

/** The model's parts at the item's size. Items of the same design and size share them. */
function shapeOf(m: Model, x: Design, f: Furniture, far: boolean): Part[] {
  const key = `${x.id}|${f.w}|${f.d}|${f.h}|${f.flip ? 1 : 0}|${far ? 1 : 0}`, hit = shapes.get(key);
  if (hit) { hit.used = ++clock; return hit.g; }
  const s = m.shape, fit = fitDesign(x, f.w, f.d, f.h, f.flip), sx = s.size[0] / x.w, sy = s.size[1] / x.d, sz = s.size[2] / x.h, flip = !!f.flip, out: Part[] = [];
  s.slots.forEach((q, slot) => {
    const [from, n] = far ? q.b : q.a;
    if (!n) return;
    const at = new Int32Array(s.pos.length / 3).fill(-1), used: number[] = [], index = new Uint16Array(n);
    for (let i = 0; i < n; i++) { const v = s.index[from + i]; if (at[v] < 0) { at[v] = used.length; used.push(v); } index[flip ? i - (i % 3) + ((3 - (i % 3)) % 3) : i] = at[v]; }
    const pos = new Float32Array(used.length * 3), nrm = new Float32Array(used.length * 3), uv = new Float32Array(used.length * 2);
    used.forEach((v, i) => {
      const X = s.pos[v * 3] / sx, Y = s.pos[v * 3 + 1] / sy, Z = s.pos[v * 3 + 2] / sz;
      pos[i * 3] = fit.x(X); pos[i * 3 + 1] = fit.y(Y); pos[i * 3 + 2] = fit.z(Z);
      const a = s.nrm[v * 3] / fit.kx(X), b = s.nrm[v * 3 + 1] / fit.ky(Y), c = s.nrm[v * 3 + 2] / fit.kz(Z), l = Math.hypot(a, b, c) || 1;
      nrm[i * 3] = a / l; nrm[i * 3 + 1] = b / l; nrm[i * 3 + 2] = c / l;
      uv[i * 2] = s.uv[v * 2]; uv[i * 2 + 1] = s.uv[v * 2 + 1];
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    out.push({ g, slot });
  });
  if (shapes.size > 240) for (const [k, v] of [...shapes].sort((a, b) => a[1].used - b[1].used).slice(0, 80)) { shapes.delete(k); for (const p of v.g) p.g.dispose(); }
  shapes.set(key, { g: out, used: ++clock });
  return out;
}

/** The same shape with coordinates in repeats of a catalogue material (mm from the item's middle); its own ones become uv1. */
function withRepeat(g: THREE.BufferGeometry, rep: { w: number; h: number }, tall: boolean): THREE.BufferGeometry {
  const p = g.getAttribute('position'), n = g.getAttribute('normal');
  // Every triangle takes the two directions it lies in; corners shared by triangles of two directions are doubled.
  const idx = g.index!.array, side = (t: number) => { let a = 0, b = 0, c = 0; for (let k = 0; k < 3; k++) { const i = idx[t + k]; a += n.getX(i); b += n.getY(i); c += n.getZ(i); } a = Math.abs(a); b = Math.abs(b); c = Math.abs(c); return c >= a && c >= b ? 2 : a >= b ? 0 : 1; };
  const own = new Int8Array(p.count).fill(-1), more = new Map<number, number>(), from: number[] = [], to = new Uint32Array(idx.length);
  for (let t = 0; t < idx.length; t += 3) {
    const s = side(t);
    for (let k = 0; k < 3; k++) {
      const i = idx[t + k];
      if (own[i] < 0) own[i] = s;
      if (own[i] === s) { to[t + k] = i; continue; }
      const q = i * 3 + s; let j = more.get(q);
      if (j === undefined) { j = p.count + from.length; more.set(q, j); from.push(q); }
      to[t + k] = j;
    }
  }
  const N = p.count + from.length, pos = new Float32Array(N * 3), nrm = new Float32Array(N * 3), uv0 = new Float32Array(N * 2), uv1 = new Float32Array(N * 2), old = g.getAttribute('uv');
  for (let j = 0; j < N; j++) {
    const i = j < p.count ? j : Math.floor(from[j - p.count] / 3), s = j < p.count ? Math.max(0, own[j]) : from[j - p.count] % 3, X = p.getX(i), Y = p.getY(i), Z = p.getZ(i);
    pos[j * 3] = X; pos[j * 3 + 1] = Y; pos[j * 3 + 2] = Z; nrm[j * 3] = n.getX(i); nrm[j * 3 + 1] = n.getY(i); nrm[j * 3 + 2] = n.getZ(i);
    let a = s === 0 ? Y : X, b = s === 2 ? Y : Z;
    if (tall && s !== 2) { const q = a; a = b; b = q; }
    uv0[j * 2] = a / rep.w; uv0[j * 2 + 1] = b / rep.h; uv1[j * 2] = old.getX(i); uv1[j * 2 + 1] = old.getY(i);
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); o.setAttribute('uv', new THREE.BufferAttribute(uv0, 2)); o.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  o.setIndex(new THREE.BufferAttribute(N > 65535 ? to : Uint16Array.from(to), 1));
  return o;
}

let bulb: THREE.BufferGeometry | null = null;

/** The item as its design, in the item's own place (not yet turned or moved). */
export function designGroup(f: Furniture, x: Design, m: Model, o: DesignOpts, lampOn: boolean): THREE.Group {
  const g = new THREE.Group(), lit = lampOn ? itemLightColor(f) : null;
  for (const p of shapeOf(m, x, f, o.far)) {
    const { m: mat, rep } = slotMaterial(x, p.slot, f, m, o.look, lit), clear = mat.transparent;
    const mesh = new THREE.Mesh(rep ? withRepeat(p.g, rep, f.h > Math.max(f.w, f.d) * 1.1) : p.g, mat);
    // A shade that is lit from inside, and glass, do not hold back the light.
    mesh.castShadow = !clear && !(x.slots[p.slot].family === 'glow' && lampOn);
    mesh.receiveShadow = true;
    if (clear) mesh.renderOrder = 2;
    mesh.userData.id = f.id;
    mesh.userData.shared = true;
    g.add(mesh);
  }
  if (x.bulbs) {
    const fit = fitDesign(x, f.w, f.d, f.h, f.flip), mat = lit ? glowMat(lit, 3) : matteMat('#efece4', 0.35);
    for (const b of x.bulbs) {
      const q = new THREE.Mesh((bulb ??= new THREE.SphereGeometry(1, 20, 14).scale(20, 20, 27)), mat);
      q.position.set(fit.x(b[0] * x.w), fit.y(b[1] * x.d), fit.z(b[2] * x.h));
      q.userData.id = f.id; q.userData.shared = true;
      g.add(q);
    }
  }
  if (MATTRESS[x.id]) for (const q of dress(f, x, o) ?? []) g.add(q);
  return g;
}

/** A bed design is a frame with a mattress: it gets its linen. */
function dress(f: Furniture, x: Design, o: DesignOpts): THREE.Mesh[] | null {
  const fit = fitDesign(x, f.w, f.d, f.h, f.flip), opt = optOf(f), i = x.slots.findIndex((s) => s.family === 'bedding'), c = x.slots.findIndex((s) => s.family === 'fabric' || s.family === 'leather');
  const colorOf = (k: number) => (k < 3 ? partColor((k + 1) as 1 | 2 | 3, f.color, f.color2, f.color3) : x.slots[k].color), color = colorOf(i);
  const beds = MATTRESS[x.id].map((m) => { const a = fit.x(m.x0), b = fit.x(m.x1), top = fit.z(m.top); return { ...m, x0: Math.min(a, b), x1: Math.max(a, b), y0: fit.y(m.y0), y1: fit.y(m.y1), top, side: top - fit.z(m.top - m.side), foot: top - fit.z(m.top - m.foot) }; });
  return bedMeshes(beds, { linen: String(opt.linen ?? 'made'), accent: String(opt.accent ?? 'auto'), sheet: slotFinish(f, (i + 1) as 1 | 2 | 3, color) ?? richFinish('cu-cotton', color), cover: c < 0 ? null : colorOf(c), seed: [...x.id].reduce((a, q) => a + q.charCodeAt(0), 0), fine: !!o.fine, simple: o.far }, f.id);
}

const freeMaps = (x: Maps) => { x.map?.dispose(); x.relief?.dispose(); x.relief1?.dispose(); };
/**
 * Gives back memory: pictures of sizes that the view does not show, and models that are no longer in the project
 * (`keep` = the ones that are).
 */
export function tidyDesigns(keep: Set<string>) {
  const gone = new Set<string>();
  for (const m of forgetModels(keep)) { gone.add(m.id); const all = maps.get(m); if (all) Object.values(all).forEach(freeMaps); }
  forgetLooks();
  const own = (key: string) => key.split('|')[key.startsWith('over|') ? 2 : 0];
  if (gone.size) {
    for (const [k, v] of [...cache]) if (gone.has(own(k))) { cache.delete(k); v.dispose(); }
    for (const [k, v] of [...shapes]) if (gone.has(own(k))) { shapes.delete(k); for (const p of v.g) p.g.dispose(); }
  }
}
/** The pictures of the final render are not needed once it has read them. */
export function dropFinal() {
  if (viewLook() === 'full') return;
  for (const [k, v] of [...cache]) if (k.split('|')[k.startsWith('over|') ? 3 : 2] === 'full') { cache.delete(k); v.dispose(); }
  forgetLooks();
}
