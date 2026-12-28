// 6.0: still water (pools, ponds, channels, fountains): a clear surface that reflects the sky (image-based light)
// with small moving ripples on its top. The ripples fade out with distance (no shimmer) and only move when the
// quality has wind; side faces of a water volume stay smooth.

import * as THREE from 'three';
import { withLight } from './light/attach';
import { roomKey } from './light/roomShader';
import { WIND_TIME } from './wind';

const cache = new Map<string, THREE.MeshPhysicalMaterial>();

/** Water of a colour and clearness (opacity 0.3 = a clear pool, 0.7 = a green pond). */
export function waterMaterial(color: string, opacity: number, moving: boolean): THREE.MeshPhysicalMaterial {
  const key = `${color}|${opacity}|${moving ? 1 : 0}`;
  let m = cache.get(key);
  if (m) return m;
  m = new THREE.MeshPhysicalMaterial({
    color, roughness: 0.04, metalness: 0, transparent: true, opacity, depthWrite: false,
    clearcoat: 0.8, clearcoatRoughness: 0.03, envMapIntensity: 1,
  });
  m.userData.water = true;
  m.userData.moving = moving;
  m.customProgramCacheKey = () => (moving ? 'water6-m' : 'water6') + roomKey();
  m.onBeforeCompile = (sh) => {
    withLight(sh);
    sh.uniforms.uWindT = WIND_TIME;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWatW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWatW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWatW;
        uniform float uWindT;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          // Sum of a few small waves (metres); their slope tilts the normal of the upward faces only.
          vec2 p = vWatW.xy / 1000.0;
          float t = ${moving ? 'uWindT' : '0.0'};
          vec2 g = vec2(0.0);
          g += 0.030 * vec2(1.0, 0.35) * cos(dot(p, vec2(5.1, 1.8)) + t * 1.9);
          g += 0.022 * vec2(-0.4, 1.0) * cos(dot(p, vec2(-2.3, 6.7)) + t * 2.4);
          g += 0.014 * vec2(0.8, 0.8) * cos(dot(p, vec2(11.0, 9.3)) - t * 3.1);
          g += 0.010 * vec2(1.0, -0.6) * cos(dot(p, vec2(17.0, -13.0)) + t * 3.7);
          float fade = clamp(1.3 - length(fwidth(p)) * 9.0, 0.0, 1.0);
          vec3 up = normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
          float top = smoothstep(0.6, 0.9, dot(normal, up));
          vec3 tilt = (viewMatrix * vec4(-g.x, -g.y, 0.0, 0.0)).xyz;
          normal = normalize(normal + tilt * fade * top * 2.2);
        }`);
  };
  cache.set(key, m);
  return m;
}
