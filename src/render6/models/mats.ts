// 6.0: materials of a furniture item for its detailed 3D model: the item's own slots (with their 4.0 / 5.0 finishes)
// and fixed looks (chrome, black metal, white ceramic, leaves...). Items without materials (3.0) get a material that
// fits their catalogue kind (fabric, wood, lacquer, stone, metal) in their own colours.

import * as THREE from 'three';
import type { Furniture } from '../../building/types';
import { furn, partColor, type PartColor } from '../../building/furniture';
import { itemLightColor, slotFinish } from '../../building/model';
import { mat } from '../../materials/catalog';
import { finishMaterial, finishRepeat } from '../../materials/three';
import { richFinish, type FinishLike } from '../../materials/finish';
import { thinGlass } from '../pbr';
import { lampGlow } from '../light/glow';

const cache = new Map<string, THREE.Material>();
const repOf = new WeakMap<THREE.Material, { w: number; h: number }>();

function phys(key: string, make: () => THREE.MeshPhysicalMaterial, rep = { w: 1000, h: 1000 }): THREE.Material {
  let m = cache.get(key);
  if (!m) { m = make(); cache.set(key, m); repOf.set(m, rep); m.userData.rep = rep; }
  return m;
}

/** Upholstery and bed linen in one colour. */
export const fabricMat = (color: string, rough = 0.92): THREE.Material => fromFinish({ material: rough > 0.94 ? 'linen' : 'fabric', color, rough });
export const lacquerMat = (color: string, rough = 0.32) => phys(`lac|${color}|${rough}`, () => new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.15 }));
export const matteMat = (color: string, rough = 0.75) => phys(`mat|${color}|${rough}`, () => new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: 0 }));
export const metalMat = (color: string, rough = 0.28) => phys(`met|${color}|${rough}`, () => new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: 0.92 }));
export const ceramicMat = (color = '#f7f7f5') => phys(`cer|${color}`, () => new THREE.MeshPhysicalMaterial({ color, roughness: 0.12, metalness: 0, clearcoat: 0.9, clearcoatRoughness: 0.05 }));
/** Marks a thin material that lets part of the light through (used by the professional render of 6.1). */
const thin = <T extends THREE.Material>(m: T, kind: 'leaf' | 'shade'): T => { m.userData[kind] = true; return m; };
export const leafMat = (color = '#4f7d3a') => phys(`leaf|${color}`, () => thin(new THREE.MeshPhysicalMaterial({ color, roughness: 0.55, metalness: 0, side: THREE.DoubleSide, sheen: 0.3, sheenColor: new THREE.Color('#d8f0b0'), sheenRoughness: 0.5 }), 'leaf'));
export const soilMat = () => matteMat('#4a3828', 1);
export const glowMat = (color: string, power = 1) => phys(`glow|${color}|${power}`, () => lampGlow(new THREE.MeshPhysicalMaterial({ color, emissive: new THREE.Color(color), emissiveIntensity: 2.2 * power, roughness: 0.4, transmission: 0 })));
/** 6.1: fire and embers: they glow whenever they burn, whatever the lamps do. */
export const emberMat = (color: string, power = 1) => phys(`ember|${color}|${power}`, () => new THREE.MeshPhysicalMaterial({ color, emissive: new THREE.Color(color), emissiveIntensity: 2.2 * power, roughness: 0.4 }));
export const shadeMat = (color: string, lit: boolean) => phys(`shade|${color}|${lit}`, () => lampGlow(thin(new THREE.MeshPhysicalMaterial({ color, roughness: 0.85, sheen: 0.5, sheenColor: new THREE.Color('#ffffff'), emissive: new THREE.Color(lit ? '#ffcf8a' : '#000000'), emissiveIntensity: lit ? 0.55 : 0, side: THREE.DoubleSide }), 'shade')));
export const screenMat = () => phys('screen', () => new THREE.MeshPhysicalMaterial({ color: '#0b0d10', roughness: 0.08, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02 }));
export const mirrorMat = () => phys('mirror', () => new THREE.MeshPhysicalMaterial({ color: '#dfe5e8', roughness: 0.02, metalness: 1 }));
export const waterMat = () => phys('water', () => new THREE.MeshPhysicalMaterial({ color: '#7fb6d9', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.6, depthWrite: false }));

/** 6.1: brushed stainless steel, polished steel, black glass of appliances, cast iron, and a dim display. */
export const steelMat = (color = '#c9cdd1') => fromFinish(richFinish('nickel-brushed', color));
export const polishedMat = () => metalMat('#dfe3e7', 0.1);
export const blackGlassMat = () => phys('black-glass', () => new THREE.MeshPhysicalMaterial({ color: '#0a0b0d', roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03 }));
export const ironMat = () => matteMat('#1d1f21', 0.62);
export const displayMat = (color = '#bfe3ff') => phys(`display|${color}`, () => new THREE.MeshPhysicalMaterial({ color: '#101418', emissive: new THREE.Color(color), emissiveIntensity: 0.7, roughness: 0.3 }));

/** Repeat size (mm) of a material's texture, for the model's texture coordinates. */
export const matRepeat = (m: THREE.Material) => repOf.get(m) ?? (m.userData.rep as { w: number; h: number } | undefined) ?? { w: 1000, h: 1000 };

/** A material from a finish, remembering its repeat size. */
function fromFinish(f: FinishLike): THREE.Material {
  const m = finishMaterial(f);
  if (!repOf.has(m)) { const { w, h } = finishRepeat(f), r = { w, h }; repOf.set(m, r); m.userData.rep = r; }
  return m;
}

/** Look of a 3.0 item's slot from the item's catalogue material. */
function legacy(kind: string, color: string, slot: number): THREE.Material {
  switch (kind) {
    case 'fabric': return slot === 2 && color.toLowerCase() === '#a9784a' ? fromFinish(richFinish('fw-oak', color)) : fabricMat(color);
    case 'wood': return fromFinish(richFinish('fw-oak', color));
    case 'lacquer': return lacquerMat(color);
    case 'metal': return metalMat(color, 0.35);
    case 'stone': return fromFinish(richFinish('sl-granite-gray', color));
    case 'ceramic': case 'ceramic-white': return ceramicMat(color);
    case 'glass': return thinGlass('clear', color);
    case 'plant': return leafMat(color);
    default: return matteMat(color, 0.6);
  }
}

export interface ItemMats {
  slot(n: 1 | 2 | 3): THREE.Material;
  /** Colour of a slot (for shades and glows). */
  color(n: 1 | 2 | 3): string;
  fixed(c: PartColor): THREE.Material;
  lampOn: boolean;
  /** Strength of the item's light, 0…1 (0 when off). */
  lampDim: number;
  lampColor: string;
  /** The item's slot has a fabric (sofa cushions are soft only when the slot is a fabric). */
  isFabric(n: 1 | 2 | 3): boolean;
  /** 6.1: the item's slot is wood (drawn as boards where that is how it is built). */
  isWood(n: 1 | 2 | 3): boolean;
  /** 6.1: the catalogue material of a slot (null = plain, as in 3.0). */
  material(n: 1 | 2 | 3): string | null;
  /** 6.1: the same as a finish. */
  finish(n: 1 | 2 | 3): FinishLike | null;
}

export function itemMats(f: Furniture): ItemMats {
  const item = furn(f.kind);
  const lampOn = !!item.light && (f.light?.on ?? true);
  const slots = new Map<number, THREE.Material>();
  const color = (n: 1 | 2 | 3) => partColor(n, f.color, f.color2, f.color3);
  return {
    lampOn,
    lampDim: lampOn ? f.light?.dim ?? 1 : 0,
    lampColor: lampOn ? itemLightColor(f) : '#d9d5cc',
    color,
    slot(n) {
      let m = slots.get(n);
      if (!m) {
        const c = color(n);
        const fin = slotFinish(f, n, c);
        m = fin ? fromFinish(fin) : legacy(item.material, c, n);
        slots.set(n, m);
      }
      return m;
    },
    isFabric(n) {
      const fin = slotFinish(f, n, color(n));
      if (!fin) return item.material === 'fabric' && !(n === 2 && /wood|oak/.test(f.material));
      return /^(cu-|fab|velvet|linen|cotton|wool|boucle|leather|suede|chenille)/.test(fin.material) || /fabric|curtain/.test(fin.material);
    },
    material: (n) => slotFinish(f, n, color(n))?.material ?? null,
    finish: (n) => slotFinish(f, n, color(n)) ?? null,
    isWood(n) {
      const fin = slotFinish(f, n, color(n));
      return fin ? /wood/.test(mat(fin.material).cat) : item.material === 'wood';
    },
    fixed(c) {
      switch (c) {
        case 'metal': return metalMat('#a8aeb4', 0.3);
        case 'steel': return metalMat('#d4d8dc', 0.18);
        case 'steel2': return metalMat('#b4bac0', 0.35);
        case 'gold': return metalMat('#d2ad62', 0.25);
        case 'dark': return matteMat('#2f3338', 0.5);
        case 'white': return ceramicMat('#fbfbfa');
        case 'light': return fabricMat('#f1efe9');
        case 'glass': return thinGlass('clear');
        case 'leaf': return leafMat();
        case 'soil': return soilMat();
        case 'water': return waterMat();
        case 'lamp': return lampOn ? (item.light?.fire ? emberMat : glowMat)(itemLightColor(f)) : matteMat('#e8e4da', 0.5);
        default: return this.slot(c as 1 | 2 | 3);
      }
    },
  };
}
