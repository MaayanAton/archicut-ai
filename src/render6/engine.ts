// 6.0: the rendering engine of the 3D views ("Visual Revolution"). One WebGL renderer draws, in this order:
//   1. the far layer: an atmospheric sky and the chosen landscape (sea, hills, town...), with its own depth range;
//   2. the project (building or site) lit by the sun for the chosen hour, by the sky and landscape around it (image
//      based lighting from a cube map of the far layer), by window light and by lamps;
//   3. effects: ambient occlusion (soft contact shadows), glow of bright lights, depth of field for photos, a filmic
//      tone curve, colour adjustment and anti-aliasing.
// The engine does not know buildings or sites: the views add their own objects to `scene` and call render().
// 6.1: a frame can also be drawn quickly (a moving view: no effects, fewer pixels enlarged by the last pass), and a
// resting view is made finer by averaging many slightly moved frames (refine). Which one when: live.ts.

import * as THREE from 'three';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { FXAAPass } from 'three/examples/jsm/postprocessing/FXAAPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { QUALITY, type QualityMode, type QualitySpec } from './quality';
import { DEFAULT_SUN, sunAzAlt, sunVector } from './sun';
import { MOON, Sky, SkyDome, type SkyUniforms } from './sky';
import { cloudsReady, type CloudKind } from './clouds';
import type { Vec2 } from '../geometry/vec';
import { cutSheet } from './land/cut';
import { buildLandscape, nearRadius, type Landscape, type LandscapeId } from './landscape';
import { softContact, turnContact } from './contact';
import { grassFor, Meadow } from './land/meadow';
import { NIGHT, WIND_TIME } from './wind';
import { setGlow, toneTint } from './light/glow';
import { eyeIn, lightOf, mostFor } from './light/eye';
import { Meter } from './meter';
import './light/attach';
import { AROUND, WideShadow, type WideArea } from './wideShadow';
import { LEAF } from './plants/leaves';
import { rooms as roomSwitch } from './light/roomShader';
import { Rooms, type RoomsSource } from './light/rooms';
import { LampShades } from './light/shades';
import { halfTable } from '../tracer/half';
import { greenShare } from '../tracer/picture';
import { FinishPass } from './finish';
import { LensCamera } from './lens';
import { Balance } from './balance';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { pause } from './breath';
import { Programs } from './programs';
import { takeApart, viewOpened } from './release';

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
  /** 6.1: which clouds. */
  cloudKind?: CloudKind;
  /** 6.1: the sun placed by hand (degrees clockwise from north, degrees above the horizon); undefined: by the hour. */
  sunAz?: number; sunAlt?: number;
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

/** What a frame is drawn with. */
export interface Frame {
  /** Share of the width and height that is really drawn (then enlarged). Effects need the whole picture (1). */
  scale: number;
  ao: boolean; glow: boolean; dof: boolean;
  /** Smoothing of the edges after the effects. */
  aa: boolean;
  /** The frame joins an average: its share in it, and whether the average is shown now. */
  sum?: { share: number; show: boolean };
}

/** Evenly spread points in 0…1 (Halton sequence of base b). */
const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

let areaInit = false;
/** Stands for "a rectangle over the whole picture" when the programs of the effects are asked for. */
const FLAT = new THREE.PlaneGeometry(2, 2).deleteAttribute('normal');
/** Where the effects are drawn: a place without lights. */
const PLAIN = new THREE.Scene();
const flats = (list: (THREE.Material | undefined)[]) => { const g = new THREE.Group(); for (const m of list) if (m) g.add(new THREE.Mesh(FLAT, m)); return g; };

export interface WindowLight { c: THREE.Vector3; n: THREE.Vector3; w: number; h: number }
/** A light fitting of the project (from the model): position (mm), colour, relative power, kind. */
/**
 * Strength of a fitting of power 1 (distances are in mm, so 1e6 = 1 unit at 1 m). The scene is lit on the renderer's own
 * scale (the noon sun is 3.2), not in physical lux, so the lamps are scaled to it: about 1.2 at 2 m, which with the
 * night exposure gives a warm, readable room without burning out the surfaces near the fitting.
 */
export const LAMP_I = 5e6;
/** A spot gathers its light in a cone; a strip spreads it along its length. */
const KIND_K = { point: 1, spot: 2.5, strip: 0.6 };
/** Half the angle of a spot's light when a lamp says nothing about it (degrees), and where it shines. */
const CONE = 60;
export const DOWN: [number, number, number] = [0, 0, -1];
/** Cosines of the edge of a spot's light, and of where it begins to fade. */
export const coneOf = (deg = CONE): [number, number] => [Math.cos((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 450)];
/** How strongly a lamp shines (k: how much of its strength now). The narrower a spot, the brighter. */
export const lampI = (l: { type: LampDef['type']; k: number; cone?: number }) => LAMP_I * l.k * KIND_K[l.type] * (l.type === 'spot' && l.cone ? 0.5 / (1 - coneOf(l.cone)[0]) : 1);
// The air over the land, as in land/view.ts: blue light is scattered most.
THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace('#ifdef FOG_EXP2', '#ifdef FOG_EXP2\n\t\tvec3 fogLeft = exp( - fogDensity * vFogDepth * vec3( 0.74, 1.0, 1.42 ) );\n\t\tgl_FragColor.rgb = gl_FragColor.rgb * fogLeft + fogColor * ( 1.0 - fogLeft );\n\t\tfloat fogFactor = 0.0;\n\t#elif 0');

/** How much of that is taken back from what is seen outside (0: nothing, windows burn out; 1: all of it, as if there were no difference). */
const OUTSIDE = 0.3;
/** As in the professional render: how much bright and dark places of a room are evened out, and how much of the light's tint is taken out. */
const EVEN = 0.5, WHITE = 0.4;
/** What is taken out of the tint of the light in a room (its colours as logarithms), as in the final picture. */
const tintOf = ([r, g, b]: number[]) => ({ tint: WHITE * Math.max(-0.6, Math.min(1, (r - b) / 2)), green: greenShare(WHITE) * Math.max(-0.4, Math.min(0.4, g - (r + b) / 2)) });
const WHOLE = new THREE.Vector4(0, 0, 1, 1);
/** How strongly bright things glow, from how bright on (1: white paper in the sun), and how much brighter than that counts at most. */
const GLOW = 0.22, GLOW_FROM = 2.4, GLOW_MOST = 4;
/** For a picture all around: every point is balanced by its own brightness, so that no seams appear between its parts. */
const ITSELF = new THREE.DataTexture(new Float32Array([1, 0]), 1, 1, THREE.RGFormat, THREE.FloatType);
ITSELF.needsUpdate = true;
/** What is left in dark rooms of the faint light at night, besides what comes in through the windows. */
const FILL_IN = 0.05;

/** Strength of the light from everywhere at night. */
const NIGHT_FILL = 0.25;
/** Land without a landscape: dry grass. */
const GROUND = new THREE.Color(0.16, 0.15, 0.1);

/** One broken dot (not a number) in the picture of the surroundings would turn the light of everything white: such dots are left out. */
function soundLight(p: THREE.PMREMGenerator) {
  p.compileCubemapShader();
  const m = (p as unknown as { _cubemapMaterial: THREE.ShaderMaterial | null })._cubemapMaterial, was = m?.fragmentShader ?? '', last = was.lastIndexOf('}');
  if (!m || last < 0) return;
  m.fragmentShader = `${was.slice(0, last)}\tif (!(gl_FragColor.r + gl_FragColor.g + gl_FragColor.b < 2e5)) gl_FragColor.rgb = vec3(0.0);\n${was.slice(last)}`;
  m.needsUpdate = true;
}

export interface LampDef { x: number; y: number; z: number; color: string; power: number; type: 'point' | 'spot' | 'strip'; /** Fades to nothing at this distance, mm (lamps inside a tub). */ range?: number; /** 6.1: the item that holds it, and half its length vector (light strips), mm. */ id?: string; half?: [number, number, number]; /** 6.1: a fire: it burns by day too. */ fire?: boolean; /** 6.1: how far its own body reaches below the light, mm. */ body?: number; /** 6.1: where a spot shines (default: down) or a strip (square to it; default: all round), length 1. */ dir?: [number, number, number]; /** 6.1: half the angle of a spot's light, degrees (default 60). */ cone?: number; /** 6.1: the element that holds the light, when it has several lights. */ item?: string; /** 6.1: that element shades the light (a strip under a cupboard); otherwise the light leaves through it (a bulb in its shade). */ shaded?: boolean; /** 6.1: a strip in a case: how far its light gets, mm. */ within?: number }

/** 6.1: a lamp and the light it gives off (linear, its strength included, before LAMP_I). */
export type LitLamp = LampDef & { rgb: [number, number, number] };

export class VizEngine {
  readonly renderer: THREE.WebGLRenderer;
  private readonly closed: () => void;
  readonly scene = new THREE.Scene();
  readonly far = new THREE.Scene();
  readonly farCam = new LensCamera(45, 1, 1000, 6e7);
  camera: THREE.Camera;
  readonly air = new Sky();
  readonly sky: SkyUniforms = this.air.u;
  readonly dome = new SkyDome(this.sky);
  readonly sun = new THREE.DirectionalLight(0xffffff, 3);
  readonly farSun = new THREE.DirectionalLight(0xffffff, 3);
  readonly farHemi = new THREE.HemisphereLight(0xbfd4ff, 0x5a5242, 0.9);
  readonly fill = new THREE.HemisphereLight(0xdfe8ff, 0x8a7a66, 0);
  /** 6.1: the shadows of what stands around the project. */
  private readonly wide = new WideShadow();
  /** Which pictures of leaves the shadows were drawn with (they arrive later than the shapes of the plants). */
  private leaves: number = 0;
  mode: QualityMode = 'balanced';
  q: QualitySpec = QUALITY.balanced;
  env: EnvSettings = { ...DEFAULT_ENV };
  toneMap: ToneMap = 'aces';
  night = 0;
  sunDir = new THREE.Vector3(0, -0.5, 0.7);
  landscape: Landscape | null = null;
  bounds = { c: new THREE.Vector3(), R: 10000, groundZ: 0 };
  private box: THREE.Box3 | null = null;
  /** Inside a building the sky light is weaker (it only enters through openings). Used where the light of the rooms is not worked out. */
  interior = 0;
  /** 6.1: the light in the rooms (null: the view shows no building, or the level has none). */
  private inRooms: Rooms | null = null;
  private roomSource: RoomsSource | null = null;
  /** 6.1: how the camera is used to the room it is in: how much brighter than outside it sees (as a power of e), the tint of the light it takes out, how much it evens out bright and dark places; when that changed last, and whether it still changes. */
  private seen = { gain: 0, tint: 0, green: 0, even: 0, photo: 0 }; private seenAt = 0; private knew = false;
  settling = false;
  private landKey = '';
  /** 6.1: blades of grass around the camera (null: the level has none). */
  private meadow: Meadow | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private cubeRT: THREE.WebGLCubeRenderTarget | null = null;
  private envDirty = true;
  private envAt = 0;
  private pmrem: THREE.PMREMGenerator;
  /** The scene is drawn here: linear light, multisampled, with depth. The effects use two plain copies, made when needed. */
  private sceneRT!: THREE.WebGLRenderTarget;
  private spares: (THREE.WebGLRenderTarget | null)[] = [null, null];
  /** The finished picture before its edges are smoothed (screen colours), and the average of a resting view. */
  private flat: THREE.WebGLRenderTarget | null = null;
  private sum: THREE.WebGLRenderTarget | null = null;
  private farOn = true;
  private gtao: GTAOPass | null = null;
  private bloom: UnrealBloomPass | null = null;
  bokeh: BokehPass | null = null;
  readonly finish = new FinishPass();
  private aaPass: SMAAPass | FXAAPass | null = null;
  private size = { w: 1, h: 1 };
  /** 6.1: programs asked for ahead: of the scene, and of the effects of a resting view. What they were asked for with. */
  private programs!: Programs; private extras!: Programs;
  private asked = { far: '', lights: '', effects: '', finish: '' };
  /** 6.1: drawn first, depth only (set by the views): what is hidden is then not coloured in vain. */
  depthFirst: THREE.Object3D | null = null;
  /** Draw calls and triangles of the last frame (all its passes). */
  stats = { calls: 0, triangles: 0 };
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
  /** Called when a part of the picture came by itself (the clouds): the views take it in when they rest. */
  onChange: (() => void) | null = null;
  /** True while a still or a panorama is being made: the views must not draw in between. */
  busy = false;

  constructor(opts: { preserve?: boolean } = {}) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: opts.preserve ?? true, powerPreference: 'high-performance' });
    this.closed = viewOpened();
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // The shadow map is drawn again only when something in it changed (touchShadows), not on every camera move.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.info.autoReset = false;
    // Reading the card's messages about every program makes the page wait for it: only while developing.
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.programs = new Programs(this.renderer); this.extras = new Programs(this.renderer);
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    soundLight(this.pmrem);
    this.camera = new THREE.PerspectiveCamera(45, 1, 10, 1e7);
    this.farCam.up.set(0, 0, 1);
    this.far.add(this.dome, this.farSun, this.farSun.target, this.farHemi);
    this.farHemi.up.set(0, 0, 1);
    this.fill.up.set(0, 0, 1);
    this.sun.castShadow = true;
    WideShadow.alone(this.sun);
    this.scene.add(this.sun, this.sun.target, this.fill, this.wide.light, this.wide.light.target);
    if (!areaInit) { RectAreaLightUniformsLib.init(); areaInit = true; }
    this.buildPasses();
    this.canvas.addEventListener('webglcontextrestored', this.restored);
    this.air.onClouds = () => { this.cloudsHere++; this.envDirty = true; this.placeSun(); this.onChange?.(); };
  }

  /** 6.1: the graphics card was reset (sleep, a driver update, low memory): everything it held is made again. */
  private restored = () => {
    this.landKey = '';
    this.envDirty = true;
    this.touchShadows();
    this.wide.redraw();
    this.programs.clear(); this.extras.clear();
    this.inRooms?.restored();
    this.asked = { far: '', lights: '', effects: '', finish: '' };
    this.onRestored?.();
  };
  onRestored: (() => void) | null = null;
  /** 6.1: a picture of everything around the camera is about to be taken: what the view leaves out belongs in it. */
  onWhole: (() => void) | null = null;

  /** 6.1: the shadows of the neighbours are other ones: they are drawn again with the next whole frame. */
  aroundShade() { this.shadeDue = true; }
  private shadeDue = false;
  /** Towards what shines now: the sun, or the moon at night. */
  get shine(): THREE.Vector3 { return this.night > 0.5 ? MOON : this.sunDir; }

  /** 6.1: the things of the project changed: their shadows, and where grass can grow. */
  changed() { this.fresh = true; this.touchShadows(); this.inRooms?.touch(); this.meadow?.touch(); }
  /** There may be things in the scene whose programs nobody asked for. */
  private fresh = true;

  /** Something that casts a shadow changed (or the sun moved). */
  touchShadows() { this.renderer.shadowMap.needsUpdate = true; }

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
    this.widen();
    this.landKey = '';
    this.envDirty = true;
    this.touchShadows();
    if (this.meadow) { this.scene.remove(this.meadow.group); this.meadow.dispose(); }
    this.meadow = Meadow.for(mode, this.renderer, this.scene, this.sky, this.q.wind);
    if (this.meadow) this.scene.add(this.meadow.group);
    this.buildPasses();
    this.resize(this.size.w, this.size.h);
    this.openRooms();
    this.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; if (m) (Array.isArray(m) ? m : [m]).forEach((x) => (x.needsUpdate = true)); });
  }

  private buildPasses() {
    this.freePasses();
    // The depth of the scene is not needed after it was drawn: copying it out is slow on some cards.
    this.sceneRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: this.q.msaa, resolveDepthBuffer: false });
    if (this.q.ao || this.q.restAo) {
      const g = new GTAOPass(this.scene, this.camera, 1, 1);
      softContact(g.gtaoMaterial);
      g.updateGtaoMaterial({ radius: 650, distanceExponent: 1.6, thickness: 900, scale: 1.15, samples: this.q.aoSamples, distanceFallOff: 1, screenSpaceRadius: false });
      g.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
      g.blendIntensity = 0.9;
      this.gtao = g;
    }
    this.bokeh = new BokehPass(this.scene, this.camera, { focus: 4000, aperture: 0.00002, maxblur: 0.006 });
    this.bokeh.enabled = false;
    if (this.q.bloom) {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), GLOW, 0.5, GLOW_FROM);
      // (The sun is thousands of times brighter than anything else: what it adds ends here, or it veils half a room.)
      const pick = this.bloom.materialHighPassFilter;
      pick.fragmentShader = pick.fragmentShader.replace('gl_FragColor =', `texel.rgb *= min( 1.0, luminosityThreshold * ${GLOW_MOST.toFixed(1)} / max( v, 1e-4 ) );\n gl_FragColor =`);
    }
    this.aaPass = this.q.aa === 'smaa' ? new SMAAPass() : this.q.aa === 'fxaa' ? new FXAAPass() : null;
  }

  private freePasses() {
    for (const x of [this.sceneRT, ...this.spares, this.flat, this.sum, this.gtao, this.bloom, this.bokeh, this.aaPass]) x?.dispose();
    this.spares = [null, null]; this.flat = this.sum = null;
    this.gtao = null; this.bloom = null; this.bokeh = null; this.aaPass = null;
  }

  /** Shadows on or off (within what the quality mode allows). */
  setShadows(on: boolean) {
    if (on === this.shadowsWanted) return;
    this.shadowsWanted = on;
    this.renderer.shadowMap.enabled = this.q.shadows && on;
    this.sun.castShadow = this.q.shadows && on;
    this.widen();
    this.touchShadows();
    this.inRooms?.setShades(this.q.shadows && on ? this.q.maxLamps : 0);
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

  /** Lamps on in daylight too. 6.1: how strong all the lamps are, and warmer (−1) or cooler (1). */
  setLampsDay(on: boolean, power = 1, tone = 0) {
    if (on === this.lampsDay && power === this.lampPower && tone === this.lampTone) return;
    this.lampsDay = on; this.lampPower = power; this.lampTone = tone;
    this.lightLamps();
  }
  private lampPower = 1; private lampTone = 0;

  // ------------------------------------------------------------ size, camera

  resize(w: number, h: number) {
    if (!w || !h) return;
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    const W = this.canvas.width, H = this.canvas.height;
    this.sceneRT.setSize(W, H);
    this.spares.forEach((t) => t?.setSize(W, H));
    this.flat?.setSize(W, H);
    this.sum?.setSize(W, H);
    for (const p of [this.gtao, this.bloom, this.bokeh, this.aaPass]) p?.setSize(W, H);
    this.finish.aspect = w / h;
  }

  setCamera(cam: THREE.Camera) {
    cam.layers.enable(AROUND);
    this.camera = cam;
    if (this.gtao) this.gtao.camera = cam;
    if (this.bokeh) (this.bokeh as unknown as { camera: THREE.Camera }).camera = cam;
  }

  /**
   * Size of the project: centre, radius and ground level (mm), and its box. Fits the sun's shadow and the near ground.
   * shade: what else must have clear shadows (the garden of a house), centre and radius of both together.
   */
  setBounds(c: THREE.Vector3, R: number, groundZ: number, box?: THREE.Box3, shade?: { c: THREE.Vector3; R: number }) {
    const moved = c.distanceTo(this.bounds.c) > 200 || Math.abs(R - this.bounds.R) > 200 || Math.abs(groundZ - this.bounds.groundZ) > 10;
    this.bounds = { c: c.clone(), R, groundZ };
    this.shade = shade ? { c: shade.c.clone(), R: shade.R } : null;
    if (box) this.box = box.clone();
    if (moved) { this.landKey = ''; this.envDirty = true; }
    this.placeSun();
  }
  private shade: { c: THREE.Vector3; R: number } | null = null;
  /** How far the garden reaches from the middle of the project (in steps, so that the landscape stays while one plants), mm. */
  private get yardR() { const s = this.shade, c = this.bounds.c; return s ? Math.ceil((Math.hypot(s.c.x - c.x, s.c.y - c.y) + s.R) / 2500) * 2500 : 0; }

  /**
   * 6.1: what stands around the project (null: only the landscape): the flat ground reaches beyond it, the landscape's own
   * trees and houses begin behind it, and it has shadows of its own. Its meshes are on the layer AROUND.
   */
  setAround(a: WideArea | null) {
    if (a === this.around6) return;
    this.around6 = a; this.arounds++;
    this.landKey = '';
    this.widen();
    this.placeSun();
  }
  private around6: WideArea | null = null; private arounds = 0;
  /** How far the neighbourhood reaches from the middle of the project, mm (0: there is none). */
  get aroundR() { const { c } = this.bounds; return this.around6 ? Math.max(...this.around6.hull.map((p) => Math.hypot(p.x - c.x, p.y - c.y))) : 0; }
  /** Radius of the flat ground, mm. */
  get groundR() { return Math.max(nearRadius(this.bounds.R), this.yardR + 12000, this.around6 ? this.aroundR + 9000 : 0); }

  private widen() { this.wide.set(this.around6, this.q.shadows && this.shadowsWanted, this.q.shadowMap, Math.min(2.5, this.q.shadowRadius)); }

  // ------------------------------------------------------------ environment

  /** Resolves when the clouds of the chosen sky are here (for pictures that are made once). */
  async skyReady() {
    if (this.quickSky) this.fineSky();
    if (this.env.clouds >= 0.01) await cloudsReady(this.env.cloudKind ?? 'cumulus');
  }

  /** 6.1: while the sun is being moved its sky is worked out in half the steps; the exact one follows when it rests. */
  private quickSky = false; private sunAt = 0; private sunRest: ReturnType<typeof setTimeout> | undefined;
  private fineSky = () => { clearTimeout(this.sunRest); this.quickSky = false; this.envDirty = true; this.placeSun(); this.onChange?.(); };

  setEnv(e: Partial<EnvSettings>) {
    const prev = this.env;
    this.env = { ...this.env, ...e };
    if (prev.landscape !== this.env.landscape || prev.viewDir !== this.env.viewDir) this.landKey = '';
    if (prev.hour !== this.env.hour || prev.day !== this.env.day || prev.lat !== this.env.lat || prev.north !== this.env.north || prev.clouds !== this.env.clouds || prev.cloudKind !== this.env.cloudKind || prev.sunAz !== this.env.sunAz || prev.sunAlt !== this.env.sunAlt || prev.skyPower !== this.env.skyPower) {
      this.envDirty = true;
      const now = performance.now();
      clearTimeout(this.sunRest);
      this.quickSky = !this.busy && now - this.sunAt < 250; this.sunAt = now;
      if (this.quickSky) this.sunRest = setTimeout(this.fineSky, 300);
    }
    this.placeSun();
  }

  setToneMap(t: ToneMap) {
    this.toneMap = t;
    this.renderer.toneMapping = t === 'agx' ? THREE.AgXToneMapping : t === 'neutral' ? THREE.NeutralToneMapping : THREE.ACESFilmicToneMapping;
  }

  private placeSun() {
    this.dull();
    const e = this.env;
    const { az, alt } = e.sunAz !== undefined && e.sunAlt !== undefined ? { az: e.sunAz, alt: e.sunAlt } : sunAzAlt({ hour: e.hour, day: e.day, lat: e.lat });
    const v = sunVector(az, alt, e.north);
    this.sunDir.set(v[0], v[1], v[2]).normalize();
    this.air.set({ dir: this.sunDir, alt, amount: e.clouds, kind: e.cloudKind ?? 'cumulus', power: e.skyPower, ground: this.landscape?.groundColor ?? GROUND, fine: !this.quickSky });
    const L = this.air.light;
    this.night = L.night;
    this.fillIn(this.early);
    const { c, R } = this.shade ?? this.bounds;
    // The sun: a directional light whose shadow covers the project.
    const dir = this.sunDir.clone();
    if (dir.z < 0.02) dir.z = 0.02;
    const moon = L.night > 0.5;
    this.sun.position.copy(c).addScaledVector(moon ? MOON : dir.normalize(), R * 3);
    this.sun.target.position.copy(c);
    this.sun.target.updateMatrixWorld();
    // The strength is the brightest of the three colours, so the colour stays between 0 and 1.
    const top = Math.max(1e-4, ...L.sun);
    this.sun.color.setRGB(...(moon ? [0.55, 0.65, 1] as [number, number, number] : L.sun.map((v) => v / top) as [number, number, number]));
    this.sun.intensity = (moon ? 0.12 : top * (1 - L.night)) * e.sunPower;
    const sc = this.sun.shadow.camera;
    sc.left = -R * 1.25; sc.right = R * 1.25; sc.top = R * 1.25; sc.bottom = -R * 1.25; sc.near = R * 0.5; sc.far = R * 6;
    sc.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = Math.max(8, R * 0.0006);
    this.wide.aim(moon ? MOON.clone().normalize() : dir, this.bounds.groundZ);
    // The land takes the same light as the project: sun or moon, and the sky with a camera's white balance.
    const u = this.sky, sky = 0.2126 * L.sky[0] + 0.7152 * L.sky[1] + 0.0722 * L.sky[2], dim = 0.35 + 0.65 * (1 - L.night);
    u.landDir.value.copy(moon ? MOON : dir);
    u.landSun.value.copy(this.sun.color).multiplyScalar(this.sun.intensity);
    // (At night also the faint light by which a project can still be made out: see syncFar.)
    u.landSky.value.setRGB(...(L.sky.map((v, i) => (v * 0.55 + sky * 0.45) * dim + [this.fill.color.r, this.fill.color.g, this.fill.color.b][i] * L.night * NIGHT_FILL) as [number, number, number]));
    this.farSun.position.copy(moon ? MOON : dir).multiplyScalar(1e6);
    this.farSun.color.copy(this.sun.color);
    this.farSun.intensity = this.sun.intensity;
    this.farHemi.intensity = 1;
    this.farHemi.color.setRGB(...L.sky);
    this.farHemi.groundColor.copy(this.farHemi.color).multiply(this.landscape?.groundColor ?? GROUND);
    this.expose();
    const { brightness, contrast, saturation, warmth, vignette } = e;
    Object.assign(this.finish.grade, { brightness, contrast, saturation, warmth, vignette });
    this.touchShadows();
    this.updateWindowLights();
    this.updateLamps();
  }

  /** How long the camera collects light: by the hour, the project's own setting, and the room it is in. */
  private expose() {
    const eye = Math.exp(this.seen.gain + this.seen.photo);
    this.renderer.toneMappingExposure = Math.pow(2, this.env.exposure) * this.air.light.exposure * eye;
    this.glow();
    // Bloom only for what is really bright after exposure (lamps, the sun, its glints), never for the whole sky. 6.1: nor
    // by day for all that lies in the sun outside a window, when the eye has got used to a room: from there, what glows
    // outside glows as it does for someone who stands outside.
    if (this.bloom) {
      const room = Math.max(1, eye ** (1 - this.night));
      this.bloom.threshold = (GLOW_FROM * room) / Math.max(0.05, this.renderer.toneMappingExposure);
      this.bloom.strength = GLOW / room;
    }
  }

  // ------------------------------------------------------------ 6.1: light in the rooms

  /** The building whose rooms are lit (null: none). Used at the levels that have this light. */
  setRooms(s: RoomsSource | null) { this.roomSource = s; this.openRooms(); }
  /** Which view of the house its light is worked out for now (all of it, the open one, up to a storey). */
  get litAs() { return this.roomSource?.as; }

  /** Makes, or takes away, the light of the rooms when the level or the building asks for it. */
  private openRooms() {
    const on = this.q.rooms && !!this.roomSource && !this.roomsFailed;
    if (!on) { if (this.inRooms) { this.scene.remove(this.inRooms.shell); this.inRooms.dispose(); this.inRooms = null; this.settling = false; this.otherLight(); } return; }
    if (!this.inRooms) {
      this.inRooms = new Rooms(this);
      this.scene.add(this.inRooms.shell);
      this.inRooms.onChange = () => this.onChange?.();
      // The threads do not run here (an old browser): the rooms are lit as they were before.
      this.inRooms.onFail = () => { this.roomsFailed = true; this.openRooms(); this.onChange?.(); };
      this.otherLight();
    }
    this.inRooms.setShades(this.renderer.shadowMap.enabled ? this.q.maxLamps : 0);
    this.inRooms.setPicture(this.q.mirror);
    this.inRooms.setSource(this.roomSource);
  }
  private roomsFailed = false;

  /** The lights of the scene are others now: all materials need other programs. */
  private otherLight() {
    this.updateWindowLights();
    this.updateLamps();
    this.asked.lights = '';
    this.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; if (m) (Array.isArray(m) ? m : [m]).forEach((x) => (x.needsUpdate = true)); });
  }

  /** The sky can be drawn without a pause (its programs are ready), so the light that comes from it can be read. */
  get skyThere() { return (!this.busy || this.rolling) && !!this.landscape && (this.farDrawn === this.landKey || (this.asked.far === `${this.mode}|${this.landKey}` && this.programs.ready)); }
  private farDrawn = '';
  /** Counts the pictures of clouds that came (the sky changed with them). */
  cloudsHere = 0;
  /** The land around, as light that comes back from it. */
  get groundColor(): THREE.Color { return this.landscape?.nearColor ?? GROUND; }

  /** The light in the rooms, or the picture that shiny things mirror, is still being worked out. */
  get lighting(): boolean { return !!this.inRooms?.busy || this.mirrorLeft; }
  /** How often the light of the rooms was worked out from the beginning. */
  get baked(): number { return this.inRooms?.baked ?? 0; }

  /** Something looks different now, without having moved: what shiny things mirror is drawn again when the view rests. */
  dull() { this.inRooms?.dull(); }
  /** Is there something to draw of the picture that shiny things in the camera's room mirror? */
  get mirrorLeft(): boolean { return !this.mirrorHeld && !!this.inRooms?.pictureLeft; }
  /** The view is used for other pictures for a moment (small ones of other rooms): what it mirrors stays as it is. */
  mirrorHeld = false;
  /** Draws a part of it; true: it is complete, and the view should be drawn again. */
  mirrorStep(): boolean { return this.lit61(() => this.inRooms!.drawPicture((cam, to, side) => this.glimpse(cam, to, side))); }
  /** All of it (for pictures that are made once). */
  private mirrorNow() { if (!this.inRooms || !(this.camera as THREE.PerspectiveCamera).isPerspectiveCamera) return; this.inRooms.around(this.camera.position); for (let i = 0; i < 6 && this.mirrorLeft; i++) this.mirrorStep(); }

  /** What another camera sees of the place, as light, without the effects. */
  private glimpse(cam: THREE.PerspectiveCamera, to: THREE.WebGLRenderTarget, side = 0) {
    const r = this.renderer, view = this.camera, auto = r.autoClear, k = this.outsideNow, marks = this.scene.children.filter((o) => o.visible && o.userData.mark);
    cam.layers.enable(AROUND);
    this.camera = cam;
    for (const o of marks) o.visible = false;
    try {
      this.ensureLandscape();
      this.syncFar();
      r.autoClear = false;
      r.setRenderTarget(to, side);
      r.clear();
      if (this.farOn) { r.render(this.far, this.farCam); r.setRenderTarget(to, side); if (k < 0.999) this.dim(k); r.clearDepth(); }
      const all = () => this.landDimmed(k, () => this.inRooms!.during(() => r.render(this.scene, cam), k, FILL_IN, false));
      if (this.meadow) this.meadow.without(all); else all();
    } finally {
      for (const o of marks) o.visible = true;
      this.camera = view;
      r.setRenderTarget(null);
      r.autoClear = auto;
    }
  }
  /** How much of the light outside the view shows now. */
  private outsideNow = 1;
  /** Resolves when the clouds are here and the light of the rooms is worked out as well as it gets (for pictures that are made once), or after ms. */
  async lightReady(ms = 20000) { await this.skyReady(); await this.inRooms?.settled(ms); this.mirrorNow(); }

  /**
   * The eye gets used to the light of the room it is in: gently while the view moves, at once for a single picture.
   * Returns how much of the light outside is shown, so that windows are not just white.
   */
  private look(smooth: boolean): number {
    const c = this.inRooms && (this.camera as THREE.PerspectiveCamera).isPerspectiveCamera ? this.inRooms.around(this.camera.position) : null, S = this.seen;
    const l = c ? lightOf(c) : 0;
    const to = c ? { gain: Math.log(eyeIn(c, this.air.light).gain), ...tintOf(c.map((v) => Math.log(v + l * 0.02))), even: EVEN, photo: this.photoLight } : { gain: 0, tint: 0, green: 0, even: 0, photo: this.photoLight };
    const now = performance.now(), F = this.film, dt = F ? (F.jump ? 9 : F.dt) : (now - this.seenAt) / 1000, way = Math.max(Math.abs(to.gain - S.gain), Math.abs(to.tint - S.tint) * 3, Math.abs(to.green - S.green) * 3, Math.abs(to.even - S.even) * 2, Math.abs(to.photo - S.photo));
    this.seenAt = now;
    // (At once also when the light of the rooms has just come.)
    const known = !!this.inRooms?.known, slow = F ? dt < 0.6 && way > 1e-4 && known === this.knew : smooth && dt < 0.6 && way > 0.03 && known === this.knew;
    this.knew = known;
    if (F) { F.dt = 0; F.jump = false; }
    const wait = !!this.inRooms && !known && this.air.light.night < 0.3 && !!this.box?.containsPoint(this.camera.position);
    if (wait !== this.early) this.fillIn(wait);
    this.settling = slow || (smooth && !!this.inRooms?.shadesLeft);
    const k = slow ? 1 - Math.exp(-dt / (F ? 0.45 : 0.3)) : 1;
    S.gain += (to.gain - S.gain) * k; S.tint += (to.tint - S.tint) * k; S.green += (to.green - S.green) * k; S.even += (to.even - S.even) * k;
    // (The meter of a film follows slowly: what passes by in front of the camera does not make the light flicker.)
    S.photo += (to.photo - S.photo) * (F && slow ? 1 - Math.exp(-dt / 1.2) : k);
    this.expose();
    const r = Math.exp(-S.tint), g = Math.exp(-S.green), b = 1 / r, n = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (S.even < 0.01) this.finish.room = null;
    else this.finish.room = { around: (this.balance ??= new Balance()).map, at: WHOLE, ...this.balanceAt, measured: this.air.light.exposure * Math.exp(S.gain + S.photo), even: S.even, white: [r / n, g / n, b / n] };
    return Math.min(1, Math.exp(-(S.gain + (S.photo * S.even) / EVEN) * OUTSIDE));
  }

  /** 6.1: how much more light a photo lets in than the eye does here (a power of e). 0: none, the view is no photo. */
  photoLight = 0;
  private meter: Meter | null = null;
  /** The light of the picture that was drawn last (before its exposure), and the share of the buffer that holds it. */
  private lightDrawn: { rt: THREE.WebGLRenderTarget; part: number } | null = null;
  /**
   * For a photo: measures what a part of the picture that was drawn last shows (shares of its width and height, from the
   * top left), and lets in as much light as the professional render will. Returns by how many stops this is another.
   */
  measureLight(x: number, y: number, w: number, h: number): number {
    const d = this.lightDrawn, old = this.photoLight, l = d && (this.meter ??= new Meter()).read(this.renderer, d.rt.texture, new THREE.Vector4(x * d.part, (1 - y - h) * d.part, w * d.part, h * d.part));
    if (l === null) return 0;
    // (With the exposure the picture was drawn with: while the light of the rooms is worked out again, that is the one of before.)
    const seen = this.eyeFor(this.inRooms?.shownAt(this.camera.getWorldPosition(new THREE.Vector3())) ?? null);
    this.photoLight = Math.log(Math.max(0.75, Math.min(mostFor(seen.inside, this.air.light.night), ((0.2 / 2 ** l) * seen.dim) / seen.exposure)));
    return (this.photoLight - old) / Math.LN2;
  }

  /**
   * The light that fills in: at night, so that a project can still be made out; and by day in a room whose own light is
   * still being worked out, on the ceiling, which would show the dark green of the ground outside.
   */
  private fillIn(early: boolean) {
    const f = this.fill, L = this.air.light, g = 0.45 * (0.2126 * L.sky[0] + 0.7152 * L.sky[1] + 0.0722 * L.sky[2]);
    this.early = early;
    if (early) { f.color.setRGB(0, 0, 0); f.groundColor.setRGB(g, g * 0.98, g * 0.94); f.intensity = 1; } else { f.color.setHex(0xdfe8ff); f.groundColor.setHex(0x8a7a66); f.intensity = L.night * NIGHT_FILL; }
  }
  private early = false;

  /** The camera is all at once somewhere else: the new place is seen as it looks to someone who has been there for a while. */
  arrive() { this.seenAt = 0; }

  /** How a place is seen here: the exposure, apart from the project's own setting; whether it is in a room; how dark it looks (1: not at all). Undefined: the light of the rooms is not known yet. */
  seenFrom(at: THREE.Vector3): { exposure: number; inside: boolean; dim: number } | undefined {
    const c = this.inRooms ? this.inRooms.lightAt(at) : null;
    return c === undefined ? undefined : this.eyeFor(c);
  }
  /** The eye in this light (null: outside). */
  private eyeFor(c: [number, number, number] | null) {
    const L = this.air.light, eye = c ? eyeIn(c, L) : { gain: 1, dim: 1 };
    return { exposure: L.exposure * eye.gain, inside: !!c, dim: eye.dim };
  }
  private balance: Balance | null = null;
  /** The balance of a picture that is drawn in parts was measured before, on the whole of it: where this part is. */
  private balanceAt: { around?: THREE.Texture; at: THREE.Vector4 } | null = null;

  /** Part x, y (from the top) of a picture made of n × n parts, in the picture's own coordinates (from the bottom). */
  private partOf = (x: number, y: number, n: number) => new THREE.Vector4(x / n, 1 - (y + 1) / n, 1 / n, 1 / n);

  /** Measures the balance of a whole picture in a small version of it, before it is drawn in parts. */
  private balanceWhole(w: number, h: number) {
    const k = 640 / Math.max(w, h);
    this.resize(Math.round(w * k), Math.round(h * k));
    (this.camera as THREE.PerspectiveCamera).clearViewOffset();
    (this.camera as THREE.PerspectiveCamera).updateProjectionMatrix();
    this.balanceAt = null;
    this.render();
  }

  /** Builds the landscape again when its kind, direction, the project's size or the quality changed. */
  private ensureLandscape() {
    const { c, R, groundZ } = this.bounds;
    const key = `${this.env.landscape}|${this.env.viewDir}|${Math.round(c.x / 500)}|${Math.round(c.y / 500)}|${Math.round(R / 500)}|${groundZ}|${this.q.landscapeDensity}|${this.around6 ? this.arounds : ''}|${this.yardR}|${this.wide.on}`;
    if (key === this.landKey) return;
    this.landKey = key;
    if (this.landscape) { this.far.remove(this.landscape.far); this.scene.remove(this.landscape.near); this.landscape.dispose(); }
    // The flat area ends a few metres beyond the project in the direction of the view (water views open up there).
    const a = (this.env.viewDir * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a);
    const b = this.box;
    const reach = b ? Math.max(...[[b.min.x, b.min.y], [b.max.x, b.min.y], [b.min.x, b.max.y], [b.max.x, b.max.y], ...(this.around6?.hull ?? []).map((p) => [p.x, p.y])].map(([x, y]) => (x - c.x) * dx + (y - c.y) * dy)) : R;
    this.landscape = buildLandscape({ id: this.env.landscape, cx: c.x, cy: c.y, groundZ, nearR: this.groundR, plateau: Math.max(6000, reach + 3500, this.yardR + 2000), dir: this.env.viewDir, density: this.q.landscapeDensity, mode: this.mode, clear: Math.max(R * 1.45 + 8000, this.yardR + 3000, this.around6 ? this.aroundR + 4000 : 0) / 1000, renderer: this.renderer, sunBox: (this.wide.on ? this.wide.light : this.sun).shadow.matrix }, this.sky);
    this.landscape.onReady = () => { this.envDirty = true; this.asked.far = ''; this.fresh = true; this.wide.redraw(); this.placeSun(); this.onChange?.(); };
    this.cutLand();
    this.far.add(this.landscape.far);
    this.scene.add(this.landscape.near);
    const fogFar = (this.landscape.far.userData.fog as number) ?? 1e7;
    this.far.fog = new THREE.FogExp2(0xb9c6d2, 1.6 / fogFar);
    // Over a whole neighbourhood there is air enough to be seen.
    this.scene.fog = R > 90000 || this.around6 ? this.far.fog : null;
    this.meadow?.touch();
    this.envDirty = true;
    this.placeSun();
  }

  private cuts: Vec2[][] = [];
  /** 6.1: outlines (mm) where the ground of the landscape is cut out, because something is sunk into it. */
  setGroundCuts(polys: Vec2[][]) {
    if (polys.length === this.cuts.length && polys.every((p, i) => p === this.cuts[i])) return;
    this.cuts = polys;
    if (!this.landscape) return;
    this.cutLand();
    this.meadow?.touch();
  }
  private cutLand() {
    this.landscape!.near.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.userData.ground) return;
      const whole = (m.userData.whole ??= m.geometry) as THREE.BufferGeometry, p = m.position;
      if (m.geometry !== whole) m.geometry.dispose();
      m.geometry = this.cuts.length ? cutSheet(whole, this.cuts.map((c) => c.map((q) => ({ x: q.x - p.x, y: q.y - p.y })))) : whole;
    });
  }

  /** Haze colour: the sky's colour near the horizon. */
  private hazeColor(): THREE.Color {
    return new THREE.Color().setRGB(...this.air.light.haze);
  }

  /** The image-based light: the far layer (sky and landscape) captured in a cube map around the project. */
  private updateEnvironment(quick: boolean) {
    // While the hour is being changed the sky's light follows in steps of a tenth of a second.
    if (!this.envDirty || (quick && this.envRT && performance.now() - this.envAt < 100)) return;
    this.envDirty = false;
    this.envAt = performance.now();
    const size = this.q.envSize;
    if (!this.cubeRT || this.cubeRT.width !== size) { this.cubeRT?.dispose(); this.cubeRT = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType }); }
    const cubeCam = new THREE.CubeCamera(1000, 6e7, this.cubeRT);
    const { c, R, groundZ } = this.bounds;
    cubeCam.position.set(c.x, c.y, groundZ + 1600 + R * 0.02);
    this.dome.position.copy(cubeCam.position); this.dome.scale.setScalar(4e7); this.dome.updateMatrixWorld();
    if (this.far.fog) this.far.fog.color.copy(this.hazeColor());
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
  get lightState() { return { lamps: this.lit, lampK: this.lampK, windows: this.windows, sun: this.sun, fill: this.fill, sunDir: this.sunDir.clone(), box: this.box }; }

  /**
   * The grass around the camera of a final picture (w × h px, pano: all around), as shapes; roots: everything that is in
   * the picture. Null: no lawn is near. To be disposed when the picture was read.
   */
  grassFor(roots: THREE.Object3D[], camera: THREE.Camera, w: number, h: number, pano = false) {
    this.ensureLandscape();
    const cam = camera.clone() as THREE.PerspectiveCamera;
    if (!cam.isPerspectiveCamera) return null;
    cam.clearViewOffset(); cam.aspect = w / h; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const f = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    return grassFor(this.renderer, [...roots, ...(this.landscape ? [this.landscape.near] : [])], new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld), (b) => pano || f.intersectsBox(b));
  }

  /**
   * The sky and the landscape all around as light: an equirectangular picture (z up, first column at −X, first row
   * straight up), linear colours as half floats (RGBA). The sun's disc is left out: it is a light of its own.
   */
  skyMap(width: number): { w: number; h: number; data: Uint16Array } { return this.around(width, { desat: 0.45, disc: 0 }); }

  /** Turns the far layer into one wide picture. It is kept, so that its program is made once. */
  private wideQuad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null = null;
  /** The far layer all around. forward: the direction (radians) in the middle of the picture, which then runs to the right as the eye sees it. */
  private around(width: number, o: { desat: number; disc?: number; forward?: number }): { w: number; h: number; data: Uint16Array } {
    this.ensureLandscape();
    const face = Math.min(2048, Math.max(128, width >> 1));
    const cube = new THREE.WebGLCubeRenderTarget(face, { type: THREE.HalfFloatType });
    const cam = new THREE.CubeCamera(1000, 6e7, cube);
    const { c, R, groundZ } = this.bounds;
    cam.position.set(c.x, c.y, groundZ + 1600 + R * 0.02);
    this.dome.position.copy(cam.position); this.dome.scale.setScalar(4e7); this.dome.updateMatrixWorld();
    if (this.far.fog) this.far.fog.color.copy(this.hazeColor());
    const disc = this.sky.sunDisc.value;
    this.sky.desat.value = o.desat;
    if (o.disc !== undefined) this.sky.sunDisc.value = o.disc;
    cam.update(this.renderer, this.far);
    this.sky.desat.value = 0; this.sky.sunDisc.value = disc;
    const w = width, h = width >> 1;
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
    const quad = (this.wideQuad ??= new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { env: { value: null }, mid: { value: 0 }, dir: { value: 1 } }, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform samplerCube env; uniform float mid; uniform float dir; varying vec2 vUv; void main() { float p = mid + dir * (vUv.x - 0.5) * 6.28318531, t = vUv.y * 3.14159265; gl_FragColor = vec4(textureCube(env, vec3(sin(t) * cos(p), sin(t) * sin(p), cos(t))).rgb, 1.0); }',
    }))), u = quad.material.uniforms;
    u.env.value = cube.texture; u.mid.value = o.forward ?? 0; u.dir.value = o.forward === undefined ? 1 : -1;
    const data = this.readFar(rt, () => this.renderer.render(quad, new THREE.Camera()));
    u.env.value = null; rt.dispose(); cube.dispose();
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
    const n = this.inRooms ? 0 : this.q.windowLights;
    const cam = this.camera.position;
    const pick = this.windows.slice().sort((a, b) => a.c.distanceTo(cam) - b.c.distanceTo(cam)).slice(0, n);
    while (this.windowLights.length > pick.length) { const l = this.windowLights.pop()!; this.scene.remove(l); l.dispose(); }
    while (this.windowLights.length < pick.length) { const l = new THREE.RectAreaLight(0xffffff, 1, 1, 1); this.windowLights.push(l); this.scene.add(l); }
    const L = this.air.light.sky, top = Math.max(1e-4, ...L);
    pick.forEach((wl, i) => {
      const l = this.windowLights[i];
      l.width = wl.w; l.height = wl.h;
      l.position.copy(wl.c);
      l.up.set(0, 0, 1);
      l.lookAt(wl.c.clone().add(wl.n));
      l.color.setRGB(L[0] / top, L[1] / top, L[2] / top);
      l.intensity = 2.2 * top * (1 - this.night * 0.95);
    });
  }

  // ------------------------------------------------------------ light fittings

  /** The project's light fittings; the nearest to the camera light the scene (as many as the quality allows). */
  setLamps(list: LampDef[]) { this.lampDefs = list; this.lightLamps(); }

  /** 6.1: the lamps with the project's settings for all of them (strength, tone): what they give off, as linear light. */
  private lit: LitLamp[] = [];
  private lightLamps() {
    const t = toneTint(this.lampTone), c = new THREE.Color(), p = this.lampPower;
    this.lit = this.lampDefs.map((d) => { c.set(d.color); const k = d.fire ? [1, 1, 1] : t.map((v) => v * p); return { ...d, rgb: [c.r * k[0] * d.power, c.g * k[1] * d.power, c.b * k[2] * d.power] }; });
    this.updateLamps();
  }

  /** How strongly the lamps shine now: 0 by day … 1 when it is dark (or always, when they are lit by day too). */
  private get lampK() { return this.lampsDay ? 1 : Math.max(0, Math.min(1, (this.night - 0.1) / 0.5)); }

  /** 6.1: the lamps that shine now, and how strongly (k): fires always do. */
  get shining(): (LitLamp & { k: number })[] { const k = this.lampK; return this.lit.flatMap((d) => (d.fire || k > 0.001 ? [{ ...d, k: d.fire ? 1 : k }] : [])); }

  private glow() { setGlow(this.lampK, this.lampPower, toneTint(this.lampTone), Math.exp(this.seen.gain)); }

  private updateLamps() {
    this.glow();
    this.inRooms?.relight();
    const list = this.shining, n = this.inRooms ? 0 : this.q.maxLamps;
    const cam = this.camera.position;
    this.inRooms?.setLamps(list, cam);
    const near = [...list].sort((a, b) => (a.x - cam.x) ** 2 + (a.y - cam.y) ** 2 + (a.z - cam.z) ** 2 - ((b.x - cam.x) ** 2 + (b.y - cam.y) ** 2 + (b.z - cam.z) ** 2));
    // 6.1: always the same number of each kind, wherever the camera is: another number means new programs for everything.
    const spots = near.filter((d) => d.type === 'spot'), others = near.filter((d) => d.type !== 'spot');
    const s = Math.min(spots.length, Math.max(n - others.length, Math.round((n * spots.length) / Math.max(1, near.length))));
    const pick = [...spots.slice(0, s), ...others.slice(0, n - s)];
    const key = pick.map((d) => `${d.x},${d.y},${d.z},${d.type},${d.range ?? ''},${d.dir ?? ''},${d.cone ?? ''}`).join(';');
    if (key === this.lampKey) {
      // Same fittings: only colour and strength change (no new lights, no shader rebuild).
      this.lamps.forEach((l, i) => { const d = pick[i]; l.color.setRGB(...d.rgb); l.intensity = lampI(d); });
      return;
    }
    this.lampKey = key;
    for (const l of this.lamps) { this.scene.remove(l); if ((l as THREE.SpotLight).target) this.scene.remove((l as THREE.SpotLight).target); l.dispose(); }
    this.lamps = [];
    for (const d of pick) {
      const I = lampI(d);
      const col = new THREE.Color().setRGB(...d.rgb);
      if (d.type === 'spot') {
        const sp = new THREE.SpotLight(col, I, 0, THREE.MathUtils.degToRad(d.cone ?? CONE), 0.6, 2), [x, y, z] = d.dir ?? DOWN;
        sp.position.set(d.x, d.y, d.z);
        sp.target.position.set(d.x + 1000 * x, d.y + 1000 * y, d.z + 1000 * z);
        this.scene.add(sp, sp.target);
        this.lamps.push(sp);
      } else {
        const pl = new THREE.PointLight(col, I, d.range ?? 0, 2);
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
    this.farOn = persp && !this.plainBackground;
    if (persp) {
      this.farCam.position.copy(cam.position);
      this.farCam.quaternion.copy(cam.quaternion);
      this.farCam.fov = cam.fov;
      this.farCam.aspect = cam.aspect;
      this.farCam.zoom = cam.zoom;
      this.farCam.upright = cam instanceof LensCamera && cam.upright;
      this.farCam.seat.x = cam instanceof LensCamera ? cam.seat.x : 0; this.farCam.seat.y = cam instanceof LensCamera ? cam.seat.y : 0;
      const view = cam.view;
      if (view?.enabled) this.farCam.setViewOffset(view.fullWidth, view.fullHeight, view.offsetX, view.offsetY, view.width, view.height);
      else this.farCam.clearViewOffset();
      this.farCam.near = 1200;
      this.farCam.updateProjectionMatrix();
      this.farCam.updateMatrixWorld();
      this.dome.follow(this.farCam, 4e7);
      if (this.far.fog) this.far.fog.color.copy(this.hazeColor());
    }
    this.scene.background = this.farOn ? null : (this.plainBackground ?? this.hazeColor());
    this.scene.environmentIntensity = (1 - (this.inRooms ? 0 : this.interior) * 0.45) * (0.35 + 0.65 * (1 - this.night)) * this.env.skyPower;
  }

  /**
   * 6.1: can the next frame (moving, resting, or one of the averaged ones) be drawn without a pause? Asks the graphics
   * card for the programs that are missing; the views keep the last picture until they are ready.
   */
  ready(kind: 'quick' | 'full' | 'fine'): boolean { return this.lit61(() => this.asks(kind)); }

  /** 6.1: asks for the programs of things that are not in the scene yet. True: they can be shown without a pause. */
  ahead(root: THREE.Object3D): boolean { return this.lit61(() => { this.programs.ask(root, this.scene, this.camera, this.sceneRT); return this.programs.ready; }); }

  /** Runs fn (asking for programs, or drawing) with materials that know the light of the rooms, or not. */
  private lit61<T>(fn: () => T): T {
    const old = roomSwitch.on;
    roomSwitch.on = !!this.inRooms;
    try { return fn(); } finally { roomSwitch.on = old; }
  }

  private asks(kind: 'quick' | 'full' | 'fine'): boolean {
    const { programs: p, asked: a, q } = this;
    this.ensureLandscape();
    if (a.far !== `${this.mode}|${this.landKey}`) { a.far = `${this.mode}|${this.landKey}`; this.fresh = true; p.ask(this.far, this.far, this.farCam, this.sceneRT, true); }
    // The sky's light is made from the far layer, and the programs of the scene are made for a scene with that light.
    if (!p.ready) return false;
    this.updateEnvironment(kind === 'quick');
    const spots = this.lamps.filter((l) => (l as THREE.SpotLight).isSpotLight).length;
    const lights = [this.mode, this.renderer.shadowMap.enabled, this.wide.on, !!this.scene.fog, spots, this.lamps.length, this.windowLights.length, !!this.inRooms].join();
    if (kind !== 'quick' || this.fresh || a.lights !== lights) {
      p.ask(this.scene, this.scene, this.camera, this.sceneRT, a.lights !== lights);
      if (this.meadow && (this.fresh || a.lights !== lights)) p.ask(this.meadow.ahead, this.scene, this.camera, this.sceneRT);
    }
    a.lights = lights; this.fresh = false;
    this.finish.rooms = !!this.inRooms;
    const look = [this.mode, this.toneMap, this.finish.key].join();
    if (a.finish !== look) {
      a.finish = look;
      this.finish.ahead((o, to) => p.ask(o, this.scene, this.camera, to), this.aaPass ? this.sceneRT : null);
      if (this.inRooms) p.ask(flats([...(this.balance ??= new Balance()).ahead, this.veilMat, ...LampShades.ahead]), this.scene, this.camera, this.sceneRT);
      if (this.aaPass) { const s = this.aaPass as unknown as Record<string, THREE.Material>; p.ask(flats([s._materialEdges, s._materialWeights]), PLAIN, this.camera, this.sceneRT); p.ask(flats([s._materialBlend, s.material]), PLAIN, this.camera, null); }
    }
    if (!p.ready) return false;
    if (kind === 'fine' ? !(q.ao || q.restAo) : kind === 'quick' || !q.ao) return true;
    if (a.effects !== this.mode && this.gtao) {
      a.effects = this.mode;
      const g = this.gtao as unknown as Record<string, THREE.Material>;
      this.extras.ask(flats([g.normalMaterial, g.gtaoMaterial, g.pdMaterial, g.copyMaterial, g.blendMaterial]), this.scene, this.camera, this.sceneRT);
    }
    return this.extras.ready;
  }

  /** One frame with everything the quality has. */
  render() { this.draw({}); }

  /** 6.1: one frame of a moving view: the scene itself, `scale` of its width and height enlarged to the whole view. */
  renderQuick(scale: number) { this.draw({ scale, ao: false, glow: false, dof: false, aa: this.q.msaa === 0 }); }

  /**
   * 6.1: frame n (0, 1, 2…) of a resting view: moved by a part of a pixel, and the sun by a part of its disc, and
   * averaged with the frames before it. The edges get smooth, the shadows soft. show: the average is shown now.
   */
  refine(n: number, show: boolean) {
    const W = this.canvas.width, H = this.canvas.height;
    this.moved(n + 1, W, H, 0, 0, W, H, () => this.draw({ aa: false, ao: this.q.ao || this.q.restAo, sum: { share: 1 / (n + 1), show } }));
  }

  /** Runs fn with the camera moved by point k of an even spread within one pixel (and the sun within its disc), in a part of a W × H picture. */
  private moved(k: number, W: number, H: number, x: number, y: number, w: number, h: number, fn: () => void) {
    const cam = this.camera as THREE.PerspectiveCamera, { c, R } = this.shade ?? this.bounds, at = this.sun.position.clone();
    this.wide.light.shadow.intensity = halton(k, 11);
    if (this.gtao) turnContact(this.gtao.gtaoMaterial, k, halton(k, 13));
    cam.setViewOffset(W, H, x + halton(k, 2) - 0.5, y + halton(k, 3) - 0.5, w, h);
    cam.updateProjectionMatrix();
    if (this.sun.castShadow) {
      // A disc of about 1.2° (a little wider than the real sun: softer, natural shadow edges).
      const d = at.clone().sub(c).normalize(), a = halton(k, 5) * Math.PI * 2, r = Math.sqrt(halton(k, 7)) * 0.021;
      const u = new THREE.Vector3().crossVectors(d, Math.abs(d.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0)).normalize(), v = new THREE.Vector3().crossVectors(d, u);
      this.sun.position.copy(c).addScaledVector(d.addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r).normalize(), R * 3);
      this.touchShadows();
    }
    try { fn(); } finally {
      cam.clearViewOffset();
      cam.updateProjectionMatrix();
      this.sun.position.copy(at);
      this.wide.light.shadow.intensity = 0;
      if (this.gtao) turnContact(this.gtao.gtaoMaterial, 0);
      if (this.sun.castShadow) this.touchShadows();
    }
  }

  private spare(not: THREE.WebGLRenderTarget) {
    const i = this.spares[0] === not ? 1 : 0;
    return (this.spares[i] ??= new THREE.WebGLRenderTarget(this.canvas.width, this.canvas.height, { type: THREE.HalfFloatType, depthBuffer: false }));
  }

  /**
   * Effects that draw the scene again with materials of their own: without the blades of grass, which need theirs, and
   * without what one sees through (the folds of a sheer curtain would darken the view behind it). leaves: also with what
   * is cut out by its picture: such a material knows nothing of the picture, and every leaf would be the whole card.
   */
  private plainly(fn: () => void, leaves = true) {
    const off: THREE.Object3D[] = [], out = (m: THREE.Material) => m.transparent || (!leaves && m.alphaTest > 0);
    this.scene.traverseVisible((o) => { const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; if (o === this.inRooms?.shell || (m && (Array.isArray(m) ? m.every(out) : out(m)))) off.push(o); });
    for (const o of off) o.visible = false;
    try { if (this.meadow) this.meadow.without(fn); else fn(); } finally { for (const o of off) o.visible = true; }
  }

  private draw(o: Partial<Frame>) { this.lit61(() => this.drawLit(o)); }

  private drawLit(o: Partial<Frame>) {
    const f: Frame = { scale: 1, ao: this.q.ao, glow: true, dof: true, aa: true, ...o };
    const r = this.renderer, A = this.sceneRT, cam = this.camera;
    r.info.reset();
    this.ensureLandscape();
    if (this.leaves !== LEAF.stage) { this.leaves = LEAF.stage; this.wide.redraw(); this.touchShadows(); }
    this.updateEnvironment(!o.sum && o.ao === false);
    this.syncFar();
    const quick = !o.sum && o.scale !== undefined, outside = this.outsideNow = this.look(quick);
    if (this.shadeDue && !quick) { this.shadeDue = false; this.wide.redraw(); this.touchShadows(); }
    this.inRooms?.drawShades(r, this.scene, quick ? 2 : 99);
    this.sky.time.value = this.clock ?? performance.now() / 1000;
    WIND_TIME.value = this.sky.time.value;
    NIGHT.value = this.lampK;
    this.meadow?.update(cam, Math.round(A.height * f.scale));
    const auto = r.autoClear;
    r.autoClear = false;
    A.viewport.set(0, 0, Math.round(A.width * f.scale), Math.round(A.height * f.scale));
    r.setRenderTarget(A);
    r.clear();
    if (this.farOn) { r.render(this.far, this.farCam); this.farDrawn = this.landKey; r.setRenderTarget(A); if (outside < 0.999) this.dim(outside); r.clearDepth(); }
    if (this.depthFirst) this.depthFirst.visible = true;
    const main = () => r.render(this.scene, cam);
    if (this.inRooms) this.landDimmed(outside, () => this.inRooms!.during(main, outside, FILL_IN)); else main();
    if (this.depthFirst) this.depthFirst.visible = false;
    // The effects: each one reads the picture and writes the next.
    let at = A;
    if (f.ao && this.gtao) { const to = this.spare(at); const g = this.gtao; g.camera = cam; this.plainly(() => g.render(r, to, at, 0, false), false); at = to; }
    if (f.dof && this.bokeh?.enabled) { const to = this.spare(at); const b = this.bokeh; b.camera = cam; this.plainly(() => b.render(r, to, at, 0, false)); at = to; }
    this.lightDrawn = { rt: at, part: f.scale };
    if (this.finish.room && !this.balanceAt) this.balance!.measure(r, at, new THREE.Vector2(f.scale, f.scale), this.finish.room.measured);
    if (f.glow && this.bloom) this.bloom.render(r, at, at, 0, false);
    const last = f.aa ? this.aaPass : null;
    this.finish.part = f.scale;
    this.finish.renderToScreen = !last;
    this.finish.into = f.sum ? { target: (this.sum ??= new THREE.WebGLRenderTarget(A.width, A.height, { type: THREE.HalfFloatType, depthBuffer: false })), ...f.sum } : null;
    if (last && !f.sum) {
      const to = (this.flat ??= new THREE.WebGLRenderTarget(A.width, A.height, { depthBuffer: false }));
      this.finish.render(r, to, at);
      last.renderToScreen = true;
      last.render(r, to, to, 0, false);
    } else this.finish.render(r, at, at);
    r.setRenderTarget(null);
    r.autoClear = auto;
    this.stats = { calls: r.info.render.calls, triangles: r.info.render.triangles };
  }

  /** Dims what is drawn so far (the sky and the land far away). */
  private dim(k: number) {
    this.veilMat.blendAlpha = k;
    (this.veil ??= new FullScreenQuad(this.veilMat)).render(this.renderer);
  }
  private veilMat = new THREE.RawShaderMaterial({ name: 'Dim', depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.ConstantAlphaFactor, vertexShader: 'attribute vec3 position; void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }', fragmentShader: 'void main() { gl_FragColor = vec4( 0.0 ); }' });
  private veil: FullScreenQuad | null = null;

  /** The land near the project has shaders of its own. */
  private landDimmed(k: number, fn: () => void) {
    this.sky.landDim.value = k;
    try { fn(); } finally { this.sky.landDim.value = 1; }
  }

  /** 6.1: a picture of a film is being drawn: how long after the one before it the eye sees it (in the film's own time), and whether it has nothing to do with that one. */
  private film: { dt: number; jump: boolean } | null = null;
  /** A film is being made: the light goes on following the hour between its pictures. */
  private rolling = false;

  /**
   * 6.1: the engine draws a film of w × h from now on (the views draw nothing) until the function it returns is called.
   * n: of how many frames each picture is made: when there are enough, their edges need no other smoothing, which
   * saves half of the memory and much of the time.
   */
  beginFilm(w: number, h: number, n: number): () => void {
    const old = { ...this.size }, ratio = this.renderer.getPixelRatio(), cam = this.camera as THREE.PerspectiveCamera, { aspect } = cam, { samples } = this.sceneRT, { clock } = this;
    const fit = (to: number) => { if (this.sceneRT.samples !== to) { this.sceneRT.dispose(); this.sceneRT.samples = to; } };
    this.busy = this.rolling = true;
    this.renderer.setPixelRatio(1);
    if (n >= 4) fit(0);
    this.resize(w, h);
    cam.aspect = w / h; cam.updateProjectionMatrix();
    return () => {
      fit(samples);
      this.film = null; this.clock = clock;
      this.renderer.setPixelRatio(ratio);
      this.resize(old.w, old.h);
      cam.clearViewOffset(); cam.aspect = aspect; cam.updateProjectionMatrix();
      this.busy = this.rolling = false;
    };
  }

  /**
   * 6.1: one picture of a film on the canvas: n frames averaged, spread over the time the shutter is open (place(k) puts
   * the camera at part k of it): smooth edges, and what passes by quickly is softly blurred. dt: seconds since the
   * picture before; jump: this one has nothing to do with it. The page is not kept waiting long.
   */
  async filmFrame(n: number, dt: number, jump: boolean, place: (k: number) => void): Promise<void> {
    const W = this.canvas.width, H = this.canvas.height, ao = this.q.ao || this.q.restAo;
    this.film = { dt, jump };
    // (Somewhere else all at once: how much light it needs there is measured first.)
    if (jump) { place(0); this.mirrorNow(); this.draw(n === 1 ? { ao } : { aa: false, ao }); this.measureLight(0, 0, 1, 1); this.film = { dt: 0, jump }; }
    for (let i = 0; i < n; i++) {
      place(i / n);
      if (!i) this.mirrorNow();
      if (n === 1) this.draw({ ao }); else this.moved(i + 1, W, H, 0, 0, W, H, () => this.draw({ aa: false, ao, sum: { share: 1 / (i + 1), show: i === n - 1 } }));
      // (A page in the background is not asked: there its clocks are slow, and nobody waits for it.)
      if (!document.hidden && (i % 4 === 3 || i === n - 1)) await this.drawn();
    }
    this.measureLight(0, 0, 1, 1);
    this.film = null;
  }

  /** Resolves when the graphics card has finished what it was given (so progress is told as it is). */
  private async drawn() {
    const gl = this.renderer.getContext() as WebGL2RenderingContext, s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!s) return;
    for (let i = 0; i < 20000; i++) {
      const w = gl.clientWaitSync(s, 0, 0);
      if (w !== gl.TIMEOUT_EXPIRED) break;
      await pause(2);
    }
    gl.deleteSync(s);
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
    const grade = this.finish.grade, vig = grade.vignette;
    if (tile > 1) grade.vignette = 0;
    this.mirrorNow();
    this.busy = true;
    try {
      if ((cam as THREE.PerspectiveCamera).isPerspectiveCamera) (cam as THREE.PerspectiveCamera).aspect = w / h;
      if (tile > 1) this.balanceWhole(w, h);
      this.resize(tw, th);
      for (let ty = 0; ty < tile; ty++) for (let tx = 0; tx < tile; tx++) {
        if (tile > 1) this.balanceAt = { at: this.partOf(tx, ty, tile) };
        if (tile > 1) cam.setViewOffset(w, h, tx * tw, ty * th, tw, th); else cam.clearViewOffset();
        cam.updateProjectionMatrix();
        this.render();
        g.drawImage(this.canvas, 0, 0, tw, th, tx * tw, ty * th, tw, th);
      }
    } finally {
      this.balanceAt = null;
      cam.clearViewOffset();
      grade.vignette = vig;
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
    const grade = this.finish.grade, vig = grade.vignette;
    if (tile > 1) grade.vignette = 0;
    this.renderer.setPixelRatio(1);
    let done = 0;
    this.mirrorNow();
    this.busy = true;
    const clock = this.clock;
    this.clock ??= performance.now() / 1000;
    try {
      if ((cam as THREE.PerspectiveCamera).isPerspectiveCamera) (cam as THREE.PerspectiveCamera).aspect = w / h;
      if (tile > 1) this.balanceWhole(w, h);
      this.resize(tw, th);
      for (let ty = 0; ty < tile; ty++) for (let tx = 0; tx < tile; tx++) {
        if (tile > 1) this.balanceAt = { at: this.partOf(tx, ty, tile) };
        for (let k = 0; k < samples; k++) {
          this.moved(k + 1, w, h, tx * tw, ty * th, tw, th, () => this.draw({ aa: false, sum: { share: 1 / (k + 1), show: k === samples - 1 } }));
          if (k % 2 === 1 || k === samples - 1) await this.drawn();
          onProgress?.(++done);
          if (cancelled?.()) throw new Error('cancelled');
        }
        g.drawImage(this.canvas, 0, 0, tw, th, tx * tw, ty * th, tw, th);
      }
    } finally {
      this.balanceAt = null;
      this.clock = clock;
      cam.clearViewOffset();
      grade.vignette = vig;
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
    const grade = this.finish.grade, vig = grade.vignette;
    const cam = new THREE.PerspectiveCamera(90, 1, (old as THREE.PerspectiveCamera).isPerspectiveCamera ? old.near : 20, 1e7);
    cam.position.copy(pos);
    const faces: { dir: THREE.Vector3; up: THREE.Vector3; x: THREE.Vector3; y: THREE.Vector3; px: Uint8ClampedArray }[] = [];
    const dirs: [number, number, number, number, number, number][] = [[1, 0, 0, 0, 0, 1], [-1, 0, 0, 0, 0, 1], [0, 1, 0, 0, 0, 1], [0, -1, 0, 0, 0, 1], [0, 0, 1, 0, 1, 0], [0, 0, -1, 0, 1, 0]];
    const tmp = document.createElement('canvas');
    tmp.width = face; tmp.height = face;
    const tg = tmp.getContext('2d', { willReadFrequently: true })!;
    this.busy = true;
    this.renderer.setPixelRatio(1);
    grade.vignette = 0;
    this.balanceAt = { around: ITSELF, at: WHOLE };
    this.onWhole?.();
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
      this.balanceAt = null;
      this.setCamera(old);
      grade.vignette = vig;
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
    clearTimeout(this.sunRest);
    this.inRooms?.dispose();
    this.veilMat.dispose(); this.veil?.dispose();
    this.wideQuad?.geometry.dispose(); this.wideQuad?.material.dispose();
    this.balance?.dispose();
    this.meter?.dispose();
    this.landscape?.dispose();
    this.meadow?.dispose();
    this.envRT?.dispose();
    this.cubeRT?.dispose();
    this.pmrem.dispose();
    this.canvas.removeEventListener('webglcontextrestored', this.restored);
    this.freePasses();
    this.finish.dispose();
    // (Pictures drawn without an engine show lamps as they are set.)
    setGlow(1, 1, [1, 1, 1]);
    for (const l of this.windowLights) l.dispose();
    this.wide.dispose();
    this.closed();
    takeApart(this.scene); takeApart(this.far);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

export { THREE };
