// 6.1: what every lit material needs to know about the light of the project. three.js calls onBeforeCompile for each
// material: this is the default for all of them; materials with a shader of their own call withLight() themselves.

import * as THREE from 'three';
import { GLOW } from '../wind';
import './glow';

type Shader = { uniforms: Record<string, THREE.IUniform> };

export function withLight(sh: Shader): void { sh.uniforms.uGlow = GLOW; }

THREE.Material.prototype.onBeforeCompile = function (this: THREE.Material, sh: Shader) { if ((this as THREE.MeshStandardMaterial).isMeshStandardMaterial) withLight(sh); };
