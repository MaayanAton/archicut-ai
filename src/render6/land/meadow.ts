// 6.1: grass that stands: single blades around the camera, on the flat ground of a landscape and on every lawn of the
// project, at any height and slope. What lies on the grass (paths, floors, pools, furniture) is found by two pictures
// taken from straight above, so that no blade ever comes through it:
//   ground   colour of the grass, and its height;
//   cover    length of the blades there, and what covers them.
// They are taken again when the project changed or the camera went on a few metres. The blades themselves are the same
// few thousand everywhere, laid out in squares that are turned from place to place. The further away, the fewer and the
// wider they are, until the picture of the ground takes over.

import * as THREE from 'three';
import { halfTable } from '../../tracer/half';
import { rng } from '../noise';
import type { QualityMode } from '../quality';
import type { SkyUniforms } from '../sky';
import { WIND_TIME } from '../wind';
import type { Lawn } from './lawn';

/** Side of a square of blades, m. */
const SIDE = 1.2;
interface Level { /** Blades of a square near the camera. */ blades: number; /** Up to here all of them stand, m. */ full: number; /** The last ones end here, m. */ reach: number; /** Side of the two pictures, px. */ px: number }
const LEVEL: Record<QualityMode, Level | null> = {
  performance: null, balanced: { blades: 2200, full: 2.4, reach: 12, px: 768 }, high: { blades: 3000, full: 3.2, reach: 17, px: 1024 }, pro: { blades: 4000, full: 4, reach: 22, px: 1536 },
};
/** Blades thin out with the distance to this power. */
const THIN = 1.15;
/** The part of the blades in a bed of flowers that carry one. */
const FLOWERS = 0.26;
/** Layers of the camera from above: lawns, and everything that may lie on them. */
const LAWNS = 20, COVERS = 21;

/** Places of blade i that fill a square evenly however many there are (a sequence of low discrepancy). */
const spot = (i: number, k: number) => ((i + 0.5) * (k ? 0.5698402909980532 : 0.7548776662466927)) % 1;
const hash = (i: number, k: number) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };

/**
 * The blades of a square, the most lasting ones first. Five corners each: two at the root, two at half its length, the
 * tip. position: its middle line in lengths of the blade; across: half its width there as a direction, and how far up
 * it is; root: place in the square (m), and two numbers of its own (length, colour).
 */
export function blades(n: number): { position: Float32Array; across: Float32Array; root: Float32Array; near: Uint16Array | Uint32Array; far: Uint16Array | Uint32Array } {
  const position = new Float32Array(n * 15), across = new Float32Array(n * 15), root = new Float32Array(n * 20), I = n * 5 > 65535 ? Uint32Array : Uint16Array, near = new I(n * 9), far = new I(n * 3);
  for (let i = 0; i < n; i++) {
    const a = hash(i, 1) * 2 * Math.PI, side = [Math.cos(a), Math.sin(a)], to = [-side[1], side[0]], bend = 0.15 + 0.85 * hash(i, 2) ** 1.3, x = (spot(i, 0) - 0.5) * SIDE, y = (spot(i, 1) - 0.5) * SIDE, long = hash(i, 3), tone = hash(i, 4);
    for (let k = 0; k < 5; k++) {
      const t = k < 2 ? 0 : k < 4 ? 0.52 : 1, out = bend * (t === 1 ? 0.68 : t ? 0.2 : 0), up = t === 1 ? 1 - 0.32 * bend * bend : t ? 0.51 : 0, w = (k & 1 ? 1 : -1) * (t === 1 ? 0 : t ? 0.86 : 1);
      const p = (i * 5 + k) * 3, r = (i * 5 + k) * 4;
      position[p] = to[0] * out; position[p + 1] = to[1] * out; position[p + 2] = up;
      across[p] = side[0] * w; across[p + 1] = side[1] * w; across[p + 2] = t;
      root[r] = x; root[r + 1] = y; root[r + 2] = long; root[r + 3] = tone;
    }
    const v = i * 5;
    near.set([v, v + 1, v + 2, v + 2, v + 1, v + 3, v + 2, v + 3, v + 4], i * 9);
    far.set([v, v + 1, v + 4], i * 3);
  }
  return { position, across, root, near, far };
}

// ------------------------------------------------------------------ the pictures from above

const LAWN_VERT = /* glsl */ `uniform float base; varying float vZ; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vZ = (w.z - base) * 0.001; gl_Position = projectionMatrix * viewMatrix * w; }`;
/** What a lawn of one colour writes: part 0 colour and height (m over the base), part 1 length of its blades and its flowers. */
const lawnMaterial = () => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { base: { value: 0 }, part: { value: 0 }, tint: { value: new THREE.Vector4() }, bloom: { value: 0 } }, vertexShader: LAWN_VERT,
  fragmentShader: 'uniform vec4 tint; uniform float part; uniform float bloom; varying float vZ; void main() { gl_FragColor = part < 0.5 ? vec4(tint.rgb, vZ) : vec4(tint.a, 0.0, bloom, 1.0); }' });
/** What lies on the grass, up to the length of the blades (not the earth just under it). */
const coverMaterial = (ground: THREE.Texture) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, depthTest: false, depthWrite: false, uniforms: { base: { value: 0 }, ground: { value: ground }, size: { value: 1 } }, vertexShader: LAWN_VERT.replace('void main', '\n#ifdef USE_INSTANCING\n#define modelMatrix (modelMatrix * instanceMatrix)\n#endif\nvoid main'),
  fragmentShader: 'uniform sampler2D ground; uniform float size; varying float vZ; void main() { float h = vZ - texture2D(ground, gl_FragCoord.xy / size).a; if (h < 0.005 || h > 0.16) discard; gl_FragColor = vec4(0.0, 1.0, 0.0, 1.0); }',
  blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });

const FLAT = new THREE.PlaneGeometry(2, 2);
/** The two pictures of the ground from straight above, around a place. */
class Above {
  readonly ground: THREE.WebGLRenderTarget; readonly cover: THREE.WebGLRenderTarget;
  /** Everything in the scene that is a lawn, from the last look. */
  lawns: THREE.Mesh[] = [];
  /** Lowest and highest place of the lawns in the pictures, mm; middle of the pictures and base of their heights, mm; their side, m. */
  range: [number, number] = [0, -1]; readonly from = new THREE.Vector3(); side = 0;
  private renderer: THREE.WebGLRenderer;
  private px: number;
  private lawnMat = lawnMaterial(); private coverMat: THREE.ShaderMaterial;
  private tints = new Map<string, THREE.ShaderMaterial>();
  private cam = new THREE.OrthographicCamera();

  constructor(renderer: THREE.WebGLRenderer, px: number) {
    this.renderer = renderer; this.px = px;
    const target = (type: THREE.TextureDataType, filter: THREE.MagnificationTextureFilter) => new THREE.WebGLRenderTarget(px, px, { type, minFilter: filter, magFilter: filter, depthBuffer: true });
    this.ground = target(THREE.HalfFloatType, THREE.NearestFilter); this.cover = target(THREE.UnsignedByteType, THREE.LinearFilter);
    this.coverMat = coverMaterial(this.ground.texture); this.coverMat.uniforms.size.value = px;
  }

  /** Things like those that it draws, so that its programs can be prepared ahead: what lies on the grass may also come in rows, tinted or not. */
  get like(): THREE.Object3D {
    const g = new THREE.Group(), row = (tint: boolean) => { const r = new THREE.InstancedMesh(FLAT, this.coverMat, 1); if (tint) r.setColorAt(0, new THREE.Color()); return r; };
    for (const m of new Set([this.lawnMat, this.coverMat, ...this.lawns.map((l) => (l.userData.lawn as Lawn).cover).filter((c) => !!c)])) g.add(new THREE.Mesh(FLAT, m));
    return g.add(row(false), row(true));
  }

  /** Looks for the lawns of a scene, and marks what may lie on them. */
  find(scene: THREE.Scene) {
    this.lawns = [];
    const look = (o: THREE.Object3D, hidden: boolean) => {
      const m = o as THREE.Mesh, lawn = o.userData.lawn as Lawn | undefined, off = hidden || !o.visible || o.userData.viewOnly;
      o.layers.disable(LAWNS); o.layers.disable(COVERS);
      if (m.isMesh && !off) { if (lawn) { this.lawns.push(m); o.layers.enable(LAWNS); } else if (!(m.material as THREE.Material).userData?.leaves) o.layers.enable(COVERS); }
      for (const c of o.children) look(c, off);
    };
    look(scene, false);
  }

  /** Takes the pictures of a square of `side` m around a place (mm). False: there is no lawn. */
  take(scene: THREE.Scene, x0: number, y0: number, side: number): boolean {
    const r = this.renderer, cam = this.cam, S = side * 1000, px = S / this.px, x = Math.round(x0 / px) * px, y = Math.round(y0 / px) * px;
    this.side = side;
    const box = new THREE.Box3(), all: [number, number] = [Infinity, -Infinity];
    for (const m of this.lawns) {
      m.updateWorldMatrix(true, false);
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      box.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld);
      if (box.min.x > x + S / 2 || box.max.x < x - S / 2 || box.min.y > y + S / 2 || box.max.y < y - S / 2) continue;
      all[0] = Math.min(all[0], box.min.z); all[1] = Math.max(all[1], box.max.z);
    }
    this.range = all;
    if (all[1] < all[0]) return false;
    this.from.set(x, y, all[0]);
    cam.left = cam.bottom = -S / 2; cam.right = cam.top = S / 2; cam.near = 100; cam.far = all[1] - all[0] + 4000; cam.updateProjectionMatrix();
    cam.up.set(0, 1, 0); cam.position.set(x, y, all[1] + 2000); cam.lookAt(x, y, 0); cam.updateMatrixWorld();
    const old = r.getRenderTarget(), auto = r.autoClear, alpha = r.getClearAlpha(), clear = r.getClearColor(new THREE.Color()), bg = scene.background, own = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>(), shadows = r.shadowMap.needsUpdate;
    // The same lights as in the view (they do not matter here): other ones would mean other programs for the whole scene.
    for (const o of scene.children) if ((o as THREE.Light).isLight) { o.layers.enable(LAWNS); o.layers.enable(COVERS); }
    r.shadowMap.needsUpdate = false; r.autoClear = false; scene.background = null;
    try {
      cam.layers.set(LAWNS);
      for (const part of [0, 1]) {
        r.setRenderTarget(part ? this.cover : this.ground);
        r.setClearColor(0x000000, 0); r.clear();
        for (const m of this.lawns) { const c = this.above(m.userData.lawn as Lawn); c.uniforms.base.value = this.from.z; c.uniforms.part.value = part; own.set(m, m.material); m.material = c; }
        r.render(scene, cam);
        for (const [m, k] of own) m.material = k;
      }
      // Everything from the sky down.
      cam.layers.set(COVERS);
      cam.near = 1; cam.far = 1e6; cam.position.z = all[1] + 5e5; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      this.coverMat.uniforms.base.value = this.from.z;
      scene.overrideMaterial = this.coverMat;
      r.render(scene, cam);
    } finally {
      scene.overrideMaterial = null; scene.background = bg;
      for (const [m, k] of own) m.material = k;
      r.setRenderTarget(old); r.autoClear = auto; r.setClearColor(clear, alpha);
      r.shadowMap.needsUpdate = shadows;
    }
    return true;
  }

  private above(l: Lawn): THREE.ShaderMaterial {
    if (l.cover) return l.cover;
    const k = `${l.color.join()}|${l.length}|${l.bloom ?? 0}`;
    let m = this.tints.get(k);
    if (!m) { m = this.lawnMat.clone(); (m.uniforms.tint.value as THREE.Vector4).set(l.color[0], l.color[1], l.color[2], l.length / 255); m.uniforms.bloom.value = (l.bloom ?? 0) / 255; this.tints.set(k, m); }
    return m;
  }

  /** Reads the pictures: at(x, y) (m from the middle) gives colour, height (m) and length (m) of the grass, or null where none can grow. */
  read(): (x: number, y: number) => { c: [number, number, number]; z: number; tall: number; bloom: number } | null {
    const n = this.px, r = this.renderer, g = new Uint16Array(n * n * 4), c = new Uint8Array(n * n * 4), H = halfTable();
    r.readRenderTargetPixels(this.ground, 0, 0, n, n, g); r.readRenderTargetPixels(this.cover, 0, 0, n, n, c);
    return (x, y) => {
      const i = Math.floor((x / this.side + 0.5) * n), j = Math.floor((y / this.side + 0.5) * n), k = (j * n + i) * 4;
      return i < 0 || j < 0 || i >= n || j >= n || !c[k] || c[k + 1] > 60 ? null : { c: [H[g[k]], H[g[k + 1]], H[g[k + 2]]], z: H[g[k + 3]], tall: c[k] / 1000, bloom: c[k + 2] };
    };
  }

  dispose() {
    this.lawnMat.dispose(); this.coverMat.dispose();
    for (const m of this.tints.values()) m.dispose();
    this.ground.dispose(); this.cover.dispose();
  }
}

// ------------------------------------------------------------------ the blades

const HEAD = /* glsl */ `
attribute vec3 across;
attribute vec4 root;
attribute vec4 place;
uniform vec3 mFrom;
uniform vec3 mArea;
uniform vec4 mReach;
uniform vec2 mPixel;
uniform float uWindT;
uniform sampler2D mGround;
uniform sampler2D mCover;
centroid varying vec3 vBlade;
centroid varying vec2 vFace;`;
/**
 * mFrom: the middle of the squares and the base of the heights (mm); mArea: middle of the pictures from there (m), and
 * one over their side; mReach: where all blades stand, how they thin out, where the last ones end, how many there are;
 * mPixel: size of a pixel at a distance of 1 m, and how strongly the wind moves them.
 */
const GROW = /* glsl */ `
vec2 at = place.xy + vec2( place.z * root.x - place.w * root.y, place.w * root.x + place.z * root.y );
vec2 onMap = ( at - mArea.xy ) * mArea.z + 0.5;
vec4 lawn = textureLod( mGround, onMap, 0.0 ), over = textureLod( mCover, onMap, 0.0 );
float far = distance( vec3( at, lawn.a ), ( cameraPosition - mFrom ) * 0.001 );
// Blade i of all that there are lasts up to here.
float rank = ( floor( float( gl_VertexID ) * 0.2 ) + 0.5 ) / mReach.w, last = min( mReach.x * pow( rank, - 1.0 / mReach.y ), mReach.z * ( 0.8 + 0.2 * root.w ) );
float grow = ( 1.0 - smoothstep( 0.72 * last, last, far ) ) * step( 0.001, over.r ) * step( 1e-4, lawn.g ) * ( 1.0 - smoothstep( 0.15, 0.5, over.g ) );
float up = across.z, tall = over.r * 0.255 * ( 0.62 + 0.6 * root.z ) * grow;
vec2 turnX = vec2( place.z, place.w ), turnY = vec2( - place.w, place.z );
vec2 bow = ( turnX * position.x + turnY * position.y ) * tall, side = turnX * across.x + turnY * across.y;
float ph = dot( at, vec2( 0.9, 1.3 ) );
bow += up * up * tall * mPixel.y * ( vec2( 0.16, 0.07 ) * sin( uWindT * 1.7 + ph ) + vec2( 0.05, - 0.06 ) * sin( uWindT * 3.9 + ph * 3.1 + root.w * 6.0 ) );
float wide = max( 0.0011 + 0.022 * over.r * 0.255, 0.42 * mPixel.x * far ) * ( 0.75 + 0.5 * root.w ) * min( 1.0, grow * 3.0 );
// Flowers: some blades end in a petal, a little higher than the leaves.
float flower = step( 0.0035, over.b ) * step( ${(1 - FLOWERS).toFixed(2)}, fract( root.w * 11.7 + root.z * 5.3 ) ), high = position.z;
if ( flower > 0.5 ) { high = up < 0.1 ? 0.0 : up < 0.9 ? 0.94 : 1.1; bow *= up < 0.9 && up > 0.1 ? 2.2 : 1.0; wide *= up < 0.1 ? 0.6 : 2.3; }
vec3 stands = vec3( at + bow + side * wide, lawn.a + high * tall - 0.004 );
if ( grow <= 0.0 ) stands = vec3( at, lawn.a - 0.05 );
vec3 transformed = stands * 1000.0 + mFrom;
// Dark between the roots, light at the tips; a few blades are dry.
float tone = fract( root.w * 7.31 + root.z * 3.17 + place.z * 0.37 );
vBlade = lawn.rgb * mix( 1.0, mix( 0.62, 1.55, pow( up, 0.8 ) ), min( 1.0, grow * 1.5 ) ) * ( 0.68 + 0.64 * tone ) * mix( vec3( 0.86, 1.04, 0.8 ), vec3( 1.22, 1.06, 0.9 ), fract( tone * 5.7 ) ) * mix( vec3( 1.0 ), vec3( 1.7, 1.22, 1.1 ), step( 0.94, root.z ) * up );
if ( flower > 0.5 ) {
  // Most of them in the colour of the bed, some white or yellow.
  float hue = floor( over.b * 255.0 + 0.5 ), other = fract( root.w * 29.3 );
  vec3 petal = hue > 15.5 ? vec3( 0.86, 0.85, 0.8 ) : mix( vec3( 0.8 ), clamp( abs( fract( ( hue - 1.0 ) / 15.0 + ( other - 0.5 ) * 0.06 + vec3( 0.0, 2.0, 1.0 ) / 3.0 ) * 6.0 - 3.0 ) - 1.0, 0.0, 1.0 ), 0.74 );
  petal = other > 0.86 ? vec3( 0.86, 0.85, 0.8 ) : other > 0.76 ? vec3( 0.86, 0.6, 0.08 ) : petal;
  vBlade = mix( vBlade, petal * ( 0.62 + 0.3 * tone ), smoothstep( 0.1, 0.5, up ) );
}
vFace = turnX * - across.y + turnY * across.x;`;
/** The same colours for the final picture. */
function petalOf(bloom: number, r: number, tone: number): [number, number, number] {
  const white: [number, number, number] = [0.86, 0.85, 0.8], h = (bloom - 1) / 15 + (r - 0.5) * 0.06, one = (q: number) => 0.8 + (Math.max(0, Math.min(1, Math.abs((((h + q / 3) % 1) + 1) % 1 * 6 - 3) - 1)) - 0.8) * 0.74;
  const c = r > 0.86 || bloom > 15.5 ? white : r > 0.76 ? [0.86, 0.6, 0.08] : [one(0), one(2), one(1)];
  return c.map((v) => v * (0.62 + 0.3 * tone)) as [number, number, number];
}

function bladeMaterial(sky: SkyUniforms): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  m.userData.blades = true;
  m.customProgramCacheKey = () => 'blades';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, m.userData.uniforms, { landSky: sky.landSky, landDim: sky.landDim, uWindT: WIND_TIME });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>${HEAD}`).replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3( 0.0, 0.0, 1.0 );').replace('#include <begin_vertex>', GROW);
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', `uniform vec3 landSky;
uniform float landDim;
// (Blades are thinner than a pixel: read in its middle, beside the blade, these would be far off.)
centroid varying vec3 vBlade;
centroid varying vec2 vFace;
/** A blade takes the light as the ground does, one side a little more than the other, and lets some of it through. */
void RE_Direct_Blade( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  float up = saturate( dot( geometryNormal, directLight.direction ) ), through = pow( saturate( - dot( geometryViewDir, directLight.direction ) ), 5.0 );
  // (In the middle of a blade and at its tip this direction has no length.)
  float face = abs( dot( viewMatrix * vec4( vFace, 0.0, 0.0 ), vec4( directLight.direction, 0.0 ) ) ) / max( length( vFace ), 1e-3 );
  reflectedLight.directDiffuse += directLight.color * BRDF_Lambert( material.diffuseColor ) * ( up * ( 0.78 + 0.4 * face ) + 0.16 * face + ( 0.25 + 0.75 * up ) * through * vec3( 1.5, 1.35, 0.5 ) );
}
#undef RE_Direct
#define RE_Direct RE_Direct_Blade
void main() {`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = clamp( vBlade, 0.0, 1.0 );')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( ( viewMatrix * vec4( 0.0, 0.0, 1.0, 0.0 ) ).xyz );\nvec3 nonPerturbedNormal = normal;')
      .replace('#include <lights_fragment_maps>', 'iblIrradiance = landSky; irradiance = vec3( 0.0 );')
      .replace('#include <envmap_fragment>', '')
      .replace('#include <opaque_fragment>', 'outgoingLight *= landDim;\n#include <opaque_fragment>');
  };
  return m;
}

/** Is a mesh still in the scene, and drawn? */
function shown(m: THREE.Object3D, scene: THREE.Scene): boolean { let o: THREE.Object3D | null = m; while (o && o.visible) { if (o === scene) return true; o = o.parent; } return false; }

interface Ring { mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshLambertMaterial>; place: THREE.InstancedBufferAttribute; /** Corners per blade in its index. */ each: number }
const MOST = 1600;

export class Meadow {
  readonly group = new THREE.Group();
  private scene: THREE.Scene;
  private L: Level;
  private wind: boolean;
  private rings: Ring[];
  private mat: THREE.MeshLambertMaterial;
  private above: Above;
  private uni: Record<'mFrom' | 'mArea' | 'mReach' | 'mPixel' | 'mGround' | 'mCover', THREE.IUniform>;
  /** Where the pictures were taken, mm, and whether they must be taken again. */
  private at = new THREE.Vector2(Infinity, 0); private old = true;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sky: SkyUniforms, level: Level, wind: boolean) {
    this.scene = scene; this.L = level; this.wind = wind;
    this.group.name = 'meadow'; this.group.userData.viewOnly = true;
    this.above = new Above(renderer, level.px);
    this.uni = { mFrom: { value: this.above.from }, mArea: { value: new THREE.Vector3(0, 0, 1) }, mReach: { value: new THREE.Vector4(1, THIN, 1, 1) }, mPixel: { value: new THREE.Vector2(0.001, 1) }, mGround: { value: this.above.ground.texture }, mCover: { value: this.above.cover.texture } };
    this.mat = bladeMaterial(sky);
    this.mat.userData.uniforms = this.uni;
    const b = blades(level.blades), attrs = { position: new THREE.BufferAttribute(b.position, 3), across: new THREE.BufferAttribute(b.across, 3), root: new THREE.BufferAttribute(b.root, 4) }, near = new THREE.BufferAttribute(b.near, 1), far = new THREE.BufferAttribute(b.far, 1);
    // Near squares with bent blades, then the same blades as single triangles, fewer and fewer.
    this.rings = [near, near, far, far].map((ix) => {
      const g = new THREE.InstancedBufferGeometry(), place = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
      for (const [k, a] of Object.entries(attrs)) g.setAttribute(k, a);
      place.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('place', place); g.setIndex(ix); g.instanceCount = 0;
      const mesh = new THREE.Mesh(g, this.mat);
      mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.raycast = () => { /* the ground below is meant */ };
      mesh.visible = false; mesh.matrixAutoUpdate = false; mesh.name = 'blades';
      this.group.add(mesh);
      return { mesh, place, each: ix === near ? 9 : 3 };
    });
  }

  static for(mode: QualityMode, renderer: THREE.WebGLRenderer, scene: THREE.Scene, sky: SkyUniforms, wind: boolean): Meadow | null {
    const l = LEVEL[mode];
    return l && new Meadow(renderer, scene, sky, l, wind);
  }

  /** Something on the ground changed. */
  touch() { this.old = true; }

  /** The programs of the pictures from above, to be prepared ahead. */
  get ahead(): THREE.Object3D { if (this.old) this.above.find(this.scene); return this.above.like; }

  /** Runs fn without the blades (effects that draw the scene with materials of their own). */
  without(fn: () => void) { const v = this.group.visible; this.group.visible = false; try { fn(); } finally { this.group.visible = v; } }

  /** Before every frame: which squares are seen by the camera. h: height of the picture, px. */
  update(camera: THREE.Camera, h: number) {
    const cam = camera as THREE.PerspectiveCamera, above = this.above;
    for (const r of this.rings) r.mesh.visible = false;
    if (!cam.isPerspectiveCamera) return;
    // Pictures made in parts: the size of the whole counts.
    if (cam.view?.enabled) h = cam.view.fullHeight;
    cam.updateMatrixWorld();
    // Sharper pictures and narrower views show blades further away.
    const eye = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld), focal = (h / 2 / Math.tan((cam.fov * Math.PI) / 360)) * cam.zoom, zoom = Math.min(2, Math.max(0.7, focal / 900)), L = this.L, reach = L.reach * zoom, full = L.full * zoom;
    if (this.old || above.lawns.some((m) => !shown(m, this.scene))) { above.find(this.scene); this.old = true; }
    if (!above.lawns.length) return;
    if (this.old || Math.hypot(eye.x - this.at.x, eye.y - this.at.y) > 2500 || above.side < 2 * (reach + 3)) { above.take(this.scene, eye.x, eye.y, 2 * (reach + 4)); this.old = false; this.at.set(eye.x, eye.y); }
    const [low, high] = above.range, from = above.from, u = this.uni;
    if (high < low || eye.z > high + reach * 1000) return;
    (u.mArea.value as THREE.Vector3).set(0, 0, 1 / above.side);
    (u.mReach.value as THREE.Vector4).set(full, THIN, reach, L.blades);
    (u.mPixel.value as THREE.Vector2).set(1 / focal, this.wind ? 1 : 0);
    // Squares by distance, the nearest first.
    const S = SIDE * 1000, frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)), box = new THREE.Box3(), rings = [0, 0, 0, 0], ends = [full, full * 1.9, full * 3.4, reach], nearest = [Infinity, Infinity, Infinity, Infinity];
    const list: [number, number, number][] = [], ci = Math.floor(eye.x / S), cj = Math.floor(eye.y / S), n = Math.ceil(reach / SIDE) + 1, dz = Math.max(0, eye.z - high - 150, low - eye.z) / 1000;
    for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) {
      const x = (i + 0.5) * S, y = (j + 0.5) * S, d = Math.hypot(Math.max(0, Math.hypot(x - eye.x, y - eye.y) / 1000 - SIDE * 0.72), dz);
      if (d > reach) continue;
      box.min.set(x - S * 0.6, y - S * 0.6, low - 50); box.max.set(x + S * 0.6, y + S * 0.6, high + 250);
      if (frustum.intersectsBox(box)) list.push([d, i, j]);
    }
    list.sort((a, b) => a[0] - b[0]);
    for (const [d, i, j] of list) {
      const k = ends.findIndex((e) => d <= e), a = this.rings[k].place.array, o = rings[k] * 4;
      if (rings[k] >= MOST) continue;
      const turn = Math.floor(hash(i * 3 + 1000, j * 7 + 500) * 4);
      a[o] = ((i + 0.5) * S - from.x) / 1000; a[o + 1] = ((j + 0.5) * S - from.y) / 1000; a[o + 2] = [1, 0, -1, 0][turn]; a[o + 3] = [0, 1, 0, -1][turn];
      nearest[k] = Math.min(nearest[k], d); rings[k]++;
    }
    this.rings.forEach((r, k) => {
      const g = r.mesh.geometry;
      g.instanceCount = rings[k];
      r.mesh.visible = rings[k] > 0;
      if (!rings[k]) return;
      // Only as many blades as still stand at the nearest square.
      g.setDrawRange(0, Math.ceil(L.blades * Math.min(1, full / Math.max(1e-3, nearest[k])) ** THIN) * r.each);
      r.place.clearUpdateRanges(); r.place.addUpdateRange(0, rings[k] * 4); r.place.needsUpdate = true;
    });
  }

  dispose() {
    for (const r of this.rings) r.mesh.geometry.dispose();
    this.mat.dispose(); this.above.dispose();
    this.group.clear();
  }
}

// ------------------------------------------------------------------ the grass of a final picture

/** Side of its smaller squares, m; blades of one, by distance: how many, how wide, and up to where (m). */
const PATCH = 0.6, FINE = [{ n: 900, wide: 1, to: 6 }, { n: 420, wide: 1.8, to: 13 }, { n: 170, wide: 3.2, to: 26 }], KINDS = 4;
/** A single blade is lighter than a lawn, whose blades stand in each other's shade. */
const SINGLE = 2.1;
/** Most triangles of squares that are only partly free. */
const EDGE = 400000;

/** One square as a shape of its own: x, y in m, height in lengths of the blade. Its blades reach a little into the neighbours, so that no border shows. */
function patch(n: number, wide: number, seed: number) {
  const R = rng(seed), out: { x: number; y: number; at: [number, number, number][]; c: [number, number, number][]; to: [number, number] }[] = [];
  for (let i = 0; i < n; i++) {
    const a = R() * 2 * Math.PI, side = [Math.cos(a), Math.sin(a)], to: [number, number] = [-side[1], side[0]], bend = 0.15 + 0.85 * R() ** 1.3, soft = () => (R() + R() - 1) * 0.35, x = (spot(i, 0) - 0.5 + soft()) * PATCH, y = (spot(i, 1) - 0.5 + soft()) * PATCH, long = 0.62 + 0.6 * R(), w = 0.0011 * wide * (0.75 + 0.5 * R()) + 0.0013, tone = 0.72 + 0.56 * R(), h = R(), dry = R() > 0.94;
    const hue = [0.86 + 0.36 * h, 1.04 + 0.02 * h, 0.8 + 0.1 * h], at: [number, number, number][] = [], c: [number, number, number][] = [];
    for (let k = 0; k < 5; k++) {
      const t = k < 2 ? 0 : k < 4 ? 0.52 : 1, o = bend * (t === 1 ? 0.68 : t ? 0.2 : 0) * long * 0.06, up = (t === 1 ? 1 - 0.32 * bend * bend : t ? 0.51 : 0) * long, q = (k & 1 ? 1 : -1) * (t === 1 ? 0 : t ? 0.86 : 1) * w, shade = tone * (0.85 + 0.4 * t);
      at.push([x + to[0] * o + side[0] * q, y + to[1] * o + side[1] * q, up]);
      c.push([0, 1, 2].map((m) => Math.min(1.95, shade * hue[m] * (dry ? 1 + (([1.7, 1.22, 1.1][m] - 1) * t) : 1))) as [number, number, number]);
    }
    out.push({ x, y, at, c, to });
  }
  return out;
}

const FACES = [0, 1, 2, 2, 1, 3, 2, 3, 4];
/** Blades as a mesh. put: place (mm) of a corner, colour of the blade there, or null for a blade that cannot stand. */
function asGeometry(list: ReturnType<typeof patch>, put: (b: ReturnType<typeof patch>[number], i: number) => { place(p: [number, number, number]): [number, number, number]; c: [number, number, number]; petal?: [number, number, number] | null } | null, into?: { pos: number[]; nor: number[]; col: number[]; ix: number[] }) {
  const o = into ?? { pos: [], nor: [], col: [], ix: [] };
  for (const [i, b] of list.entries()) {
    const how = put(b, i);
    if (!how) continue;
    const v = o.pos.length / 3, petal = how.petal;
    b.at.forEach((q, k) => {
      // A flower: a petal at the end of the blade, a little over the leaves.
      const p: [number, number, number] = !petal || k < 2 ? q : k < 4 ? [b.x + (q[0] - b.x) * 2.3, b.y + (q[1] - b.y) * 2.3, b.at[4][2] * 0.94] : [q[0], q[1], q[2] * 1.1];
      o.pos.push(...how.place(p));
      // The light of a blade: mostly that of the lawn it stands in.
      const t = k < 2 ? 0 : k < 4 ? 0.52 : 1, l = Math.hypot(0.35, 1);
      o.nor.push((-b.to[0] * 0.35 * t) / l, (-b.to[1] * 0.35 * t) / l, 1 / l);
      if (petal && k > 1) o.col.push(...petal); else o.col.push(b.c[k][0] * how.c[0], b.c[k][1] * how.c[1], b.c[k][2] * how.c[2]);
    });
    for (const f of FACES) o.ix.push(v + f);
  }
  return o;
}
function mesh(o: ReturnType<typeof asGeometry>): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(o.col, 3));
  g.setIndex(o.ix);
  return g;
}

/**
 * The grass that a final picture shows, as shapes for the light simulation. roots: everything in it; near: how large
 * things are at the nearest place of a box (px per mm), sees: whether a box is in the picture.
 */
export function grassFor(renderer: THREE.WebGLRenderer, roots: THREE.Object3D[], eye: THREE.Vector3, sees: (b: THREE.Box3) => boolean): { root: THREE.Object3D; dispose(): void } | null {
  // The objects stay where they are: this scene only names them.
  const scene = new THREE.Scene(), above = new Above(renderer, 2048), reach = FINE[FINE.length - 1].to;
  scene.children = roots.slice();
  try {
    above.find(scene);
    if (!above.lawns.length || !above.take(scene, eye.x, eye.y, 2 * (reach + 1)) || eye.z > above.range[1] + reach * 1000) return null;
    const at = above.read(), { from } = above, S = PATCH * 1000, n = Math.ceil(reach / PATCH), ci = Math.floor(eye.x / S), cj = Math.floor(eye.y / S), box = new THREE.Box3();
    const kinds = FINE.map((f, k) => Array.from({ length: KINDS }, (_, i) => patch(f.n, f.wide, 11 + k * 100 + i * 7))), sets = kinds.map((l) => l.map(() => ({ m: [] as THREE.Matrix4[], c: [] as THREE.Color[] })));
    const edge = { pos: [], nor: [], col: [], ix: [] } as ReturnType<typeof asGeometry>;
    const cells: [number, number, number][] = [];
    for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) cells.push([Math.hypot((i + 0.5) * S - eye.x, (j + 0.5) * S - eye.y), i, j]);
    cells.sort((a, b) => a[0] - b[0]);
    for (const [flat, i, j] of cells) {
      const x = ((i + 0.5) * S - from.x) / 1000, y = ((j + 0.5) * S - from.y) / 1000;
      // The square at five by five places: is all of it free, or some?
      let free = 0, tall = 0, z = 0, blooms = false;
      const c = [0, 0, 0], hs: (number | null)[] = [];
      for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const q = at(x + a * PATCH * 0.31, y + b * PATCH * 0.31); hs.push(q ? q.z : null); if (q) { free++; blooms ||= q.bloom > 0; tall += q.tall; z += q.z; for (let k = 0; k < 3; k++) c[k] += q.c[k]; } }
      if (!free) continue;
      tall /= free; z /= free;
      const d = Math.hypot(flat / 1000, (eye.z - from.z) / 1000 - z), k = FINE.findIndex((f) => d < f.to);
      if (k < 0) continue;
      box.min.set((i - 0.3) * S, (j - 0.3) * S, from.z + z * 1000 - 200); box.max.set((i + 1.3) * S, (j + 1.3) * S, from.z + z * 1000 + 400);
      if (!sees(box)) continue;
      const low = 1 - Math.max(0, Math.min(1, (d - reach * 0.75) / (reach * 0.25))), kind = Math.floor(hash(i * 5 + 77, j * 11 + 13) * KINDS), turn = Math.floor(hash(i * 3 + 1000, j * 7 + 500) * 4), cos = [1, 0, -1, 0][turn], sin = [0, 1, 0, -1][turn];
      if (free === 25 && !blooms) {
        const col = (m: number) => ((hs[m + 4]! - hs[m]!) / (4 * 0.31 * PATCH)), sx = (col(0) + col(10) + col(20)) / 3, sy = [0, 2, 4].reduce((q, m) => q + (hs[20 + m]! - hs[m]!) / (4 * 0.31 * PATCH), 0) / 3;
        // Turned, stretched to the length of the grass there, and leaning with the ground.
        sets[k][kind].m.push(new THREE.Matrix4().set(cos * 1000, -sin * 1000, 0, (i + 0.5) * S, sin * 1000, cos * 1000, 0, (j + 0.5) * S, (sx * cos + sy * sin) * 1000, (-sx * sin + sy * cos) * 1000, tall * low * 1000, from.z + z * 1000 - 4, 0, 0, 0, 1));
        sets[k][kind].c.push(new THREE.Color(c[0] / free, c[1] / free, c[2] / free).multiplyScalar(SINGLE));
      } else if (edge.ix.length < EDGE * 3) asGeometry(kinds[k][kind], (b, m) => {
        const wx = x + cos * b.x - sin * b.y, wy = y + sin * b.x + cos * b.y, q = at(wx, wy);
        return q && { petal: q.bloom && hash(m, 21) < FLOWERS ? petalOf(q.bloom, hash(m, 22), hash(m, 23)) : null, c: q.c.map((v) => v * SINGLE) as [number, number, number], place: (p) => [from.x + (x + cos * p[0] - sin * p[1]) * 1000, from.y + (y + sin * p[0] + cos * p[1]) * 1000, from.z + (q.z + p[2] * q.tall * low) * 1000 - 4] };
      }, edge);
    }
    const mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.7, specularIntensity: 0.35, metalness: 0, side: THREE.DoubleSide }), root = new THREE.Group(), geos: THREE.BufferGeometry[] = [];
    mat.userData.leaf = true;
    sets.forEach((l, k) => l.forEach((s, i) => {
      if (!s.m.length) return;
      const g = mesh(asGeometry(kinds[k][i], () => ({ c: [1, 1, 1], place: (p) => p }))), im = new THREE.InstancedMesh(g, mat, s.m.length);
      s.m.forEach((m, q) => { im.setMatrixAt(q, m); im.setColorAt(q, s.c[q]); });
      im.name = 'grass'; geos.push(g); root.add(im);
    }));
    if (edge.ix.length) { const g = mesh(edge); geos.push(g); root.add(new THREE.Mesh(g, mat)); }
    return { root, dispose() { for (const g of geos) g.dispose(); mat.dispose(); } };
  } finally { above.dispose(); }
}
