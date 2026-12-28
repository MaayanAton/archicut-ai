// 6.0: landscapes around the project: a visual background built by code, seen from inside through the windows and from
// outside around the building. 6.1: its land is computed by native/land.c (land/land.ts, land/view.ts) and its trees are
// the plants of the garden (land/trees.ts). Three separate layers:
//  1. the far landscape (sea, hills, mountains, forests, towns) — visual background only, never part of the project;
//  2. the near ground around the building (grass, sand...) — also visual, at the project's ground level;
//  3. the project's own ground, terrain and garden — built from the project data by the modules themselves.
// Units: mm, Z up, like the building and site models. Distances in this file are written in metres (× M).

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from './noise';
import { Land, type LandKind, type LandShape } from './land/land';
import { FarLand, nearLand, type LandPlace, type Turf } from './land/view';
import type { QualityMode } from './quality';
import { SKY_FN_GLSL, SKY_UNIFORMS_GLSL, type SkyUniforms } from './sky';

const M = 1000;

export type LandscapeId =
  | 'none' | 'open' | 'sea' | 'beach' | 'med' | 'sunset-sea' | 'mountains' | 'forest' | 'hills' | 'fields'
  | 'garden' | 'park' | 'rural' | 'urban' | 'neighborhood' | 'desert' | 'lake' | 'river';

export interface LandscapeDef {
  id: LandscapeId;
  label: string;
  group: 'מים' | 'טבע' | 'עירוני' | 'כללי';
  hint: string;
  /** Time of day that shows it best (offered when it is chosen). */
  hour?: number;
}

export const LANDSCAPES: LandscapeDef[] = [
  { id: 'sea', label: 'ים', group: 'מים', hint: 'הבית על מצוק נמוך מעל הים, אופק פתוח.' },
  { id: 'beach', label: 'חוף ים', group: 'מים', hint: 'חוף חול רחב ומים רדודים.' },
  { id: 'med', label: 'נוף ים תיכוני', group: 'מים', hint: 'ים, גבעות עם זיתים וברושים ובתים לבנים.' },
  { id: 'sunset-sea', label: 'שקיעה מעל הים', group: 'מים', hint: 'הים בשעת שקיעה (השעה מתעדכנת).', hour: 18.95 },
  { id: 'lake', label: 'אגם', group: 'מים', hint: 'אגם שקט בין גבעות מיוערות.' },
  { id: 'river', label: 'נחל', group: 'מים', hint: 'נחל מתפתל עם עצים לאורכו.' },
  { id: 'mountains', label: 'הרים', group: 'טבע', hint: 'רכסי הרים גבוהים באופק.' },
  { id: 'forest', label: 'יער', group: 'טבע', hint: 'יער אורנים צפוף מסביב.' },
  { id: 'hills', label: 'גבעות', group: 'טבע', hint: 'גבעות מתגלגלות עם עצי זית.' },
  { id: 'fields', label: 'שדות ירוקים', group: 'טבע', hint: 'שדות חקלאיים בטלאים של ירוק וזהב.' },
  { id: 'desert', label: 'מדבר', group: 'טבע', hint: 'דיונות חול ומצוקים רחוקים.' },
  { id: 'garden', label: 'גינה', group: 'כללי', hint: 'גינה ירוקה עם עצים ושיחים קרובים.' },
  { id: 'park', label: 'פארק', group: 'כללי', hint: 'מדשאות רחבות ועצים גדולים.' },
  { id: 'rural', label: 'נוף כפרי', group: 'כללי', hint: 'שדות, משקים וחורשות.' },
  { id: 'open', label: 'שמיים פתוחים', group: 'כללי', hint: 'מישור פתוח ושמיים בלבד.' },
  { id: 'neighborhood', label: 'שכונת מגורים', group: 'עירוני', hint: 'בתים צמודי קרקע ורחובות מסביב.' },
  { id: 'urban', label: 'נוף עירוני', group: 'עירוני', hint: 'מגדלים ובנייני עיר באופק.' },
  { id: 'none', label: 'ללא נוף', group: 'כללי', hint: 'רקע שמיים וקרקע פשוטה בלבד (כמו בגרסאות קודמות).' },
];

export interface LandscapeOpts {
  id: LandscapeId;
  /** Centre of the project, mm. */
  cx: number;
  cy: number;
  /** Project ground level, mm. */
  groundZ: number;
  /** Radius of the near ground (the building and its lot fit inside), mm. */
  nearR: number;
  /** 6.0: in front of water views the flat ground ends at this distance from the centre (mm). */
  plateau?: number;
  /** Direction of the main view (where the sea or the lake lies), degrees counter-clockwise from +X. */
  dir: number;
  /** 0..1: how many trees and houses are scattered (quality). */
  density: number;
  /** How fine the land is drawn. */
  mode?: QualityMode;
  seed?: number;
}

export interface Landscape {
  /** Far layer (drawn first, with its own depth range). */
  far: THREE.Group;
  /** Near ground around the building (part of the main scene). */
  near: THREE.Group;
  /** Colour of the ground, used by the sky below the horizon. */
  groundColor: THREE.Color;
  /** Water level (mm) when the landscape has open water. */
  waterZ: number | null;
  /** Night factor and sun: lit windows of houses at night, water reflections. */
  setLight(night: number): void;
  /** 6.1: called when a part that is made in the background has arrived. */
  onReady: (() => void) | null;
  dispose(): void;
}

// ---------------------------------------------------------------- houses (instanced, low detail)

function colored(g: THREE.BufferGeometry, hex: string, vary = 0, seed = 1): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  const n = ng.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  const c = new THREE.Color(hex), r = rng(seed), t = new THREE.Color();
  for (let i = 0; i < n; i += 3) {
    t.copy(c).offsetHSL((r() - 0.5) * vary * 0.05, 0, (r() - 0.5) * vary);
    for (let k = 0; k < 3 && i + k < n; k++) col.set([t.r, t.g, t.b], (i + k) * 3);
  }
  ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
  ng.deleteAttribute('uv');
  return ng;
}

/** One house, 1 unit = 1 m, standing on z = 0. */
function protoGeometry(kind: 'med' | 'house' | 'tower' | 'farm'): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  switch (kind) {
    case 'med': {
      const b = new THREE.BoxGeometry(9, 8, 6.5); b.translate(0, 0, 3.25); parts.push(colored(b, '#f1eee6', 0.05));
      const r = new THREE.BoxGeometry(9.4, 8.4, 0.5); r.translate(0, 0, 6.6); parts.push(colored(r, '#e6dfd2', 0.05));
      const w = new THREE.BoxGeometry(9.06, 1.4, 1.3); w.translate(0, -2, 3.6); parts.push(colored(w, '#5d6d7c', 0.1));
      break;
    }
    case 'house': case 'farm': {
      const b = new THREE.BoxGeometry(10, 8, 5.8); b.translate(0, 0, 2.9); parts.push(colored(b, kind === 'farm' ? '#e4dccb' : '#efe9dc', 0.06));
      const roof = new THREE.BufferGeometry();
      const v = [-5.6, -4.6, 5.8, 5.6, -4.6, 5.8, 5.6, 0, 8.6, -5.6, -4.6, 5.8, 5.6, 0, 8.6, -5.6, 0, 8.6, 5.6, 4.6, 5.8, -5.6, 4.6, 5.8, -5.6, 0, 8.6, 5.6, 4.6, 5.8, -5.6, 0, 8.6, 5.6, 0, 8.6, 5.6, -4.6, 5.8, 5.6, 4.6, 5.8, 5.6, 0, 8.6, -5.6, 4.6, 5.8, -5.6, -4.6, 5.8, -5.6, 0, 8.6];
      roof.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); roof.computeVertexNormals();
      parts.push(colored(roof, '#a6533a', 0.08));
      for (const x of [-3, 0, 3]) { const w = new THREE.BoxGeometry(1.2, 8.06, 1.3); w.translate(x, 0, 3.4); parts.push(colored(w, '#4b5866', 0.05)); }
      break;
    }
    case 'tower': { const b = new THREE.BoxGeometry(1, 1, 1); b.translate(0, 0, 0.5); parts.push(b); break; }
  }
  if (kind === 'tower') return parts[0];
  return mergeGeometries(parts.map((p) => { const q = p.index ? p.toNonIndexed() : p; if (!q.getAttribute('color')) colored(q, '#888888'); if (q.getAttribute('uv')) q.deleteAttribute('uv'); return q; }));
}

function towerTexture(): THREE.CanvasTexture[] {
  // A facade of windows: the colour map (glass and frames) and a night map where some windows are lit.
  const W = 128, H = 256;
  const mk = (night: boolean) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d')!;
    const r = rng(night ? 77 : 78);
    g.fillStyle = night ? '#000' : '#c9cbc8'; g.fillRect(0, 0, W, H);
    for (let y = 4; y < H; y += 16) for (let x = 4; x < W; x += 16) {
      if (night) { if (r() < 0.38) { g.fillStyle = `rgb(${255},${200 + r() * 40},${120 + r() * 60})`; g.fillRect(x, y, 10, 10); } }
      else { g.fillStyle = r() < 0.5 ? '#5b6874' : '#6f7d88'; g.fillRect(x, y, 10, 10); }
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  };
  return [mk(false), mk(true)];
}

// ---------------------------------------------------------------- water

/** A sea / lake surface: waves from a scrolling normal pattern, the sky reflected with Fresnel, the sun's glitter. */
export function waterMaterial(sky: SkyUniforms, opts: { deep: THREE.Color; shallow?: THREE.Color; scale: number; opacity?: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...sky, deep: { value: opts.deep }, waveScale: { value: opts.scale }, fogFar: { value: 9e6 }, alpha: { value: opts.opacity ?? 1 } },
    transparent: (opts.opacity ?? 1) < 1,
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vW;
      uniform vec3 deep;
      uniform float waveScale;
      uniform float fogFar;
      uniform float alpha;
      ${SKY_UNIFORMS_GLSL}
      ${SKY_FN_GLSL}
      vec2 w_hash(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return -1.0 + 2.0 * fract(sin(p) * 43758.5453); }
      float w_noise(vec2 p) {
        vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
        return mix(mix(dot(w_hash(i), f), dot(w_hash(i + vec2(1, 0)), f - vec2(1, 0)), u.x), mix(dot(w_hash(i + vec2(0, 1)), f - vec2(0, 1)), dot(w_hash(i + vec2(1, 1)), f - vec2(1, 1)), u.x), u.y);
      }
      // Each octave fades out when it gets smaller than about two pixels (lod = change of p per pixel), so distant
      // water does not sparkle with noise.
      float w_fade(float x) { return 1.0 - smoothstep(0.18, 0.6, x); }
      float waves(vec2 p, float lod) {
        float t = time;
        return w_noise(p * 0.9 + vec2(t * 0.25, t * 0.11)) * 0.5 * w_fade(lod * 0.9)
          + w_noise(p * 2.3 - vec2(t * 0.31, -t * 0.2)) * 0.25 * w_fade(lod * 2.3)
          + w_noise(p * 5.1 + vec2(-t * 0.4, t * 0.33)) * 0.12 * w_fade(lod * 5.1)
          + w_noise(p * 11.0 + vec2(t * 0.6, t * 0.2)) * 0.05 * w_fade(lod * 11.0);
      }
      void main() {
        vec3 V = vW - cameraPosition;
        float dist = length(V);
        vec3 dir = V / dist;
        vec2 p = vW.xy / (1000.0 * waveScale);
        float e = 0.05;
        float lod = max(length(dFdx(p)), length(dFdy(p)));
        float h0 = waves(p, lod), hx = waves(p + vec2(e, 0.0), lod), hy = waves(p + vec2(0.0, e), lod);
        // Waves flatten with distance (they get smaller than a pixel); the horizon stays calm.
        float calm = clamp(dist / 2.5e6, 0.0, 1.0);
        float k = mix(0.55, 0.08, calm);
        vec3 N = normalize(vec3(-(hx - h0) / e * k, -(hy - h0) / e * k, 1.0));
        vec3 R = reflect(dir, N);
        // Wave facets tilted towards the viewer reflect the sky higher up (bluer than the haze at the horizon).
        R.z = max(abs(R.z), 0.1 + 0.08 * calm);
        R = normalize(R);
        float cosI = clamp(dot(-dir, N), 0.0, 1.0);
        float F = 0.02 + 0.98 * pow(1.0 - cosI, 5.0);
        vec3 refl = skyColor(R, false);
        vec3 sunD = normalize(sunDir);
        float sharp = w_fade(lod * 2.0);
        // Sharp glints near by; far away a broad, shimmering path of light under the sun.
        float path = pow(max(dot(normalize(vec3(R.xy, max(R.z, 0.0))), sunD), 0.0), 60.0) * (0.35 + 0.65 * w_noise(p * 3.0 + vec2(time * 0.2, 0.0)) * w_noise(p * 7.0 - vec2(0.0, time * 0.3)) * 4.0);
        float spec = (pow(max(dot(R, sunD), 0.0), mix(900.0, 2400.0, calm)) * sharp + path * 0.05) * (1.0 - night);
        float sunE = max(0.0, sunD.z + 0.05);
        vec3 body = deep * (0.25 + 0.75 * clamp(sunE * 3.0, 0.05, 1.0)) * (1.0 - night * 0.85);
        vec3 col = mix(body, refl, F * 0.62) + vec3(1.0, 0.85, 0.6) * spec * 60.0 * smoothstep(-0.02, 0.08, sunD.z);
        // Aerial perspective: far water takes the colour of the sky at the horizon.
        vec3 hz = skyColor(normalize(vec3(dir.xy, 0.002)), false);
        col = mix(col, hz, smoothstep(0.0, fogFar, dist) * 0.85);
        gl_FragColor = vec4(col, alpha);
      }`,
  });
}

// ---------------------------------------------------------------- building the landscape

type Where = (u: number, v: number, h: number, wood: number, bare: number) => boolean;
interface HouseBand { kind: 'med' | 'house' | 'tower' | 'farm'; count: number; r0: number; r1: number; where?: Where }
interface Scenery {
  kind: LandKind; turf: Turf;
  /** Haze: from this distance on (m) the land has mostly taken the colour of the horizon. */
  fog: number;
  houses?: HouseBand[];
}

const SCENERY: Record<LandscapeId, Scenery> = {
  none: { kind: 'none', turf: 'grass', fog: 12000 },
  open: { kind: 'open', turf: 'grass', fog: 16000 },
  sea: { kind: 'sea', turf: 'grass', fog: 18000, houses: [{ kind: 'house', count: 40, r0: 300, r1: 2500, where: (_u, _v, h) => h > 4 }] },
  'sunset-sea': { kind: 'sea', turf: 'grass', fog: 18000, houses: [{ kind: 'house', count: 40, r0: 300, r1: 2500, where: (_u, _v, h) => h > 4 }] },
  beach: { kind: 'beach', turf: 'sand', fog: 16000, houses: [{ kind: 'house', count: 40, r0: 300, r1: 2500, where: (_u, _v, h) => h > 2 }] },
  med: { kind: 'med', turf: 'grass', fog: 20000, houses: [{ kind: 'med', count: 260, r0: 260, r1: 3200, where: (_u, _v, h) => h > 8 }] },
  mountains: { kind: 'mountains', turf: 'grass', fog: 24000 },
  forest: { kind: 'forest', turf: 'grass', fog: 9000 },
  hills: { kind: 'hills', turf: 'grass', fog: 16000, houses: [{ kind: 'farm', count: 14, r0: 400, r1: 3000 }] },
  fields: { kind: 'fields', turf: 'grass', fog: 15000, houses: [{ kind: 'farm', count: 16, r0: 220, r1: 3000 }] },
  rural: { kind: 'rural', turf: 'grass', fog: 15000, houses: [{ kind: 'farm', count: 60, r0: 220, r1: 3000 }] },
  garden: { kind: 'garden', turf: 'grass', fog: 12000, houses: [{ kind: 'house', count: 50, r0: 600, r1: 2500 }] },
  park: { kind: 'park', turf: 'grass', fog: 12000, houses: [{ kind: 'house', count: 50, r0: 600, r1: 2500 }] },
  urban: { kind: 'urban', turf: 'grass', fog: 10000, houses: [{ kind: 'tower', count: 420, r0: 260, r1: 4200 }, { kind: 'house', count: 160, r0: 90, r1: 600 }] },
  neighborhood: { kind: 'neighborhood', turf: 'grass', fog: 11000, houses: [{ kind: 'house', count: 620, r0: 0, r1: 2400 }] },
  desert: { kind: 'desert', turf: 'sand', fog: 22000 },
  lake: { kind: 'lake', turf: 'grass', fog: 16000, houses: [{ kind: 'farm', count: 18, r0: 300, r1: 2500, where: (_u, _v, h) => h > 1 }] },
  river: { kind: 'river', turf: 'grass', fog: 14000, houses: [{ kind: 'farm', count: 18, r0: 300, r1: 2500, where: (_u, _v, h) => h > 1 }] },
};

export function buildLandscape(o: LandscapeOpts, sky: SkyUniforms): Landscape {
  const S = SCENERY[o.id] ?? SCENERY.open, seed = o.seed ?? 7, R0 = o.nearR / M, P = Math.min(R0 * 0.9, (o.plateau ?? o.nearR) / M);
  const shape: LandShape = { kind: S.kind, seed, r0: R0, plateau: P }, land = new Land(shape);
  const dir = (o.dir * Math.PI) / 180, cu = Math.cos(dir), su = Math.sin(dir), place: LandPlace = { cx: o.cx, cy: o.cy, z: o.groundZ, dir };
  /** The flat ground ends at a straight edge in front of water (as in native/land.c). */
  const inner = (a: number) => (land.water !== null && Math.cos(a) > 0.02 ? Math.min(R0, P / Math.cos(a)) : R0);
  const far = new THREE.Group(), near = new THREE.Group();
  far.name = 'landscape-far';
  near.name = 'landscape-near';
  const W = (u: number, v: number, z: number) => new THREE.Vector3(o.cx + (u * cu - v * su) * M, o.cy + (u * su + v * cu) * M, o.groundZ + z * M);
  const disposables: { dispose(): void }[] = [];

  const ground = new FarLand(land, shape, place, sky, S.fog * M, o.mode ?? 'balanced');
  far.add(ground.group);
  disposables.push(ground);

  // ---- water ----
  let waterZ: number | null = null;
  if (land.water !== null) {
    waterZ = o.groundZ + land.water * M;
    const wg = new THREE.CircleGeometry(60000 * M, 96), lake = o.id === 'lake' || o.id === 'river';
    const wm = waterMaterial(sky, { deep: lake ? new THREE.Color(0.02, 0.06, 0.06) : new THREE.Color(0.012, 0.085, 0.14), scale: lake ? 2.5 : 5 });
    (wm.uniforms.fogFar as { value: number }).value = S.fog * M;
    const water = new THREE.Mesh(wg, wm);
    water.position.set(o.cx, o.cy, waterZ);
    water.name = 'far-water';
    far.add(water);
    disposables.push(wg, wm);
  }

  // ---- houses (instanced) ----
  const r = rng(seed * 13 + 5), nights: THREE.MeshStandardMaterial[] = [];
  const houseMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  disposables.push(houseMat);
  for (const b of S.houses ?? []) {
    const n = Math.round(b.count * o.density), want = n * 6, tower = b.kind === 'tower', gap = tower ? 26 : 13, uv = new Float32Array(want * 2), r0 = Math.max(b.r0, R0 + 25);
    if (!n) continue;
    for (let i = 0; i < want; i++) { const a = r() * Math.PI * 2, d = Math.sqrt(r0 * r0 + (b.r1 * b.r1 - r0 * r0) * r() ** 1.6); uv[i * 2] = Math.cos(a) * d; uv[i * 2 + 1] = Math.sin(a) * d; }
    const q = land.places(uv), geo = protoGeometry(b.kind), placed: [number, number][] = [];
    let mat = houseMat;
    if (tower) { const [day, dark] = towerTexture(); mat = new THREE.MeshStandardMaterial({ map: day, emissiveMap: dark, emissive: new THREE.Color(0xffd9a0), emissiveIntensity: 0, roughness: 0.6, metalness: 0.2 }); nights.push(mat); disposables.push(day, dark, mat); }
    const mesh = new THREE.InstancedMesh(geo, mat, n), m = new THREE.Matrix4(), qt = new THREE.Quaternion(), s = new THREE.Vector3(), tint = new THREE.Color();
    for (let i = 0; i < want && placed.length < n; i++) {
      const u = uv[i * 2], v = uv[i * 2 + 1], [h, slope, rock, wood, bare] = q.subarray(i * 5, i * 5 + 5);
      if (slope > 0.35 || rock > 0.3 || wood > 0.6 || (bare > 0.5 && !tower) || (land.water !== null && h < land.water + 1.5) || (b.where && !b.where(u, v, h, wood, bare)) || placed.some(([x, y]) => Math.abs(x - u) < gap && Math.abs(y - v) < gap)) continue;
      if (tower) s.set(18 * M * (0.8 + r() * 0.6), 18 * M * (0.8 + r() * 0.6), (6 + Math.floor(r() ** 1.8 * 30)) * 3.1 * M); else s.setScalar((0.85 + 0.45 * r()) * M);
      qt.setFromAxisAngle(new THREE.Vector3(0, 0, 1), dir + Math.round(r() * 4) * (Math.PI / 2) + (r() - 0.5) * 0.3);
      mesh.setMatrixAt(placed.length, m.compose(W(u, v, h - 0.2), qt, s));
      mesh.setColorAt(placed.length, tint.setRGB(1, 1, 1).offsetHSL((r() - 0.5) * 0.03, (r() - 0.5) * 0.1, (r() - 0.5) * 0.12));
      placed.push([u, v]);
    }
    mesh.count = placed.length;
    mesh.frustumCulled = false;
    mesh.name = `far-${b.kind}`;
    far.add(mesh);
    disposables.push(geo);
  }

  // ---- the ground on which the project stands ----
  const plate = nearLand(land, place, sky, S.turf, inner);
  near.add(plate);
  disposables.push(plate.geometry, plate.material);

  far.userData.fog = S.fog * M;
  const out: Landscape = {
    far, near, groundColor: ground.colour, waterZ, onReady: null,
    setLight(night: number) { for (const m of nights) m.emissiveIntensity = night * 1.4; },
    dispose() { for (const d of disposables) d.dispose(); far.clear(); near.clear(); },
  };
  ground.onReady = () => out.onReady?.();
  return out;
}

/** Radius of the near ground for a project of this size (mm). */
export const nearRadius = (R: number) => Math.max(45000, R * 2.6 + 15000);
