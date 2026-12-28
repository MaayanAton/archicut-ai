// 6.0: physically based looks for the procedural materials. Every catalogue texture (drawn by code, see
// materials/texture.ts) also gets a relief map (normal map) computed from its own picture, so joints between tiles
// are recessed, wood grain and stone have a fine relief, and fabrics show their weave. Glass becomes thin glass that
// reflects the sky at grazing angles; fabrics get a soft sheen; polished stone gets a clear coat. Colours, sizes and
// positions never change: only the way surfaces answer the light.

import * as THREE from 'three';
import type { MatDef } from '../materials/catalog';
import { withLight } from './light/attach';
import { roomKey } from './light/roomShader';

/** Relief strength and kind for a material (by its catalogue category and pattern). */
export interface Relief { normal: number; sheen?: number; clearcoat?: number; invert?: boolean }

export function reliefOf(def: MatDef): Relief {
  const p = def.pattern, cat = def.cat;
  if (cat === 'fabric' || cat === 'curtain' || p === 'carpet' || p === 'weave') return { normal: p === 'leather' ? 0.35 : 0.55, sheen: p === 'leather' ? 0.15 : 0.7 };
  if (p === 'leather') return { normal: 0.35, sheen: 0.15, clearcoat: 0.15 };
  if (cat === 'slab') return { normal: 0.08, clearcoat: def.rough <= 0.3 ? 0.6 : 0.1 };
  if (cat === 'furnwood' || p === 'woodgrain') return { normal: 0.28, clearcoat: def.rough <= 0.4 ? 0.35 : 0.08 };
  if (p === 'plank') return { normal: 0.45, clearcoat: def.rough <= 0.4 ? 0.25 : 0 };
  if (p === 'tile' || p === 'hex' || p === 'mosaic' || p.startsWith('tile-')) return { normal: 0.9, clearcoat: def.rough <= 0.35 ? 0.4 : 0 };
  if (p === 'marble' || p === 'terrazzo') return { normal: 0.35, clearcoat: def.rough <= 0.35 ? 0.5 : 0.1 };
  if (p === 'brick' || p === 'stone' || p === 'flagstone' || p === 'pavers' || p === 'paving-geo' || p === 'stepping') return { normal: 1.2 };
  if (p === 'travertine' || p === 'granite' || p === 'concrete' || p === 'concrete-deco' || p === 'plaster-deco') return { normal: 0.5 };
  if (p === 'slats' || p === 'panels' || p === 'acoustic' || p === 'wp-3d' || p === 'wp-fluted' || p === 'metal-corrugated') return { normal: 1.0 };
  if (p === 'grass' || p === 'gravel' || p === 'pebbles' || p === 'woodchips' || p === 'soil' || p === 'sand' || p === 'groundcover' || p === 'flowerbed') return { normal: 1.1 };
  if (p.startsWith('wp-')) return { normal: 0.12 };
  if (p === 'metal') return { normal: 0.1 };
  return { normal: 0.2 };
}

const normCache = new WeakMap<HTMLCanvasElement | HTMLImageElement, THREE.Texture>();

/**
 * Normal map from a picture: brightness is read as height (dark joints are low), slopes by a Sobel filter.
 * Computed once per texture and reused by every material that shows it.
 */
export function normalMapOf(tex: THREE.Texture): THREE.Texture | null {
  const img = tex.image as HTMLCanvasElement | HTMLImageElement | undefined;
  if (!img || typeof document === 'undefined') return null;
  const hit = normCache.get(img);
  if (hit) return hit;
  const w = (img as HTMLCanvasElement).width || (img as HTMLImageElement).naturalWidth;
  const h = (img as HTMLCanvasElement).height || (img as HTMLImageElement).naturalHeight;
  if (!w || !h) return null;
  const W = Math.min(w, 512), H = Math.max(2, Math.round((h * W) / w));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.drawImage(img, 0, 0, W, H);
  let src: ImageData;
  try { src = g.getImageData(0, 0, W, H); } catch { return null; }
  const L = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) L[i] = (0.299 * src.data[i * 4] + 0.587 * src.data[i * 4 + 1] + 0.114 * src.data[i * 4 + 2]) / 255;
  const out = g.createImageData(W, H);
  const at = (x: number, y: number) => L[((y + H) % H) * W + ((x + W) % W)];
  const k = 2.2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
    const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));
    let nx = -dx * k, ny = dy * k, nz = 1;
    const l = Math.hypot(nx, ny, nz);
    nx /= l; ny /= l; nz /= l;
    const i = (y * W + x) * 4;
    out.data[i] = (nx * 0.5 + 0.5) * 255;
    out.data[i + 1] = (ny * 0.5 + 0.5) * 255;
    out.data[i + 2] = (nz * 0.5 + 0.5) * 255;
    out.data[i + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  normCache.set(img, t);
  return t;
}

/** A fine plaster / paint relief for plain walls and ceilings (no picture of its own). */
let plasterTex: THREE.Texture | null = null;
export function plasterNormal(): THREE.Texture | null {
  if (plasterTex || typeof document === 'undefined') return plasterTex;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#808080';
  g.fillRect(0, 0, S, S);
  let s = 11;
  const r = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  for (let i = 0; i < 9000; i++) { const v = 110 + r() * 40; g.fillStyle = `rgba(${v},${v},${v},0.35)`; const q = 1 + r() * 3; g.fillRect(r() * S, r() * S, q, q); }
  const base = new THREE.CanvasTexture(c);
  plasterTex = normalMapOf(base);
  return plasterTex;
}

/** A soft weave relief for fabrics without a texture (3.0 colours). */
let weaveTex: THREE.Texture | null = null;
export function weaveNormal(): THREE.Texture | null {
  if (weaveTex || typeof document === 'undefined') return weaveTex;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#7a7a7a';
  g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 4) for (let x = 0; x < S; x += 4) {
    const on = ((x + y) / 4) % 2 === 0;
    g.fillStyle = on ? '#a0a0a0' : '#5a5a5a';
    g.fillRect(x, y, on ? 4 : 3, on ? 3 : 4);
  }
  weaveTex = normalMapOf(new THREE.CanvasTexture(c));
  return weaveTex;
}

export type GlassType = 'clear' | 'frosted' | 'tinted' | 'textured' | 'colored' | 'reflective';

export const GLASS_TYPES: { v: GlassType; label: string }[] = [
  { v: 'clear', label: 'שקופה' },
  { v: 'frosted', label: 'חלבית' },
  { v: 'tinted', label: 'כהה' },
  { v: 'textured', label: 'מחוספסת' },
  { v: 'colored', label: 'צבעונית' },
  { v: 'reflective', label: 'רפלקטיבית' },
];

const glassCache = new Map<string, THREE.Material>();

let silver: THREE.Material | null = null;
/** 6.1: the glass of a mirror: one for all, so that it is known where the view needs what it mirrors (light/around.ts). */
export const mirrorGlass = (): THREE.Material => (silver ??= Object.assign(new THREE.MeshPhysicalMaterial({ color: '#dfe5e8', roughness: 0.02, metalness: 1 }), { name: 'mirror' }));

/**
 * Thin glass: what is behind it is seen through (normal blending), while the sky and the room are reflected on top
 * of it without being dimmed — strongly at grazing angles (Fresnel), faintly when looked at straight on.
 */
export function thinGlass(type: GlassType, tint = '#a9cde0'): THREE.Material {
  const key = `${type}|${tint}`;
  const hit = glassCache.get(key);
  if (hit) return hit;
  const P: Record<GlassType, { opacity: number; rough: number; color: string; metal: number; refl: number }> = {
    clear: { opacity: 0.06, rough: 0.02, color: '#e9f2f4', metal: 0, refl: 1 },
    frosted: { opacity: 0.78, rough: 0.55, color: '#eef2f3', metal: 0, refl: 0.5 },
    tinted: { opacity: 0.42, rough: 0.03, color: '#3a4448', metal: 0, refl: 1 },
    textured: { opacity: 0.55, rough: 0.35, color: '#e6eef0', metal: 0, refl: 0.7 },
    colored: { opacity: 0.35, rough: 0.04, color: tint, metal: 0, refl: 0.9 },
    reflective: { opacity: 0.55, rough: 0.04, color: '#8a9ba6', metal: 0.6, refl: 1.6 },
  };
  const p = P[type];
  const m = new THREE.MeshPhysicalMaterial({
    color: p.color, roughness: p.rough, metalness: p.metal, transparent: true, opacity: p.opacity,
    depthWrite: false, side: THREE.DoubleSide, envMapIntensity: p.refl, specularIntensity: 1, ior: 1.52,
  });
  m.premultipliedAlpha = true;
  m.userData.glass = type;
  if (p.opacity < 0.5) m.defines = { ...m.defines, CLEAR_GLASS: '' };
  m.onBeforeCompile = (sh) => {
    withLight(sh);
    // Keep reflections at full strength: colour × alpha + reflection, blended as premultiplied alpha.
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <opaque_fragment>', `
        float fres = pow(1.0 - clamp(dot(normalize(vViewPosition), -normal) * -1.0, 0.0, 1.0), 5.0);
        float a = clamp(diffuseColor.a + fres * 0.55, 0.0, 1.0);
        gl_FragColor = vec4(totalDiffuse * a + totalSpecular * (0.35 + 0.65 * fres) + totalEmissiveRadiance, a);`)
      .replace('#include <premultiplied_alpha_fragment>', '');
  };
  m.customProgramCacheKey = () => `thin-glass-6${roomKey()}`;
  glassCache.set(key, m);
  return m;
}

/** Insect screen mesh: a fine dark grid that lets most light through. */
let screenTex: THREE.Texture | null = null;
export function screenMaterial(color = '#2c3135', pleated = false): THREE.Material {
  if (!screenTex && typeof document !== 'undefined') {
    const S = 64;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, S, S);
    g.fillStyle = 'rgba(255,255,255,1)';
    for (let i = 0; i < S; i += 4) { g.fillRect(i, 0, 1, S); g.fillRect(0, i, S, 1); }
    screenTex = new THREE.CanvasTexture(c);
    screenTex.wrapS = screenTex.wrapT = THREE.RepeatWrapping;
  }
  const m = new THREE.MeshStandardMaterial({ color, alphaMap: screenTex, transparent: true, opacity: pleated ? 0.85 : 0.75, depthWrite: false, side: THREE.DoubleSide, roughness: 0.8, metalness: 0.2 });
  m.userData.screen = true;
  return m;
}
