// 6.1: draws the land around a project (land.ts): the far land as one net with pictures of its colours, kinds of ground
// and slopes, and the flat ground on which the project stands. Both take the same light and the same colours, so that no
// edge shows between them. The net and small pictures are there at once; the full pictures come from a worker.

import * as THREE from 'three';
import { SHEETS, type SheetId } from '../../surface/sheets';
import { alsoAwait, surfaceOf } from '../../surface/store';
import { SurfaceMaterial } from '../../surface/material';
import type { Look, Recipe } from '../../surface/compose';
import type { Resolved } from '../../materials/finish';
import { withHoles } from '../groundHoles';
import type { QualityMode } from '../quality';
import { LAND_LIGHT_GLSL, SKY_AIR_GLSL, SKY_UNIFORMS_GLSL, type SkyUniforms } from '../sky';
import type { Lawn } from './lawn';
import { grain, type Land, type LandPictures, type LandShape } from './land';
import LandWorker from './worker?worker&inline';

/**
 * For the end of a vertex shader: what lies on the land (a shadow) is drawn as if 1.5 % nearer, so that the unevenness of
 * the land does not swallow it. The same at every slope; an offset that grows with the slope would show a shadow that is
 * seen along itself through the walls before it.
 */
export const NEARER = 'gl_Position.z += projectionMatrix[3][3] == 0.0 ? projectionMatrix[3][2] * 0.015 : -2e-5;';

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
/** Fine structure of meadows, rock, woods and sand (made once). sharp: how clear it stays where the ground is seen at a flat angle. */
function grains(sharp?: number): THREE.DataArrayTexture {
  if (grainTex) {
    if (sharp && grainTex.anisotropy !== sharp) { grainTex.anisotropy = sharp; grainTex.needsUpdate = true; }
    return grainTex;
  }
  const n = 512, t = new THREE.DataArrayTexture(grain(n), n, n, 4);
  t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = sharp ?? 4;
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

/** landFine(): the fine structure of the ground at p (m) in two sizes: its shade, its slopes, and a second shade. w: shares of meadow, rock, tree tops and sand. */
const FINE_GLSL = /* glsl */ `
uniform sampler2DArray landGrain;
/** How uneven the grass is: 1 for a meadow, less for a lawn that is looked after; 0 = an even surface without any structure. */
uniform float landWild;
uniform vec2 landYard;
// Shade, slopes and second shade of one kind of ground: a is the picture in its small size, b in its large size.
#define GROUND(W, S, K) f += W * vec4(a.r * mix(1.0, b.r, K), (a.g - 1.0 + K * (0.8 * (b.g - 1.0) + 0.6 * (b.b - 1.0))) * S, (a.b - 1.0 + K * (0.8 * (b.b - 1.0) - 0.6 * (b.g - 1.0))) * S, a.a + b.a - 2.0);
#ifdef LAND_SIMPLE
// The simplest level: the small picture once in each size, read without the extra work for flat angles.
#define LAY(W, I, A, B, S, K) if (W > 0.01) { a = textureLod(landGrain, vec3(p / A, I), fine - log2(A)) * 2.0; b = textureLod(landGrain, vec3(q / B, I), fine - log2(B)) * 2.0; GROUND(W, S, K) }
#else
// Two copies of the small picture, turned and shifted, take turns from place to place: its repeats are not seen from above.
#define LAY(W, I, A, B, S, K) if (W > 0.01) { b = textureGrad(landGrain, vec3(q / B, I), qx / B, qy / B) * 2.0; s = smoothstep(0.85, 1.15, b.a); a = vec4(0.0); if (s < 0.99) a += (1.0 - s) * textureGrad(landGrain, vec3(p / A, I), px / A, py / A) * 2.0; if (s > 0.01) { c = textureGrad(landGrain, vec3(q / (A * 1.31) + 0.37, I), qx / (A * 1.31), qy / (A * 1.31)) * 2.0; a += s * vec4(c.r, 1.0 + 0.8 * (c.g - 1.0) + 0.6 * (c.b - 1.0), 1.0 + 0.8 * (c.b - 1.0) - 0.6 * (c.g - 1.0), c.a); } GROUND(W, S, K) }
#endif
vec4 landFine(vec2 p, vec4 w) {
  if (landWild < 0.01) return vec4(1.0, 0.0, 0.0, 0.0);
  vec2 q = vec2(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8), px = dFdx(p), py = dFdy(p);
  vec4 f = vec4(0.0), a, b, c;
#ifdef LAND_SIMPLE
  float fine = 9.0 + 0.25 * log2(max(dot(px, px), 1e-12)) + 0.25 * log2(max(dot(py, py), 1e-12));
#else
  vec2 qx = dFdx(q), qy = dFdy(q); float s;
#endif
  LAY(w.x, 0.0, 11.0, 83.0, 0.22, 0.8)
  LAY(w.y, 1.0, 47.0, 390.0, 0.95, 1.0)
  LAY(w.z, 2.0, 122.0, 870.0, 0.85, 0.8)
#ifdef LAND_TOWN
  // Bare ground in a town is asphalt and paving: it has a fine grain, without the ripples of sand.
  LAY(w.w, 3.0, 2.3, 37.0, 0.05, 0.15)
#else
  LAY(w.w, 3.0, 13.0, 170.0, 0.3, 0.3)
#endif
  return f;
}
/** The same close to the project, where the ground is looked after: more even up to landYard.x, and as wild as the rest from landYard.y on (m). */
vec4 landTame(vec4 f, vec2 p, float k) { return mix(vec4(1.0 + (f.x - 1.0) * k, f.yzw * k), f, smoothstep(landYard.x, landYard.y, length(p))); }
/** The second shade turns the colour a little (dry and fresh grass, trees of several kinds). */
vec3 landHue(vec4 f, vec4 w) { return mix(1.0, f.x, mix(1.0, landWild, w.x)) * (1.0 + (0.16 * w.x * landWild + 0.1 * w.z) * f.w * vec3(1.0, 0.35, -0.3)); }`;
/** What is left of the unevenness of the ground close to the project. */
const TAME = 0.4;
const wildOf = (kind: Turf, long: number) => (kind === 'plain' ? 0 : kind === 'grass' && long < 80 ? 0.5 : 1);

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
varying vec2 vGrid;
varying vec2 vAt;
varying vec4 vAir;
uniform sampler2D landCol;
uniform sampler2D landKind;
uniform sampler2D landSlope;
uniform sampler2D landTurf;
uniform vec4 landTurfK;
uniform vec2 landTurn;
uniform float landFog;
${SKY_UNIFORMS_GLSL}
${LAND_LIGHT_GLSL}
${FINE_GLSL}
void main() {
  vec4 c = texture2D(landCol, vGrid), k = texture2D(landKind, vGrid), w = vec4(max(0.0, 1.0 - k.r - k.g - k.b), k.rgb), f = landFine(vAt, w);
  // The blades (or grains) of the ground near the project go on here, until they are too small to be seen.
  vec3 turf = texture2D(landTurf, vec2(vAt.x * landTurn.x - vAt.y * landTurn.y, vAt.x * landTurn.y + vAt.y * landTurn.x) * landTurfK.a).rgb * landTurfK.rgb;
  vec3 N = normalize(vec3(-texture2D(landSlope, vGrid).xy - f.yz, 1.0));
  vec3 sun = vec3(landDir.x * landTurn.x + landDir.y * landTurn.y, landDir.y * landTurn.x - landDir.x * landTurn.y, landDir.z);
  // Leaves and blades catch light also when they do not face it.
  float up = max(sun.z, 0.0), lit = max(0.0, up + (dot(N, sun) - up) * mix(1.0, 0.7, w.x + w.z));
  vec3 albedo = c.rgb * landHue(f, w) * mix(vec3(1.0), turf, TURF);
  vec3 e = landSun * (lit + up * 0.12 * (1.0 - N.z)) + landSky * (0.55 + 0.45 * N.z) * k.a;
  gl_FragColor = vec4(landDim * landAir(albedo * e * 0.31830989, vAir.rgb, vAir.a * landFog), 1.0);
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
  /** The pictures and marks of the land (the water reads them too). */
  readonly uniforms: Record<string, THREE.IUniform>;
  /** Corner points: (na + 1) columns × (nr + 1) rows of u, v, height (m). */
  readonly net: Float32Array; readonly na: number; readonly nr: number;
  private mat: THREE.ShaderMaterial;
  private geos: THREE.BufferGeometry[] = [];
  private gone = false;

  constructor(land: Land, shape: LandShape, place: LandPlace, sky: SkyUniforms, fog: number, mode: QualityMode, turf: NearLand) {
    const L = LEVEL[mode], { na, nr } = L;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader: frag, defines: { TURF: turf.kind === 'grass' ? 'w.x' : 'w.w', ...(mode === 'performance' ? { LAND_SIMPLE: '' } : {}), ...(shape.kind === 'urban' || shape.kind === 'neighborhood' ? { LAND_TOWN: '' } : {}) },
      uniforms: { landTurf: { value: turf.map }, landTurfK: { value: new THREE.Vector4(...SHEETS[TURF[turf.kind].sheet].mean.map((v) => 1 / v), 1000 / TURF[turf.kind].size) }, ...sky, landCol: { value: null }, landKind: { value: null }, landSlope: { value: null }, landGrain: { value: grains() }, landWild: { value: turf.wild }, landYard: { value: new THREE.Vector2(0, 1) }, landTurn: { value: new THREE.Vector2(Math.cos(place.dir), Math.sin(place.dir)) }, landFog: { value: 1.6 / fog } },
    });
    this.uniforms = this.mat.uniforms;
    this.put(land.pictures(256, 160), 1);
    const net = land.net(na, nr), pos = new THREE.BufferAttribute(net, 3), grid = new Float32Array((na + 1) * (nr + 1) * 2);
    for (let i = 0, o = 0; i <= nr; i++) for (let j = 0; j <= na; j++) { grid[o++] = j / na; grid[o++] = i / nr; }
    this.net = net; this.na = na; this.nr = nr;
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

  /** Height (m) of the drawn land at a place: what stands on it must not float over its flat parts. */
  heightAt(u: number, v: number): number {
    const { net, na, nr } = this, W = na + 1, a = (((Math.atan2(v, u) / (2 * Math.PI)) % 1) + 1) % 1, j = Math.min(na - 1, Math.floor(a * na)), r = Math.hypot(u, v), at = (i: number, q: number) => Math.hypot(net[(i * W + q) * 3], net[(i * W + q) * 3 + 1]);
    let lo = 0, hi = nr;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at(m, j) <= r) lo = m; else hi = m; }
    // The two triangles of a field of the net share the corners a and d.
    const A = (lo * W + j) * 3, B = A + 3, C = ((lo + 1) * W + j) * 3, D = C + 3;
    const on = (p: number, q: number, s: number) => {
      const x1 = net[q] - net[p], y1 = net[q + 1] - net[p + 1], x2 = net[s] - net[p], y2 = net[s + 1] - net[p + 1], det = x1 * y2 - x2 * y1, x = u - net[p], y = v - net[p + 1], k = (x * y2 - x2 * y) / det, l = (x1 * y - x * y1) / det;
      return { inside: k >= -1e-3 && l >= -1e-3 && k + l <= 1.001, h: net[p + 2] + k * (net[q + 2] - net[p + 2]) + l * (net[s + 2] - net[p + 2]) };
    };
    const one = on(A, D, B), two = on(A, C, D);
    return one.inside ? one.h : two.inside ? two.h : net[A + 2];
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

/** What the ground around the project is: grass, sand, or an even neutral surface when no landscape is wanted. */
export type Turf = 'grass' | 'sand' | 'plain';
const TURF: Record<Turf, { sheet: SheetId; size: number; relief: number; rough: number }> = {
  grass: { sheet: 'grass', size: 2000, relief: 0.6, rough: 0.92 }, sand: { sheet: 'sand', size: 1800, relief: 0.6, rough: 0.9 }, plain: { sheet: 'stucco', size: 1200, relief: 0.8, rough: 0.95 },
};
/** The natural picture of a sheet, a few metres of it, without repeats that catch the eye. */
function turf(kind: Turf): Recipe {
  const t = TURF[kind], mean = SHEETS[t.sheet].mean, hex = `#${new THREE.Color(...mean).getHexString()}`, k = kind === 'plain' ? 0.5 : 1;
  const a: Look = { sheet: t.sheet, dye: 'tint', c1: hex, c2: hex, k: [k, k, k], relief: t.relief, rough: t.rough, uneven: 0.02, zoom: 1, blend: true, cloud: 0, from: hex };
  return { w: t.size, h: t.size, dx: 1, dy: 1, cut: { k: 'whole' }, a, gap: null, edge: { w: 0, drop: 0, ragged: 0, dark: 0 }, tone: 0, warm: 0, flat: false, tint: null, seed: 5 };
}

/** The flat ground around the project: its picture is used by the far land too, so that the one goes over into the other. */
export interface NearLand { mesh: THREE.Mesh<THREE.BufferGeometry, SurfaceMaterial>; kind: Turf; map: THREE.Texture; /** How uneven its grass is. */ wild: number; /** Its mean colour near the project. */ colour: THREE.Color }

/** Mean shade of a picture of fine structure in cells × cells parts. */
function shades(layer: number, cells: number): Float32Array {
  const d = grains().image.data as Uint8Array, n = grains().image.width, step = n / cells, out = new Float32Array(cells * cells);
  for (let y = 0; y < cells; y++) for (let x = 0; x < cells; x++) { let s = 0; for (let b = 0; b < step; b++) for (let a = 0; a < step; a++) s += d[(layer * n * n + (y * step + b) * n + x * step + a) * 4]; out[y * cells + x] = (s / (step * step)) / 127.5; }
  return out;
}

/** Seen from above for the blades of grass (meadow.ts): the colours of the flat ground, and how long its grass is (mm). */
function fromAbove(turn: { value: THREE.Vector2 }, yard: { value: THREE.Vector2 }, long: number, wild: number): THREE.ShaderMaterial {
  return withHoles(new THREE.ShaderMaterial({
    side: THREE.DoubleSide, vertexColors: true, uniforms: { base: { value: 0 }, part: { value: 0 }, landGrain: { value: grains() }, landWild: { value: wild }, landYard: yard, landTurn: turn },
    vertexShader: `#include <common>
uniform float base;
uniform vec2 landTurn;
varying float vZ;
varying vec3 vTone;
varying vec2 vLandAt;
void main() {
  vec3 transformed = position;
  vec4 w = modelMatrix * vec4(transformed, 1.0);
  vZ = (w.z - base) * 0.001; vTone = color;
  vLandAt = vec2(position.x * landTurn.x + position.y * landTurn.y, position.y * landTurn.x - position.x * landTurn.y) * 0.001;
  gl_Position = projectionMatrix * viewMatrix * w;
#include <worldpos_vertex>
}`,
    fragmentShader: `#include <common>
uniform float part;
varying float vZ;
varying vec3 vTone;
varying vec2 vLandAt;
${FINE_GLSL}
void main() {
  vec4 kind = vec4(1.0, 0.0, 0.0, 0.0), f = landTame(landFine(vLandAt, kind), vLandAt, ${TAME.toFixed(2)});
  // (The grass is mown close to the project.)
  float mown = mix(0.62, 1.0, smoothstep(landYard.x, landYard.y, length(vLandAt)));
  gl_FragColor = part < 0.5 ? vec4(vTone * landHue(f, kind), vZ) : vec4(${(long / 255).toFixed(4)} * mown * clamp(0.85 + 0.6 * f.w, 0.4, 1.45), 0.0, 0.0, 1.0);
}`,
  }));
}

/** The flat ground around the project, up to where the far land begins (radius: distance of that edge by direction, m). long: length of its grass, mm. */
export function nearLand(land: Land, place: LandPlace, sky: SkyUniforms, kind: Turf, fog: number, long: number, radius: (a: number) => number, mode: QualityMode = 'balanced'): NearLand {
  const NA = 192, NR = 72, n = NA * NR + 1, pos = new Float32Array(n * 3), at = new Float32Array(n * 2), cu = Math.cos(place.dir), su = Math.sin(place.dir);
  for (let i = 0, o = 1; i < NR; i++) for (let j = 0; j < NA; j++, o++) { const a = (j / NA) * 2 * Math.PI, r = radius(a) * ((i + 1) / NR) ** 1.25; at[o * 2] = Math.cos(a) * r; at[o * 2 + 1] = Math.sin(a) * r; }
  const colour = land.near(at), uv = new Float32Array(n * 2), { size, sheet } = TURF[kind], wild = wildOf(kind, long), edge = radius(Math.PI), yard = { value: kind === 'grass' ? new THREE.Vector2(edge * 0.5, edge * 1.05) : new THREE.Vector2(0, 0.01) };
  // The professional render reads the patches of the ground from its corner points, where the view reads them from a picture.
  const trace = new Float32Array(n * 3), sand = kind !== 'grass', A = shades(sand ? 3 : 0, 16), B = shades(sand ? 3 : 0, 64), cell = (t: Float32Array, k: number, x: number, y: number) => t[(((Math.floor(y * k) % k) + k) % k) * k + (((Math.floor(x * k) % k) + k) % k)];
  for (let i = 0; i < n; i++) {
    const u = at[i * 2], v = at[i * 2 + 1], x = (u * cu - v * su) * 1000, y = (u * su + v * cu) * 1000;
    pos[i * 3] = x; pos[i * 3 + 1] = y;
    uv[i * 2] = x / size; uv[i * 2 + 1] = y / size;
    const s = sand ? cell(A, 16, u / 13, v / 13) : cell(A, 16, u / 11, v / 11) * (0.2 + 0.8 * cell(B, 64, (u * 0.8 - v * 0.6) / 83, (u * 0.6 + v * 0.8) / 83));
    const z = Math.max(0, Math.min(1, (Math.hypot(u, v) - yard.value.x) / (yard.value.y - yard.value.x))), tame = TAME + (1 - TAME) * z * z * (3 - 2 * z);
    for (let k = 0; k < 3; k++) trace[i * 3 + k] = colour[i * 3 + k] * (1 + (s - 1) * wild * tame);
  }
  const ix: number[] = [];
  for (let j = 0; j < NA; j++) ix.push(0, 1 + j, 1 + ((j + 1) % NA));
  for (let i = 1; i < NR; i++) for (let j = 0; j < NA; j++) { const a = 1 + (i - 1) * NA + j, b = 1 + (i - 1) * NA + ((j + 1) % NA), c = a + NA, d = b + NA; ix.push(a, c, d, a, d, b); }
  const g = new THREE.BufferGeometry(), nor = new Float32Array(pos.length);
  for (let i = 2; i < nor.length; i += 3) nor[i] = 1;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  g.setIndex(ix);
  g.userData.traceColor = new THREE.BufferAttribute(trace, 3);
  const mean = SHEETS[sheet].mean, s = surfaceOf({ spec: { pattern: 'plain', color: '#808080', color2: '#808080' } } as unknown as Resolved, turf(kind))!;
  const m = new SurfaceMaterial(s, { vertexColors: true, color: new THREE.Color(1 / mean[0], 1 / mean[1], 1 / mean[2]), metalness: 0 });
  m.specularIntensity = 0; m.fog = false;
  // Far behind what stands on it: lines between the two do not flicker when they are seen from far away.
  m.polygonOffset = true; m.polygonOffsetFactor = 0; m.polygonOffsetUnits = 4;
  const turn = { value: new THREE.Vector2(cu, su) }, share = sand ? 'vec4(0.0, 0.0, 0.0, 1.0)' : 'vec4(1.0, 0.0, 0.0, 0.0)';
  // The structure of the ground is a lot of the work of a picture: at the simplest level it is read fewer times.
  const simple = mode === 'performance', small = grains(simple ? 2 : 4);
  if (simple) m.defines = { ...m.defines, LAND_SIMPLE: '' };
  m.more = {
    key: `land-${kind}`, patch: (sh) => {
      Object.assign(sh.uniforms, sky, { landGrain: { value: small }, landWild: { value: wild }, landYard: yard, landTurn: turn, landFog: { value: 1.6 / fog } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec2 vLandAt;\nvarying vec4 vLandAir;\nuniform vec2 landTurn;\n${SKY_UNIFORMS_GLSL}\n${SKY_AIR_GLSL}`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLandAt = vec2( position.x * landTurn.x + position.y * landTurn.y, position.y * landTurn.x - position.x * landTurn.y ) * 0.001;\n{ vec3 d = ( modelMatrix * vec4( position, 1.0 ) ).xyz - cameraPosition; float far = length( d ); vLandAir = vec4( skyHaze( d / far ), far ); }');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', `${SKY_UNIFORMS_GLSL}\n${LAND_LIGHT_GLSL}\nuniform float landFog;\nuniform vec2 landTurn;\nvarying vec2 vLandAt;\nvarying vec4 vLandAir;\n${FINE_GLSL}\nvoid main() {\n\tvec4 landF = landTame( landFine( vLandAt, ${share} ), vLandAt, ${TAME.toFixed(2)} );`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n\tdiffuseColor.rgb *= landHue( landF, ${share} );`)
        .replace('#include <clearcoat_normal_fragment_begin>', '\tnormal = normalize( normal - ( viewMatrix * vec4( landTurn * landF.y + vec2( - landTurn.y, landTurn.x ) * landF.z, 0.0, 0.0 ) ).xyz * 0.7 );\n#include <clearcoat_normal_fragment_begin>')
        // Open ground is lit by the whole sky, exactly as the far land is.
        .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n\tiblIrradiance = landSky; irradiance = vec3( 0.0 ); radiance = vec3( 0.0 );')
        // The same air as over the far land.
        .replace('#include <fog_fragment>', '\tgl_FragColor.rgb = landAir( gl_FragColor.rgb, vLandAir.rgb * landDim, vLandAir.a * landFog );');
    },
  };
  const mesh = new THREE.Mesh(g, withHoles(m));
  mesh.position.set(place.cx, place.cy, place.z - 30);
  mesh.receiveShadow = true;
  mesh.userData.ground = true;
  if (!sand) mesh.userData.lawn = { color: [0.08, 0.13, 0.035], length: long, cover: fromAbove(turn, yard, long, wild) } satisfies Lawn;
  mesh.name = 'near-ground';
  // What the ground within thirty metres throws back into the rooms (every ring of points stands for its own area).
  const around = [0, 0, 0];
  let area = 0;
  for (let i = 1; i < n; i++) { const r = Math.hypot(at[i * 2], at[i * 2 + 1]); if (r > 30) continue; const w = r ** 1.2; area += w; for (let k = 0; k < 3; k++) around[k] += trace[i * 3 + k] * w; }
  return { mesh, kind, map: s.map, wild, colour: area ? new THREE.Color(around[0] / area, around[1] / area, around[2] / area) : new THREE.Color(...mean) };
}
