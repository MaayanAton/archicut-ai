// 6.1: the sea, lakes and rivers of a landscape. The water shows the ground through it where it is shallow, mirrors the
// sky and the hills behind it, glitters under the sun or the moon as rough water does, and breaks at the shore.

import * as THREE from 'three';
import type { QualityMode } from '../quality';
import { LAND_LIGHT_GLSL, SKY_FN_GLSL, SKY_UNIFORMS_GLSL, type SkyUniforms } from '../sky';
import type { Land, LandShape } from './land';
import { FarLand, landMatrix, type LandPlace } from './view';
import { waveLayer, wavePicture, wavesGlsl } from './waves';

interface Kind { deep: [number, number, number]; dim: [number, number, number]; waves: [number, number, number][]; base: number; surf: number; foam: number }
/** deep: share of light that deep water gives back; dim: how much of the light is lost per metre; waves: size (m), direction (degrees from the view), slope. */
const SEA: Kind = { deep: [0.0035, 0.02, 0.04], dim: [0.42, 0.075, 0.045], waves: [[93, 196, 0.05], [41, 168, 0.06], [17.3, 205, 0.07], [6.7, 158, 0.085], [2.6, 190, 0.09]], base: 0.004, surf: 0, foam: 1 };
const KINDS: Partial<Record<LandShape['kind'], Kind>> = {
  sea: SEA, med: { ...SEA, deep: [0.0025, 0.021, 0.05], dim: [0.4, 0.06, 0.03] },
  beach: { ...SEA, deep: [0.004, 0.024, 0.042], dim: [0.4, 0.085, 0.06], surf: 1 },
  lake: { deep: [0.008, 0.018, 0.016], dim: [0.55, 0.3, 0.36], waves: [[41, 200, 0.008], [17.3, 160, 0.016], [6.7, 215, 0.03], [2.6, 172, 0.045], [1.1, 190, 0.05]], base: 0.0006, surf: 0, foam: 0 },
  river: { deep: [0.014, 0.021, 0.013], dim: [0.7, 0.42, 0.55], waves: [[41, 88, 0.006], [17.3, 97, 0.014], [6.7, 74, 0.026], [2.6, 101, 0.04], [1.1, 90, 0.05]], base: 0.0008, surf: 0, foam: 0.25 },
};

/** For every direction: height of the skyline over the water and its distance, and where the land behind the water begins (m). */
function skyline(net: Float32Array, na: number, nr: number, level: number): THREE.DataTexture {
  const n = 512, raw: [number, number, number][] = [], out = new Float32Array(n * 4);
  for (let k = 0; k < n; k++) {
    const j = Math.round((k / n) * na);
    let shore = 0, tan = 0, high = 0, far = 3000;
    for (let i = 0; i <= nr; i++) {
      const o = (i * (na + 1) + j) * 3, r = Math.hypot(net[o], net[o + 1]), h = net[o + 2] - level;
      if (h < 0) { if (r < 2500) shore = r; continue; }
      const away = Math.max(60, r - shore * 0.5);
      if (r > shore && h / away > tan) { tan = h / away; high = h; far = r; }
    }
    // Where the water goes on to the horizon there is nothing to mirror but the sky.
    raw.push([shore > 2300 ? 0 : high, far, shore > 0 ? shore : 200]);
  }
  // Without jumps from one direction to the next, which would draw lines on the water.
  const N = 9;
  for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) { let s = 0, w = 0; for (let i = -N; i <= N; i++) { const g = Math.exp(-((i / (N * 0.45)) ** 2)); s += raw[(k + i + n) % n][c] * g; w += g; } out[k * 4 + c] = s / w; }
  const t = new THREE.DataTexture(out, n, 1, THREE.RGBAFormat, THREE.FloatType);
  t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}
/** Read between two directions (the graphics card does not mix float pictures by itself). */
const SKYLINE_GLSL = /* glsl */ `
uniform sampler2D skyline;
vec4 ridge(vec2 q) { float x = atan(q.y, q.x) * 81.4873309 + 511.5; int i = int(floor(x)); return mix(texelFetch(skyline, ivec2(i & 511, 0), 0), texelFetch(skyline, ivec2((i + 1) & 511, 0), 0), fract(x)); }`;

const vert = /* glsl */ `
varying vec2 vAt;
varying vec3 vHaze;
varying vec3 vEye;
${SKY_UNIFORMS_GLSL}
${SKY_FN_GLSL.slice(0, SKY_FN_GLSL.indexOf('float sky_hash'))}
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vAt = position.xy; vEye = w.xyz - cameraPosition;
  vHaze = skyHaze(normalize(vec3(vEye.xy, 0.0) + vec3(1e-3, 0.0, 0.0)));
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const frag = (layers: number) => /* glsl */ `
precision highp float;
varying vec2 vAt;
varying vec3 vHaze;
varying vec3 vEye;
uniform sampler2D landCol;
uniform sampler2DArray landGrain;
uniform vec4 landRows;
uniform vec3 landEdge;
uniform vec2 landTurn;
uniform float landFog;
uniform vec3 deep;
uniform vec3 dimming;
uniform vec2 shore;
${SKY_UNIFORMS_GLSL}
${SKY_FN_GLSL}
${LAND_LIGHT_GLSL}
${SKYLINE_GLSL}
${wavesGlsl(layers)}
/** Where a place (m) lies in the pictures of the land. */
vec2 landGrid(vec2 p) {
  float r = max(length(p), 1.0), c = p.x / r, r0 = (c > 0.02 ? min(landEdge.x, landEdge.y / c) : landEdge.x) * landEdge.z, ra = landRows.z, rb = landRows.w, t;
  if (r <= ra) t = landRows.x * log(r / r0) / log(ra / r0);
  else if (r >= rb) t = landRows.y + (1.0 - landRows.y) * log(r / rb) / log(24000.0 / rb);
  else {
    float L = log(rb / ra), k = sqrt((r - ra) / (rb - ra));
    for (int i = 0; i < 3; i++) { float e = ra * exp(L * k); k -= (0.5 * (e + ra + (rb - ra) * k * k) - r) / (0.5 * e * L + (rb - ra) * k + 1e-3); }
    t = landRows.x + clamp(k, 0.0, 1.0) * (landRows.y - landRows.x);
  }
  return vec2(atan(p.y, p.x) * 0.15915494, t);
}
vec2 toLand(vec2 d) { return vec2(d.x * landTurn.x + d.y * landTurn.y, d.y * landTurn.x - d.x * landTurn.y); }
void main() {
  float far = length(vEye);
  // A strip of water seen exactly from its side has no numbers to go by; one such dot would spoil the light of the whole scene.
  if (!(far < 1e12)) discard;
  vec3 dir = vEye / far, sun = vec3(toLand(landDir.xy), landDir.z), V = -vec3(toLand(dir.xy), dir.z);
  vec4 g = texture2D(landCol, landGrid(vAt));
  float depth = g.a * 16.0;
  // Waves get lower over shallow ground.
  vec4 w = waves(vAt, time);
  float calm = mix(0.35, 1.0, smoothstep(0.1, 2.5, depth));
  vec3 N = normalize(vec3(-w.xy * calm, 1.0));
  float rough = w.z * calm * calm + 0.0004, foam = 0.0;
  // White water: lines of breakers that run up a beach, and froth around rocks.
  if (shore.x + shore.y > 0.01 && depth < 4.0) {
    vec4 f1 = texture(landGrain, vec3(vAt / 7.3 + vec2(time * 0.02, 0.0), 2.0)), f2 = texture(landGrain, vec3(vAt.yx / 19.7 - vec2(0.0, time * 0.013), 2.0)), f3 = texture(landGrain, vec3(vAt / 61.0, 0.0));
    float web = clamp(1.25 - f1.r * 1.5, 0.0, 1.0) * 0.65 + clamp(1.25 - f2.r * 1.5, 0.0, 1.0) * 0.45, slow = f3.a;
    if (shore.x > 0.0) {
      float x = depth * 13.3, ph = x / 13.0 + time / 6.5 + slow * 2.6 + f2.a * 0.35, k = floor(ph), q = ph - k, live = fract(sin(k * 91.7) * 437.5);
      float line = smoothstep(0.0, 0.05, q) * exp(-q * 5.0) * smoothstep(3.0, 1.6, depth) * smoothstep(0.03, 0.3, depth) * (0.45 + 0.55 * live);
      N = normalize(N + vec3(0.32 * smoothstep(0.9, 1.0, q) * smoothstep(3.2, 1.2, depth), 0.0, 0.0));
      foam += line * (0.35 + 1.4 * web) + exp(-q * 1.6) * web * 0.35 * smoothstep(1.7, 0.4, depth);
    }
    foam += shore.y * (0.25 + web) * smoothstep(0.62 + 0.45 * sin(time * 0.7 + slow * 18.0) * 0.5, 0.0, depth - 0.25 * f2.a) * (0.5 + 0.7 * slow);
    foam = clamp(foam, 0.0, 1.0);
  }
  float c = max(dot(N, V), 0.02), s = sqrt(rough * 0.5), up = max(landDir.z, 0.0);
  // The mean mirror strength of rough water, and the part of the sky (or of the hills) that its visible sides mirror.
  float F = 0.02 + 0.98 * pow(1.0 - c, 5.0 * exp(-2.69 * s)) / (1.0 + 22.7 * s * sqrt(s));
  vec3 R = reflect(-V, N);
  R.z = abs(R.z) + 1.5 * s;
  R = normalize(R);
  vec3 mirror = skyColor(vec3(R.x * landTurn.x - R.y * landTurn.y, R.x * landTurn.y + R.y * landTurn.x, R.z), false);
#ifdef HILLS
  {
    vec2 h = normalize(R.xy), q = vAt + h * 800.0;
    vec4 l = ridge(q);
    q = vAt + h * max(60.0, l.y - dot(vAt, h));
    l = ridge(q);
    float away = max(60.0, length(q - vAt)), tilt = l.x / away, e = R.z / max(length(R.xy), 1e-4), blurred = 0.01 + 1.2 * s;
    float cover = l.x > 0.0 ? smoothstep(tilt + blurred, tilt - blurred, e) : 0.0;
    if (cover > 0.001) {
      vec3 hill = textureLod(landCol, landGrid(normalize(q) * mix(l.z + 25.0, l.y, clamp(e / max(tilt, 1e-4), 0.0, 1.0))), 2.0).rgb;
      hill = landAir(hill * (landSun * (0.25 + 0.6 * up) + landSky * 0.75) * 0.31830989, vHaze, away * 1000.0 * landFog);
      mirror = mix(mirror, hill, cover);
    }
  }
#endif
  // Light that comes back out of the water: from the ground while it is shallow, from the water itself where it is deep.
  vec3 light = (landSun * up * 0.95 + landSky * 0.9) * 0.31830989, clear = exp(-dimming * depth * (1.0 + 1.0 / max(V.z, 0.35)));
  vec3 body = light * (g.rgb * clear + deep * (1.0 + 0.5 * w.w) * (1.0 - clear));
  // Glitter: how many of the little faces throw the light of the sun into the eye.
  vec3 H = normalize(V + sun);
  vec2 t = H.xy / max(H.z, 1e-3) + N.xy / N.z * -1.0;
  float p = exp(-dot(t, t) / rough) / (3.14159265 * rough), hv = max(dot(H, V), 0.0), f = 0.02 + 0.98 * pow(1.0 - hv, 5.0);
  vec3 glint = landSun * f * p / (4.0 * max(V.z, 0.03) * pow(H.z, 4.0)) * smoothstep(0.0, 0.03, sun.z) * smoothstep(0.0, 0.12, V.z / (V.z + 0.02) * 0.4 + sun.z);
  vec3 col = mix(body, mirror, F) + min(glint, vec3(40.0)) * (1.0 - foam);
  col = mix(col, light * 0.82, foam);
  gl_FragColor = vec4(landDim * landAir(col, vHaze, far * landFog), 1.0);
}`;

/** The water of a landscape, or null when it has none. */
export function farWater(land: Land, shape: LandShape, place: LandPlace, sky: SkyUniforms, fog: number, mode: QualityMode, far: FarLand): { mesh: THREE.Mesh; dispose(): void } | null {
  const k = KINDS[shape.kind];
  if (land.water === null || !k) return null;
  const RINGS = [0.5, 1, 2, 4, 8, 16, 40, 120, 400, 1400].map((r) => r * shape.r0), NA = 96, pos = [0, 0, land.water], ix: number[] = [];
  RINGS.forEach((r, i) => { for (let j = 0; j < NA; j++) { const a = (j / NA) * 2 * Math.PI; pos.push(Math.cos(a) * r, Math.sin(a) * r, land.water!); const p = 1 + i * NA + j, q = 1 + i * NA + ((j + 1) % NA); if (i) ix.push(p - NA, p, q, p - NA, q, q - NA); else ix.push(0, p, q); } });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix);
  const simple = mode === 'performance', set = simple ? k.waves.slice(0, 3) : k.waves, line = skyline(far.net, far.na, far.nr, land.water);
  const m = new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag(set.length), defines: simple ? {} : { HILLS: '' },
    uniforms: {
      ...sky, landCol: far.uniforms.landCol, landGrain: far.uniforms.landGrain, landTurn: far.uniforms.landTurn, landFog: { value: 1.6 / fog },
      skyline: { value: line }, landRows: { value: new THREE.Vector4(...land.spread) }, landEdge: { value: new THREE.Vector3(shape.r0, Math.min(shape.r0 * 0.9, shape.plateau), 0.94) },
      deep: { value: new THREE.Vector3(...k.deep) }, dimming: { value: new THREE.Vector3(...k.dim) }, shore: { value: new THREE.Vector2(k.surf, k.foam) },
      waveMap: { value: wavePicture() }, waveSet: { value: set.map(([size, dir, slope]) => waveLayer(size, (dir * Math.PI) / 180, slope)) },
      // The waves that are left out at the simplest level still roughen the water.
      waveBase: { value: k.base + k.waves.slice(set.length).reduce((s, x) => s + x[2] ** 2, 0) },
    },
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.matrixAutoUpdate = false; mesh.matrix.copy(landMatrix(place)); mesh.frustumCulled = false; mesh.name = 'far-water';
  return { mesh, dispose() { g.dispose(); m.dispose(); line.dispose(); } };
}
