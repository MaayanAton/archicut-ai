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
import type { Lawn } from './land/lawn';
import { FarLand, nearLand, type LandPlace, type Turf } from './land/view';
import { standing, Trees, type Growth } from './land/trees';
import { farWater } from './land/water';
import type { PlantKind } from './plants/plants';
import type { QualityMode } from './quality';
import type { SkyUniforms } from './sky';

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
  /** Around the project (m): nothing grows closer to its middle. */
  clear?: number;
  /** Takes the pictures of the trees (without it the landscape has none). */
  renderer?: THREE.WebGLRenderer;
  /** From the world to the picture of the sun's shadows. */
  sunBox?: THREE.Matrix4;
  seed?: number;
}

export interface Landscape {
  /** Far layer (drawn first, with its own depth range). */
  far: THREE.Group;
  /** Near ground around the building (part of the main scene). */
  near: THREE.Group;
  /** Colour of the ground, used by the sky below the horizon. */
  groundColor: THREE.Color;
  /** Colour of the ground close to the project: what it throws back into the rooms. */
  nearColor: THREE.Color;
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

// ---------------------------------------------------------------- building the landscape

type Where = (u: number, v: number, h: number, wood: number, bare: number) => boolean;
interface HouseBand { kind: 'med' | 'house' | 'tower' | 'farm'; count: number; r0: number; r1: number; where?: Where }
interface Scenery {
  kind: LandKind; turf: Turf;
  /** Length of the grass around the project, mm (usual: a meadow, 100). */
  grass?: number;
  /** Haze: from this distance on (m) the land has mostly taken the colour of the horizon. */
  fog: number;
  houses?: HouseBand[];
  trees?: Growth;
}

const SCENERY: Record<LandscapeId, Scenery> = {
  none: { kind: 'none', turf: 'plain', fog: 12000 },
  open: { kind: 'open', turf: 'grass', fog: 16000, trees: { woods: [['round', 3], ['oak', 2]], lone: [['round', 3], ['oak', 2], ['shrub', 2]], many: 900, alone: 260, close: 3 } },
  sea: { kind: 'sea', turf: 'grass', fog: 18000, houses: [{ kind: 'house', count: 40, r0: 300, r1: 2500, where: (_u, _v, h) => h > 4 }], trees: { woods: [['pine', 3], ['round', 2]], lone: [['pine', 3], ['shrub', 5], ['oleander', 1]], many: 700, alone: 300, close: 2 } },
  'sunset-sea': { kind: 'sea', turf: 'grass', fog: 18000, houses: [{ kind: 'house', count: 40, r0: 300, r1: 2500, where: (_u, _v, h) => h > 4 }], trees: { woods: [['pine', 3], ['round', 2]], lone: [['pine', 3], ['shrub', 5], ['oleander', 1]], many: 700, alone: 300, close: 2 } },
  beach: { kind: 'beach', turf: 'sand', fog: 16000, houses: [{ kind: 'house', count: 40, r0: 300, r1: 2500, where: (_u, _v, h) => h > 2 }], trees: { woods: [['pine', 2], ['round', 2]], lone: [['date', 4], ['shrub', 3]], many: 500, alone: 190, close: 5 } },
  med: { kind: 'med', turf: 'grass', fog: 20000, houses: [{ kind: 'med', count: 260, r0: 260, r1: 3200, where: (_u, _v, h) => h > 8 }], trees: { woods: [['olive', 4], ['pine', 2], ['shrub', 3], ['cypress', 1]], lone: [['olive', 6], ['cypress', 2], ['shrub', 3], ['pine', 1]], many: 1900, alone: 520, close: 5 } },
  mountains: { kind: 'mountains', turf: 'grass', fog: 24000, trees: { woods: [['conifer', 6], ['round', 1]], lone: [['conifer', 3], ['round', 2]], many: 3200, alone: 260, close: 4, reach: 2600 } },
  forest: { kind: 'forest', turf: 'grass', fog: 9000, trees: { woods: [['conifer', 3], ['round', 4], ['oak', 3], ['pine', 1]], lone: [['round', 3], ['conifer', 2], ['shrub', 2]], many: 4200, alone: 160, close: 9 } },
  hills: { kind: 'hills', turf: 'grass', fog: 16000, houses: [{ kind: 'farm', count: 14, r0: 400, r1: 3000 }], trees: { woods: [['oak', 3], ['olive', 2], ['round', 2]], lone: [['cypress', 5], ['olive', 3], ['round', 2]], many: 1500, alone: 420, close: 5 } },
  fields: { kind: 'fields', turf: 'grass', fog: 15000, houses: [{ kind: 'farm', count: 16, r0: 220, r1: 3000 }], trees: { woods: [['round', 3], ['poplar', 2], ['oak', 1]], lone: [['round', 2], ['oak', 1]], many: 1100, alone: 60, close: 3 } },
  rural: { kind: 'rural', turf: 'grass', fog: 15000, houses: [{ kind: 'farm', count: 60, r0: 220, r1: 3000 }], trees: { woods: [['round', 3], ['cypress', 1], ['oak', 2]], lone: [['round', 2], ['citrus', 3], ['cypress', 1]], many: 1200, alone: 200, close: 6 } },
  garden: { kind: 'garden', turf: 'grass', grass: 60, fog: 12000, houses: [{ kind: 'house', count: 50, r0: 600, r1: 2500 }], trees: { woods: [['round', 3], ['oak', 2], ['ficus', 2]], lone: [['round', 3], ['jacaranda', 1], ['oak', 1], ['citrus', 1]], many: 900, alone: 420, close: 7 } },
  park: { kind: 'park', turf: 'grass', grass: 60, fog: 12000, houses: [{ kind: 'house', count: 50, r0: 600, r1: 2500 }], trees: { woods: [['round', 3], ['oak', 3], ['pine', 1]], lone: [['oak', 3], ['round', 3], ['pine', 1], ['jacaranda', 1]], many: 900, alone: 480, close: 7 } },
  urban: { kind: 'urban', turf: 'grass', grass: 60, fog: 10000, houses: [{ kind: 'tower', count: 420, r0: 260, r1: 4200 }, { kind: 'house', count: 160, r0: 90, r1: 600 }], trees: { woods: [['round', 1]], lone: [['ficus', 3], ['round', 2], ['date', 1]], many: 200, alone: 420, close: 4, reach: 900 } },
  neighborhood: { kind: 'neighborhood', turf: 'grass', grass: 60, fog: 11000, houses: [{ kind: 'house', count: 620, r0: 0, r1: 2400 }], trees: { woods: [['round', 2], ['pine', 1]], lone: [['round', 3], ['ficus', 2], ['cypress', 1], ['date', 1], ['citrus', 1]], many: 300, alone: 900, close: 5, reach: 1300 } },
  desert: { kind: 'desert', turf: 'sand', fog: 22000, trees: { lone: [['date', 1], ['shrub', 4]], many: 0, alone: 110, close: 2, reach: 900 } },
  lake: { kind: 'lake', turf: 'grass', fog: 16000, houses: [{ kind: 'farm', count: 18, r0: 300, r1: 2500, where: (_u, _v, h) => h > 1 }], trees: { woods: [['conifer', 3], ['round', 3], ['poplar', 1]], lone: [['round', 2], ['willow', 1], ['poplar', 1]], many: 2600, alone: 260, close: 4 } },
  river: { kind: 'river', turf: 'grass', fog: 14000, houses: [{ kind: 'farm', count: 18, r0: 300, r1: 2500, where: (_u, _v, h) => h > 1 }], trees: { woods: [['round', 3], ['poplar', 2]], lone: [['willow', 2], ['poplar', 2], ['round', 3], ['shrub', 2]], many: 900, alone: 420, close: 5 } },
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

  // The ground on which the project stands, and the land from there to the horizon.
  const plate = nearLand(land, place, sky, S.turf, S.fog * M, S.grass ?? 100, inner, o.mode), ground = new FarLand(land, shape, place, sky, S.fog * M, o.mode ?? 'balanced', plate);
  near.add(plate.mesh);
  far.add(ground.group);
  disposables.push(ground, plate.mesh.geometry, plate.mesh.material);
  const cover = (plate.mesh.userData.lawn as Lawn | undefined)?.cover;
  if (cover) disposables.push(cover);

  const water = farWater(land, shape, place, sky, S.fog * M, o.mode ?? 'balanced', ground), waterZ = land.water === null ? null : o.groundZ + land.water * M;
  if (water) { far.add(water.mesh); disposables.push(water); }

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

  // ---- trees ----
  const g = S.trees, kinds = g ? [...new Set([...(g.woods ?? []), ...(g.lone ?? [])].map(([k]) => k))] as PlantKind[] : [], own = o.clear ?? R0 * 0.4;
  const trees = new Trees(g ? standing(land, ground, g, { r0: R0, density: o.density, seed, kinds, edge: inner, free: (u, v) => Math.hypot(u, v) > own }) : [], kinds, g?.woods, o.renderer ?? null, place, sky, S.fog * M, o.mode ?? 'balanced', o.sunBox ?? new THREE.Matrix4());
  far.add(trees.far); near.add(trees.near);
  disposables.push(trees);

  far.userData.fog = S.fog * M;
  const out: Landscape = {
    far, near, groundColor: ground.colour, nearColor: plate.colour, waterZ, onReady: null,
    setLight(night: number) { for (const m of nights) m.emissiveIntensity = night * 1.4; },
    dispose() { for (const d of disposables) d.dispose(); far.clear(); near.clear(); },
  };
  ground.onReady = trees.onReady = () => out.onReady?.();
  return out;
}

/** Radius of the near ground for a project of this size (mm). */
export const nearRadius = (R: number) => Math.max(45000, R * 2.6 + 15000);
