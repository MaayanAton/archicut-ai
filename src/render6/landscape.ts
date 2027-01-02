// 6.0: landscapes around the project: a visual background built by code, seen from inside through the windows and from
// outside around the building. 6.1: its land is computed by native/land.c (land/land.ts, land/view.ts) and its trees are
// the plants of the garden (land/trees.ts), its houses those of the neighbourhoods (land/homes.ts). Three separate layers:
//  1. the far landscape (sea, hills, mountains, forests, towns) — visual background only, never part of the project;
//  2. the near ground around the building (grass, sand...) — also visual, at the project's ground level;
//  3. the project's own ground, terrain and garden — built from the project data by the modules themselves.
// Units: mm, Z up, like the building and site models. Distances in this file are written in metres (× M).

import * as THREE from 'three';
import { Homes, TOWNS, type Town } from './land/homes';
import { Land, type LandKind, type LandShape } from './land/land';
import type { Lawn } from './land/lawn';
import { FarLand, nearLand, type LandPlace, type Turf } from './land/view';
import { builtUp, type Layout, settle } from './land/settle';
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
  /** 6.1: called when a part that is made in the background has arrived. */
  onReady: (() => void) | null;
  dispose(): void;
}

// ---------------------------------------------------------------- building the landscape

/** Houses out there: which ones, how they lie together, about how many (towns with streets fill their area), from where to where (m), and how high above the water. */
interface Settled { town: Town; lay: Layout; many?: number; r0: number; r1: number; above?: number }
interface Scenery {
  kind: LandKind; turf: Turf;
  /** Length of the grass around the project, mm (usual: a meadow, 100). */
  grass?: number;
  /** Haze: from this distance on (m) the land has mostly taken the colour of the horizon. */
  fog: number;
  homes?: Settled[];
  trees?: Growth;
}

const SCENERY: Record<LandscapeId, Scenery> = {
  none: { kind: 'none', turf: 'plain', fog: 12000 },
  open: { kind: 'open', turf: 'grass', fog: 16000, trees: { woods: [['round', 3], ['oak', 2]], lone: [['round', 3], ['oak', 2], ['shrub', 2]], many: 900, alone: 260, close: 3 } },
  sea: { kind: 'sea', turf: 'grass', fog: 18000, homes: [{ town: 'coast', lay: 'village', many: 170, r0: 260, r1: 2400, above: 4 }], trees: { woods: [['pine', 3], ['round', 2]], lone: [['pine', 3], ['shrub', 5], ['oleander', 1]], many: 700, alone: 300, close: 2 } },
  'sunset-sea': { kind: 'sea', turf: 'grass', fog: 18000, homes: [{ town: 'coast', lay: 'village', many: 170, r0: 260, r1: 2400, above: 4 }], trees: { woods: [['pine', 3], ['round', 2]], lone: [['pine', 3], ['shrub', 5], ['oleander', 1]], many: 700, alone: 300, close: 2 } },
  beach: { kind: 'beach', turf: 'sand', fog: 16000, homes: [{ town: 'coast', lay: 'village', many: 170, r0: 260, r1: 2400, above: 2 }], trees: { woods: [['pine', 2], ['round', 2]], lone: [['date', 4], ['shrub', 3]], many: 500, alone: 190, close: 5 } },
  med: { kind: 'med', turf: 'grass', fog: 20000, homes: [{ town: 'village', lay: 'village', many: 420, r0: 190, r1: 1800, above: 8 }], trees: { woods: [['olive', 4], ['pine', 2], ['shrub', 3], ['cypress', 1]], lone: [['olive', 6], ['cypress', 2], ['shrub', 3], ['pine', 1]], many: 1900, alone: 520, close: 5 } },
  mountains: { kind: 'mountains', turf: 'grass', fog: 24000, trees: { woods: [['conifer', 6], ['round', 1]], lone: [['conifer', 3], ['round', 2]], many: 3200, alone: 260, close: 4, reach: 2600 } },
  forest: { kind: 'forest', turf: 'grass', fog: 9000, trees: { woods: [['conifer', 3], ['round', 4], ['oak', 3], ['pine', 1]], lone: [['round', 3], ['conifer', 2], ['shrub', 2]], many: 4200, alone: 160, close: 9 } },
  hills: { kind: 'hills', turf: 'grass', fog: 16000, homes: [{ town: 'farm', lay: 'farm', many: 14, r0: 400, r1: 2600 }, { town: 'village', lay: 'village', many: 140, r0: 420, r1: 2000 }], trees: { woods: [['oak', 3], ['olive', 2], ['round', 2]], lone: [['cypress', 5], ['olive', 3], ['round', 2]], many: 1500, alone: 420, close: 5 } },
  fields: { kind: 'fields', turf: 'grass', fog: 15000, homes: [{ town: 'farm', lay: 'farm', many: 22, r0: 220, r1: 2600 }], trees: { woods: [['round', 3], ['poplar', 2], ['oak', 1]], lone: [['round', 2], ['oak', 1]], many: 1100, alone: 60, close: 3 } },
  rural: { kind: 'rural', turf: 'grass', fog: 15000, homes: [{ town: 'farm', lay: 'farm', many: 64, r0: 190, r1: 2400 }, { town: 'village', lay: 'village', many: 90, r0: 500, r1: 2200 }], trees: { woods: [['round', 3], ['cypress', 1], ['oak', 2]], lone: [['round', 2], ['citrus', 3], ['cypress', 1]], many: 1200, alone: 200, close: 6 } },
  garden: { kind: 'garden', turf: 'grass', grass: 60, fog: 12000, homes: [{ town: 'suburb', lay: 'village', many: 110, r0: 500, r1: 2500 }], trees: { woods: [['round', 3], ['oak', 2], ['ficus', 2]], lone: [['round', 3], ['jacaranda', 1], ['oak', 1], ['citrus', 1]], many: 900, alone: 420, close: 7 } },
  park: { kind: 'park', turf: 'grass', grass: 60, fog: 12000, homes: [{ town: 'suburb', lay: 'village', many: 110, r0: 500, r1: 2500 }], trees: { woods: [['round', 3], ['oak', 3], ['pine', 1]], lone: [['oak', 3], ['round', 3], ['pine', 1], ['jacaranda', 1]], many: 900, alone: 480, close: 7 } },
  urban: { kind: 'urban', turf: 'grass', grass: 60, fog: 10000, homes: [{ town: 'city', lay: 'city', r0: 0, r1: 3000 }], trees: { woods: [['round', 1]], lone: [['ficus', 3], ['round', 2], ['date', 1]], many: 200, alone: 420, close: 4, reach: 900 } },
  neighborhood: { kind: 'neighborhood', turf: 'grass', grass: 60, fog: 11000, homes: [{ town: 'suburb', lay: 'suburb', r0: 0, r1: 1700 }], trees: { woods: [['round', 2], ['pine', 1]], lone: [['round', 3], ['ficus', 2], ['cypress', 1], ['date', 1], ['citrus', 1]], many: 300, alone: 900, close: 5, reach: 1300 } },
  desert: { kind: 'desert', turf: 'sand', fog: 22000, trees: { lone: [['date', 1], ['shrub', 4]], many: 0, alone: 110, close: 2, reach: 900 } },
  lake: { kind: 'lake', turf: 'grass', fog: 16000, homes: [{ town: 'farm', lay: 'farm', many: 18, r0: 300, r1: 2500, above: 1 }], trees: { woods: [['conifer', 3], ['round', 3], ['poplar', 1]], lone: [['round', 2], ['willow', 1], ['poplar', 1]], many: 2600, alone: 260, close: 4 } },
  river: { kind: 'river', turf: 'grass', fog: 14000, homes: [{ town: 'farm', lay: 'farm', many: 18, r0: 300, r1: 2500, above: 1 }], trees: { woods: [['round', 3], ['poplar', 2]], lone: [['willow', 2], ['poplar', 2], ['round', 3], ['shrub', 2]], many: 900, alone: 420, close: 5 } },
};

export function buildLandscape(o: LandscapeOpts, sky: SkyUniforms): Landscape {
  const S = SCENERY[o.id] ?? SCENERY.open, seed = o.seed ?? 7, R0 = o.nearR / M, P = Math.min(R0 * 0.9, (o.plateau ?? o.nearR) / M);
  const shape: LandShape = { kind: S.kind, seed, r0: R0, plateau: P }, land = new Land(shape);
  const dir = (o.dir * Math.PI) / 180, place: LandPlace = { cx: o.cx, cy: o.cy, z: o.groundZ, dir };
  /** The flat ground ends at a straight edge in front of water (as in native/land.c). */
  const inner = (a: number) => (land.water !== null && Math.cos(a) > 0.02 ? Math.min(R0, P / Math.cos(a)) : R0);
  const far = new THREE.Group(), near = new THREE.Group();
  far.name = 'landscape-far';
  near.name = 'landscape-near';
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

  // ---- houses ----
  const homes: Homes[] = [], built: ((u: number, v: number, gap: number) => boolean)[] = [];
  for (const [i, b] of (S.homes ?? []).entries()) {
    const sorts = TOWNS[b.town], list = settle(b.lay, sorts, {
      r0: Math.max(b.r0, R0 + 22), r1: b.lay === 'suburb' || b.lay === 'city' ? b.r1 * Math.sqrt(o.density) : b.r1, many: (b.many ?? 0) * (0.5 + 0.5 * o.density), seed: seed + i * 31, water: land.water,
      places: (uv) => land.places(uv), heightAt: (u, v) => ground.heightAt(u, v), where: b.above === undefined ? undefined : (_u, _v, h) => h > b.above!,
    });
    if (!list.length) continue;
    built.push(builtUp(list, sorts));
    const h = new Homes(list, sorts, o.renderer ?? null, place, sky, S.fog * M, o.mode ?? 'balanced');
    homes.push(h); far.add(h.far); disposables.push(h);
  }

  // ---- trees ----
  const g = S.trees, kinds = g ? [...new Set([...(g.woods ?? []), ...(g.lone ?? [])].map(([k]) => k))] as PlantKind[] : [], own = o.clear ?? R0 * 0.4;
  const trees = new Trees(g ? standing(land, ground, g, { r0: R0, density: o.density, seed, kinds, edge: inner, free: (u, v) => Math.hypot(u, v) > own, built: (u, v) => built.some((f) => f(u, v, 3)) }) : [], kinds, g?.woods, o.renderer ?? null, place, sky, S.fog * M, o.mode ?? 'balanced', o.sunBox ?? new THREE.Matrix4());
  far.add(trees.far); near.add(trees.near);
  disposables.push(trees);

  far.userData.fog = S.fog * M;
  const out: Landscape = {
    far, near, groundColor: ground.colour, nearColor: plate.colour, waterZ, onReady: null,
    dispose() { for (const d of disposables) d.dispose(); far.clear(); near.clear(); },
  };
  ground.onReady = trees.onReady = () => out.onReady?.();
  for (const h of homes) h.onReady = () => out.onReady?.();
  return out;
}

/** Radius of the near ground for a project of this size (mm). */
export const nearRadius = (R: number) => Math.max(45000, R * 2.6 + 15000);
