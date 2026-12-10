// Three.js materials of 4.0 finishes: one canvas texture per pattern (cached and shared), with the finish's
// roughness, metalness and transparency. Texture coordinates are in "repeats" (see repeatMM).

import * as THREE from 'three';
import { resolveFinish, type FinishLike } from './finish';
import { drawTexture, repeatMM, texKey, type TexSpec } from './texture';

const texCache = new Map<string, THREE.Texture>();
const matCache = new Map<string, THREE.Material>();

/** Local images of the open project (custom wallpapers), by id → data URL. Set by the views. */
let images = new Map<string, string>();
export function setCustomImages(list: { id: string; dataUrl: string }[] | undefined) {
  images = new Map((list ?? []).map((i) => [i.id, i.dataUrl]));
}

/** Views that must redraw when an image texture finishes loading. */
const listeners = new Set<() => void>();
export function onTextureLoaded(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }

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
  if (texCache.size > 160) {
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
  const key = `${texKey(r.spec)}|${r.rough}|${r.metal}|${r.opacity}|${r.img ?? ''}|${quality}|${side}|${r.textured}`;
  const hit = matCache.get(key);
  if (hit) return hit;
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
  if (r.metal >= 0.5) { const env = studioEnv(); if (env) { m.envMap = env; m.envMapIntensity = 1; } }
  // 5.0: polished worktop slabs (marble, quartz, granite) show a soft reflection; matte ones stay matte.
  else if (r.def.cat === 'slab' && r.rough <= 0.3) { const env = studioEnv(); if (env) { m.envMap = env; m.envMapIntensity = 0.35; } }
  matCache.set(key, m);
  return m;
}

/** Size of one texture repeat of a finish, mm (for texture coordinates); images use the finish's tile size. */
export function finishRepeat(f: FinishLike): { w: number; h: number } {
  const r = resolveFinish(f);
  if (r.img) return { w: r.spec.tw, h: r.spec.th };
  return repeatMM(r.spec);
}
