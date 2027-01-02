// 6.1: the few materials that all houses, cars and streets of a neighbourhood share. The colours are in the corners of the
// meshes, so a whole street is drawn with a handful of calls.

import * as THREE from 'three';
import { resolveFinish, richFinish } from '../materials/finish';
import { roofKind, type RoofKind } from '../materials/roofTile';
import { tileMaterial, v6 } from '../materials/three';
import { lampGlow } from '../render6/light/glow';
import { thinGlass } from '../render6/pbr';
import { waterMaterial } from '../render6/water';
import { SurfaceMaterial } from '../surface/material';
import { recipeOf, tintOf } from '../surface/recipes';
import { surfaceOf } from '../surface/store';
import type { Stuff } from './mesh';
import { windowPictures } from './windows';

export interface TownMat { mat: THREE.Material; /** Size of its picture, mm. */ w: number; h: number; /** Has colours in the corners. */ colors: boolean; shadow: boolean }
const kept = new Map<string, TownMat>();

/** A material of the catalogue whose colour comes from the mesh: dyed where its picture is grey, toned where it has colours. */
function dyed(id: string): TownMat {
  const r = resolveFinish(richFinish(id)), recipe = recipeOf(r)!, m = new SurfaceMaterial(surfaceOf(r, recipe), { vertexColors: true, metalness: 0 }, !v6.lite);
  if (recipe.tint) { const t = tintOf('#ffffff'); m.color.setRGB(t[0], t[1], t[2], THREE.LinearSRGBColorSpace); }
  return { mat: m, w: recipe.w, h: recipe.h, colors: true, shadow: true };
}
const plain = (o: THREE.MeshPhysicalMaterialParameters): TownMat => ({ mat: new THREE.MeshPhysicalMaterial({ vertexColors: true, ...o }), w: 1000, h: 1000, colors: true, shadow: true });

function make(stuff: Stuff, roof: RoofKind): TownMat {
  if (stuff.startsWith('lamp:')) {
    // A lamp that its owner set: a glass that is off, or another colour and strength.
    const [, color, dim] = stuff.split(':'), off = color === 'off', m = new THREE.MeshPhysicalMaterial({ color: off ? '#dcd8cf' : '#fbf6ea', roughness: 0.45, ...(off ? {} : { emissive: new THREE.Color(color), emissiveIntensity: 2.2 * (0.25 + 0.75 * Number(dim)) }) });
    if (!off) lampGlow(m);
    return { mat: m, w: 1000, h: 1000, colors: false, shadow: false };
  }
  switch (stuff as Exclude<Stuff, `lamp:${string}`>) {
    case 'plaster': return dyed('shlicht');
    case 'stone': return dyed('stone-cladding');
    case 'wood': return dyed('wood-cladding');
    case 'timber': return dyed('fw-natural');
    case 'gravel': return dyed('concrete');
    case 'roof': return dyed(`roof-${roof}`);
    case 'tiles': { const t = tileMaterial(richFinish(`roof-${roof}`))!; return { mat: t.mat, w: t.w, h: t.h, colors: true, shadow: true }; }
    case 'flat': return plain({ roughness: 0.55 });
    case 'metal': return plain({ roughness: 0.46, metalness: 0.8 });
    case 'gloss': return plain({ roughness: 0.07, ior: 1.7 });
    case 'glow': return { ...plain({ vertexColors: false, color: '#ffdca8', emissive: new THREE.Color('#ffdca8'), emissiveIntensity: 2.6, roughness: 0.4 }), colors: false };
    case 'lamp': { const m = new THREE.MeshPhysicalMaterial({ color: '#fbf6ea', emissive: new THREE.Color('#ffd7a1'), emissiveIntensity: 2.2, roughness: 0.45 }); lampGlow(m); return { mat: m, w: 1000, h: 1000, colors: false, shadow: false }; }
    case 'glass': { const g = thinGlass('clear'); return { mat: g, w: 1000, h: 1000, colors: false, shadow: false }; }
    case 'haze': { const m = new THREE.MeshPhysicalMaterial({ color: '#2b2d30', roughness: 0.6, transparent: true, opacity: 0.24, depthWrite: false }); return { mat: m, w: 1000, h: 1000, colors: false, shadow: false }; }
    case 'cloth': return dyed('linen');
    case 'earth': return dyed('soil');
    case 'sand': return dyed('sand');
    case 'fire': return { mat: new THREE.MeshPhysicalMaterial({ color: '#ff7a1f', emissive: new THREE.Color('#ff7a1f'), emissiveIntensity: 1.9, roughness: 0.5 }), w: 1000, h: 1000, colors: false, shadow: false };
    case 'water': return { mat: waterMaterial('#6d9dab', 0.5, true), w: 1000, h: 1000, colors: false, shadow: false };
    case 'spray': return { mat: new THREE.MeshPhysicalMaterial({ color: '#eef6f9', roughness: 0.22, transparent: true, opacity: 0.5, depthWrite: false }), w: 1000, h: 1000, colors: false, shadow: false };
    case 'own': return plain({ roughness: 0.6 }); // (only when the piece has no finish of its own)
    case 'window': {
      // Double glazing: four faces that mirror the sky, over the picture of the room behind it.
      const p = windowPictures(v6.texPx > 256 ? 1024 : 512), m = new THREE.MeshPhysicalMaterial({ map: p?.day ?? null, color: p ? '#ffffff' : '#30363c', emissiveMap: p?.night ?? null, emissive: new THREE.Color(p ? '#ffffff' : '#000000'), emissiveIntensity: 1.1, roughness: 0.05, ior: 2.2 });
      if (p) lampGlow(m);
      return { mat: m, w: 1, h: 1, colors: false, shadow: true };
    }
  }
}

/** The material of a kind of surface at the present look of all materials (see v6). */
export function townMaterial(stuff: Stuff, roof: RoofKind = 'marseille'): TownMat {
  const key = `${stuff}|${stuff === 'roof' || stuff === 'tiles' ? roof : ''}|${v6.lite}|${v6.sceneEnv}|${stuff === 'window' ? v6.texPx > 256 : ''}`;
  let m = kept.get(key);
  if (!m) { m = make(stuff, roofKind(`roof-${roof}`) ? roof : 'marseille'); kept.set(key, m); }
  return m;
}
