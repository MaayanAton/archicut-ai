// 6.1: draws the land around a project (land.ts): the far land as one net with pictures of its colours, kinds of ground
// and slopes, and the flat ground on which the project stands. Both take the same light and the same colours, so that no
// edge shows between them. The net and small pictures are there at once; the full pictures come from a worker.

import * as THREE from 'three';
import { SHEETS } from '../../surface/sheets';
import { alsoAwait, surfaceOf } from '../../surface/store';
import { SurfaceMaterial } from '../../surface/material';
import type { Look, Recipe } from '../../surface/compose';
import type { Resolved } from '../../materials/finish';
import { withHoles } from '../groundHoles';
import type { QualityMode } from '../quality';
import { LAND_LIGHT_GLSL, SKY_AIR_GLSL, SKY_UNIFORMS_GLSL, type SkyUniforms } from '../sky';
import { grain, type Land, type LandPictures, type LandShape } from './land';
import LandWorker from './worker?worker&inline';

/** Where the land stands: the middle of the project and its ground level (mm), and the direction of the main view (radians). */
export interface LandPlace { cx: number; cy: number; z: number; dir: number }

/** Size of the pictures, and steps of the net around the project and towards the horizon. */
const LEVEL: Record<QualityMode, { w: number; h: number; na: number; nr: number; sharp: number }> = {
  performance: { w: 768, h: 320, na: 480, nr: 100, sharp: 2 }, balanced: { w: 1536, h: 640, na: 960, nr: 150, sharp: 4 },
  high: { w: 2560, h: 1024, na: 1536, nr: 200, sharp: 8 }, pro: { w: 2560, h: 1024, na: 1536, nr: 200, sharp: 8 },
};
const PARTS = 12;

/** From places on the land (m) to the world (mm). */
export function landMatrix(p: LandPlace): THREE.Matrix4 {
  return new THREE.Matrix4().makeTranslation(p.cx, p.cy, p.z).multiply(new THREE.Matrix4().makeRotationZ(p.dir)).multiply(new THREE.Matrix4().makeScale(1000, 1000, 1000));
}

let grainTex: THREE.DataArrayTexture | null = null;
/** Fine structure of meadows, rock, woods and sand (made once). */
function grains(): THREE.DataArrayTexture {
  if (grainTex) return grainTex;
  const n = 512, t = new THREE.DataArrayTexture(grain(n), n, n, 4);
  t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  t.needsUpdate = true;
  return (grainTex = t);
}

function picture(data: Uint8Array<ArrayBuffer> | Uint16Array<ArrayBuffer>, w: number, h: number, kind: 'colour' | 'plain' | 'slope', sharp: number): THREE.DataTexture {
  const t = kind === 'slope' ? new THREE.DataTexture(data, w, h, THREE.RGFormat, THREE.HalfFloatType) : new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  if (kind === 'colour') t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = sharp;
  t.needsUpdate = true;
  return t;
}

const vert = /* glsl */ `
precision highp float;
attribute vec2 grid;
varying vec2 vGrid;
varying vec2 vAt;
varying vec4 vAir;
${SKY_UNIFORMS_GLSL}
${SKY_AIR_GLSL}
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vec3 d = w.xyz - cameraPosition;
  float far = length(d);
  vGrid = grid; vAt = position.xy;
  vAir = vec4(skyHaze(d / far), far);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const frag = /* glsl */ `
precision highp float;
precision highp sampler2DArray;
varying vec2 vGrid;
varying vec2 vAt;
varying vec4 vAir;
uniform sampler2D landCol;
uniform sampler2D landKind;
uniform sampler2D landSlope;
uniform sampler2DArray landGrain;
uniform vec2 landTurn;
uniform float landFog;
${SKY_UNIFORMS_GLSL}
${LAND_LIGHT_GLSL}
void main() {
  vec4 c = texture2D(landCol, vGrid), k = texture2D(landKind, vGrid);
  vec2 s = texture2D(landSlope, vGrid).xy, p = vAt, q = vec2(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8);
  vec2 px = dFdx(p), py = dFdy(p), qx = dFdx(q), qy = dFdy(q);
  float grass = max(0.0, 1.0 - k.r - k.g - k.b);
  // The fine structure of every kind of ground, in two sizes: its shade, its slopes, and a second shade.
  vec4 f = vec4(0.0), a, b;
  #define LAY(W, I, A, B, S) if (W > 0.01) { a = textureGrad(landGrain, vec3(p / A, I), px / A, py / A) * 2.0; b = textureGrad(landGrain, vec3(q / B, I), qx / B, qy / B) * 2.0; f += W * vec4(a.r * b.r, (a.g + 0.8 * b.g + 0.6 * b.b - 2.4) * S, (a.b - 0.6 * b.g + 0.8 * b.b - 1.2) * S, a.a + b.a - 2.0); }
  LAY(grass, 0.0, 11.0, 83.0, 0.55)
  LAY(k.r, 1.0, 47.0, 390.0, 0.95)
  LAY(k.g, 2.0, 122.0, 870.0, 0.85)
  LAY(k.b, 3.0, 13.0, 170.0, 0.35)
  vec3 N = normalize(vec3(-s - f.yz, 1.0));
  vec3 sun = vec3(landDir.x * landTurn.x + landDir.y * landTurn.y, landDir.y * landTurn.x - landDir.x * landTurn.y, landDir.z);
  float n = dot(N, sun), veg = grass + k.g;
  // Leaves and blades catch light also when they do not face it.
  float lit = mix(max(n, 0.0), max(n + 0.28, 0.0) / 1.28, veg * 0.7) * smoothstep(-0.02, 0.05, sun.z);
  vec3 albedo = c.rgb * f.x * (1.0 + (0.16 * grass + 0.1 * k.g) * f.w * vec3(1.0, 0.35, -0.3));
  vec3 e = landSun * lit + landSky * (0.55 + 0.45 * N.z) * k.a + landSun * max(sun.z, 0.0) * 0.05;
  gl_FragColor = vec4(landAir(albedo * e * 0.31830989, vAir.rgb, vAir.a * landFog), 1.0);
}`;

let worker: Worker | null = null, jobs = 0;
/** The full pictures, from a worker. */
function fullPictures(shape: LandShape, w: number, h: number): Promise<LandPictures> {
  worker ??= new LandWorker();
  const me = worker;
  jobs++;
  return new Promise<LandPictures>((ok, no) => {
    // Answers come in the order of the questions; each listener takes the first one that is its own.
    const mine = (e: MessageEvent) => { const d = e.data as LandPictures & { error?: string }; if (d.error) { done(); no(new Error(d.error)); } else if (d.w === w && d.h === h) { done(); ok(d); } };
    const bad = (e: Event) => { done(); no(e); };
    const done = () => { me.removeEventListener('message', mine); me.removeEventListener('error', bad); if (!--jobs) setTimeout(() => { if (!jobs && worker === me) { me.terminate(); worker = null; } }, 4000); };
    me.addEventListener('message', mine); me.addEventListener('error', bad);
    me.postMessage({ shape, w, h });
  });
}

/** The far land. */
export class FarLand {
  readonly group = new THREE.Group();
  /** Average colour of the land (for the ground under the horizon and the light it throws back). */
  readonly colour = new THREE.Color();
  /** Called when the full pictures are there. */
  onReady: (() => void) | null = null;
  private mat: THREE.ShaderMaterial;
  private geos: THREE.BufferGeometry[] = [];
  private gone = false;

  constructor(land: Land, shape: LandShape, place: LandPlace, sky: SkyUniforms, fog: number, mode: QualityMode) {
    const L = LEVEL[mode], { na, nr } = L;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader: frag,
      uniforms: { ...sky, landCol: { value: null }, landKind: { value: null }, landSlope: { value: null }, landGrain: { value: grains() }, landTurn: { value: new THREE.Vector2(Math.cos(place.dir), Math.sin(place.dir)) }, landFog: { value: 1.6 / fog } },
    });
    this.put(land.pictures(256, 160), 1);
    const pos = new THREE.BufferAttribute(land.net(na, nr), 3), grid = new Float32Array((na + 1) * (nr + 1) * 2);
    for (let i = 0, o = 0; i <= nr; i++) for (let j = 0; j <= na; j++) { grid[o++] = j / na; grid[o++] = i / nr; }
    const at = new THREE.BufferAttribute(grid, 2), m = landMatrix(place), step = na / PARTS;
    for (let k = 0; k < PARTS; k++) {
      const ix = new Uint32Array(step * nr * 6);
      let o = 0;
      // From near to far, so that hidden ground is not coloured in vain.
      for (let i = 0; i < nr; i++) for (let j = k * step; j < (k + 1) * step; j++) { const a = i * (na + 1) + j, b = a + 1, c = a + na + 1, d = c + 1; ix[o++] = a; ix[o++] = d; ix[o++] = b; ix[o++] = a; ix[o++] = c; ix[o++] = d; }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', pos); g.setAttribute('grid', at);
      g.setIndex(new THREE.BufferAttribute(ix, 1));
      const box = new THREE.Box3(), v = new THREE.Vector3();
      for (let i = 0; i <= nr; i += 5) for (let j = k * step; j <= (k + 1) * step; j += 4) box.expandByPoint(v.fromBufferAttribute(pos, i * (na + 1) + j));
      g.boundingBox = box.expandByScalar(30); g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const mesh = new THREE.Mesh(g, this.mat);
      mesh.matrixAutoUpdate = false; mesh.matrix.copy(m); mesh.name = 'far-land';
      this.geos.push(g); this.group.add(mesh);
    }
    if (typeof Worker !== 'undefined') alsoAwait(fullPictures(shape, L.w, L.h).then((p) => { if (!this.gone) { this.put(p, L.sharp); this.onReady?.(); } }, (e) => console.warn('land', e)));
  }

  private put(p: LandPictures, sharp: number) {
    const u = this.mat.uniforms;
    for (const [k, t] of [['landCol', picture(p.col, p.w, p.h, 'colour', sharp)], ['landKind', picture(p.kind, p.w, p.h, 'plain', sharp)], ['landSlope', picture(p.slope, p.w, p.h, 'slope', sharp)]] as const) { (u[k].value as THREE.Texture | null)?.dispose(); u[k].value = t; }
    const lin = (v: number) => (v <= 10 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4), c = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < p.w * p.h * 4; i += 4 * 61) { for (let k = 0; k < 3; k++) c[k] += lin(p.col[i + k]); n++; }
    this.colour.setRGB(c[0] / n, c[1] / n, c[2] / n);
  }

  dispose() {
    this.gone = true;
    for (const g of this.geos) g.dispose();
    for (const k of ['landCol', 'landKind', 'landSlope']) (this.mat.uniforms[k].value as THREE.Texture | null)?.dispose();
    this.mat.dispose();
    this.group.clear();
  }
}

// ------------------------------------------------------------------ the ground on which the project stands

export type Turf = 'grass' | 'sand';
const TURF: Record<Turf, { size: number; relief: number; rough: number }> = { grass: { size: 2000, relief: 0.6, rough: 0.92 }, sand: { size: 1800, relief: 0.6, rough: 0.9 } };
/** The natural picture of a sheet, a few metres of it, without repeats that catch the eye. */
function turf(kind: Turf): Recipe {
  const t = TURF[kind], mean = SHEETS[kind].mean, hex = `#${new THREE.Color(...mean).getHexString()}`;
  const a: Look = { sheet: kind, dye: 'tint', c1: hex, c2: hex, k: [1, 1, 1], relief: t.relief, rough: t.rough, uneven: 0.02, zoom: 1, blend: true, cloud: 0, from: hex };
  return { w: t.size, h: t.size, dx: 1, dy: 1, cut: { k: 'whole' }, a, gap: null, edge: { w: 0, drop: 0, ragged: 0, dark: 0 }, tone: 0, warm: 0, flat: false, tint: null, seed: 5 };
}

/** The flat ground around the project, up to where the far land begins (radius: distance of that edge by direction, m). */
export function nearLand(land: Land, place: LandPlace, sky: SkyUniforms, kind: Turf, radius: (a: number) => number): THREE.Mesh<THREE.BufferGeometry, THREE.Material> {
  const NA = 192, NR = 72, pos = new Float32Array((NA * NR + 1) * 3), at = new Float32Array((NA * NR + 1) * 2), cu = Math.cos(place.dir), su = Math.sin(place.dir);
  for (let i = 0, o = 1; i < NR; i++) for (let j = 0; j < NA; j++, o++) { const a = (j / NA) * 2 * Math.PI, r = radius(a) * ((i + 1) / NR) ** 1.25; at[o * 2] = Math.cos(a) * r; at[o * 2 + 1] = Math.sin(a) * r; }
  const colour = land.near(at), uv = new Float32Array(at.length), size = TURF[kind].size;
  for (let i = 0; i < at.length / 2; i++) {
    const x = (at[i * 2] * cu - at[i * 2 + 1] * su) * 1000, y = (at[i * 2] * su + at[i * 2 + 1] * cu) * 1000;
    pos[i * 3] = x; pos[i * 3 + 1] = y;
    uv[i * 2] = x / size; uv[i * 2 + 1] = y / size;
  }
  const ix: number[] = [];
  for (let j = 0; j < NA; j++) ix.push(0, 1 + j, 1 + ((j + 1) % NA));
  for (let i = 1; i < NR; i++) for (let j = 0; j < NA; j++) { const a = 1 + (i - 1) * NA + j, b = 1 + (i - 1) * NA + ((j + 1) % NA), c = a + NA, d = b + NA; ix.push(a, c, d, a, d, b); }
  const g = new THREE.BufferGeometry(), nor = new Float32Array(pos.length);
  for (let i = 2; i < nor.length; i += 3) nor[i] = 1;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  g.setIndex(ix);
  const mean = SHEETS[kind].mean, m = new SurfaceMaterial(surfaceOf({ spec: { pattern: 'plain', color: '#808080', color2: '#808080' } } as unknown as Resolved, turf(kind)), { vertexColors: true, color: new THREE.Color(1 / mean[0], 1 / mean[1], 1 / mean[2]), metalness: 0 });
  m.specularIntensity = 0;
  // Far behind what stands on it: lines between the two do not flicker when they are seen from far away.
  m.polygonOffset = true; m.polygonOffsetFactor = 0; m.polygonOffsetUnits = 4;
  m.more = {
    key: 'land', patch: (sh) => {
      sh.uniforms.landSky = sky.landSky;
      // Open ground is lit by the whole sky, exactly as the far land is.
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform vec3 landSky;\nvoid main() {').replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n\tiblIrradiance = landSky; irradiance = vec3( 0.0 ); radiance = vec3( 0.0 );');
    },
  };
  const mesh = new THREE.Mesh(g, withHoles(m));
  mesh.position.set(place.cx, place.cy, place.z - 30);
  mesh.receiveShadow = true;
  mesh.userData.ground = true;
  mesh.name = 'near-ground';
  return mesh;
}
