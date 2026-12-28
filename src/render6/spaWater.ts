// 6.1: the water of a spa tub: clear water that gets deeper in colour towards the foot well, boils up over the jets with
// real relief, carries foam made of small bubble cells, and glows from its under-water lamps when it is dark. A layer
// of loose bubbles moves on the surface. Positions are in the item's own frame, so the water moves with the tub.

import * as THREE from 'three';
import { withLight } from './light/attach';
import { roomKey } from './light/roomShader';
import { NIGHT, WIND_TIME } from './wind';

const NOISE = `
float spH(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float spN(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(spH(i), spH(i + vec3(1, 0, 0)), f.x), mix(spH(i + vec3(0, 1, 0)), spH(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(spH(i + vec3(0, 0, 1)), spH(i + vec3(1, 0, 1)), f.x), mix(spH(i + vec3(0, 1, 1)), spH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// Height of the surface above rest, metres (p in metres, jet 0…1, t in seconds).
float spZ(vec2 p, float jet, float t) {
  float calm = 0.0016 * sin(p.x * 9.0 + t * 2.1) + 0.0013 * sin(p.y * 11.0 - t * 1.7 + p.x * 4.0);
  return calm + jet * ((spN(vec3(p * 10.0, t * 1.9)) - 0.4) * 0.034 + (spN(vec3(p * 26.0, t * 3.1)) - 0.5) * 0.012);
}
`;

export interface SpaWaterLook {
  color: string;
  /** 0 = calm, 1 = strong bubbles. */
  bubbles: number;
  /** Colour of the lamps under the water, and their strength 0…1 (0 = off). */
  glow: string;
  power: number;
  moving: boolean;
}

const cache = new Map<string, THREE.Material>();

/** The surface. Its geometry carries aDepth (0 over the seats … 1 over the foot well) and aJet (0…1 near a jet). */
export function spaWaterMaterial(o: SpaWaterLook): THREE.Material {
  const key = `w|${o.color}|${o.bubbles}|${o.glow}|${o.power}|${o.moving}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const m = new THREE.MeshPhysicalMaterial({ color: o.color, roughness: 0.04, metalness: 0, transparent: true, opacity: 1, depthWrite: false, clearcoat: 0.6, clearcoatRoughness: 0.03 });
  m.userData = { water: true, moving: o.moving && o.bubbles >= 0, spa: { ...o } };
  const still = { value: 3.7 };
  m.customProgramCacheKey = () => `spa-water${roomKey()}`;
  m.onBeforeCompile = (sh) => {
    withLight(sh);
    Object.assign(sh.uniforms, { uSpT: o.moving ? WIND_TIME : still, uSpNight: NIGHT, uSpB: { value: o.bubbles }, uSpGlow: { value: new THREE.Color(o.glow).multiplyScalar(o.power) } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aDepth;\nattribute float aJet;\nvarying vec2 vSp;\nvarying vec2 vSpK;\nuniform float uSpT;\nuniform float uSpB;\n${NOISE}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSp = position.xy / 1000.0;\nvSpK = vec2(aDepth, aJet * uSpB);\ntransformed.z += spZ(vSp, vSpK.y, uSpT) * 1000.0;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vSp;\nvarying vec2 vSpK;\nuniform float uSpT;\nuniform float uSpNight;\nuniform vec3 uSpGlow;\nuniform mat3 normalMatrix;\n${NOISE}
// Distance to the nearest of a layer of moving points: the cells are the bubbles of the foam.
float spCell(vec2 p, float t) {
  vec2 i = floor(p), f = fract(p); float d = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 o = 0.5 + 0.4 * sin(t * 2.0 + 6.2831 * vec2(spH(vec3(i + g, 1.0)), spH(vec3(i + g, 2.0))));
    d = min(d, length(g + o - f));
  }
  return d;
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float spJ = vSpK.y, spD = vSpK.x;
        float spPatch = 0.62 * spN(vec3(vSp * 6.0 + vec2(uSpT * 0.17, -uSpT * 0.12), uSpT * 0.6)) + 0.38 * spN(vec3(vSp * 15.0, uSpT * 1.1));
        float spCover = smoothstep(0.72 - 0.56 * spJ, 1.02 - 0.34 * spJ, spPatch + 0.12 * spJ) * smoothstep(0.02, 0.2, spJ);
        // The cells are seen from near; further away they melt into an even froth.
        float spFar = clamp(1.6 - length(fwidth(vSp)) * 170.0, 0.0, 1.0);
        vec2 spQ = vSp + 0.012 * vec2(spN(vec3(vSp * 31.0, 1.0)) - 0.5, spN(vec3(vSp * 31.0, 9.0)) - 0.5);
        float spBig = mix(0.5, smoothstep(0.7, 0.12, spCell(spQ * 41.0, uSpT)), spFar), spSmall = mix(0.5, smoothstep(0.62, 0.15, spCell(spQ * 97.0 + 5.0, uSpT * 1.4)), spFar);
        float spFoam = clamp(spCover * (0.5 + 0.28 * spBig + 0.26 * spSmall), 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.93, 0.95), smoothstep(0.0, 0.5, spFoam));
        diffuseColor.a = mix(mix(0.1, 0.22, spD), 0.9, spFoam);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.42, spFoam);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          float e = 0.004, h0 = spZ(vSp, spJ, uSpT);
          vec2 g = vec2(spZ(vSp + vec2(e, 0.0), spJ, uSpT) - h0, spZ(vSp + vec2(0.0, e), spJ, uSpT) - h0) / e;
          g += spCover * 0.35 * vec2(spBig - 0.5, spSmall - 0.5);
          normal = normalize(normalMatrix * vec3(-g, 1.0));
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uSpGlow * uSpNight * (0.3 + 0.25 * spD + 0.55 * spFoam);')
      .replace('#include <opaque_fragment>', 'diffuseColor.a = mix(diffuseColor.a, 1.0, 0.85 * pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 4.0));\n#include <opaque_fragment>');
  };
  cache.set(key, m);
  return m;
}

/**
 * The colour of the water itself: a layer that filters what is seen through it (more over the foot well than over the
 * seats), drawn just before the surface. Mixing a colour on top would make clear water look milky.
 */
export function spaTintMaterial(color: string): THREE.Material {
  const key = `t|${color}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const m = new THREE.ShaderMaterial({
    uniforms: { c: { value: new THREE.Color(color) } },
    vertexShader: 'attribute float aDepth;\nvarying float vD;\nvoid main() { vD = aDepth; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 c;\nvarying float vD;\nvoid main() { gl_FragColor = vec4(mix(vec3(1.0), c, mix(0.42, 0.86, vD)), 1.0); }',
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
  });
  m.userData = { tint: true };
  cache.set(key, m);
  return m;
}

/** Loose bubbles on the surface: each swells up near a jet, drifts and bursts. */
export function spaBubbles(o: SpaWaterLook, list: { x: number; y: number; r: number; dx: number; dy: number; at: number }[], z: number): THREE.Mesh | null {
  if (!list.length) return null;
  const base = new THREE.IcosahedronGeometry(1, 2);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', base.getAttribute('position'));
  g.setAttribute('normal', base.getAttribute('position'));
  g.instanceCount = list.length;
  g.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((q) => [q.x, q.y, q.at, q.r])), 4));
  g.setAttribute('aD', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((q) => [q.dx, q.dy])), 2));
  const R = Math.max(...list.map((q) => Math.hypot(q.x, q.y))) + 300;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), R);
  const key = `b|${o.moving}|${o.glow}|${o.power}`;
  let m = cache.get(key);
  if (!m) {
    const pm = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.03, metalness: 0, transparent: true, opacity: 1, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.02 });
    pm.userData = { moving: o.moving, bubbles: true };
    const still = { value: 3.7 };
    pm.customProgramCacheKey = () => `spa-bubbles${roomKey()}`;
    pm.onBeforeCompile = (sh) => {
      withLight(sh);
      Object.assign(sh.uniforms, { uSpT: o.moving ? WIND_TIME : still, uSpNight: NIGHT, uSpGlow: { value: new THREE.Color(o.glow).multiplyScalar(o.power) } });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec4 aB;\nattribute vec2 aD;\nuniform float uSpT;\n${NOISE}`)
        .replace('#include <begin_vertex>', `float spL = fract(uSpT * (0.22 + 0.4 * fract(aB.z * 7.13)) + aB.z);
          float spS = aB.w * smoothstep(0.0, 0.3, spL) * (1.0 - smoothstep(0.94, 1.0, spL));
          vec2 spC = aB.xy + aD * spL;
          vec3 transformed = position * spS + vec3(spC, spZ(spC / 1000.0, 0.8, uSpT) * 1000.0 + spS * 0.2);`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uSpNight;\nuniform vec3 uSpGlow;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uSpGlow * uSpNight * 0.5;')
        .replace('#include <opaque_fragment>', 'diffuseColor.a = mix(0.1, 0.85, pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 1.6));\n#include <opaque_fragment>');
    };
    m = pm;
    cache.set(key, m);
  }
  const mesh = new THREE.Mesh(g, m);
  mesh.position.z = z;
  mesh.renderOrder = 3;
  return mesh;
}
