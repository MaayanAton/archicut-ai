// 6.1: the trees of a landscape. They are the plants of the garden (plants/): the nearest ones stand there as they are, the
// others as pictures of them, taken from eight sides and two heights when the landscape is made, which turn to the eye,
// take the light of the hour and throw their shadow on the land. One drawing call for all, one more for their shadows.

import * as THREE from 'three';
import { rng } from '../noise';
import { leafMaterial, leavesHere, LEAF, LEAF_TOP, woodMaterial } from '../plants/leaves';
import { paintOf, plantShapes, type PlantKind, type PlantSize, type Shapes } from '../plants/plants';
import { alsoAwait } from '../../surface/store';
import type { QualityMode } from '../quality';
import { LAND_LIGHT_GLSL, SKY_AIR_GLSL, SKY_UNIFORMS_GLSL, type SkyUniforms } from '../sky';
import type { Land } from './land';
import { landMatrix, type FarLand, type LandPlace } from './view';
import { SHADE } from '../wideShadow';

const size = (dia: number, h: number, trunkH: number, trunkD: number): PlantSize => ({ dia, h, trunkH, trunkD });
/** Usual sizes of grown trees, mm. */
const GROWN: Partial<Record<PlantKind, PlantSize>> = {
  round: size(7600, 10500, 2500, 380), oak: size(11000, 11500, 2700, 620), conifer: size(5800, 16500, 900, 430), pine: size(8600, 12500, 6800, 430), olive: size(5200, 5000, 1300, 430),
  cypress: size(1900, 12500, 400, 300), poplar: size(3600, 17000, 1700, 400), date: size(6800, 10500, 8200, 420), willow: size(9500, 9500, 2200, 560), ficus: size(9500, 9000, 2200, 650),
  jacaranda: { ...size(8600, 9000, 2600, 380), paint: paintOf('#8f78c4', '#ffffff') }, citrus: size(3500, 3500, 700, 190), shrub: size(2300, 1800, 0, 0), oleander: { ...size(2600, 2400, 0, 0), paint: paintOf('#5f7d42', '#5f7d42') },
};

/** What grows in a landscape: kinds with their shares in woods and alone on open ground, and how many (at the full density). */
export interface Growth { woods?: [PlantKind, number][]; lone?: [PlantKind, number][]; many: number; alone: number; /** Trees that stand on the flat ground around the project. */ close: number; reach?: number }

const FRAMES = 8;
const CELL: Record<QualityMode, number> = { performance: 96, balanced: 160, high: 224, pro: 224 };
/** Trees that stand there as real plants. */
export const REAL: Record<QualityMode, number> = { performance: 0, balanced: 22, high: 44, pro: 44 };
/** Heights from which the pictures are taken (radians). */
const LOW = 0.06, HIGH = 0.62;

// ------------------------------------------------------------------ the pictures

const bakeMat = (leaves: boolean, normals: boolean) => new THREE.ShaderMaterial({
  side: THREE.DoubleSide, uniforms: { map: { value: LEAF.map } }, vertexColors: true,
  vertexShader: 'varying vec2 vUv2; varying vec3 vN; varying vec3 vC; void main() { vUv2 = uv; vN = mat3(modelMatrix) * normal; vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D map; varying vec2 vUv2; varying vec3 vN; varying vec3 vC;
void main() {
  ${leaves ? `vec4 t = texture2D(map, vUv2); if (t.a < 0.5) discard; vec3 c = t.rgb * vC * ${LEAF_TOP.toFixed(1)};` : 'vec3 c = vC;'}
  gl_FragColor = vec4(${normals ? 'normalize(vN) * 0.5 + 0.5' : 'c'}, 1.0);
}`,
});

interface Pictures { colour: THREE.WebGLRenderTarget; normal: THREE.WebGLRenderTarget }
/** What is on one picture: a plant, or a piece of wood with several; width and height in m. */
interface Subject { frame: THREE.Vector2; plants: { shape: Shapes; x: number; y: number; size: number; turn: number }[] }
/** Width of a piece of wood that stands far away as one picture (m). */
const PIECE = 25;

/** The pictures of a landscape: one for every kind, and last a piece of its woods. */
function subjects(kinds: PlantKind[], shapes: Shapes[], woods: [PlantKind, number][] | undefined, seed: number): Subject[] {
  const out: Subject[] = kinds.map((k, i) => ({ frame: new THREE.Vector2((GROWN[k]!.dia * 1.16) / 1000, (GROWN[k]!.h * 1.05) / 1000), plants: [{ shape: shapes[i], x: 0, y: 0, size: 1, turn: 0 }] }));
  if (!woods) return out;
  const R = rng(seed + 77), plants: Subject['plants'] = [];
  let top = 0;
  for (let i = 0; i < 9; i++) {
    const k = choose(woods, R()), a = i * 2.39996, r = PIECE * 0.4 * Math.sqrt((i + 0.3) / 9) * 1000, size = 0.78 + 0.4 * R();
    plants.push({ shape: shapes[kinds.indexOf(k)], x: Math.cos(a) * r, y: Math.sin(a) * r, size, turn: R() * 6.28 });
    top = Math.max(top, (GROWN[k]!.h * size) / 1000);
  }
  return [...out, { frame: new THREE.Vector2(PIECE * 1.2, top * 1.04), plants }];
}

/** What the pictures are drawn with: kept for every renderer, so that the next landscape does not prepare it again. */
interface Kit { mats: THREE.ShaderMaterial[][]; small: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> }
const KITS = new WeakMap<THREE.WebGLRenderer, Kit>();
function kitOf(r: THREE.WebGLRenderer): Kit {
  let k = KITS.get(r);
  if (k) return k;
  // The large pictures are made smaller with the mean of all their points (clear air counts as nothing: the colours are premultiplied).
  const small = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms: { map: { value: null }, lod: { value: 0 } },
    vertexShader: 'varying vec2 vUv2; void main() { vUv2 = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform sampler2D map; uniform float lod; varying vec2 vUv2; void main() { gl_FragColor = textureLod(map, vUv2, lod); }',
  }));
  small.frustumCulled = false;
  KITS.set(r, k = { mats: [[bakeMat(true, false), bakeMat(false, false)], [bakeMat(true, true), bakeMat(false, true)]], small: small });
  return k;
}

/** Photographs every subject from all sides: a row of FRAMES pictures for each of the two heights. */
async function photograph(r: THREE.WebGLRenderer, list: Subject[], cell: number, alive: () => boolean): Promise<Pictures | null> {
  const big = Math.min(4096, cell * 4 * FRAMES) / FRAMES, W = cell * FRAMES, H = cell * 2 * list.length;
  const target = (w: number, h: number, srgb: boolean, depth: boolean) => { const t = new THREE.WebGLRenderTarget(w, h, { depthBuffer: depth, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); if (srgb) t.texture.colorSpace = THREE.SRGBColorSpace; return t; };
  const out: Pictures = { colour: target(W, H, true, false), normal: target(W, H, false, false) }, half = [target(big * FRAMES, big * 2, true, true), target(big * FRAMES, big * 2, false, true)];
  out.colour.texture.anisotropy = 2;
  const { mats, small } = kitOf(r), scene = new THREE.Scene(), cam = new THREE.OrthographicCamera();
  for (const m of mats.flat()) m.uniforms.map.value = LEAF.map;
  const flat = new THREE.Scene(); flat.add(small);
  const clear = new THREE.Color();
  for (const [k, sub] of list.entries()) {
    if (!alive()) break;
    const w = sub.frame.x * 1000, h = sub.frame.y * 1000;
    const old = r.getRenderTarget(), auto = r.autoClear, alpha = r.getClearAlpha(); r.getClearColor(clear);
    r.autoClear = false; r.setClearColor(0x000000, 0);
    for (const pass of [0, 1]) {
      scene.clear();
      for (const p of sub.plants) for (const [i, g] of [p.shape.leaves, p.shape.wood].entries()) if (g) {
        const m = new THREE.Mesh(g, mats[pass][i]);
        m.position.set(p.x, p.y, 0); m.rotation.z = p.turn; m.scale.setScalar(p.size); m.frustumCulled = false; m.updateMatrixWorld();
        scene.add(m);
      }
      const t = half[pass];
      t.viewport.set(0, 0, t.width, t.height); t.scissorTest = false; r.setRenderTarget(t); r.clear();
      for (let row = 0; row < 2; row++) for (let i = 0; i < FRAMES; i++) {
        const a = (i / FRAMES) * 2 * Math.PI, el = row ? HIGH : LOW, y0 = -0.5 * w * Math.sin(el), y1 = h * Math.cos(el) + 0.5 * w * Math.sin(el), D = 60000, dir = new THREE.Vector3(Math.cos(a) * Math.cos(el), Math.sin(a) * Math.cos(el), Math.sin(el));
        cam.left = -w / 2; cam.right = w / 2; cam.bottom = y0; cam.top = y1; cam.near = 1000; cam.far = 2 * D; cam.updateProjectionMatrix();
        cam.up.set(0, 0, 1); cam.position.copy(dir).multiplyScalar(D); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
        t.viewport.set(i * big, row * big, big, big); t.scissor.copy(t.viewport); t.scissorTest = true;
        // Its smaller sizes are made once, after the last view.
        t.texture.generateMipmaps = row === 1 && i === FRAMES - 1;
        r.setRenderTarget(t); r.render(scene, cam);
      }
      t.scissorTest = false;
      const to = pass ? out.normal : out.colour;
      small.material.uniforms.map.value = t.texture; small.material.uniforms.lod.value = Math.log2(big / cell);
      to.texture.generateMipmaps = k === list.length - 1;
      to.viewport.set(0, k * 2 * cell, W, 2 * cell); to.scissor.copy(to.viewport); to.scissorTest = true;
      r.setRenderTarget(to); r.render(flat, cam);
    }
    r.setRenderTarget(old); r.autoClear = auto; r.setClearColor(clear, alpha);
    await new Promise<void>((ok) => { setTimeout(ok, 0); });
  }
  for (const t of half) t.dispose();
  small.material.uniforms.map.value = null;
  if (!alive()) { out.colour.dispose(); out.normal.dispose(); return null; }
  return out;
}

// ------------------------------------------------------------------ the trees as pictures

const COMMON = (n: number) => /* glsl */ `
attribute vec4 foot;   // place (u, v), height, size
attribute vec4 look;   // kind, turn, brightness, warmth
uniform vec2 frames[${n}];
uniform vec2 landTurn;
flat varying vec4 vCell;
varying vec3 vMix;
varying vec2 vPic;
${SKY_UNIFORMS_GLSL}
vec2 toLand(vec2 d) { return vec2(d.x * landTurn.x + d.y * landTurn.y, d.y * landTurn.x - d.x * landTurn.y); }
/** The two pictures around an azimuth, the two heights, and their shares. */
void pick(vec2 t, float el) {
  float f = fract((atan(t.y, t.x) - look.y) * 0.15915494) * ${FRAMES.toFixed(1)}, i = floor(f);
  vCell = vec4(i, mod(i + 1.0, ${FRAMES.toFixed(1)}), look.x * 2.0, 0.0);
  vMix = vec3(smoothstep(0.2, 0.8, f - i), smoothstep(0.3, 0.7, (el - ${LOW.toFixed(2)}) / ${(HIGH - LOW).toFixed(2)}), 0.0);
}`;
const PICK = (n: number) => /* glsl */ `
flat varying vec4 vCell;
varying vec3 vMix;
varying vec2 vPic;
uniform sampler2D colours;
const vec2 GRID = vec2(${(1 / FRAMES).toFixed(6)}, ${(0.5 / n).toFixed(6)});
vec4 one(sampler2D t, float col, float row, float bias) { return texture2D(t, (vec2(col, vCell.z + row) + vPic) * GRID, bias); }
vec4 both(sampler2D t, float row, float bias) { return vMix.x < 0.01 ? one(t, vCell.x, row, bias) : vMix.x > 0.99 ? one(t, vCell.y, row, bias) : mix(one(t, vCell.x, row, bias), one(t, vCell.y, row, bias), vMix.x); }
vec4 seen(sampler2D t, float bias) { return vMix.y < 0.01 ? both(t, 0.0, bias) : vMix.y > 0.99 ? both(t, 1.0, bias) : mix(both(t, 0.0, bias), both(t, 1.0, bias), vMix.y); }`;

const treeVert = (n: number) => /* glsl */ `
${COMMON(n)}
varying vec3 vRight;
varying vec3 vToEye;
varying vec4 vAir;
varying vec3 vTint;
flat varying float vTurn;
${SKY_AIR_GLSL}
void main() {
  vec4 at = modelMatrix * vec4(foot.xyz, 1.0);
  vec2 f = frames[int(look.x)] * foot.w;
  vec3 e = cameraPosition - at.xyz, t = vec3(toLand(e.xy), e.z) * 0.001 - vec3(0.0, 0.0, f.y * 0.5);
  float d = length(t); t /= d;
  float el = clamp(asin(clamp(t.z, 0.0, 1.0)), 0.0, 1.3);
  vec2 h = normalize(t.xy + 1e-5);
  vec3 right = vec3(-h.y, h.x, 0.0), up = vec3(-h * sin(el), cos(el));
  vPic = position.xy;
  vec3 p = foot.xyz + right * (position.x - 0.5) * f.x + up * mix(-0.5 * f.x * sin(el), f.y * cos(el) + 0.5 * f.x * sin(el), position.y);
  vec4 w = modelMatrix * vec4(p, 1.0);
  pick(t.xy, el);
  vRight = right; vToEye = t; vTurn = look.y;
  vTint = look.z * (1.0 + look.w * vec3(1.0, 0.25, -0.6));
  vec3 g = w.xyz - cameraPosition; float far = length(g);
  vAir = vec4(skyHaze(g / far), far);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const treeFrag = (n: number) => /* glsl */ `
precision highp float;
${PICK(n)}
uniform sampler2D normals;
uniform float landFog;
uniform vec2 landTurn;
uniform float cell;
varying vec3 vRight;
varying vec3 vToEye;
varying vec4 vAir;
varying vec3 vTint;
flat varying float vTurn;
${SKY_UNIFORMS_GLSL}
${LAND_LIGHT_GLSL}
void main() {
  vec4 c = seen(colours, 0.0);
  vec2 q = vPic * cell; float lod = 0.5 * log2(max(dot(dFdx(q), dFdx(q)), dot(dFdy(q), dFdy(q))));
  // Smaller pictures of a loose crown are thinner than the crown itself.
  float a = c.a * (1.0 + max(0.0, lod) * 0.28), cut = (a - 0.42) / max(fwidth(a), 0.02) + 0.5;
  if (cut < 0.12) discard;
  vec4 m = seen(normals, 0.0);
  vec3 N = m.rgb / max(m.a, 0.02) * 2.0 - 1.0;
  float cs = cos(vTurn), sn = sin(vTurn);
  N = normalize(vec3(N.x * cs - N.y * sn, N.x * sn + N.y * cs, N.z) + 1e-4);
  vec3 sun = vec3(landDir.x * landTurn.x + landDir.y * landTurn.y, landDir.y * landTurn.x - landDir.x * landTurn.y, landDir.z), albedo = c.rgb / max(c.a, 0.02) * vTint;
  float nl = dot(N, sun), glow = pow(max(0.0, -dot(sun, vToEye)), 4.0), lit = smoothstep(-0.02, 0.05, sun.z);
  // The crown shades itself on the side away from the sun; a part of the light comes through its leaves.
  vec3 e = landSun * lit * (max(nl * 0.72 - 0.06, 0.0) + vec3(1.25, 1.15, 0.55) * (0.2 * max(0.18 - 0.5 * nl, 0.0) + 0.22 * glow));
  e += landSky * (0.5 + 0.34 * N.z) + landSun * max(sun.z, 0.0) * 0.04 * (1.0 - N.z);
  gl_FragColor = vec4(landDim * landAir(albedo * e * 0.31830989, vAir.rgb, vAir.a * landFog), clamp(cut, 0.0, 1.0));
}`;

const shadeVert = (n: number) => /* glsl */ `
${COMMON(n)}
attribute vec2 tilt;
varying float vFar;
#ifdef REAL
uniform mat4 sunBox;
varying vec2 vSun;
#endif
void main() {
  vec2 f = frames[int(look.x)] * foot.w, s = normalize(toLand(landDir.xy) + 1e-5);
  float up = clamp(landDir.z, 0.08, 0.99), el = asin(up), len = min(f.y * sqrt(1.0 - up * up) / up, f.y * 6.0);
  vec2 p = vec2(-s.y, s.x) * (position.x - 0.5) * f.x - s * mix(-0.5 * f.x, len + 0.5 * f.x, position.y);
  vPic = position.xy;
  pick(s, el);
  vec4 w = modelMatrix * vec4(foot.xy + p, foot.z + dot(tilt, p) + 0.12, 1.0);
  vFar = length(w.xyz - cameraPosition);
#ifdef REAL
  vSun = (sunBox * w).xy;
#endif
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const shadeFrag = (n: number) => /* glsl */ `
precision highp float;
${PICK(n)}
uniform float landFog;
varying float vFar;
#ifdef REAL
varying vec2 vSun;
#endif
${SKY_UNIFORMS_GLSL}
void main() {
#ifdef REAL
  // Around the project the plants throw real shadows.
  if (min(vSun.x, vSun.y) > 0.0 && max(vSun.x, vSun.y) < 1.0) discard;
#endif
  float a = seen(colours, 1.6).a, up = max(landDir.z, 0.0);
  // What is left where the sun does not reach: the light of the sky.
  vec3 k = landSun * up / max(landSun * up + landSky, vec3(1e-5));
  gl_FragColor = vec4(1.0 - k * min(a * 1.25, 1.0) * 0.86 * exp(-vFar * landFog * 1.2) * smoothstep(0.02, 0.09, landDir.z), 1.0);
}`;

// ------------------------------------------------------------------ where they stand

export interface Tree { u: number; v: number; h: number; size: number; kind: number; turn: number; bright: number; warm: number; du: number; dv: number; r: number; /** It stands on the flat ground around the project. */ flat: boolean; /** The ground under it is painted as the dark floor of a wood. */ inside: boolean }

const choose = <T>(l: [T, number][], x: number): T => { let s = l.reduce((a, b) => a + b[1], 0) * x; for (const [k, w] of l) { s -= w; if (s <= 0) return k; } return l[l.length - 1][0]; };

/** Places for the trees of a landscape, the nearest first. free: whether a place on the flat ground may be used. */
export function standing(land: Land, far: Pick<FarLand, 'heightAt'>, g: Growth, o: { r0: number; density: number; seed: number; kinds: PlantKind[]; free: (u: number, v: number) => boolean; edge: (a: number) => number; /** Places where a house stands. */ built?: (u: number, v: number) => boolean }): Tree[] {
  const R = rng(o.seed * 31 + 3), out: Tree[] = [], taken = new Map<string, [number, number, number][]>(), C = 12;
  const clash = (u: number, v: number, gap: number) => { const i = Math.floor(u / C), j = Math.floor(v / C); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [x, y, d] of taken.get(`${i + a},${j + b}`) ?? []) if (Math.hypot(x - u, y - v) < (gap + d) / 2) return true; return false; };
  const put = (kind: PlantKind | 'piece', u: number, v: number, tight: number, flat: boolean, inside = false) => {
    const wide = kind === 'piece' ? C * 1000 : GROWN[kind]!.dia, k = 0.72 + 0.5 * R(), gap = Math.min(C, ((wide * k) / 1000) * tight), r = Math.hypot(u, v);
    if (r < 700 && clash(u, v, gap)) return false;
    if (!flat && o.built?.(u, v)) return false;
    const key = `${Math.floor(u / C)},${Math.floor(v / C)}`; if (r < 740) { const l = taken.get(key); if (l) l.push([u, v, gap]); else taken.set(key, [[u, v, gap]]); }
    const h = flat ? 0 : far.heightAt(u, v), e = 2.5;
    out.push({ u, v, h: h - 0.05, size: k, kind: kind === 'piece' ? o.kinds.length : o.kinds.indexOf(kind), turn: R() * Math.PI * 2, bright: 0.82 + 0.36 * R(), warm: (R() - 0.4) * 0.22, du: flat ? 0 : (far.heightAt(u + e, v) - h) / e, dv: flat ? 0 : (far.heightAt(u, v + e) - h) / e, r, flat, inside });
    return true;
  };
  const water = land.water;
  const scatter = (many: number, tries: number, r1: number, take: (u: number, v: number, q: Float32Array) => PlantKind | 'piece' | null, tight: number) => {
    if (many < 1) return;
    const n = Math.round(many * tries), uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const a = R() * Math.PI * 2, r0 = o.edge(a) * 1.04, r = r0 * Math.pow(r1 / r0, R() ** 0.9); uv[i * 2] = Math.cos(a) * r; uv[i * 2 + 1] = Math.sin(a) * r; }
    const q = land.places(uv);
    let left = many;
    for (let i = 0; i < n && left > 0; i++) { const w = q.subarray(i * 5, i * 5 + 5); if (w[1] > 1.1 || w[2] > 0.55 || (water !== null && w[0] < water + 0.7)) continue; const k = take(uv[i * 2], uv[i * 2 + 1], w); if (k && put(k, uv[i * 2], uv[i * 2 + 1], tight, false, w[3] > 0.6)) left--; }
  };
  const reach = g.reach ?? 1800;
  // In woods, single trees near the project and at their edges, pieces of wood with several trees farther away.
  if (g.woods) scatter(Math.round(g.many * o.density), 5, reach, (u, v, q) => (q[3] > 0.35 + 0.5 * R() ? (q[3] > 0.75 && Math.hypot(u, v) > 130 + 90 * R() ? 'piece' : choose(g.woods!, R())) : null), 0.62);
  if (g.lone) {
    // Single trees and small groups on open ground; the view straight ahead stays free for a while.
    scatter(Math.round(g.alone * o.density), 4, reach * 0.8, (u, v, q) => (q[3] < 0.3 && q[4] < 0.4 && q[1] < 0.6 && !(u > 0 && Math.abs(v) < u * 0.6 && u < o.r0 + 90) && Math.sin(u / 61 + 2 * Math.sin(v / 83)) + Math.sin(v / 47 + 1.3 * Math.sin(u / 71)) > 0.25 - 1.2 * R() ? choose(g.lone!, R()) : null), 1.5);
    for (let i = 0, left = g.close; i < 400 && left > 0; i++) {
      const a = R() * Math.PI * 2, r = o.edge(a) * (0.42 + 0.54 * R()), u = Math.cos(a) * r, v = Math.sin(a) * r;
      // They frame the project from its sides and from behind; its front stays free.
      if (Math.cos(a) > 0.12 || !o.free(u, v)) continue;
      if (put(choose(g.lone, R()), u, v, 1.7, true)) left--;
    }
  }
  return out.sort((a, b) => a.r - b.r);
}

/** The trees of a landscape: `far` belongs to the far layer; `near` (real plants) to the scene of the project. */
export class Trees {
  readonly far = new THREE.Group();
  readonly near = new THREE.Group();
  onReady: (() => void) | null = null;
  private gone = false;
  private bin: { dispose(): void }[] = [];

  constructor(list: Tree[], kinds: PlantKind[], woods: [PlantKind, number][] | undefined, renderer: THREE.WebGLRenderer | null, place: LandPlace, sky: SkyUniforms, fog: number, mode: QualityMode, sunBox: THREE.Matrix4) {
    if (!list.length || !renderer) return;
    alsoAwait(this.build(list, kinds, woods, renderer, place, sky, fog, mode, sunBox).catch((e) => console.warn('trees', e)));
  }

  private async build(list: Tree[], kinds: PlantKind[], woods: [PlantKind, number][] | undefined, renderer: THREE.WebGLRenderer, place: LandPlace, sky: SkyUniforms, fog: number, mode: QualityMode, sunBox: THREE.Matrix4) {
    leafMaterial(false);
    await leavesHere();
    if (this.gone || !LEAF.levels) return;
    const shapes: Shapes[] = [];
    for (const k of kinds) { shapes.push(plantShapes(k, GROWN[k]!, 1, 1)); await new Promise<void>((ok) => { setTimeout(ok, 0); }); if (this.gone) return; }
    const pics = subjects(kinds, shapes, woods, 3), p = await photograph(renderer, pics, CELL[mode], () => !this.gone);
    if (!p) return;
    this.bin.push(p.colour, p.normal);
    // The nearest ones as real plants, the same kinds and shapes together.
    const real = Math.min(REAL[mode], list.filter((t) => t.r < 150).length), M = landMatrix(place), z = new THREE.Vector3(0, 0, 1), dir = place.dir;
    for (const [k] of kinds.entries()) {
      const mine = list.slice(0, real).filter((t) => t.kind === k);
      if (!mine.length) continue;
      for (const [g, m] of [[shapes[k].leaves, leafMaterial(mode !== 'performance')], [shapes[k].wood, woodMaterial(mode !== 'performance')]] as const) {
        if (!g) continue;
        const x = new THREE.InstancedMesh(g, m, mine.length);
        mine.forEach((t, i) => {
          x.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(t.u, t.v, t.h).applyMatrix4(M), new THREE.Quaternion().setFromAxisAngle(z, t.turn + dir), new THREE.Vector3(t.size, t.size, t.size)));
          x.setColorAt(i, new THREE.Color(t.bright * (1 + t.warm), t.bright * (1 + t.warm * 0.25), t.bright * (1 - t.warm * 0.6)));
        });
        // (Their shadows belong to both maps: whichever the place is in.)
        x.castShadow = true; x.receiveShadow = true; x.name = 'near-tree'; x.layers.enable(SHADE);
        this.near.add(x); this.bin.push(x);
      }
    }
    const quad = (l: Tree[]) => {
      const g = new THREE.InstancedBufferGeometry(), a = new Float32Array(l.length * 4), b = new Float32Array(l.length * 4), c = new Float32Array(l.length * 2);
      l.forEach((t, i) => { a.set([t.u, t.v, t.h, t.size], i * 4); b.set([t.kind, t.turn, t.bright, t.warm], i * 4); c.set([t.du, t.dv], i * 2); });
      g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
      g.setAttribute('foot', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('look', new THREE.InstancedBufferAttribute(b, 4)); g.setAttribute('tilt', new THREE.InstancedBufferAttribute(c, 2));
      g.instanceCount = l.length;
      this.bin.push(g);
      return g;
    };
    const n = pics.length, uniforms = { ...sky, colours: { value: p.colour.texture }, normals: { value: p.normal.texture }, frames: { value: pics.map((x) => x.frame) }, landTurn: { value: new THREE.Vector2(Math.cos(dir), Math.sin(dir)) }, landFog: { value: 1.6 / fog }, cell: { value: CELL[mode] } };
    const add = (l: Tree[], m: THREE.ShaderMaterial, to: THREE.Group, name: string, order: number) => {
      const x = new THREE.Mesh(quad(l), m);
      x.matrixAutoUpdate = false; x.matrix.copy(M); x.frustumCulled = false; x.name = name; x.renderOrder = order; x.userData.viewOnly = true;
      to.add(x); this.bin.push(m);
    };
    const shade = (real: boolean) => new THREE.ShaderMaterial({ vertexShader: shadeVert(n), fragmentShader: shadeFrag(n), defines: real ? { REAL: '' } : {}, uniforms: { ...uniforms, sunBox: { value: sunBox } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const cards = () => { const m = new THREE.ShaderMaterial({ vertexShader: treeVert(n), fragmentShader: treeFrag(n), uniforms, side: THREE.DoubleSide }); m.alphaToCoverage = true; return m; };
    const rest = list.slice(real), out = rest.filter((t) => !t.flat), home = rest.filter((t) => t.flat);
    if (out.length) add(out, cards(), this.far, 'far-trees', 1);
    if (home.length) add(home, cards(), this.near, 'near-trees', 0);
    const plants = list.slice(0, real).filter((t) => t.flat), hills = list.filter((t) => !t.flat && !t.inside && t.r < 1000);
    if (hills.length) add(hills, shade(false), this.far, 'far-shade', 2);
    if (plants.length) add(plants, shade(true), this.near, 'near-shade', -5);
    if (home.length) add(home, shade(false), this.near, 'near-shade', -5);
    this.onReady?.();
  }

  dispose() { this.gone = true; for (const b of this.bin) b.dispose(); this.far.clear(); this.near.clear(); }
}
