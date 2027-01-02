// 6.0: the sky of the 3D views (Z up; the dome follows the camera). 6.1: a clear sky computed from physics for the
// height of the sun (atmosphere.ts), clouds from photographs lit by the light of the hour (clouds.ts), stars and a moon.
// Colours are linear and may be brighter than 1; the finishing pass brings them to the screen. The same GLSL function
// colours the sea, the lakes and the haze over far land, so they always match the sky.

import * as THREE from 'three';
import { Atmosphere, MIE_G, SKY_H, SKY_LOW, SKY_W, adapt, lum, skyTable, type RGB } from './atmosphere';
import { cloudTexture, type CloudKind, CLOUD_KM } from './clouds';

/** Where the moon stands at night (it also lights the scene then). */
export const MOON = new THREE.Vector3(-0.4, 0.5, 0.75).normalize();

/** Uniforms of the sky function (shared by the sky dome, the water and the haze). */
export const SKY_UNIFORMS_GLSL = /* glsl */ `
uniform sampler2D skyTab;
uniform vec3 sunDir;
uniform vec3 sunTint;
uniform float sunDisc;
uniform float skyIntensity;
uniform float dusk;
uniform float night;
uniform sampler2D cloudMap;
uniform float clouds;
uniform float cloudOn;
uniform float cloudTurn;
uniform vec3 cloudSun;
uniform vec3 cloudShade;
uniform float overcast;
uniform vec3 overcastColor;
uniform vec3 groundColor;
uniform float time;
uniform float desat;
uniform vec3 landDir;
uniform vec3 landSun;
uniform vec3 landSky;
uniform float landDim;
`;

/**
 * Light on open land: what level ground throws back per albedo; and the air between it and the eye, which takes the
 * colour of the horizon the further one looks (fog: 1 / distance in mm).
 */
export const LAND_LIGHT_GLSL = /* glsl */ `
vec3 landAir(vec3 col, vec3 air, float far) { vec3 t = exp(-far * vec3(0.74, 1.0, 1.42)); return col * t + air * (1.0 - t); }
`;

/** vec3 skyClear(vec3 dir): the clear sky. vec3 skyHaze(vec3 dir): the sky just over the horizon there. Also for vertex shaders. */
export const SKY_AIR_GLSL = /* glsl */ `
/** The clear sky: a picture by height and by direction from the sun, and the glow of dust around the sun. */
vec3 skyClear(vec3 d) {
  float el = asin(clamp(d.z, -1.0, 1.0)), v = sqrt(clamp((el + ${((SKY_LOW * Math.PI) / 180).toFixed(6)}) / ${(Math.PI / 2 + (SKY_LOW * Math.PI) / 180).toFixed(6)}, 0.0, 1.0));
  vec2 h = d.xy / max(length(d.xy), 1e-5), s = sunDir.xy / max(length(sunDir.xy), 1e-5);
  float az = acos(clamp(dot(h, s), -1.0, 1.0)), u = (sqrt(1.0 + 8.0 * az / 3.14159265) - 1.0) * 0.5;
  float y = clamp(v, ${(0.5 / SKY_H).toFixed(6)}, ${(1 - 0.5 / SKY_H).toFixed(6)}) * 0.5;
  float c = dot(d, sunDir), g = ${MIE_G.toFixed(3)}, g2 = g * g;
  float glow = 0.1193662 * (1.0 - g2) * (1.0 + c * c) / ((2.0 + g2) * pow(1.0 + g2 - 2.0 * g * c, 1.5));
  return max(textureLod(skyTab, vec2(u, y), 0.0).rgb + textureLod(skyTab, vec2(u, y + 0.5), 0.0).rgb * glow, vec3(0.0));
}
vec3 skyHaze(vec3 d) {
  vec3 q = normalize(vec3(d.xy, 0.02 * length(d.xy) + 1e-6));
  vec3 c = skyClear(q) * (1.0 - dusk) + vec3(0.024, 0.027, 0.046) * night;
  c = mix(c, overcastColor * 0.6, overcast * 0.85);
  return mix(c, vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), desat) * skyIntensity;
}
`;

/** vec3 skyColor(vec3 dir, bool withSun): light of the sky from a direction (fragment shaders). */
export const SKY_FN_GLSL = /* glsl */ `${SKY_AIR_GLSL}
float sky_hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float sky_noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(sky_hash(i), sky_hash(i + vec2(1, 0)), u.x), mix(sky_hash(i + vec2(0, 1)), sky_hash(i + vec2(1, 1)), u.x), u.y);
}
vec3 skyStars(vec3 d) {
  vec3 a = abs(d);
  vec2 q = a.z >= max(a.x, a.y) ? d.xy / a.z : a.x >= a.y ? d.yz / a.x + 7.3 : d.xz / a.y + 19.1;
  q *= 74.0;
  vec2 i = floor(q), f = fract(q);
  float h = sky_hash(i);
  if (h < 0.84) return vec3(0.0);
  float m = (h - 0.84) * 6.25, px = clamp(max(length(dFdx(d)), length(dFdy(d))) * 52.0, 0.012, 0.5);
  float r = length(f - 0.25 - 0.5 * vec2(sky_hash(i + 3.7), sky_hash(i + 8.9)));
  vec3 tint = mix(vec3(1.0, 0.82, 0.62), vec3(0.72, 0.84, 1.0), sky_hash(i + 5.1));
  return tint * (0.04 + 3.0 * pow(m, 14.0)) * exp(-r * r / (px * px)) * min(1.0, 0.05 / px);
}
vec3 skyColor(vec3 dir, bool withSun) {
  vec3 d = normalize(dir);
  // Below the horizon: the ground, in the haze of the distance.
  vec3 col = skyClear(vec3(d.xy, max(d.z, 0.0))) * (1.0 - dusk);
  float dz = max(d.z, 0.0);
  if (night > 0.001) {
    vec3 n = mix(vec3(0.014, 0.022, 0.046), vec3(0.0035, 0.0072, 0.022), pow(dz, 0.5)) + vec3(0.034, 0.024, 0.014) * exp(-dz * 14.0);
    if (withSun) {
      vec3 md = vec3(${MOON.x.toFixed(5)}, ${MOON.y.toFixed(5)}, ${MOON.z.toFixed(5)});
      float c = dot(d, md), r = acos(clamp(c, -1.0, 1.0)) / 0.0085;
      n += skyStars(d) * smoothstep(0.02, 0.3, dz) * 0.7 * pow(night, 5.0) * step(1.0, r) + vec3(0.02, 0.024, 0.032) * exp(-r * 0.12);
      if (r < 1.02) {
        vec2 q = vec2(dot(d, normalize(cross(md, vec3(0, 0, 1)))), dot(d, normalize(cross(cross(md, vec3(0, 0, 1)), md)))) / 0.0085;
        n = mix(n, vec3(1.5, 1.45, 1.3) * (0.62 + 0.38 * smoothstep(0.25, 0.7, sky_noise(q * 1.9 + 4.0) * 0.65 + sky_noise(q * 4.7 + 9.0) * 0.35)), smoothstep(1.02, 0.94, r));
      }
    }
    col += n * night;
  }
  float cov = 0.0;
  vec3 cloud = vec3(0.0);
  if (cloudOn > 0.001 && d.z > 0.0) {
    float az = atan(d.y, d.x) - cloudTurn, px = max(length(dFdx(d)), length(dFdy(d)));
    vec2 uv = vec2(az * 0.15915494 + 0.5, asin(clamp(d.z, 0.0, 1.0)) * 0.63661977);
    vec2 cl = textureLod(cloudMap, uv, max(0.0, log2(px * 651.9))).rg;
    // How many of the clouds of the picture are there: whole groups of them come and go.
    vec2 p = vec2(cos(az), sin(az)) * sqrt(max(0.0, 1.0 - d.z * d.z)) / (d.z + 0.16);
    float n = sky_noise(p * 1.1 + 11.0) * 0.65 + sky_noise(p * 2.7 + 31.0) * 0.35;
    cov = cl.r * smoothstep(n - 0.14, n + 0.14, clouds * 1.6 - 0.01) * cloudOn;
    float c = dot(d, sunDir), thin = 1.0 - cl.r;
    // Light that shines through the thin edges of a cloud near the sun.
    float rim = (0.25 + 1.1 * thin) * exp((c - 1.0) * 14.0);
    cloud = cloudSun * min(cl.g * 1.59375, 1.5) * (1.0 + rim) + cloudShade * (0.65 + 0.35 * cl.g);
  }
  if (withSun) {
    float c = dot(d, sunDir), r = sqrt(max(0.0, 2.0 - 2.0 * c)) / 0.0052;
    col += sunTint * sunDisc * smoothstep(1.08, 0.92, r) * (0.55 + 0.45 * sqrt(max(0.0, 1.0 - r * r * 0.8))) * smoothstep(-0.004, 0.002, d.z);
  }
  col = mix(col, cloud, cov);
  if (overcast > 0.001) {
    float w = (sky_noise(d.xy / (dz + 0.14) * 1.3 + 3.0) - 0.5) * 0.5 + (sky_noise(d.xy / (dz + 0.14) * 3.4) - 0.5) * 0.25;
    col = mix(col, overcastColor * (0.62 + 0.55 * dz) * (1.0 + w * smoothstep(0.0, 0.2, dz)) + cloud * cov * 0.25, overcast * (0.94 - 0.2 * (1.0 - cov)));
  }
  if (d.z < 0.0) col = mix(col, groundColor, smoothstep(0.0, 0.06, -d.z));
  col = mix(col, vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), desat);
  return col * skyIntensity;
}
`;

const blank = () => { const t = new THREE.DataTexture(new Uint8Array([0, 0]), 1, 1, THREE.RGFormat); t.needsUpdate = true; return t; };

export function skyUniforms() {
  const tab = new THREE.DataTexture(new Uint16Array(SKY_W * SKY_H * 2 * 4), SKY_W, SKY_H * 2, THREE.RGBAFormat, THREE.HalfFloatType);
  tab.minFilter = tab.magFilter = THREE.LinearFilter;
  tab.needsUpdate = true;
  return {
    skyTab: { value: tab },
    sunDir: { value: new THREE.Vector3(0, -0.5, 0.5) },
    /** Colour and brightness of the sun's disc, and whether it is drawn (0: it is a light of its own). */
    sunTint: { value: new THREE.Color(1, 1, 1) },
    sunDisc: { value: 1 },
    skyIntensity: { value: 1 },
    /** The computed sky fades out (deep dusk), and the night sky fades in. */
    dusk: { value: 0 },
    night: { value: 0 },
    cloudMap: { value: blank() as THREE.Texture },
    clouds: { value: 0.25 },
    cloudOn: { value: 0 },
    cloudTurn: { value: 0 },
    cloudSun: { value: new THREE.Color() },
    cloudShade: { value: new THREE.Color() },
    overcast: { value: 0 },
    overcastColor: { value: new THREE.Color() },
    /** The lit ground below the horizon. */
    groundColor: { value: new THREE.Color(0.35, 0.33, 0.28) },
    time: { value: 0 },
    /** The light of the land: where it comes from (sun or moon), its strength on a surface that faces it, and the light of the sky on level ground. */
    landDir: { value: new THREE.Vector3(0, -0.5, 0.5) },
    landSun: { value: new THREE.Color(3, 3, 3) },
    landSky: { value: new THREE.Color(1, 1, 1) },
    /** Below 1 while the camera is in a dim room (the engine sets it for the land near the project). */
    landDim: { value: 1 },
    /** Less blue in the light captured for the interior (a camera's white balance), 0..1. */
    desat: { value: 0 },
  };
}
export type SkyUniforms = ReturnType<typeof skyUniforms>;

/** Light of one moment on the renderer's scale (the noon sun is about 3). Colours carry the strength. */
export interface SkyLight {
  sun: RGB;
  /** Light of the sky on level ground. */
  sky: RGB;
  /** The sky just above the horizon (haze). */
  haze: RGB;
  /** 0 by day … 1 at night. */
  night: number;
  exposure: number;
}

/** Light of a sun above the air, on the renderer's scale; and the sky a little brighter than measured, as photographers develop it. */
const SUN = 4, LIFT = 1.55;
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The sky of the chosen moment: fills the uniforms, and says how the sun and the sky light the scene. */
export class Sky {
  readonly u: SkyUniforms = skyUniforms();
  light: SkyLight = { sun: [0, 0, 0], sky: [0, 0, 0], haze: [0, 0, 0], night: 0, exposure: 1 };
  private air = new Atmosphere();
  private key = '';
  private kind = '';
  /** Tells that the picture of the clouds came. */
  onClouds: (() => void) | null = null;

  /**
   * alt: height of the sun, degrees. amount: 0 clear … 1 overcast. ground: average colour of the land around.
   * turn: a fixed direction (radians) for the clouds; otherwise they are lit from the side of the sun.
   */
  set(o: { dir: THREE.Vector3; alt: number; amount: number; kind: CloudKind; power: number; ground: THREE.Color; fine?: boolean; turn?: number }) {
    const { u } = this, alt = Math.max(-10, o.alt), key = `${alt.toFixed(2)}|${o.fine !== false}`;
    u.sunDir.value.copy(o.dir);
    if (key !== this.key) {
      this.key = key;
      const t = skyTable(this.air, alt, SKY_W, SKY_H, o.fine === false ? 12 : 24), k = SUN * adapt(t), q = k * LIFT, px = u.skyTab.value.image.data as Uint16Array, H = THREE.DataUtils.toHalfFloat;
      for (let i = 0; i < px.length; i += 4) { px[i] = H(Math.min(60000, t.px[i] * q)); px[i + 1] = H(Math.min(60000, t.px[i + 1] * q)); px[i + 2] = H(Math.min(60000, t.px[i + 2] * q)); px[i + 3] = H(1); }
      u.skyTab.value.needsUpdate = true;
      const up = (c: RGB): RGB => [c[0] * LIFT, c[1] * LIFT, c[2] * LIFT];
      this.now = { k, sun: t.sun, ground: up(t.onGround), horizon: up(t.horizon) };
    }
    const { k, sun, ground, horizon } = this.now, dusk = smooth(-4, -12, o.alt), night = o.alt >= 2 ? 0 : o.alt <= -8 ? 1 : (2 - o.alt) / 10;
    // Overcast: the sun is gone, and its light comes evenly from the clouds.
    const oc = smooth(0.62, 1, o.amount), veil = 1 - 0.94 * oc, up = this.air.sun(alt, CLOUD_KM[o.kind]), c3 = (f: (i: number) => number): RGB => [f(0), f(1), f(2)];
    const high = Math.max(0, Math.sin((alt * Math.PI) / 180)), grey = (k * (0.42 * lum(sun) * (high + 0.06) + 0.75 * lum(ground))) / Math.PI;
    const deep = 1 - dusk, sky = c3((i) => k * ground[i] * deep * (1 - oc) + Math.PI * grey * deep * oc + [0.1, 0.13, 0.22][i] * night);
    this.light = {
      sun: c3((i) => k * sun[i] * veil * o.power), sky: c3((i) => sky[i] * o.power),
      haze: c3((i) => (k * horizon[i] * deep * (1 - oc * 0.85) + grey * 0.6 * deep * oc * 0.85 + [0.024, 0.027, 0.046][i] * night) * o.power),
      night, exposure: 1 + 0.75 * night,
    };
    u.dusk.value = dusk; u.night.value = night; u.skyIntensity.value = o.power;
    // The disc is far brighter than what a picture can hold: enough for a glow, not for a burnt hole.
    const m = 90 / Math.max(0.3, lum(sun) * k);
    u.sunTint.value.setRGB(k * sun[0] * m, k * sun[1] * m, k * sun[2] * m).multiplyScalar((1 - oc) * Math.min(1, lum(sun) * 40));
    u.clouds.value = Math.min(1, o.amount * 1.25);
    u.cloudTurn.value = o.turn ?? Math.atan2(o.dir.y, o.dir.x);
    u.cloudSun.value.setRGB(...c3((i) => ((k * up[i] * 0.86) / Math.PI) * deep));
    u.cloudShade.value.setRGB(...c3((i) => ((k * (ground[i] * 0.95 + 0.12 * sun[i] * high)) / Math.PI) * deep + [0.011, 0.014, 0.024][i] * night));
    u.overcast.value = oc;
    u.overcastColor.value.setRGB(grey * 0.97 * deep + 0.012 * night, grey * deep + 0.014 * night, grey * 1.05 * deep + 0.02 * night);
    const g = o.ground;
    u.groundColor.value.setRGB(...c3((i) => ((k * veil * sun[i] * high + sky[i]) * [g.r, g.g, g.b][i]) / Math.PI));
    this.take(o.kind, o.amount);
  }
  private now: { k: number; sun: RGB; ground: RGB; horizon: RGB } = { k: 1, sun: [1, 1, 1], ground: [0.1, 0.1, 0.1], horizon: [0.1, 0.1, 0.1] };

  private arrived = () => this.onClouds?.();
  /** Brings the picture of the clouds, when there are any. */
  private take(kind: CloudKind, amount: number) {
    if (amount < 0.01) { this.u.cloudOn.value = 0; return; }
    const t = cloudTexture(kind, this.arrived);
    if (t && this.kind !== kind) { this.kind = kind; this.u.cloudMap.value = t; }
    this.u.cloudOn.value = t ? smooth(0, 0.08, amount) : this.kind ? this.u.cloudOn.value : 0;
  }
}

const vert = /* glsl */ `
varying vec3 vDir;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vDir = wp.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * wp;
  gl_Position.z = gl_Position.w * 0.99999;
}`;

const frag = /* glsl */ `
precision highp float;
varying vec3 vDir;
${SKY_UNIFORMS_GLSL}
${SKY_FN_GLSL}
void main() { gl_FragColor = vec4(skyColor(normalize(vDir), true), 1.0); }`;

export class SkyDome extends THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  constructor(uniforms: SkyUniforms) {
    const mat = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms });
    super(new THREE.SphereGeometry(1, 48, 24), mat);
    this.frustumCulled = false;
    this.renderOrder = -1000;
  }
  /** The dome is centred on the camera (it is infinitely far away). */
  follow(cam: THREE.Camera, radius: number) {
    this.position.copy(cam.position);
    this.scale.setScalar(radius);
    this.updateMatrixWorld();
  }
}
