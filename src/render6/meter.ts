// 6.1: the light meter of a photo: how bright a part of a drawn picture is, before its exposure. Measured as the
// professional render does it (tracer/picture.ts): on average, without the darkest and the brightest parts of it.

import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const W = 64, H = 36;
/** The brightness (as a power of 2) is written into two bytes: from 2⁻¹⁶ to 2¹⁶. */
const LOW = -16, SPAN = 32;

/** The typical one of many brightnesses (powers of 2); nothing at all does not count. */
export function typical(vals: number[]): number | null {
  const v = vals.filter((x) => x > LOW + 0.01).sort((a, b) => a - b);
  let s = 0, n = 0;
  for (let i = Math.floor(v.length * 0.08); i < v.length * 0.92; i++) { s += v[i]; n++; }
  return n ? s / n : null;
}

export class Meter {
  private rt = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private px = new Uint8Array(W * H * 4);
  private mat = new THREE.RawShaderMaterial({
    name: 'Meter', depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    uniforms: { map: { value: null }, part: { value: new THREE.Vector4() } },
    vertexShader: 'attribute vec3 position; attribute vec2 uv; varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: /* glsl */`
      precision highp float;
      uniform sampler2D map; uniform vec4 part; varying vec2 vUv;
      void main() {
        vec3 c = vec3( 0.0 );
        for ( int j = 0; j < 4; j ++ ) for ( int i = 0; i < 4; i ++ ) c += min( texture2D( map, part.xy + ( vUv + ( vec2( float( i ), float( j ) ) - 1.5 ) * 0.25 / vec2( ${W}.0, ${H}.0 ) ) * part.zw ).rgb, vec3( 1000.0 ) );
        float v = clamp( ( log2( max( 1e-6, dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) / 16.0 ) ) - ( ${LOW}.0 ) ) / ${SPAN}.0, 0.0, 1.0 ) * 255.0;
        gl_FragColor = vec4( floor( v ) / 255.0, fract( v ), 0.0, 1.0 );
      }`,
  });
  private quad = new FullScreenQuad(this.mat);

  /** The typical brightness, as a power of 2, of a part (corner and size from the bottom left, shares of the texture). */
  read(r: THREE.WebGLRenderer, map: THREE.Texture, part: THREE.Vector4): number | null {
    const old = r.getRenderTarget(), auto = r.autoClear;
    this.mat.uniforms.map.value = map; this.mat.uniforms.part.value.copy(part);
    r.autoClear = false;
    r.setRenderTarget(this.rt);
    this.quad.render(r);
    r.readRenderTargetPixels(this.rt, 0, 0, W, H, this.px);
    r.setRenderTarget(old);
    r.autoClear = auto;
    const vals: number[] = [];
    for (let i = 0; i < this.px.length; i += 4) vals.push(((this.px[i] + this.px[i + 1] / 255) / 255) * SPAN + LOW);
    return typical(vals);
  }

  dispose() { this.rt.dispose(); this.mat.dispose(); this.quad.dispose(); }
}
