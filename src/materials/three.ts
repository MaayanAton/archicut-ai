// Three.js materials of 4.0 finishes: one canvas texture per pattern (cached and shared), with the finish's
// roughness, metalness and transparency. Texture coordinates are in "repeats" (see repeatMM).

import * as THREE from 'three';
import { resolveFinish, type FinishLike } from './finish';
import { drawTexture, repeatMM, texKey, type TexSpec } from './texture';
import { normalMapOf, reliefOf, thinGlass } from '../render6/pbr';
import type { Recipe } from '../surface/compose';
import { SurfaceMaterial } from '../surface/material';
import { pieceRecipe, recipeOf, tintOf } from '../surface/recipes';
import { onSurfaces, surfaceOf } from '../surface/store';

/**
 * 6.0: physically based looks (relief maps, sheen on fabrics, clear coat on polished stone, thin glass) and a scene
 * environment for reflections. Off = the 5.0 look exactly (used by tests that compare with 5.0 and by old views).
 */
export const v6 = { on: false, normalMaps: true, texPx: 512, sceneEnv: false, /** 6.1: the lowest level: the same pictures, without relief, sheen and coats. */ lite: false };
export function setV6(o: Partial<typeof v6>) { Object.assign(v6, o); }
/** 6.1: runs `fn` with the materials of the final render (relief, fine textures), whatever the working quality is. */
export function inFinalMaterials<T>(fn: () => T): T {
  const keep = { ...v6 };
  setV6({ on: true, normalMaps: true, texPx: 1024, sceneEnv: true, lite: false });
  try { return fn(); } finally { setV6(keep); }
}

const texCache = new Map<string, THREE.Texture>();
const matCache = new Map<string, THREE.Material>();

/** Local images of the open project (custom wallpapers), by id → data URL. Set by the views. */
let images = new Map<string, string>();
export function setCustomImages(list: { id: string; dataUrl: string }[] | undefined) {
  images = new Map((list ?? []).map((i) => [i.id, i.dataUrl]));
}

/** Views that must redraw when an image texture finishes loading, or when pictures of finishes have arrived. */
const listeners = new Set<() => void>();
export function onTextureLoaded(fn: () => void) { listeners.add(fn); const off = onSurfaces(fn); return () => { listeners.delete(fn); off(); }; }

function canvasTexture(spec: TexSpec, maxPx: number): THREE.Texture | null {
  const key = `${texKey(spec)}|${maxPx}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  drawTexture(c, spec, maxPx);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.generateMipmaps = true;
  if (texCache.size > (maxPx > 512 ? 70 : 160)) {
    // Unused textures are released (oldest first); materials using them are dropped from the cache too.
    for (const [k, v] of texCache) { texCache.delete(k); v.dispose(); if (texCache.size < 110) break; }
    for (const [k, m] of matCache) { const mm = m as THREE.MeshStandardMaterial; if (mm.map && !(mm.map.image instanceof HTMLImageElement) && ![...texCache.values()].includes(mm.map)) { matCache.delete(k); m.dispose(); } }
  }
  texCache.set(key, t);
  return t;
}

function imageTexture(id: string): THREE.Texture | null {
  const url = images.get(id);
  if (!url || typeof document === 'undefined') return null;
  const key = `img|${id}|${url.length}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const t = new THREE.TextureLoader().load(url, () => { for (const f of listeners) f(); });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, t);
  return t;
}

/** Quality of textures: 'high' draws 512 px per repeat, 'basic' 256 px. */
let quality: 'basic' | 'high' = 'high';
export function setTextureQuality(q: 'basic' | 'high') { quality = q; }

/** Material of a finish for the 3D model. */
/**
 * 5.0: a small "studio" around metals (a light ceiling, soft light boxes on the sides, a darker floor), drawn on
 * canvases. Without it, metallic finishes (chrome, gold, copper, nickel) reflect nothing and look black in 3D.
 * Only metallic finishes use it, so the look of every other material is unchanged.
 */
let studio: THREE.CubeTexture | null | undefined;
function studioEnv(): THREE.CubeTexture | null {
  if (studio !== undefined) return studio;
  if (typeof document === 'undefined') return (studio = null);
  const face = (kind: 'top' | 'bottom' | 'side', i: number) => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!;
    if (kind === 'top') { x.fillStyle = '#fbfbfa'; x.fillRect(0, 0, 128, 128); }
    else if (kind === 'bottom') { x.fillStyle = '#6f6a64'; x.fillRect(0, 0, 128, 128); }
    else {
      const g = x.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, '#f1f2f3'); g.addColorStop(0.55, '#b9bcbf'); g.addColorStop(1, '#7c7873');
      x.fillStyle = g; x.fillRect(0, 0, 128, 128);
      x.fillStyle = 'rgba(255,255,255,0.95)';
      x.fillRect(18 + (i % 2) * 52, 18, 38, 46); // a soft box: the bright stripe seen on polished taps
      x.fillStyle = 'rgba(60,62,66,0.55)';
      x.fillRect(0, 74, 128, 6);
    }
    return c;
  };
  // Order of a cube texture: +x, -x, +y, -y, +z, -z. Z is up in the building views.
  const t = new THREE.CubeTexture([face('side', 0), face('side', 1), face('side', 2), face('side', 3), face('top', 0), face('bottom', 0)]);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return (studio = t);
}

export function finishMaterial(f: FinishLike, side: THREE.Side = THREE.FrontSide): THREE.Material {
  const r = resolveFinish(f);
  const key = v6.on ? `6|${r.def.id}|${texKey(r.spec)}|${r.rough}|${r.metal}|${r.opacity}|${r.img ?? ''}|${side}|${v6.sceneEnv}${v6.lite}|${r.img ? `${v6.normalMaps}${v6.texPx}` : ''}` : `${texKey(r.spec)}|${r.rough}|${r.metal}|${r.opacity}|${r.img ?? ''}|${quality}|${side}|${r.textured}|${v6.sceneEnv}`;
  const hit = matCache.get(key);
  if (hit) return hit;
  if (v6.on) { const m = finishMaterial6(r, side); matCache.set(key, m); return m; }
  const map = r.img ? imageTexture(r.img) : r.textured ? canvasTexture(r.spec, quality === 'high' ? 512 : 256) : null;
  const clear = r.opacity < 0.99;
  const m = new THREE.MeshStandardMaterial({
    color: map ? 0xffffff : r.spec.color,
    map,
    roughness: r.rough,
    metalness: r.metal,
    transparent: clear,
    opacity: r.opacity,
    depthWrite: !clear,
    side: clear ? THREE.DoubleSide : side,
  });
  // 5.0: polished worktop slabs (marble, quartz, granite) show a soft reflection; matte ones stay matte.
  const shine = v6.sceneEnv ? 0 : r.metal >= 0.5 ? 1 : r.def.cat === 'slab' && r.rough <= 0.3 ? 0.35 : 0, env = shine ? studioEnv() : null;
  if (env) { m.envMap = env; m.envMapIntensity = shine; }
  matCache.set(key, m);
  return m;
}

/** 6.1: the material of roof tiles that are really there (render6/roof): the surface of one tile, `w` × `h` mm of it in the picture; the differences between the tiles come with the mesh. */
export function tileMaterial(f: FinishLike): { mat: THREE.Material; w: number; h: number } | null {
  const r = resolveFinish(f), recipe = pieceRecipe(r);
  if (!recipe) return null;
  const key = `tile|${texKey(r.spec)}|${r.rough}|${r.metal}|${v6.sceneEnv}`;
  let m = matCache.get(key);
  if (!m) {
    const s = new SurfaceMaterial(surfaceOf(r, recipe), { metalness: r.metal, vertexColors: true });
    if (recipe.tint) { const t = tintOf(recipe.tint); s.color.setRGB(t[0], t[1], t[2], THREE.LinearSRGBColorSpace); }
    if (!v6.sceneEnv && r.metal >= 0.5) { const env = studioEnv(); if (env) s.envMap = env; }
    matCache.set(key, (m = s));
  }
  return { mat: m, w: recipe.w, h: recipe.h };
}

/** Recipes of the finishes that are in use: they are asked for at every corner of a wall. */
const recipes = new WeakMap<FinishLike, Recipe | null>();
function recipeFor(f: FinishLike): Recipe | null {
  let r = recipes.get(f);
  if (r === undefined) { r = recipeOf(resolveFinish(f)); recipes.set(f, r); }
  return r;
}

/** Size of one texture repeat of a finish, mm (for texture coordinates); images use the finish's tile size. */
export function finishRepeat(f: FinishLike): { w: number; h: number } {
  if (v6.on) { const p = recipeFor(f); if (p) return p; }
  const r = resolveFinish(f);
  if (r.img) return { w: r.spec.tw, h: r.spec.th };
  return repeatMM(r.spec);
}

/**
 * 6.0: the physically based material of a finish (see v6). 6.1: with the composed picture of its surface: photographed
 * wood, stone and cloth, cut and laid at the size and in the colours of the finish.
 */
function finishMaterial6(r: ReturnType<typeof resolveFinish>, side: THREE.Side): THREE.Material {
  const pat = r.def.pattern;
  if (pat === 'glass' || pat === 'glass-deco' || r.def.cat === 'glass') {
    if (pat === 'glass-deco' || r.opacity > 0.7) return thinGlass(r.rough > 0.3 ? 'frosted' : 'textured', r.spec.color);
    return thinGlass(r.metal > 0.4 ? 'reflective' : r.opacity > 0.4 ? 'tinted' : 'clear', r.spec.color);
  }
  const clear = r.opacity < 0.99, rel = reliefOf(r.def), recipe = recipeOf(r), surface = surfaceOf(r, recipe);
  const o: THREE.MeshPhysicalMaterialParameters = { metalness: r.metal, transparent: clear, opacity: r.opacity, depthWrite: !clear, side: clear ? THREE.DoubleSide : side };
  let m: THREE.MeshPhysicalMaterial;
  if (surface) {
    m = new SurfaceMaterial(surface, o, !v6.lite);
    // Pictures of one plain colour are grey, and the material brings the colour.
    if (recipe?.tint) { const t = tintOf(recipe.tint); m.color.setRGB(t[0], t[1], t[2], THREE.LinearSRGBColorSpace); }
  } else {
    // The user's own picture, water, or a plain colour (lacquer, polished metal).
    const map = r.img ? imageTexture(r.img) : r.textured && r.def.cat === 'water' ? canvasTexture(r.spec, v6.texPx) : null, nm = map && !r.img && v6.normalMaps && !v6.lite ? normalMapOf(map) : null;
    m = new THREE.MeshPhysicalMaterial({ ...o, color: map ? 0xffffff : r.spec.color, map, roughness: r.rough });
    if (nm) { m.normalMap = nm; m.normalScale.set(rel.normal, rel.normal); }
  }
  if (rel.sheen && !v6.lite) { m.sheen = rel.sheen; m.sheenRoughness = 0.75; m.sheenColor = new THREE.Color(r.spec.color).lerp(new THREE.Color('#ffffff'), 0.35); }
  if (rel.clearcoat && r.rough < 0.6 && !v6.lite) { m.clearcoat = rel.clearcoat; m.clearcoatRoughness = Math.max(0.04, r.rough * 0.5); }
  if (clear) { m.userData.castShadow = r.opacity > 0.55; m.alphaToCoverage = false; }
  // Without a scene environment (old views), metals still need something to reflect.
  if (!v6.sceneEnv && (r.metal >= 0.5 || (r.def.cat === 'slab' && r.rough <= 0.3))) { const env = studioEnv(); if (env) { m.envMap = env; m.envMapIntensity = r.metal >= 0.5 ? 1 : 0.35; } }
  return m;
}
