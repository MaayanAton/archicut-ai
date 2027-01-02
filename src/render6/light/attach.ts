// 6.1: what every lit material needs to know about the light of the project. three.js calls onBeforeCompile for each
// material: this is the default for all of them; materials with a shader of their own call withLight() themselves and
// add roomKey() to their name.

import * as THREE from 'three';
import { GLOW } from '../wind';
import './glow';
import { ROOM, roomKey, rooms } from './roomShader';

type Shader = { uniforms: Record<string, THREE.IUniform>; fragmentShader: string };

export function withLight(sh: Shader): void {
  // (Also without this light: three.js keeps one list of values for all programs of a material, the one that was made
  // last. A program that was prepared ahead would then miss its pictures, and nothing would be drawn with it.)
  Object.assign(sh.uniforms, ROOM, { uGlow: GLOW });
  if (!rooms.on) return;
  if (!sh.fragmentShader.startsWith('#define ROOM_LIGHT')) sh.fragmentShader = `#define ROOM_LIGHT\n${sh.fragmentShader}`;
}

THREE.Material.prototype.onBeforeCompile = function (this: THREE.Material, sh: Shader) { if ((this as THREE.MeshStandardMaterial).isMeshStandardMaterial) withLight(sh); };
THREE.Material.prototype.customProgramCacheKey = function (this: THREE.Material) { return this.onBeforeCompile.toString() + ((this as THREE.MeshStandardMaterial).isMeshStandardMaterial ? roomKey() : ''); };
