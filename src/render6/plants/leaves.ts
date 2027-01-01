// 6.1: the two materials of plants. All leaves of a view share one: a sheet of real twigs with cut-out edges, light that
// shines through, and a colour per corner, so that a whole garden is one drawing order for the graphics card.

import * as THREE from 'three';
import { libraryFile } from '../../library/file';
import { SurfaceMaterial } from '../../surface/material';
import type { Level } from '../../surface/pack';
import type { Done } from '../../surface/paint';
import type { Recipe } from '../../surface/compose';
import { alsoAwait, packed, surfaceOf } from '../../surface/store';
import SurfaceWorker from '../../surface/worker?worker&inline';
import type { Resolved } from '../../materials/finish';
import { depthOf } from '../batch';
import { withLight } from '../light/attach';
import { roomKey } from '../light/roomShader';
import { WIND_TIME } from '../wind';
import { BARK_MM } from './grow';

/** The materials are this much brighter than the colours of the corners, which must stay below 1 on phones. */
export const LEAF_TOP = 4;

const page = typeof document !== 'undefined' && typeof Worker !== 'undefined';
type Mip = { data: Uint8Array<ArrayBuffer>; width: number; height: number };

function texture(srgb: boolean): THREE.Texture {
  // Until the sheet is here, leaves cannot be seen.
  const clear = [4, 2, 1].map((n) => ({ data: new Uint8Array(n * n * (srgb ? 4 : 2)), width: n, height: n }));
  const t = new THREE.DataTexture(clear[0].data, 4, 4, srgb ? THREE.RGBAFormat : THREE.RGFormat);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.mipmaps = clear as unknown as THREE.DataTexture['mipmaps'];
  t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}

/** The sheet of leaves as the graphics card and the final render read it. */
export const LEAF: { map: THREE.Texture; slope: THREE.Texture; gain: { value: number }; levels: Level[] | null; packed: boolean; /** What the materials show: 0 nothing, 1 a small sheet, 2 the full one. */ stage: 0 | 1 | 2 } = {
  map: null as unknown as THREE.Texture, slope: null as unknown as THREE.Texture, gain: { value: 0 }, levels: null, packed: true, stage: 0,
};
/** The side of the small sheet, px. */
const FIRST = 256;

/** (Who waits for the pictures need not have asked for a material before.) */
const textures = () => { LEAF.map ??= texture(true); LEAF.slope ??= texture(false); };
let coming: Promise<void> | null = null;
/** Brings the sheet (once). Resolves when it is here or cannot come. */
export function leavesHere(): Promise<void> {
  if (!page || LEAF.levels) return Promise.resolve();
  textures();
  if (!coming) { coming = bring().catch((e) => { console.warn('leaves', e); setTimeout(() => { coming = null; }, 20000); }); alsoAwait(coming); }
  return coming;
}

async function bring() {
  const w = new SurfaceWorker(), pack = packed();
  let small: () => void = () => {};
  alsoAwait(new Promise<void>((ok) => { small = ok; }));
  try {
    const leaves = await Promise.all([libraryFile('plants/leaves.webp'), libraryFile('plants/leaves-n.webp')]);
    const d = await new Promise<Done>((ok, no) => {
      w.onmessage = (e: MessageEvent<Done & { error?: string }>) => {
        if (e.data.error) no(new Error(e.data.error));
        else if (e.data.levels[0].w === FIRST) { put(e.data, false); LEAF.stage = 1; small(); } else ok(e.data);
      };
      w.onerror = no;
      w.postMessage({ leaves, size: pack ? 2048 : 1024, first: FIRST, packed: pack }, leaves);
    });
    put(d, pack);
    LEAF.packed = pack; LEAF.levels = d.levels; LEAF.stage = 2;
  } finally { w.terminate(); small(); }
}

function put(d: Done, pack: boolean) {
  LEAF.gain.value = d.gain;
  show(LEAF.map, d.levels.map((l) => ({ data: l.col as Uint8Array<ArrayBuffer>, width: l.w, height: l.h })), pack ? THREE.RGBA_BPTC_Format : THREE.RGBAFormat);
  show(LEAF.slope, d.levels.map((l) => ({ data: l.slope as Uint8Array<ArrayBuffer>, width: l.w, height: l.h })), pack ? THREE.RED_GREEN_RGTC2_Format : THREE.RGFormat);
}

/** Puts the arrived picture into the texture that the materials already show. */
function show(t: THREE.Texture, mips: Mip[], format: THREE.AnyPixelFormat) {
  t.dispose();
  const x = t as unknown as { isCompressedTexture?: boolean; isDataTexture?: boolean };
  if (format === THREE.RGBA_BPTC_Format || format === THREE.RED_GREEN_RGTC2_Format) { x.isCompressedTexture = true; x.isDataTexture = false; }
  t.format = format as THREE.PixelFormat;
  t.mipmaps = mips as unknown as THREE.Texture['mipmaps'];
  t.image = { data: mips[0].data, width: mips[0].width, height: mips[0].height };
  t.anisotropy = 4;
  t.needsUpdate = true;
}

type Shader = THREE.WebGLProgramParametersWithUniforms;
const SWAY = (wind: boolean) => (wind ? `
  {
#ifdef USE_INSTANCING
    vec4 w0 = modelMatrix * instanceMatrix * vec4( position, 1.0 );
#else
    vec4 w0 = modelMatrix * vec4( position, 1.0 );
#endif
    float ph = dot( w0.xy, vec2( 0.00031, 0.00047 ) );
    transformed.x += sway * ( 0.7 * sin( uWindT * 1.3 + ph ) + 0.3 * sin( uWindT * 2.9 + ph * 2.3 ) );
    transformed.y += sway * 0.5 * sin( uWindT * 1.1 + ph * 1.7 );
  }` : '');
/** Plants move gently in the wind, the higher the more (attribute sway, mm). */
export function windy(sh: Shader, wind: boolean) {
  if (!wind) return;
  sh.uniforms.uWindT = WIND_TIME;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float sway;\nuniform float uWindT;').replace('#include <begin_vertex>', `#include <begin_vertex>${SWAY(true)}`);
}

const leafMats: (THREE.MeshStandardMaterial | undefined)[] = [];
export function leafMaterial(wind: boolean): THREE.MeshStandardMaterial {
  const hit = leafMats[wind ? 1 : 0];
  if (hit) return hit;
  textures();
  void leavesHere();
  const m = new THREE.MeshStandardMaterial({ map: LEAF.map, normalMap: LEAF.slope, color: new THREE.Color(LEAF_TOP, LEAF_TOP, LEAF_TOP), roughness: 0.58, metalness: 0, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide });
  m.alphaToCoverage = true;
  m.userData.leaves = true; m.userData.wind = wind;
  m.customProgramCacheKey = () => (wind ? 'leaves-w' : 'leaves') + roomKey();
  m.onBeforeCompile = (sh) => {
    withLight(sh);
    windy(sh, wind);
    sh.uniforms.uGain = LEAF.gain;
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', `uniform float uGain;
// Light that comes through a leaf from behind, warmer and greener than the light it throws back.
float crownShade;
void RE_Direct_Leaf( const in IncidentLight sunLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  IncidentLight directLight = sunLight;
  directLight.color *= max( crownShade, 0.3 + 0.35 * smoothstep( - 0.2, 0.7, dot( geometryNormal, sunLight.direction ) ) );
  RE_Direct_Physical( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  float back = saturate( 0.18 - 0.82 * dot( geometryNormal, directLight.direction ) ), glow = pow( saturate( dot( - directLight.direction, geometryViewDir ) ), 4.0 );
  reflectedLight.directDiffuse += directLight.color * ( 0.42 * back + 0.5 * glow ) * RECIPROCAL_PI * material.diffuseContribution * vec3( 1.25, 1.15, 0.55 );
}
#undef RE_Direct
#define RE_Direct RE_Direct_Leaf
void main() {
  // Beyond the picture of the sun's shadows a crown still shades itself: from the side of the sun a little, behind it more.
  crownShade = 1.0;
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  { vec3 q = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w; if ( min( q.x, q.y ) < 0.0 || max( q.x, q.y ) > 1.0 ) crownShade = 0.0; }
#endif
#ifdef WIDE_SHADOW
  { vec3 q = vDirectionalShadowCoord[ 1 ].xyz / vDirectionalShadowCoord[ 1 ].w; if ( min( q.x, q.y ) > 0.0 && max( q.x, q.y ) < 1.0 ) crownShade = 1.0; }
#endif`)
      // Seen from the side of the crown's round light, leaves do not turn into mirrors.
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n\tmaterial.specularF90 = 0.2;')
      // Both sides of a leaf take the light of the place in the crown where it grows.
      .replace('#include <normal_fragment_begin>', `
float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;
vec3 normal = normalize( vNormal );
vec3 nonPerturbedNormal = normal;`)
      .replace('#include <normal_fragment_maps>', `
{
  mat3 own = getTangentFrame( - vViewPosition, normal, vNormalMapUv );
  vec2 slope = ( texture2D( normalMap, vNormalMapUv ).xy * 255.0 - 128.0 ) / 127.0 * uGain * 0.7;
  normal = normalize( normal + own[0] * ( slope.x * inversesqrt( max( 1e-12, dot( own[0], own[0] ) ) ) ) + own[1] * ( slope.y * inversesqrt( max( 1e-12, dot( own[1], own[1] ) ) ) ) );
}`);
  };
  const d = new THREE.MeshBasicMaterial({ map: LEAF.map, colorWrite: false, alphaTest: 0.5, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  d.alphaToCoverage = true;
  d.customProgramCacheKey = () => (wind ? 'leaf-depth-w' : 'leaf-depth');
  d.onBeforeCompile = (sh) => windy(sh, wind);
  depthOf.set(m, d);
  return (leafMats[wind ? 1 : 0] = m);
}

const BARK: Recipe = {
  w: BARK_MM, h: BARK_MM, dx: 0.85, dy: 0.85, cut: { k: 'whole' }, gap: null, edge: { w: 0, drop: 0, ragged: 0, dark: 0 }, tone: 0, warm: 0, flat: false, tint: '#ffffff', seed: 1,
  a: { sheet: 'bark', dye: 'tint', c1: '#c8c8c8', c2: '#c8c8c8', k: [0.95, 0.95, 0.95], relief: 9, rough: 0.94, uneven: 0, zoom: 1 },
};
const barkMats: (SurfaceMaterial | undefined)[] = [];
/** Bark of trunks and branches; its colour comes from the corners. */
export function woodMaterial(wind: boolean): THREE.MeshStandardMaterial {
  const hit = barkMats[wind ? 1 : 0];
  if (hit) return hit;
  const m = new SurfaceMaterial(surfaceOf({ spec: { pattern: 'plain', color: '#c8c8c8', color2: '#c8c8c8' } } as unknown as Resolved, BARK), { vertexColors: true, color: new THREE.Color(1 / 0.578, 1 / 0.578, 1 / 0.578), metalness: 0 });
  m.specularIntensity = 0.5;
  m.userData.wind = wind;
  if (wind) m.more = { key: 'wood-w', patch: (sh) => windy(sh, true) };
  return (barkMats[wind ? 1 : 0] = m);
}
