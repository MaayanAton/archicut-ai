// 6.1: the light of the lamps as one sees it on their shades, globes and strips. It follows the time of day and the
// project's settings (strength and tone of all lamps) through one shared number, without touching the materials.

import * as THREE from 'three';
import { GLOW } from '../wind';

/** How much of a lit lamp's glow is left while the lamps are off by day. */
const OFF = 0.08;

THREE.ShaderChunk.emissivemap_pars_fragment += '\n#ifdef LAMP_GLOW\n\tuniform vec3 uGlow;\n#endif\n';
THREE.ShaderChunk.emissivemap_fragment += '\n#ifdef LAMP_GLOW\n\ttotalEmissiveRadiance *= uGlow;\n#endif\n';

/** A material that shines because a lamp is lit. */
export function lampGlow<T extends THREE.Material>(m: T): T { m.defines = { ...m.defines, LAMP_GLOW: '' }; return m; }
export const isLampGlow = (m: THREE.Material) => m.defines?.LAMP_GLOW !== undefined;

/**
 * The tone of all lamps: −1 much warmer … 1 much cooler, as a tint of their own colours that keeps their brightness.
 */
export function toneTint(t: number): [number, number, number] {
  const r = Math.exp(-0.28 * t), g = Math.exp(-0.02 * t), b = Math.exp(0.55 * t), l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return [r / l, g / l, b / l];
}

/** Sets how the lit parts of all lamps look now. on: 0 (off, by day) … 1; eye: how much brighter than outside the camera sees (in a dim room lamps that are off must not look lit). */
export function setGlow(on: number, power: number, tint: [number, number, number], eye = 1) {
  const off = OFF / eye, k = (off + (1 - off) * on) * power;
  GLOW.value = [tint[0] * k, tint[1] * k, tint[2] * k];
}
