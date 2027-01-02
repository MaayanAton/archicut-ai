// Contact shadows: GTAOPass of three.js with soft limits, and without grain in averaged pictures.
//
// The shader of three.js looks for surfaces around every point and takes each one whole as long as it is less than
// `thickness` nearer to the camera, and not at all when it is further. Where a surface in front crosses that distance
// the shadow ended in a sharp line: a dark patch at the foot of a dome, just where the edge of the flat roof in front
// of it is less than 90 cm away. Here the share of a surface fades out with its real distance from the point.
//
// It also looks in the same few directions in every frame, chosen by the pixel, so the average of many frames kept the
// dots of a single one. Here every frame of an average looks in other directions and at other distances.
import * as THREE from 'three';

/** From this part of `thickness` on a surface counts less and less, and at the whole of it not at all. */
const FULL_TO = 0.4;

/** What is changed in the shader of three.js: [the text, what comes instead, how many times it is there]. */
const CHANGES: readonly (readonly [string, string, number])[] = [
  ['uniform float thickness;', 'uniform float thickness;\n\t\tuniform vec3 uTurn;', 1],
  ['mix(1., 2. / float(j + 2), distanceFallOff)', `mix(1., 2. / float(j + 2), distanceFallOff) * (1. - smoothstep(${FULL_TO.toFixed(2)}, 1., length(viewDelta) / thickness))`, 2],
  ['vec2 noiseUv = vUv * resolution / noiseResolution;', 'vec2 noiseUv = vUv * resolution / noiseResolution + uTurn.xy;', 1],
  ['0., 0.5 + 0.5 * noiseTexel.w)', '0., (0.5 + 0.5 * noiseTexel.w) * uTurn.z)', 1],
];

/** Whether a shader has every place that is changed, as many times as expected (a test watches over new versions of three.js). */
export const knows = (shader: string) => CHANGES.every(([from, , n]) => shader.split(from).length - 1 === n);

/** Changes the material of a new GTAOPass, before it is used. A shader that is not the known one stays as it is. */
export function softContact(m: THREE.ShaderMaterial) {
  m.uniforms.uTurn = { value: new THREE.Vector3(0, 0, 1) };
  if (knows(m.fragmentShader)) m.fragmentShader = CHANGES.reduce((s, [from, to]) => s.split(from).join(to), m.fragmentShader);
}

/** The pattern of directions is 5 × 5 pixels: 25 frames bring every direction to every pixel. */
const SIDE = 5;

/** Frame k (1, 2, 3…) of an averaged picture, with its own directions; part: 0–1, its own distances. k = 0: a moving view, where the pattern stands still. */
export function turnContact(m: THREE.ShaderMaterial, k: number, part = 0.5) {
  const i = (k * 7) % (SIDE * SIDE);
  (m.uniforms.uTurn.value as THREE.Vector3).set((i % SIDE) / SIDE, Math.floor(i / SIDE) / SIDE, 0.8 + 0.4 * part);
}
