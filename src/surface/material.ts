// 6.1: the 3D material of a composed surface: its colour and roughness come from one picture and its relief from another,
// both packed for the graphics card. A copy of the material shows the same surface.

import * as THREE from 'three';
import { withLight } from '../render6/light/attach';
import { roomKey } from '../render6/light/roomShader';
import type { Surface } from './store';

type Shader = THREE.WebGLProgramParametersWithUniforms;
/** A further change of the shader (cloth that moves), with a name of its own. */
export interface More { key: string; patch(sh: Shader): void }

/** The slopes of the relief: directions T and B on the surface, both one mm long whatever the size of the picture. */
const TILT = (map: string, uv: string, frame: string) => `
  vec2 slope = ( texture2D( ${map}, ${uv} ).xy * 255.0 - 128.0 ) / 127.0 * uGain * normalScale;
  normal = normalize( normal + ${frame}[0] * ( slope.x * inversesqrt( max( 1e-12, dot( ${frame}[0], ${frame}[0] ) ) ) ) + ${frame}[1] * ( slope.y * inversesqrt( max( 1e-12, dot( ${frame}[1], ${frame}[1] ) ) ) ) );`;

/** Soft patches of lighter and darker ground, from one to twenty metres wide. */
const BROAD = `
varying vec2 vBroad;
float broadCell( vec2 i ) { return fract( sin( dot( mod( i, 289.0 ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
float broadAt( vec2 p ) {
  vec2 i = floor( p ), f = p - i; f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( broadCell( i ), broadCell( i + vec2( 1.0, 0.0 ) ), f.x ), mix( broadCell( i + vec2( 0.0, 1.0 ) ), broadCell( i + 1.0 ), f.x ), f.y ) - 0.5;
}`;

export class SurfaceMaterial extends THREE.MeshPhysicalMaterial {
  surface: Surface | null;
  /** The folds and seams of a model (packed relief picture of its own), under the relief of the surface. */
  folds: THREE.Texture | null = null;
  more: More | null = null;

  /** relief: off at the lowest quality level. */
  constructor(surface: Surface | null = null, o: THREE.MeshPhysicalMaterialParameters = {}, relief = true) {
    super({ ...o, roughness: 1, ...(surface ? { map: surface.map, ...(relief && surface.slope ? { normalMap: surface.slope } : {}) } : {}) });
    this.surface = surface;
  }

  /** The surface over the folds of a model, whose relief is read with its own coordinates. */
  over(folds: THREE.Texture): this {
    this.folds = folds; this.normalMap = folds;
    this.defines = { ...this.defines, FOLDS: '', ...(this.surface?.slope ? { FOLDS_RELIEF: '' } : {}) };
    return this;
  }

  /** For wide ground: patches that belong to the place and not to the picture, so its repeat is not seen from afar. */
  broad(): this { this.defines = { ...this.defines, BROAD: '' }; return this; }

  override copy(from: SurfaceMaterial): this {
    super.copy(from);
    this.surface = from.surface; this.more = from.more;
    if (from.folds) this.over(from.folds);
    return this;
  }

  override onBeforeRender(): void { this.surface?.touch(); }

  override customProgramCacheKey(): string { return `surface|${this.more?.key ?? ''}${roomKey()}`; }

  override onBeforeCompile(sh: Shader): void {
    const s = this.surface;
    withLight(sh);
    sh.uniforms.uGain = s?.gain ?? { value: 0 };
    if (this.folds) sh.uniforms.uSlope = { value: s?.slope ?? null };
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', `uniform float uGain;
#ifdef FOLDS_RELIEF
uniform sampler2D uSlope;
#endif
#ifdef BROAD
${BROAD}
#endif
void main() {`)
      .replace('#include <map_fragment>', `
#ifdef USE_MAP
  vec4 surfaceTexel = texture2D( map, vMapUv );
  diffuseColor.rgb *= surfaceTexel.rgb;
#endif
#ifdef BROAD
  diffuseColor.rgb *= 1.0 + 0.1 * broadAt( vBroad * 0.83 ) + 0.13 * broadAt( vBroad * 0.19 ) + 0.13 * broadAt( vBroad * 0.043 );
#endif`)
      .replace('#include <roughnessmap_fragment>', `
float roughnessFactor = roughness;
#ifdef USE_MAP
  roughnessFactor *= surfaceTexel.a;
#endif`)
      .replace('#include <normal_fragment_maps>', `
#ifdef FOLDS
  vec3 foldN = vec3( texture2D( normalMap, vNormalMapUv ).xy * 2.0 - 1.0, 0.0 );
  foldN.z = sqrt( max( 0.05, 1.0 - dot( foldN.xy, foldN.xy ) ) );
  normal = normalize( tbn * foldN );
  #ifdef FOLDS_RELIEF
  mat3 own = getTangentFrame( - vViewPosition, normal, vMapUv );
  #ifdef DOUBLE_SIDED
  own[0] *= faceDirection; own[1] *= faceDirection;
  #endif
  ${TILT('uSlope', 'vMapUv', 'own')}
  #endif
#elif defined( USE_NORMALMAP_TANGENTSPACE )
  ${TILT('normalMap', 'vNormalMapUv', 'tbn')}
#endif`);
    if (this.defines && 'BROAD' in this.defines) sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec2 vBroad;\nvoid main() {').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vBroad = ( modelMatrix * vec4( transformed, 1.0 ) ).xy * 0.001;');
    this.more?.patch(sh);
  }
}
