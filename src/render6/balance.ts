// 6.1: the balance between a dim room and a bright window, as the professional render makes it (tracer/picture.ts): the
// brightness around each place of the picture, soft within surfaces and sharp at their edges (a guided filter), is found
// in a tiny copy of it. The last step of the frame (finish.ts) then takes bright areas down and lifts dark ones a little.

import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/** Pixels along the longer side of the tiny copy. */
const SIDE = 128;
const VERT = 'attribute vec3 position; attribute vec2 uv; varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
/** A bell curve (4.5 pixels to its bend), read between the pixels. what: the value at a place. */
const SOFT = (what: string) => /* glsl */`
  precision highp float;
  uniform sampler2D map; uniform vec2 way; varying vec2 vUv;
  vec2 at( vec2 p ) { vec2 v = texture2D( map, p ).rg; ${what} }
  void main() {
    vec2 s = at( vUv ) * 0.0909;
    s += ( at( vUv + way * 1.4812 ) + at( vUv - way * 1.4812 ) ) * 0.1710;
    s += ( at( vUv + way * 3.4563 ) + at( vUv - way * 3.4563 ) ) * 0.1335;
    s += ( at( vUv + way * 5.4316 ) + at( vUv - way * 5.4316 ) ) * 0.0856;
    s += ( at( vUv + way * 7.4072 ) + at( vUv - way * 7.4072 ) ) * 0.0450;
    s += ( at( vUv + way * 9.3833 ) + at( vUv - way * 9.3833 ) ) * 0.0194;
    gl_FragColor = vec4( s, 0.0, 1.0 );
  }`;

export class Balance {
  /** What a finished measurement gives: brightness around a place = x · own brightness + y (both as powers of 2). */
  get map(): THREE.Texture { return this.rt[0].texture; }
  private rt = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }));
  private small = new THREE.RawShaderMaterial({ name: 'BalanceSmall', depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: VERT, uniforms: { map: { value: null }, part: { value: new THREE.Vector2() }, texel: { value: new THREE.Vector2() }, exposure: { value: 1 } }, fragmentShader: /* glsl */`
    precision highp float;
    uniform sampler2D map; uniform vec2 part, texel; uniform float exposure; varying vec2 vUv;
    void main() {
      vec3 c = vec3( 0.0 );
      for ( int j = 0; j < 4; j ++ ) for ( int i = 0; i < 4; i ++ ) c += min( texture2D( map, ( vUv + ( vec2( float( i ), float( j ) ) - 1.5 ) * 0.25 * texel ) * part ).rgb, vec3( 1000.0 ) );
      float l = log2( max( 1e-4, dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) * exposure / 16.0 ) );
      gl_FragColor = vec4( l, l * l, 0.0, 1.0 );
    }` });
  private blur = this.soft('return v;');
  private fit = this.soft('float k = max( 0.0, v.y - v.x * v.x ), a = k / ( k + 0.6 ); return vec2( a, v.x * ( 1.0 - a ) );');
  private quad = new FullScreenQuad();

  private soft(what: string) { return new THREE.RawShaderMaterial({ name: 'BalanceSoft', depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: VERT, fragmentShader: SOFT(what), uniforms: { map: { value: null }, way: { value: new THREE.Vector2() } } }); }

  /** The programs that are needed, to be asked for ahead. */
  get ahead(): THREE.Material[] { return [this.small, this.blur, this.fit]; }

  /** Measures a picture of which only `part` (share of width and height) is drawn. */
  measure(r: THREE.WebGLRenderer, from: THREE.WebGLRenderTarget, part: THREE.Vector2, exposure: number) {
    const k = SIDE / Math.max(from.width, from.height), w = Math.max(8, Math.round(from.width * k)), h = Math.max(8, Math.round(from.height * k)), [A, B] = this.rt;
    A.setSize(w, h); B.setSize(w, h);
    const pass = (m: THREE.RawShaderMaterial, map: THREE.Texture, to: THREE.WebGLRenderTarget) => { m.uniforms.map.value = map; this.quad.material = m; r.setRenderTarget(to); this.quad.render(r); };
    const u = this.small.uniforms;
    u.part.value.copy(part); u.texel.value.set(1 / w, 1 / h); u.exposure.value = exposure;
    pass(this.small, from.texture, A);
    for (const m of [this.blur, this.fit]) {
      // (The second round works out the filter's two numbers as it reads, then smooths them.)
      m.uniforms.way.value.set(1 / w, 0); pass(m, A.texture, B);
      this.blur.uniforms.way.value.set(0, 1 / h); pass(this.blur, B.texture, A);
    }
  }

  dispose() { for (const t of this.rt) t.dispose(); for (const m of this.ahead) m.dispose(); this.quad.dispose(); }
}
