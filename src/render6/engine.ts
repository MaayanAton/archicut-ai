// 6.0: the rendering engine of the 3D views ("Visual Revolution"). One WebGL renderer draws, in this order:
//   1. the far layer: an atmospheric sky and the chosen landscape (sea, hills, town...), with its own depth range;
//   2. the project (building or site) lit by the sun for the chosen hour, by the sky and landscape around it (image
//      based lighting from a cube map of the far layer), by window light and by lamps;
//   3. effects: ambient occlusion (soft contact shadows), glow of bright lights, depth of field for photos, a filmic
//      tone curve, colour adjustment and anti-aliasing.
// The engine does not know buildings or sites: the views add their own objects to `scene` and call render().

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { FXAAPass } from 'three/examples/jsm/postprocessing/FXAAPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { QUALITY, type QualityMode, type QualitySpec } from './quality';
import { DEFAULT_SUN, daylight, sunAzAlt, sunVector } from './sun';
import { SkyDome, skyUniforms, type SkyUniforms } from './sky';
import { buildLandscape, nearRadius, type Landscape, type LandscapeId } from './landscape';
import { NIGHT, WIND_TIME } from './wind';
import { halfTable } from '../tracer/half';

export interface EnvSettings {
  landscape: LandscapeId;
  /** Direction of the landscape's main view (sea, lake), degrees counter-clockwise from +X. */
  viewDir: number;
  hour: number;
  day: number;
  lat: number;
  /** Plan north, degrees from +Y counter-clockwise (the project's north). */
  north: number;
  clouds: number;
  /** Exposure in stops (-2..2), brightness, contrast, saturation (-1..1), warmth (-1..1), vignette (0..1). */
  exposure: number;
  brightness: number;
  contrast: number;
  saturation: number;
  warmth: number;
  vignette: number;
  /** Strength of the sun and of the sky light (multipliers, 0..2). */
  sunPower: number;
  skyPower: number;
}

export const DEFAULT_ENV: EnvSettings = {
  landscape: 'hills', viewDir: -90, hour: DEFAULT_SUN.hour, day: DEFAULT_SUN.day, lat: DEFAULT_SUN.lat, north: 0, clouds: 0.25,
  exposure: 0, brightness: 0, contrast: 0.08, saturation: 0.06, warmth: 0, vignette: 0.18, sunPower: 1, skyPower: 1,
};

export type ToneMap = 'aces' | 'agx' | 'neutral';

const GRADE_SHADER = {
  uniforms: { tDiffuse: { value: null }, brightness: { value: 0 }, contrast: { value: 0 }, saturation: { value: 0 }, warmth: { value: 0 }, vignette: { value: 0 }, aspect: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float brightness, contrast, saturation, warmth, vignette, aspect; varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb + brightness * 0.25;
      col = (col - 0.5) * (1.0 + contrast) + 0.5;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, 1.0 + saturation);
      col *= vec3(1.0 + warmth * 0.08, 1.0 + warmth * 0.01, 1.0 - warmth * 0.09);
      vec2 d = (vUv - 0.5) * vec2(aspect, 1.0);
      col *= 1.0 - vignette * smoothstep(0.35, 1.05, length(d) * 1.25);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a);
    }`,
};

let areaInit = false;

export interface WindowLight { c: THREE.Vector3; n: THREE.Vector3; w: number; h: number }
/** A light fitting of the project (from the model): position (mm), colour, relative power, kind. */
/**
 * Strength of a fitting of power 1 (distances are in mm, so 1e6 = 1 unit at 1 m). The scene is lit on the renderer's own
 * scale (the noon sun is 3.2), not in physical lux, so the lamps are scaled to it: about 1.2 at 2 m, which with the
 * night exposure gives a warm, readable room without burning out the surfaces near the fitting.
 */
export const LAMP_I = 5e6;

export interface LampDef { x: number; y: number; z: number; color: string; power: number; type: 'point' | 'spot' | 'strip'; /** Fades to nothing at this distance, mm (lamps inside a tub). */ range?: number; /** 6.1: the item that holds it, and half its length vector (light strips), mm. */ id?: string; half?: [number, number, number] }

export class VizEngine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly far = new THREE.Scene();
  readonly farCam = new THREE.PerspectiveCamera(45, 1, 1000, 6e7);
  camera: THREE.Camera;
  readonly sky: SkyUniforms = skyUniforms();
  readonly dome = new SkyDome(this.sky);
  readonly sun = new THREE.DirectionalLight(0xffffff, 3);
  readonly farSun = new THREE.DirectionalLight(0xffffff, 3);
  readonly farHemi = new THREE.HemisphereLight(0xbfd4ff, 0x5a5242, 0.9);
  readonly fill = new THREE.HemisphereLight(0xdfe8ff, 0x8a7a66, 0);
  mode: QualityMode = 'balanced';
  q: QualitySpec = QUALITY.balanced;
  env: EnvSettings = { ...DEFAULT_ENV };
  toneMap: ToneMap = 'aces';
  night = 0;
  sunDir = new THREE.Vector3(0, -0.5, 0.7);
  landscape: Landscape | null = null;
  bounds = { c: new THREE.Vector3(), R: 10000, groundZ: 0 };
  private box: THREE.Box3 | null = null;
  /** Inside a building the sky light is weaker (it only enters through openings). */
  interior = 0;
  private landKey = '';
  private envRT: THREE.WebGLRenderTarget | null = null;
  private cubeRT: THREE.WebGLCubeRenderTarget | null = null;
  private envDirty = true;
  private pmrem: THREE.PMREMGenerator;
  private composer!: EffectComposer;
  private farPass!: RenderPass;
  private mainPass!: RenderPass;
  private gtao: GTAOPass | null = null;
  private bloom: UnrealBloomPass | null = null;
  bokeh: BokehPass | null = null;
  private grade!: ShaderPass;
  private aaPass: SMAAPass | FXAAPass | null = null;
  private size = { w: 1, h: 1 };
  private windowLights: THREE.RectAreaLight[] = [];
  private windows: WindowLight[] = [];
  private lampDefs: LampDef[] = [];
  private lamps: THREE.Light[] = [];
  private lampKey = '';
  /** Light fittings on in daylight too (otherwise they light the scene from dusk on). */
  lampsDay = false;
  /** The user's shadow switch (the quality mode may still turn shadows off). */
  private shadowsWanted = true;
  /** Background when the landscape layer is off (orthographic views, white sheets). */
  plainBackground: THREE.Color | null = null;
  /** Called after the environment changed (the views redraw). */
  onChange: (() => void) | null = null;
  /** True while a still or a panorama is being made: the views must not draw in between. */
  busy = false;

  constructor(opts: { preserve?: boolean } = {}) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: opts.preserve ?? true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.camera = new THREE.PerspectiveCamera(45, 1, 10, 1e7);
    this.farCam.up.set(0, 0, 1);
    this.far.add(this.dome, this.farSun, this.farSun.target, this.farHemi);
    this.farHemi.up.set(0, 0, 1);
    this.fill.up.set(0, 0, 1);
    this.sun.castShadow = true;
    this.scene.add(this.sun, this.sun.target, this.fill);
    if (!areaInit) { RectAreaLightUniformsLib.init(); areaInit = true; }
    this.buildComposer();
  }

  get canvas() { return this.renderer.domElement; }

  // ------------------------------------------------------------ quality

  setQuality(mode: QualityMode) {
    this.mode = mode;
    this.q = QUALITY[mode];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.q.pixelRatio));
    this.renderer.shadowMap.enabled = this.q.shadows && this.shadowsWanted;
    this.sun.castShadow = this.q.shadows && this.shadowsWanted;
    this.sun.shadow.mapSize.set(this.q.shadowMap, this.q.shadowMap);
    this.sun.shadow.radius = this.q.shadowRadius;
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null as unknown as THREE.WebGLRenderTarget;
    this.landKey = '';
    this.envDirty = true;
    this.buildComposer();
    this.resize(this.size.w, this.size.h);
    this.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; if (m) (Array.isArray(m) ? m : [m]).forEach((x) => (x.needsUpdate = true)); });
  }

  private buildComposer() {
    this.composer?.dispose();
    this.gtao?.dispose();
    this.bloom?.dispose();
    this.bokeh?.dispose();
    const w = Math.max(1, this.size.w), h = Math.max(1, this.size.h);
    const pr = this.renderer.getPixelRatio();
    const rt = new THREE.WebGLRenderTarget(w * pr, h * pr, { type: THREE.HalfFloatType, samples: this.q.msaa });
    this.composer = new EffectComposer(this.renderer, rt);
    this.farPass = new RenderPass(this.far, this.farCam);
    this.mainPass = new RenderPass(this.scene, this.camera);
    this.mainPass.clear = false;
    this.mainPass.clearDepth = true;
    this.composer.addPass(this.farPass);
    this.composer.addPass(this.mainPass);
    this.gtao = null;
    if (this.q.ao) {
      const g = new GTAOPass(this.scene, this.camera, w, h);
      g.updateGtaoMaterial({ radius: 650, distanceExponent: 1.6, thickness: 900, scale: 1.15, samples: this.q.aoSamples, distanceFallOff: 1, screenSpaceRadius: false });
      g.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
      g.blendIntensity = 0.9;
      this.gtao = g;
      this.composer.addPass(g);
    }
    this.bokeh = new BokehPass(this.scene, this.camera, { focus: 4000, aperture: 0.00002, maxblur: 0.006 });
    this.bokeh.enabled = false;
    this.composer.addPass(this.bokeh);
    this.bloom = null;
    if (this.q.bloom) {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.5, 1.6);
      this.composer.addPass(this.bloom);
    }
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GRADE_SHADER);
    this.composer.addPass(this.grade);
    this.aaPass = this.q.aa === 'smaa' ? new SMAAPass() : this.q.aa === 'fxaa' ? new FXAAPass() : null;
    if (this.aaPass) this.composer.addPass(this.aaPass);
  }

  /** Shadows on or off (within what the quality mode allows). */
  setShadows(on: boolean) {
    if (on === this.shadowsWanted) return;
    this.shadowsWanted = on;
    this.renderer.shadowMap.enabled = this.q.shadows && on;
    this.sun.castShadow = this.q.shadows && on;
    this.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; if (m) (Array.isArray(m) ? m : [m]).forEach((x) => (x.needsUpdate = true)); });
  }

  private nearAt = new THREE.Vector3(Infinity, 0, 0);
  /** After the camera moved a few metres: the window lights and lamps nearest to it are chosen again. */
  refreshNear() {
    if (this.camera.position.distanceTo(this.nearAt) < 1500) return;
    this.nearAt.copy(this.camera.position);
    this.updateWindowLights();
    this.updateLamps();
  }

  /** Lamps on in daylight too. */
  setLampsDay(on: boolean) { if (on !== this.lampsDay) { this.lampsDay = on; this.updateLamps(); } }

  // ------------------------------------------------------------ size, camera

  resize(w: number, h: number) {
    if (!w || !h) return;
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    (this.grade.uniforms.aspect as { value: number }).value = w / h;
  }

  setCamera(cam: THREE.Camera) {
    this.camera = cam;
    this.mainPass.camera = cam;
    if (this.gtao) this.gtao.camera = cam;
    if (this.bokeh) (this.bokeh as unknown as { camera: THREE.Camera }).camera = cam;
  }

  /** Size of the project: centre, radius and ground level (mm), and its box. Fits the sun's shadow and the near ground. */
  setBounds(c: THREE.Vector3, R: number, groundZ: number, box?: THREE.Box3) {
    const moved = c.distanceTo(this.bounds.c) > 200 || Math.abs(R - this.bounds.R) > 200 || Math.abs(groundZ - this.bounds.groundZ) > 10;
    this.bounds = { c: c.clone(), R, groundZ };
    if (box) this.box = box.clone();
    if (moved) { this.landKey = ''; this.envDirty = true; }
    this.placeSun();
  }

  // ------------------------------------------------------------ environment

  setEnv(e: Partial<EnvSettings>) {
    const prev = this.env;
    this.env = { ...this.env, ...e };
    if (prev.landscape !== this.env.landscape || prev.viewDir !== this.env.viewDir) this.landKey = '';
    if (prev.hour !== this.env.hour || prev.day !== this.env.day || prev.lat !== this.env.lat || prev.north !== this.env.north || prev.clouds !== this.env.clouds || prev.skyPower !== this.env.skyPower) this.envDirty = true;
    this.placeSun();
  }

  setToneMap(t: ToneMap) {
    this.toneMap = t;
    this.renderer.toneMapping = t === 'agx' ? THREE.AgXToneMapping : t === 'neutral' ? THREE.NeutralToneMapping : THREE.ACESFilmicToneMapping;
  }

  private placeSun() {
    const e = this.env;
    const { az, alt } = sunAzAlt({ hour: e.hour, day: e.day, lat: e.lat });
    const v = sunVector(az, alt, e.north);
    this.sunDir.set(v[0], v[1], v[2]).normalize();
    const L = daylight(alt);
    this.night = L.night;
    const { c, R } = this.bounds;
    // The sun: a directional light whose shadow covers the project.
    const dir = this.sunDir.clone();
    if (dir.z < 0.02) dir.z = 0.02;
    const moon = L.night > 0.5;
    this.sun.position.copy(c).addScaledVector(moon ? new THREE.Vector3(-0.4, 0.5, 0.75).normalize() : dir.normalize(), R * 3);
    this.sun.target.position.copy(c);
    this.sun.target.updateMatrixWorld();
    this.sun.color.setRGB(...(moon ? [0.55, 0.65, 1] as [number, number, number] : L.sun));
    this.sun.intensity = (moon ? 0.12 : L.sunI) * e.sunPower;
    const sc = this.sun.shadow.camera;
    sc.left = -R * 1.25; sc.right = R * 1.25; sc.top = R * 1.25; sc.bottom = -R * 1.25; sc.near = R * 0.5; sc.far = R * 6;
    sc.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = Math.max(8, R * 0.0006);
    this.farSun.position.copy(dir).multiplyScalar(1e6);
    this.farSun.color.copy(this.sun.color);
    this.farSun.intensity = this.sun.intensity * 0.9;
    this.farHemi.intensity = 0.35 + 0.9 * (1 - L.night);
    this.farHemi.color.setRGB(...L.sky).multiplyScalar(1);
    this.sky.sunDir.value.copy(this.sunDir);
    this.sky.night.value = L.night;
    this.sky.clouds.value = e.clouds;
    this.sky.skyIntensity.value = e.skyPower;
    this.renderer.toneMappingExposure = Math.pow(2, e.exposure) * L.exposure;
    // Bloom only for what is really bright after exposure (lamps, the sun, its glints), never for the whole sky.
    if (this.bloom) this.bloom.threshold = 2.4 / Math.max(0.05, this.renderer.toneMappingExposure);
    const g = this.grade.uniforms;
    (g.brightness as { value: number }).value = e.brightness;
    (g.contrast as { value: number }).value = e.contrast;
    (g.saturation as { value: number }).value = e.saturation;
    (g.warmth as { value: number }).value = e.warmth;
    (g.vignette as { value: number }).value = e.vignette;
    this.landscape?.setLight(L.night);
    this.updateWindowLights();
    this.updateLamps();
  }

  /** Builds the landscape again when its kind, direction, the project's size or the quality changed. */
  private ensureLandscape() {
    const { c, R, groundZ } = this.bounds;
    const key = `${this.env.landscape}|${this.env.viewDir}|${Math.round(c.x / 500)}|${Math.round(c.y / 500)}|${Math.round(R / 500)}|${groundZ}|${this.q.landscapeDensity}`;
    if (key === this.landKey) return;
    this.landKey = key;
    if (this.landscape) { this.far.remove(this.landscape.far); this.scene.remove(this.landscape.near); this.landscape.dispose(); }
    // The flat area ends a few metres beyond the project in the direction of the view (water views open up there).
    const a = (this.env.viewDir * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a);
    const b = this.box;
    const reach = b ? Math.max(...[[b.min.x, b.min.y], [b.max.x, b.min.y], [b.min.x, b.max.y], [b.max.x, b.max.y]].map(([x, y]) => (x - c.x) * dx + (y - c.y) * dy)) : R;
    this.landscape = buildLandscape({ id: this.env.landscape, cx: c.x, cy: c.y, groundZ, nearR: nearRadius(R), plateau: Math.max(6000, reach + 3500), dir: this.env.viewDir, density: this.q.landscapeDensity }, this.sky);
    this.far.add(this.landscape.far);
    this.scene.add(this.landscape.near);
    this.sky.groundColor.value.copy(this.landscape.groundColor);
    const fogFar = (this.landscape.far.userData.fog as number) ?? 1e7;
    this.far.fog = new THREE.Fog(0xb9c6d2, fogFar * 0.05, fogFar);
    this.landscape.setLight(this.night);
    this.envDirty = true;
  }

  /** Haze colour: the sky's colour near the horizon, from the sun's height. */
  private hazeColor(): THREE.Color {
    const alt = Math.asin(this.sunDir.z) * (180 / Math.PI);
    const day = new THREE.Color(0.62, 0.71, 0.82), gold = new THREE.Color(0.95, 0.66, 0.45), night = new THREE.Color(0.02, 0.026, 0.045);
    const c = alt > 12 ? day : alt > 0 ? gold.clone().lerp(day, alt / 12) : gold.clone().lerp(night, Math.min(1, -alt / 8));
    return c.multiplyScalar(this.env.skyPower);
  }

  /** The image-based light: the far layer (sky and landscape) captured in a cube map around the project. */
  private updateEnvironment() {
    if (!this.envDirty) return;
    this.envDirty = false;
    const size = this.q.envSize;
    if (!this.cubeRT || this.cubeRT.width !== size) { this.cubeRT?.dispose(); this.cubeRT = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType }); }
    const cubeCam = new THREE.CubeCamera(1000, 6e7, this.cubeRT);
    const { c, R, groundZ } = this.bounds;
    cubeCam.position.set(c.x, c.y, groundZ + 1600 + R * 0.02);
    this.dome.position.copy(cubeCam.position); this.dome.scale.setScalar(4e7); this.dome.updateMatrixWorld();
    if (this.far.fog) (this.far.fog as THREE.Fog).color.copy(this.hazeColor());
    // White balance of the captured light: a clear sky lights rooms blue; a camera (and the eye) corrects most of it.
    this.sky.desat.value = 0.45;
    cubeCam.update(this.renderer, this.far);
    this.sky.desat.value = 0;
    this.envRT?.dispose();
    this.envRT = this.pmrem.fromCubemap(this.cubeRT.texture);
    this.scene.environment = this.envRT.texture;
  }

  // ------------------------------------------------------------ 6.1: what the professional render needs from the view

  /** The lights of the scene as the live view uses them. */
  get lightState() { return { lamps: this.lampDefs, lampK: this.lampK, windows: this.windows, sun: this.sun, sunDir: this.sunDir.clone(), box: this.box }; }

  /**
   * The sky and the landscape all around as light: an equirectangular picture (z up, first column at −X, first row
   * straight up), linear colours as half floats (RGBA). The sun's disc is left out: it is a light of its own.
   */
  skyMap(width: number): { w: number; h: number; data: Uint16Array } { return this.around(width, { desat: 0.45, disc: 0 }); }

  /** The far layer all around. forward: the direction (radians) in the middle of the picture, which then runs to the right as the eye sees it. */
  private around(width: number, o: { desat: number; disc?: number; forward?: number }): { w: number; h: number; data: Uint16Array } {
    this.ensureLandscape();
    const face = Math.min(2048, Math.max(128, width >> 1));
    const cube = new THREE.WebGLCubeRenderTarget(face, { type: THREE.HalfFloatType });
    const cam = new THREE.CubeCamera(1000, 6e7, cube);
    const { c, R, groundZ } = this.bounds;
    cam.position.set(c.x, c.y, groundZ + 1600 + R * 0.02);
    this.dome.position.copy(cam.position); this.dome.scale.setScalar(4e7); this.dome.updateMatrixWorld();
    if (this.far.fog) (this.far.fog as THREE.Fog).color.copy(this.hazeColor());
    const disc = this.sky.sunDisc.value;
    this.sky.desat.value = o.desat;
    if (o.disc !== undefined) this.sky.sunDisc.value = o.disc;
    cam.update(this.renderer, this.far);
    this.sky.desat.value = 0; this.sky.sunDisc.value = disc;
    const w = width, h = width >> 1;
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { env: { value: cube.texture }, mid: { value: o.forward ?? 0 }, dir: { value: o.forward === undefined ? 1 : -1 } }, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform samplerCube env; uniform float mid; uniform float dir; varying vec2 vUv; void main() { float p = mid + dir * (vUv.x - 0.5) * 6.28318531, t = vUv.y * 3.14159265; gl_FragColor = vec4(textureCube(env, vec3(sin(t) * cos(p), sin(t) * sin(p), cos(t))).rgb, 1.0); }',
    }));
    const data = this.readFar(rt, () => this.renderer.render(quad, new THREE.Camera()));
    quad.geometry.dispose(); quad.material.dispose(); rt.dispose(); cube.dispose();
    return { w, h, data };
  }

  /** The background of a 360° picture that looks along the camera's direction (RGBA half floats, rows from the top). */
  farAround(cam: THREE.Camera, width: number): Uint16Array {
    const f = cam.getWorldDirection(new THREE.Vector3());
    return this.around(width, { desat: 0, forward: Math.atan2(f.y, f.x) }).data;
  }

  /** Draws into a target and reads its linear colours back. */
  private readFar(rt: THREE.WebGLRenderTarget, draw: () => void): Uint16Array {
    const old = this.renderer.getRenderTarget(), auto = this.renderer.autoClear;
    this.renderer.setRenderTarget(rt);
    this.renderer.autoClear = true;
    draw();
    const data = new Uint16Array(rt.width * rt.height * 4);
    this.renderer.readRenderTargetPixels(rt, 0, 0, rt.width, rt.height, data);
    this.renderer.setRenderTarget(old);
    this.renderer.autoClear = auto;
    return data;
  }

  /**
   * What a camera sees of the far layer in a part (x, y, w × h) of a picture of W × H pixels: linear light, 3 numbers
   * per pixel, rows from the top. blur: radius (px) of the disc that an open lens makes of every far point.
   */
  farPart(cam: THREE.PerspectiveCamera, W: number, H: number, x: number, y: number, w: number, h: number, blur = 0): Float32Array {
    const out = new Float32Array(w * h * 3);
    if (!cam.isPerspectiveCamera || this.plainBackground) {
      const c = this.plainBackground ?? this.hazeColor();
      for (let i = 0; i < w * h; i++) { out[i * 3] = c.r; out[i * 3 + 1] = c.g; out[i * 3 + 2] = c.b; }
      return out;
    }
    this.ensureLandscape();
    const view = cam.view ? { ...cam.view } : null, aspect = cam.aspect, live = this.camera;
    this.camera = cam;
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    // Smooth edges come from a few views moved by parts of a pixel; the lens moves them over its whole disc.
    const J = [[0.125, 0.375], [-0.375, 0.125], [0.375, -0.125], [-0.125, -0.375]];
    const views = blur > 0.7 ? Math.min(64, 12 + Math.ceil(blur * blur * 0.6)) : 4;
    const oldTime = this.sky.time.value, half = halfTable();
    this.sky.time.value = this.clock ?? performance.now() / 1000;
    for (let k = 0; k < views; k++) {
      const r = blur * Math.sqrt((k + 0.5) / views), a = k * 2.39996323, dx = blur > 0.7 ? r * Math.cos(a) : J[k][0], dy = blur > 0.7 ? r * Math.sin(a) : J[k][1];
      cam.aspect = W / H;
      cam.setViewOffset(W, H, x + dx, y + dy, w, h);
      cam.updateProjectionMatrix();
      this.syncFar();
      const px = this.readFar(rt, () => this.renderer.render(this.far, this.farCam));
      for (let j = 0; j < h; j++) for (let i = 0, a4 = (h - 1 - j) * w * 4, b3 = j * w * 3; i < w; i++, a4 += 4, b3 += 3) { out[b3] += half[px[a4]] / views; out[b3 + 1] += half[px[a4 + 1]] / views; out[b3 + 2] += half[px[a4 + 2]] / views; }
    }
    this.sky.time.value = oldTime;
    rt.dispose();
    cam.aspect = aspect;
    if (view) cam.view = view; else cam.clearViewOffset();
    cam.updateProjectionMatrix();
    this.camera = live;
    this.syncFar();
    return out;
  }

  // ------------------------------------------------------------ window light

  /** Soft sky light entering through windows (the nearest to the camera, as many as the quality allows). */
  setWindows(list: WindowLight[]) { this.windows = list; this.updateWindowLights(); }

  private updateWindowLights() {
    const n = this.q.windowLights;
    const cam = this.camera.position;
    const pick = this.windows.slice().sort((a, b) => a.c.distanceTo(cam) - b.c.distanceTo(cam)).slice(0, n);
    while (this.windowLights.length > pick.length) { const l = this.windowLights.pop()!; this.scene.remove(l); l.dispose(); }
    while (this.windowLights.length < pick.length) { const l = new THREE.RectAreaLight(0xffffff, 1, 1, 1); this.windowLights.push(l); this.scene.add(l); }
    const L = daylight(Math.asin(Math.max(-1, Math.min(1, this.sunDir.z))) * (180 / Math.PI));
    pick.forEach((wl, i) => {
      const l = this.windowLights[i];
      l.width = wl.w; l.height = wl.h;
      l.position.copy(wl.c);
      l.up.set(0, 0, 1);
      l.lookAt(wl.c.clone().add(wl.n));
      l.color.setRGB(...L.sky);
      l.intensity = 2.2 * L.skyI * this.env.skyPower * (1 - this.night * 0.95);
    });
  }

  // ------------------------------------------------------------ light fittings

  /** The project's light fittings; the nearest to the camera light the scene (as many as the quality allows). */
  setLamps(list: LampDef[]) { this.lampDefs = list; this.updateLamps(); }

  /** How strongly the lamps shine now: 0 by day … 1 when it is dark (or always, when they are lit by day too). */
  private get lampK() { return this.lampsDay ? 1 : Math.max(0, Math.min(1, (this.night - 0.1) / 0.5)); }

  private updateLamps() {
    const k = this.lampK;
    const n = k > 0 ? this.q.maxLamps : 0;
    const cam = this.camera.position;
    const pick = this.lampDefs.slice().sort((a, b) => (a.x - cam.x) ** 2 + (a.y - cam.y) ** 2 + (a.z - cam.z) ** 2 - ((b.x - cam.x) ** 2 + (b.y - cam.y) ** 2 + (b.z - cam.z) ** 2)).slice(0, n);
    const key = pick.map((d) => `${d.x},${d.y},${d.z},${d.type},${d.color},${d.power},${d.range ?? ''}`).join(';');
    if (key === this.lampKey) {
      // Same fittings: only the strength follows the time of day (no new lights, no shader rebuild).
      this.lamps.forEach((l, i) => { const d = pick[i]; const I = LAMP_I * d.power * k; l.intensity = d.type === 'spot' ? I * 2.5 : d.type === 'strip' ? I * 0.6 : I; });
      return;
    }
    this.lampKey = key;
    for (const l of this.lamps) { this.scene.remove(l); if ((l as THREE.SpotLight).target) this.scene.remove((l as THREE.SpotLight).target); l.dispose(); }
    this.lamps = [];
    for (const d of pick) {
      const I = LAMP_I * d.power * k;
      const col = new THREE.Color(d.color);
      if (d.type === 'spot') {
        const sp = new THREE.SpotLight(col, I * 2.5, 0, Math.PI / 3, 0.6, 2);
        sp.position.set(d.x, d.y, d.z);
        sp.target.position.set(d.x, d.y, d.z - 1000);
        this.scene.add(sp, sp.target);
        this.lamps.push(sp);
      } else {
        const pl = new THREE.PointLight(col, d.type === 'strip' ? I * 0.6 : I, d.range ?? 0, 2);
        pl.position.set(d.x, d.y, d.z);
        this.scene.add(pl);
        this.lamps.push(pl);
      }
    }
  }

  // ------------------------------------------------------------ rendering

  private syncFar() {
    const cam = this.camera as THREE.PerspectiveCamera;
    const persp = (cam as THREE.PerspectiveCamera).isPerspectiveCamera;
    this.farPass.enabled = persp && !this.plainBackground;
    if (persp) {
      this.farCam.position.copy(cam.position);
      this.farCam.quaternion.copy(cam.quaternion);
      this.farCam.fov = cam.fov;
      this.farCam.aspect = cam.aspect;
      this.farCam.zoom = cam.zoom;
      const view = cam.view;
      if (view?.enabled) this.farCam.setViewOffset(view.fullWidth, view.fullHeight, view.offsetX, view.offsetY, view.width, view.height);
      else this.farCam.clearViewOffset();
      this.farCam.near = 1200;
      this.farCam.updateProjectionMatrix();
      this.farCam.updateMatrixWorld();
      this.dome.follow(this.farCam, 4e7);
      if (this.far.fog) (this.far.fog as THREE.Fog).color.copy(this.hazeColor());
    }
    this.mainPass.clear = !this.farPass.enabled;
    this.scene.background = this.farPass.enabled ? null : (this.plainBackground ?? this.hazeColor());
    this.scene.environmentIntensity = (1 - this.interior * 0.45) * (0.35 + 0.65 * (1 - this.night)) * this.env.skyPower;
    this.fill.intensity = this.night * 0.25;
  }

  render() {
    this.ensureLandscape();
    this.updateEnvironment();
    this.syncFar();
    this.sky.time.value = this.clock ?? performance.now() / 1000;
    WIND_TIME.value = this.sky.time.value;
    NIGHT.value = this.lampK;
    // The colour grade pass only runs when a picture setting is not neutral (one full-screen pass less).
    const g = this.grade.uniforms as Record<string, { value: number }>;
    this.grade.enabled = ['brightness', 'contrast', 'saturation', 'warmth', 'vignette'].some((k) => Math.abs(g[k].value) > 1e-4);
    this.composer.render();
  }

  /** Seconds the moving parts (water, curtains, bubbles) stand still at while a picture is made of many samples; null = they move. */
  clock: number | null = null;
  /** The scene has curtains that move in the wind (set by the views). */
  windy = false;
  /** Effects that need a moving picture (water, wind in curtains) — the views keep redrawing while true. */
  get animated() { return this.q.wind && (!!this.landscape?.waterZ || this.windy); }

  /** Depth of field for photos: focus distance (mm) and strength (0 = off). */
  setDof(focus: number, strength: number) {
    if (!this.bokeh) return;
    this.bokeh.enabled = strength > 0;
    const u = (this.bokeh as unknown as { uniforms: Record<string, { value: number }> }).uniforms;
    u.focus.value = focus;
    u.aperture.value = 0.000004 + strength * 0.00004;
    u.maxblur.value = 0.004 + strength * 0.008;
  }

  /**
   * A still image of the current camera at w × h pixels (large sizes are rendered in tiles and joined, so 4K works on
   * ordinary graphics cards). Returns a canvas.
   */
  still(w: number, h: number): HTMLCanvasElement {
    const cam = this.camera as THREE.PerspectiveCamera | THREE.OrthographicCamera;
    const oldSize = { ...this.size };
    const oldPR = this.renderer.getPixelRatio();
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    const g = out.getContext('2d')!;
    const tile = w * h > 2560 * 1440 ? 2 : 1;
    const tw = Math.ceil(w / tile), th = Math.ceil(h / tile);
    this.renderer.setPixelRatio(1);
    const vig = (this.grade.uniforms.vignette as { value: number }).value;
    if (tile > 1) (this.grade.uniforms.vignette as { value: number }).value = 0;
    this.busy = true;
    try {
      this.resize(tw, th);
      if ((cam as THREE.PerspectiveCamera).isPerspectiveCamera) (cam as THREE.PerspectiveCamera).aspect = w / h;
      for (let ty = 0; ty < tile; ty++) for (let tx = 0; tx < tile; tx++) {
        if (tile > 1) cam.setViewOffset(w, h, tx * tw, ty * th, tw, th); else cam.clearViewOffset();
        cam.updateProjectionMatrix();
        this.render();
        g.drawImage(this.canvas, 0, 0, tw, th, tx * tw, ty * th, tw, th);
      }
    } finally {
      cam.clearViewOffset();
      (this.grade.uniforms.vignette as { value: number }).value = vig;
      this.renderer.setPixelRatio(oldPR);
      this.resize(oldSize.w, oldSize.h);
      if ((cam as THREE.PerspectiveCamera).isPerspectiveCamera) (cam as THREE.PerspectiveCamera).aspect = oldSize.w / oldSize.h;
      cam.updateProjectionMatrix();
      this.busy = false;
    }
    if (tile > 1 && vig > 0) {
      const grd = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) * 0.55);
      grd.addColorStop(0, 'rgba(0,0,0,0)');
      grd.addColorStop(1, `rgba(0,0,0,${vig * 0.9})`);
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
    }
    return out;
  }

  /**
   * The professional still: many frames averaged. Each frame moves the camera by a fraction of a pixel (smooth edges)
   * and the sun over a small disc (soft, natural shadow edges), with the full quality of the current mode. Large
   * sizes are rendered in tiles. onProgress gets the number of frames done; the loop yields to the page between frames.
   */
  async progressiveStill(w: number, h: number, samples: number, onProgress?: (k: number) => void, cancelled?: () => boolean): Promise<HTMLCanvasElement> {
    const cam = this.camera as THREE.PerspectiveCamera | THREE.OrthographicCamera;
    const oldSize = { ...this.size };
    const oldPR = this.renderer.getPixelRatio();
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    const g = out.getContext('2d')!;
    const tile = w * h > 2560 * 1440 ? 2 : 1;
    const tw = Math.ceil(w / tile), th = Math.ceil(h / tile);
    const tmp = document.createElement('canvas');
    tmp.width = tw; tmp.height = th;
    const tg = tmp.getContext('2d', { willReadFrequently: true })!;
    const acc = new Float32Array(tw * th * 4);
    const vig = (this.grade.uniforms.vignette as { value: number }).value;
    if (tile > 1) (this.grade.uniforms.vignette as { value: number }).value = 0;
    const sunPos = this.sun.position.clone();
    const { c, R } = this.bounds;
    const base = sunPos.clone().sub(c).normalize();
    const t0 = new THREE.Vector3(), t1 = new THREE.Vector3();
    t0.crossVectors(base, Math.abs(base.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0)).normalize();
    t1.crossVectors(base, t0).normalize();
    // Halton sequence for evenly spread jitters.
    const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
    this.renderer.setPixelRatio(1);
    let done = 0;
    this.busy = true;
    const clock = this.clock;
    this.clock ??= performance.now() / 1000;
    try {
      this.resize(tw, th);
      if ((cam as THREE.PerspectiveCamera).isPerspectiveCamera) (cam as THREE.PerspectiveCamera).aspect = w / h;
      for (let ty = 0; ty < tile; ty++) for (let tx = 0; tx < tile; tx++) {
        acc.fill(0);
        for (let k = 0; k < samples; k++) {
          const jx = halton(k + 1, 2) - 0.5, jy = halton(k + 1, 3) - 0.5;
          cam.setViewOffset(w, h, tx * tw + jx, ty * th + jy, tw, th);
          cam.updateProjectionMatrix();
          // The sun over a disc of about 1.2° (a little wider than the real sun: softer, natural shadow edges).
          const ang = halton(k + 1, 5) * Math.PI * 2, rad = Math.sqrt(halton(k + 1, 7)) * 0.021;
          const d = base.clone().addScaledVector(t0, Math.cos(ang) * rad).addScaledVector(t1, Math.sin(ang) * rad).normalize();
          this.sun.position.copy(c).addScaledVector(d, R * 3);
          this.render();
          tg.clearRect(0, 0, tw, th);
          tg.drawImage(this.canvas, 0, 0, tw, th, 0, 0, tw, th);
          const px = tg.getImageData(0, 0, tw, th).data;
          for (let i = 0; i < px.length; i++) acc[i] += px[i];
          done++;
          onProgress?.(done);
          if (k % 2 === 1) await new Promise((r) => setTimeout(r, 0));
          if (cancelled?.()) throw new Error('cancelled');
        }
        const img = tg.createImageData(tw, th);
        for (let i = 0; i < acc.length; i++) img.data[i] = Math.round(acc[i] / samples);
        g.putImageData(img, tx * tw, ty * th);
      }
    } finally {
      this.clock = clock;
      cam.clearViewOffset();
      this.sun.position.copy(sunPos);
      (this.grade.uniforms.vignette as { value: number }).value = vig;
      this.renderer.setPixelRatio(oldPR);
      this.resize(oldSize.w, oldSize.h);
      if ((cam as THREE.PerspectiveCamera).isPerspectiveCamera) (cam as THREE.PerspectiveCamera).aspect = oldSize.w / oldSize.h;
      cam.updateProjectionMatrix();
      this.busy = false;
    }
    if (tile > 1 && vig > 0) {
      const grd = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) * 0.55);
      grd.addColorStop(0, 'rgba(0,0,0,0)');
      grd.addColorStop(1, `rgba(0,0,0,${vig * 0.9})`);
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
    }
    return out;
  }

  /**
   * A 360° panorama from the camera's position: six square views (with every effect of the current mode) joined into
   * one equirectangular picture, 4·face × 2·face pixels, centred on the direction the camera looks at.
   */
  panorama(face: number): HTMLCanvasElement {
    const old = this.camera as THREE.PerspectiveCamera;
    const pos = old.position.clone();
    const look = old.getWorldDirection(new THREE.Vector3());
    const yaw0 = Math.atan2(look.y, look.x);
    const oldSize = { ...this.size };
    const oldPR = this.renderer.getPixelRatio();
    const vig = (this.grade.uniforms.vignette as { value: number }).value;
    const cam = new THREE.PerspectiveCamera(90, 1, (old as THREE.PerspectiveCamera).isPerspectiveCamera ? old.near : 20, 1e7);
    cam.position.copy(pos);
    const faces: { dir: THREE.Vector3; up: THREE.Vector3; x: THREE.Vector3; y: THREE.Vector3; px: Uint8ClampedArray }[] = [];
    const dirs: [number, number, number, number, number, number][] = [[1, 0, 0, 0, 0, 1], [-1, 0, 0, 0, 0, 1], [0, 1, 0, 0, 0, 1], [0, -1, 0, 0, 0, 1], [0, 0, 1, 0, 1, 0], [0, 0, -1, 0, 1, 0]];
    const tmp = document.createElement('canvas');
    tmp.width = face; tmp.height = face;
    const tg = tmp.getContext('2d', { willReadFrequently: true })!;
    this.busy = true;
    this.renderer.setPixelRatio(1);
    (this.grade.uniforms.vignette as { value: number }).value = 0;
    try {
      this.resize(face, face);
      this.setCamera(cam);
      for (const [dx, dy, dz, ux, uy, uz] of dirs) {
        const dir = new THREE.Vector3(dx, dy, dz), up = new THREE.Vector3(ux, uy, uz);
        cam.up.copy(up);
        cam.lookAt(pos.clone().add(dir));
        cam.updateMatrixWorld();
        cam.updateProjectionMatrix();
        this.render();
        tg.clearRect(0, 0, face, face);
        tg.drawImage(this.canvas, 0, 0, face, face, 0, 0, face, face);
        // The camera's own axes (as Matrix4.lookAt builds them): z back, x right, y up.
        const z = dir.clone().negate(), x = new THREE.Vector3().crossVectors(up, z).normalize(), y = new THREE.Vector3().crossVectors(z, x);
        faces.push({ dir, up, x, y, px: tg.getImageData(0, 0, face, face).data });
      }
    } finally {
      this.setCamera(old);
      (this.grade.uniforms.vignette as { value: number }).value = vig;
      this.renderer.setPixelRatio(oldPR);
      this.resize(oldSize.w, oldSize.h);
      this.busy = false;
    }
    const W = face * 4, H = face * 2;
    const out = document.createElement('canvas');
    out.width = W; out.height = H;
    const g = out.getContext('2d')!;
    const img = g.createImageData(W, H);
    const o = img.data;
    for (let j = 0; j < H; j++) {
      const phi = Math.PI / 2 - ((j + 0.5) / H) * Math.PI, cp = Math.cos(phi), sp = Math.sin(phi);
      for (let i = 0; i < W; i++) {
        // Right in the picture = turning right (clockwise seen from above).
        const th = yaw0 - ((i + 0.5) / W - 0.5) * Math.PI * 2;
        const dx = cp * Math.cos(th), dy = cp * Math.sin(th), dz = sp;
        const ax = Math.abs(dx), ay = Math.abs(dy), az = Math.abs(dz);
        const f = faces[az >= ax && az >= ay ? (dz > 0 ? 4 : 5) : ax >= ay ? (dx > 0 ? 0 : 1) : (dy > 0 ? 2 : 3)];
        const cz = dx * f.dir.x + dy * f.dir.y + dz * f.dir.z;
        const u = (dx * f.x.x + dy * f.x.y + dz * f.x.z) / cz, v = (dx * f.y.x + dy * f.y.y + dz * f.y.z) / cz;
        const px = Math.min(face - 1, Math.max(0, Math.floor(((u + 1) / 2) * face))), py = Math.min(face - 1, Math.max(0, Math.floor(((1 - v) / 2) * face)));
        const si = (py * face + px) * 4, di = (j * W + i) * 4;
        o[di] = f.px[si]; o[di + 1] = f.px[si + 1]; o[di + 2] = f.px[si + 2]; o[di + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return out;
  }

  dispose() {
    this.landscape?.dispose();
    this.envRT?.dispose();
    this.cubeRT?.dispose();
    this.pmrem.dispose();
    this.composer.dispose();
    this.gtao?.dispose();
    this.bloom?.dispose();
    for (const l of this.windowLights) l.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

export { THREE };
