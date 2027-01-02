// 6.1: the last step of a frame in one pass (it used to be two): the filmic curve, the colours of the screen and the
// project's colour settings. It can also draw from a part of the buffer (while the view moves, the scene is rendered
// with fewer pixels and enlarged here), and average many frames into one sharp picture while the view rests. In a room
// it evens out bright windows and dim corners (balance.ts) and takes out some of the light's own tint, as a camera does.

import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';

const VERT = /* glsl */ `
  precision highp float;
  uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix;
  attribute vec3 position; attribute vec2 uv; varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** A fixed, even grain of less than one grey level: smooth walls and skies show no steps. */
const GRAIN = /* glsl */ `
  float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5; }`;

const FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tDiffuse;
  uniform vec2 part, texel; uniform vec4 pic;
  uniform float brightness, contrast, saturation, warmth, vignette, aspect, grainy;
  #ifdef ROOM
    uniform sampler2D around; uniform vec4 aroundAt; uniform float measured, even; uniform vec3 white;
  #endif
  varying vec2 vUv;
  #include <tonemapping_pars_fragment>
  #include <colorspace_pars_fragment>
  ${GRAIN}
  #ifdef ENLARGE
    // Enlarging with a sharp cubic filter (five reads). The light is squeezed first, so that a lamp gets no dark ring.
    vec3 tap(vec2 p) { vec3 c = texture2D(tDiffuse, clamp(p, 0.5 * texel, part - 0.5 * texel)).rgb; return c / (1.0 + max(c.r, max(c.g, c.b))); }
    vec3 light() {
      vec2 p = vUv * part / texel, c = floor(p - 0.5) + 0.5, f = p - c, f2 = f * f, f3 = f2 * f;
      vec2 w0 = f2 - 0.5 * (f3 + f), w1 = 1.5 * f3 - 2.5 * f2 + 1.0, w3 = 0.5 * (f3 - f2), w12 = 1.0 - w0 - w3, m = (c + (w12 - w1) / w12) * texel;
      vec2 a = (c - 1.0) * texel, b = (c + 2.0) * texel;
      float n = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
      vec3 s = (tap(vec2(m.x, a.y)) * w12.x * w0.y + tap(vec2(a.x, m.y)) * w0.x * w12.y + tap(m) * w12.x * w12.y + tap(vec2(b.x, m.y)) * w3.x * w12.y + tap(vec2(m.x, b.y)) * w12.x * w3.y) / n;
      s = clamp(s, 0.0, 0.999);
      return s / (1.0 - max(s.r, max(s.g, s.b)));
    }
  #else
    vec3 light() { return texture2D(tDiffuse, vUv).rgb; }
  #endif
  void main() {
    vec3 c = light();
    #ifdef ROOM
      vec2 ab = texture2D(around, vUv * aroundAt.zw + aroundAt.xy).rg;
      float over = ab.x * log2(max(1e-4, dot(c, vec3(0.2126, 0.7152, 0.0722)) * measured)) + ab.y + 2.3219281;
      c *= white * exp2(-(over > 0.0 ? over * 0.62 : over * 0.28) * even);
    #endif
    #if TONE == 1
      c = AgXToneMapping(c);
    #elif TONE == 2
      c = NeutralToneMapping(c);
    #else
      c = ACESFilmicToneMapping(c);
    #endif
    c = sRGBTransferOETF(vec4(c, 1.0)).rgb;
    #ifdef GRADE
      c += brightness * 0.25;
      c = (c - 0.5) * (1.0 + contrast) + 0.5;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, 1.0 + saturation);
      c *= vec3(1.0 + warmth * 0.08, 1.0 + warmth * 0.01, 1.0 - warmth * 0.09);
      vec2 d = ((vUv - pic.xy) / pic.zw - 0.5) * vec2(aspect, 1.0);
      c *= 1.0 - vignette * smoothstep(0.35, 1.05, length(d) * 1.25);
    #endif
    gl_FragColor = vec4(clamp(c, 0.0, 1.0) + grainy * grain(gl_FragCoord.xy) / 255.0, 1.0);
  }`;

const SHOW = /* glsl */ `
  precision highp float;
  uniform sampler2D tDiffuse; varying vec2 vUv;
  ${GRAIN}
  void main() { gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb + grain(gl_FragCoord.xy) / 255.0, 1.0); }`;

export interface GradeValues { brightness: number; contrast: number; saturation: number; warmth: number; vignette: number }

/** 6.1: how a room is seen: the brightness around each place (balance.ts; where in it the picture is: corner and size), the exposure it was measured with, how much is evened out, and the white balance. */
export interface RoomLook { around: THREE.Texture; at: THREE.Vector4; measured: number; even: number; white: [number, number, number] }

const FLAT = new THREE.PlaneGeometry(2, 2);

export class FinishPass extends Pass {
  readonly grade: GradeValues = { brightness: 0, contrast: 0, saturation: 0, warmth: 0, vignette: 0 };
  aspect = 1;
  /** 6.1: the part of the view that will be the picture, from the top left, 0 to 1 (null: all of it): its edges get darker, as they will in the file. */
  frame: { x: number; y: number; w: number; h: number } | null = null;
  /** Share of the buffer's width and height that holds the scene. */
  part = 1;
  /** Averaging: the target that collects the frames, the share of the new frame in it, and whether the average is shown (null: draw as usual). */
  into: { target: THREE.WebGLRenderTarget; share: number; show: boolean } | null = null;
  /** 6.1: the camera is in a room (null: outside). rooms: it could be soon (its programs are asked for ahead). */
  room: RoomLook | null = null; rooms = false;
  private mat: THREE.RawShaderMaterial;
  private show: THREE.RawShaderMaterial;
  private quad: FullScreenQuad;

  constructor() {
    super();
    const n = () => ({ value: 0 });
    this.mat = new THREE.RawShaderMaterial({ name: 'Finish', vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false, defines: { TONE: 0 }, uniforms: { tDiffuse: { value: null }, toneMappingExposure: { value: 1 }, part: { value: new THREE.Vector2(1, 1) }, texel: { value: new THREE.Vector2() }, pic: { value: new THREE.Vector4(0, 0, 1, 1) }, brightness: n(), contrast: n(), saturation: n(), warmth: n(), vignette: n(), aspect: { value: 1 }, grainy: { value: 1 }, around: { value: null }, aroundAt: { value: new THREE.Vector4() }, measured: n(), even: n(), white: { value: new THREE.Vector3() } } });
    this.show = new THREE.RawShaderMaterial({ name: 'FinishShow', vertexShader: VERT, fragmentShader: SHOW, depthTest: false, depthWrite: false, uniforms: { tDiffuse: { value: null } } });
    this.mat.blendEquation = THREE.AddEquation;
    this.mat.blendSrc = THREE.ConstantAlphaFactor; this.mat.blendDst = THREE.OneMinusConstantAlphaFactor;
    this.mat.blending = THREE.NoBlending;
    this.show.blending = THREE.NoBlending;
    this.quad = new FullScreenQuad(this.mat);
  }

  private define(name: string, v: number | '' | undefined) {
    const d = this.mat.defines as Record<string, number | string>;
    if (d[name] === v) return;
    if (v === undefined) delete d[name]; else d[name] = v;
    this.mat.needsUpdate = true;
  }

  /** Names what the programs of this pass depend on (besides the tone curve). */
  get key() { return `${Object.values(this.grade).some((v) => Math.abs(v) > 1e-4) ? 'grade' : 'plain'}${this.rooms ? ' rooms' : ''}`; }

  /** 6.1: asks for the programs of the next frames: with and without enlarging, outside and in a room. */
  ahead(ask: (o: THREE.Object3D, target: THREE.WebGLRenderTarget | null) => void, target: THREE.WebGLRenderTarget | null) {
    const D = this.mat.defines as Record<string, '' | undefined>, had = [D.ENLARGE, D.ROOM], o = new THREE.Mesh(FLAT, this.mat);
    this.define('GRADE', this.key.startsWith('grade') ? '' : undefined);
    for (const r of this.rooms ? ['', undefined] as const : [undefined]) for (const v of ['', undefined] as const) { this.define('ROOM', r); this.define('ENLARGE', v); ask(o, target); }
    this.define('ENLARGE', had[0]); this.define('ROOM', had[1]);
    ask(new THREE.Mesh(FLAT, this.show), null);
  }

  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    const u = this.mat.uniforms, g = this.grade;
    u.tDiffuse.value = readBuffer.texture;
    u.toneMappingExposure.value = renderer.toneMappingExposure;
    // The part is a whole number of pixels.
    u.part.value.set(Math.round(readBuffer.width * this.part) / readBuffer.width, Math.round(readBuffer.height * this.part) / readBuffer.height);
    u.texel.value.set(1 / readBuffer.width, 1 / readBuffer.height);
    const f = this.frame;
    if (f) u.pic.value.set(f.x, 1 - f.y - f.h, f.w, f.h); else u.pic.value.set(0, 0, 1, 1);
    u.aspect.value = f ? (this.aspect * f.w) / f.h : this.aspect;
    let any = false;
    for (const k of ['brightness', 'contrast', 'saturation', 'warmth', 'vignette'] as const) { u[k].value = g[k]; if (Math.abs(g[k]) > 1e-4) any = true; }
    this.define('GRADE', any ? '' : undefined);
    this.define('ENLARGE', this.part < 1 ? '' : undefined);
    this.define('ROOM', this.room ? '' : undefined);
    if (this.room) { u.around.value = this.room.around; u.aroundAt.value.copy(this.room.at); u.measured.value = this.room.measured; u.even.value = this.room.even; u.white.value.fromArray(this.room.white); }
    this.define('TONE', renderer.toneMapping === THREE.AgXToneMapping ? 1 : renderer.toneMapping === THREE.NeutralToneMapping ? 2 : 0);
    const { into } = this;
    u.grainy.value = into ? 0 : 1;
    this.quad.material = this.mat;
    if (!into) {
      this.mat.blending = THREE.NoBlending;
      renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
      this.quad.render(renderer);
      return;
    }
    this.mat.blending = into.share < 1 ? THREE.CustomBlending : THREE.NoBlending;
    this.mat.blendAlpha = into.share;
    renderer.setRenderTarget(into.target);
    this.quad.render(renderer);
    if (!into.show) return;
    this.show.uniforms.tDiffuse.value = into.target.texture;
    this.quad.material = this.show;
    renderer.setRenderTarget(null);
    this.quad.render(renderer);
  }

  dispose() { this.mat.dispose(); this.show.dispose(); this.quad.dispose(); }
}
