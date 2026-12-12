// 6.0: an atmospheric sky for Z-up scenes (units: any; the dome follows the camera). Rayleigh and Mie scattering in
// the spirit of the Preetham daylight model, written for this app: a warm horizon and a red sun at sunset, a deep blue
// zenith at noon, a dark sky with stars at night, and soft procedural clouds. Output is linear HDR (the renderer's
// tone mapping brings it to the screen). The same GLSL function colours water reflections (see landscape.ts).

import * as THREE from 'three';

/** Uniforms of the sky function (shared by the sky dome and the sea). */
export const SKY_UNIFORMS_GLSL = /* glsl */ `
uniform vec3 sunDir;
uniform float turbidity;
uniform float rayleigh;
uniform float mieK;
uniform float mieG;
uniform float sunDisc;
uniform float clouds;
uniform float night;
uniform vec3 groundColor;
uniform float time;
uniform float skyIntensity;
uniform float desat;
`;

/** vec3 skyColor(vec3 dir): radiance of the sky in a direction (Z up). */
export const SKY_FN_GLSL = /* glsl */ `
const vec3 SKY_totalRayleigh = vec3(5.804542996e-6, 1.3562911419e-5, 3.0265902468e-5);
const vec3 SKY_MieConst = vec3(1.8399918514e14, 2.7798023919e14, 4.0790479543e14);
float sky_hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float sky_noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(sky_hash(i), sky_hash(i + vec2(1, 0)), u.x), mix(sky_hash(i + vec2(0, 1)), sky_hash(i + vec2(1, 1)), u.x), u.y);
}
float sky_fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * sky_noise(p); p *= 2.03; a *= 0.5; } return s; }
vec3 skyColor(vec3 dir, bool withSun) {
  vec3 sun = normalize(sunDir);
  float sunE = 1000.0 * max(0.0, 1.0 - exp(-((1.611 - acos(clamp(sun.z, -1.0, 1.0))) / 1.5)));
  float sunfade = 1.0 - clamp(1.0 - exp(sun.z * 4.0), 0.0, 1.0);
  vec3 betaR = SKY_totalRayleigh * max(0.05, rayleigh - (1.0 - sunfade));
  vec3 betaM = 0.434 * (0.2 * turbidity) * 10e-18 * SKY_MieConst * mieK;
  float dz = max(dir.z, 0.0);
  float zen = acos(dz);
  float inv = 1.0 / (cos(zen) + 0.15 * pow(max(93.885 - degrees(zen), 0.001), -1.253));
  vec3 Fex = exp(-(betaR * 8.4e3 * inv + betaM * 1.25e3 * inv));
  float cosT = dot(normalize(dir), sun);
  float rPhase = 0.0597 * (1.0 + cosT * cosT);
  float g2 = mieG * mieG;
  float mPhase = 0.0796 * (1.0 - g2) / pow(1.0 - 2.0 * mieG * cosT + g2, 1.5);
  vec3 ratio = (betaR * rPhase + betaM * mPhase) / (betaR + betaM);
  vec3 Lin = pow(sunE * ratio * (1.0 - Fex), vec3(1.5));
  Lin *= mix(vec3(1.0), pow(sunE * ratio * Fex, vec3(0.5)), clamp(pow(1.0 - sun.z, 5.0), 0.0, 1.0));
  vec3 L0 = vec3(0.1) * Fex;
  if (withSun) L0 += sunE * 19000.0 * Fex * smoothstep(0.99990, 0.99996, cosT) * sunDisc;
  vec3 col = (Lin + L0) * 0.04 + vec3(0.0, 0.0003, 0.00075);
  col = pow(max(col, vec3(0.0)), vec3(1.0 / (1.2 + 1.2 * sunfade)));
  if (night > 0.001) {
    vec3 nsky = mix(vec3(0.010, 0.016, 0.034), vec3(0.002, 0.004, 0.012), pow(dz, 0.5));
    if (withSun) {
      vec2 sp = vec2(atan(dir.y, dir.x) * 180.0, dir.z * 360.0);
      float st = step(0.9975, sky_hash(floor(sp))) * smoothstep(0.0, 0.25, dir.z);
      nsky += vec3(st) * (0.4 + 0.6 * sky_hash(floor(sp) + 3.1));
    }
    nsky += vec3(0.05, 0.04, 0.03) * exp(-dz * 18.0);
    col = mix(col, nsky, night);
  }
  if (clouds > 0.001 && dir.z > 0.0) {
    vec2 uv = dir.xy / (dir.z + 0.08) * 1.3 + vec2(time * 0.004, time * 0.001);
    float n = sky_fbm(uv * 1.6);
    float cov = smoothstep(1.0 - clouds * 0.85, 1.25 - clouds * 0.85, n);
    vec3 lit = mix(vec3(0.75, 0.78, 0.85), vec3(1.25, 0.78, 0.52), clamp(1.0 - sun.z * 3.0, 0.0, 1.0)) * (0.25 + 0.75 * sunfade);
    lit = mix(lit, vec3(0.03, 0.035, 0.05), night);
    col = mix(col, lit * (0.6 + 0.4 * n), cov * smoothstep(0.0, 0.12, dir.z) * 0.85);
  }
  if (dir.z < 0.0) col = mix(col, groundColor * (0.25 + 0.75 * sunfade) * (1.0 - night * 0.9), smoothstep(0.0, 0.05, -dir.z));
  col = mix(col, vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), desat);
  return col * skyIntensity;
}
`;

export function skyUniforms() {
  return {
    sunDir: { value: new THREE.Vector3(0, -0.5, 0.5) },
    turbidity: { value: 2.2 },
    rayleigh: { value: 1.2 },
    mieK: { value: 0.005 },
    mieG: { value: 0.8 },
    sunDisc: { value: 1 },
    clouds: { value: 0.25 },
    night: { value: 0 },
    groundColor: { value: new THREE.Color(0.35, 0.33, 0.28) },
    time: { value: 0 },
    skyIntensity: { value: 1 },
    /** Less blue in the light captured for the interior (a camera's white balance), 0..1. */
    desat: { value: 0 },
  };
}
export type SkyUniforms = ReturnType<typeof skyUniforms>;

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
