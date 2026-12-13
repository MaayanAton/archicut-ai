// 6.0: landscapes around the project: a visual background built by code (no photos, nothing downloaded), seen from
// inside through the windows and from outside around the building. Three separate layers:
//  1. the far landscape (sea, hills, mountains, forests, towns) — visual background only, never part of the project;
//  2. the near ground around the building (grass, sand...) — also visual, at the project's ground level;
//  3. the project's own ground, terrain and garden — built from the project data by the modules themselves.
// Units: mm, Z up, like the building and site models. Distances in this file are written in metres (× M).

import * as THREE from 'three';
import { withHoles } from './groundHoles';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm, lerp, ridged, rng, simplex2, smooth } from './noise';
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
  dispose(): void;
}

// ---------------------------------------------------------------- height functions

interface Shape {
  /** Radius of the flat near ground at a local angle (0 = the view direction), m. Water views open up in front. */
  inner?(a: number): number;
  /** Height above the project ground, m, at local (u along the view direction, v across), m. */
  h(u: number, v: number): number;
  /** Colour of the ground at a point (height m, slope 0..1). */
  color(u: number, v: number, h: number, slope: number, out: THREE.Color): void;
  sea?: { level: number };
  /** Ground colour near the building. */
  nearTex: 'grass' | 'sand' | 'dry' | 'lawn';
  trees: TreeBand[];
  houses?: { kind: 'med' | 'house' | 'tower' | 'farm'; count: number; r0: number; r1: number; filter?: (u: number, v: number, h: number) => boolean }[];
  /** Haze: distance where the far land fades into the sky, m. */
  fog: number;
}

interface TreeBand { kind: TreeKind; count: number; r0: number; r1: number; filter?: (u: number, v: number, h: number) => boolean }
type TreeKind = 'broad' | 'olive' | 'cypress' | 'pine' | 'conifer' | 'palm' | 'bush';

const C = (hex: string) => new THREE.Color(hex);
const PAL = {
  grass: C('#5d7a3a'), grass2: C('#7c8f45'), dry: C('#a89a63'), soil: C('#8a7352'), rock: C('#8c857a'), rock2: C('#6f6a62'),
  sand: C('#d9c49a'), wetSand: C('#b39f78'), snow: C('#f2f3f5'), forest: C('#3d5530'), field1: C('#7d9a3f'), field2: C('#c2a957'),
  field3: C('#5f7f36'), desert: C('#d4a86a'), desert2: C('#c08d52'), asphalt: C('#55575a'), lawn: C('#4f7a32'),
};

function makeShape(id: LandscapeId, nearR: number, seed: number, plateau: number): Shape {
  const n1 = simplex2(seed), n2 = simplex2(seed + 17), n3 = simplex2(seed + 41);
  const R0 = nearR / M; // metres
  /** 0 near the building, 1 from a little beyond the near ground: keeps the edge of the near ground level. */
  const ramp = (u: number, v: number) => smooth(R0 * 1.0, R0 * 1.0 + 40, Math.hypot(u, v));
  // In front of a water view the flat ground ends at a straight edge just beyond the project (P, m), so the sea or the
  // lake can be seen from eye level; elsewhere it reaches R0.
  const P = Math.min(R0 * 0.9, plateau / M);
  const open = id === 'sea' || id === 'sunset-sea' || id === 'med' || id === 'beach' || id === 'lake' || id === 'river';
  const inner = (a: number) => (open && Math.cos(a) > 0.02 ? Math.min(R0, P / Math.cos(a)) : R0);
  const rolling = (u: number, v: number, amp: number, sc: number) => amp * (fbm(n1, u / sc, v / sc, 5) * 0.5 + 0.5);
  const grassy = (u: number, v: number, h: number, slope: number, o: THREE.Color) => {
    const t = fbm(n2, u / 180, v / 180, 3) * 0.5 + 0.5;
    o.copy(PAL.grass).lerp(PAL.grass2, t);
    if (slope > 0.45) o.lerp(PAL.rock, smooth(0.45, 0.8, slope));
    if (h > 180) o.lerp(PAL.dry, smooth(180, 400, h) * 0.6);
  };
  switch (id) {
    case 'sea': case 'sunset-sea': case 'med': case 'beach': {
      const beach = id === 'beach';
      const shore = P + (beach ? 30 : 34);
      const level = beach ? -2.5 : -8;
      return {
        inner,
        sea: { level },
        nearTex: beach ? 'sand' : id === 'med' ? 'dry' : 'grass',
        fog: 9000,
        h(u, v) {
          // The coast line wanders a little; behind the house the land rises into hills (more in the Mediterranean view).
          const coast = shore + 8 * fbm(n3, v / 400, 0.5, 3) + (Math.abs(v) > 600 ? (Math.abs(v) - 600) * 0.25 : 0);
          const land = id === 'med' ? rolling(u, v, 160, 900) * smooth(-80, -900, u) + rolling(u, v, 40, 300) : rolling(u, v, beach ? 8 : 30, 500) * smooth(0, -600, u);
          let hh = land * ramp(u, v);
          // In front of the house the ground falls away from the edge of the flat area, so the water is seen over it.
          if (!beach && u > 0) hh = lerp(hh, level * 0.7, smooth(P, P + 28, u) * smooth(600, 300, Math.abs(v)));
          if (u > coast - (beach ? 60 : 10)) {
            // Cliff (or a gentle beach) down to the sea, then the sea floor.
            const t = beach ? smooth(coast - 60, coast + 25, u) : smooth(coast - 6, coast + 4, u);
            hh = lerp(hh, level - (beach ? 1.5 : 6), t);
          }
          return hh;
        },
        color(u, v, h, slope, o) {
          // Sand only along the shore (low land elsewhere is grass).
          if (h < 1.5 && h > level - 1 && u > shore - (beach ? 90 : 25)) { o.copy(PAL.sand).lerp(PAL.wetSand, smooth(0.5, level, h)); return; }
          grassy(u, v, h, slope, o);
          if (id === 'med' || beach) o.lerp(PAL.dry, 0.35);
          if (slope > 0.6) o.copy(PAL.rock).lerp(PAL.rock2, fbm(n2, u / 20, v / 20, 2) * 0.5 + 0.5);
        },
        trees: beach
          ? [{ kind: 'palm', count: 70, r0: R0 + 5, r1: R0 + 260, filter: (_u, _v, h) => h > 0.8 }]
          : id === 'med'
            ? [{ kind: 'olive', count: 520, r0: R0 + 10, r1: 2200, filter: (u, _v, h) => h > 3 && u < shore - 15 }, { kind: 'cypress', count: 260, r0: R0 + 10, r1: 2200, filter: (u, _v, h) => h > 3 && u < shore - 15 }, { kind: 'pine', count: 90, r0: R0 + 30, r1: 1600, filter: (u, _v, h) => h > 6 && u < shore - 20 }]
            : [{ kind: 'pine', count: 140, r0: R0 + 8, r1: 1500, filter: (u, _v, h) => h > 2 && u < shore - 12 }, { kind: 'palm', count: 30, r0: R0 + 4, r1: R0 + 200, filter: (u, _v, h) => h > 1 && u < shore - 6 }, { kind: 'bush', count: 260, r0: R0 + 2, r1: 900, filter: (u, _v, h) => h > 1 && u < shore - 4 }],
        houses: id === 'med' ? [{ kind: 'med', count: 260, r0: 260, r1: 3200, filter: (u, _v, h) => h > 8 && u < shore - 60 }] : [{ kind: 'house', count: 40, r0: 300, r1: 2500, filter: (u, _v, h) => h > 4 && u < shore - 80 }],
      };
    }
    case 'lake': case 'river': {
      const lake = id === 'lake';
      const level = -2.2;
      return {
        inner,
        sea: { level },
        nearTex: 'grass',
        fog: 7000,
        h(u, v) {
          let hh = rolling(u, v, lake ? 140 : 60, lake ? 700 : 500) * ramp(u, v);
          if (lake) {
            // An oval lake in front of the house.
            const d = Math.hypot((u - (P + 260)) / 260, v / 520);
            hh = lerp(hh, level - 4, 1 - smooth(0.85, 1.05, d));
          } else {
            // A river winding across the view.
            const path = P + 70 + 40 * Math.sin(v / 140) + 25 * fbm(n3, v / 300, 1.3, 2);
            const d = Math.abs(u - path);
            hh = lerp(hh, level - 2, 1 - smooth(9, 22, d));
          }
          return hh;
        },
        color(u, v, h, slope, o) {
          grassy(u, v, h, slope, o);
          if (h < 0.2) o.lerp(PAL.wetSand, smooth(0.2, level, h));
        },
        trees: [
          { kind: 'broad', count: lake ? 900 : 700, r0: R0 + 8, r1: 2600, filter: (_u, _v, h) => h > 0.6 },
          { kind: 'conifer', count: lake ? 900 : 300, r0: R0 + 120, r1: 3000, filter: (_u, _v, h) => h > 15 },
        ],
        houses: [{ kind: 'farm', count: 18, r0: 300, r1: 2500, filter: (_u, _v, h) => h > 1 }],
      };
    }
    case 'mountains':
      return {
        nearTex: 'grass', fog: 26000,
        h(u, v) {
          const r = Math.hypot(u, v);
          const base = rolling(u, v, 25, 400) * ramp(u, v);
          const m = ridged(n2, u / 3200, v / 3200, 6) * 1500 * smooth(900, 4500, r);
          return base + m;
        },
        color(u, v, h, slope, o) {
          grassy(u, v, h, slope, o);
          if (h > 300) o.lerp(PAL.rock, smooth(300, 800, h));
          if (h > 1050 && slope < 0.75) o.lerp(PAL.snow, smooth(1050, 1250, h + fbm(n3, u / 300, v / 300, 3) * 120));
        },
        trees: [{ kind: 'conifer', count: 1400, r0: R0 + 15, r1: 3500, filter: (_u, _v, h) => h < 420 }, { kind: 'broad', count: 160, r0: R0 + 5, r1: 600 }],
      };
    case 'forest':
      return {
        nearTex: 'grass', fog: 6000,
        h: (u, v) => rolling(u, v, 70, 600) * ramp(u, v),
        color: (u, v, h, s, o) => { grassy(u, v, h, s, o); o.lerp(PAL.forest, 0.5); },
        trees: [{ kind: 'conifer', count: 2600, r0: R0 + 6, r1: 1800 }, { kind: 'pine', count: 300, r0: R0 + 6, r1: 900 }, { kind: 'broad', count: 400, r0: R0 + 4, r1: 700 }],
      };
    case 'hills':
      return {
        nearTex: 'grass', fog: 9000,
        h: (u, v) => rolling(u, v, 150, 650) * ramp(u, v),
        color: grassy,
        trees: [{ kind: 'olive', count: 900, r0: R0 + 8, r1: 2600 }, { kind: 'cypress', count: 120, r0: R0 + 20, r1: 2000 }, { kind: 'bush', count: 300, r0: R0 + 2, r1: 800 }],
        houses: [{ kind: 'farm', count: 14, r0: 400, r1: 3000 }],
      };
    case 'fields': case 'rural':
      return {
        nearTex: 'grass', fog: 9000,
        h: (u, v) => rolling(u, v, id === 'rural' ? 45 : 18, 900) * ramp(u, v),
        color(u, v, _h, _s, o) {
          // Patchwork: fields of different crops along a slightly turned grid.
          const a = 0.35, x = u * Math.cos(a) - v * Math.sin(a), y = u * Math.sin(a) + v * Math.cos(a);
          const cell = Math.floor(x / 140) * 31 + Math.floor(y / 90) * 17;
          const k = (Math.sin(cell * 12.9898) * 43758.5453) % 1;
          o.copy([PAL.field1, PAL.field2, PAL.field3, PAL.grass2][Math.floor(Math.abs(k) * 4) % 4]);
          const stripe = Math.sin(y * 0.9) * 0.04;
          o.offsetHSL(0, 0, stripe);
          if (Math.hypot(u, v) < (nearR / M) + 30) grassy(u, v, _h, _s, o);
        },
        trees: [{ kind: 'broad', count: id === 'rural' ? 700 : 380, r0: R0 + 10, r1: 2600, filter: (u, v) => { const a = 0.35, x = u * Math.cos(a) - v * Math.sin(a); return Math.abs(((x % 140) + 140) % 140) < 8; } }, { kind: 'cypress', count: 60, r0: R0 + 20, r1: 1500 }],
        houses: [{ kind: 'farm', count: id === 'rural' ? 60 : 16, r0: 220, r1: 3000 }],
      };
    case 'desert':
      return {
        nearTex: 'sand', fog: 16000,
        h(u, v) {
          const r = Math.hypot(u, v);
          const dunes = 18 * (ridged(n1, u / 260, v / 180, 3)) * smooth(R0, R0 + 120, r);
          const mesa = 220 * smooth(0.55, 0.62, fbm(n2, u / 2600, v / 2600, 3) * 0.5 + 0.5) * smooth(2000, 4000, r);
          return dunes + mesa;
        },
        color(u, v, _h, s, o) { o.copy(PAL.desert).lerp(PAL.desert2, fbm(n3, u / 120, v / 120, 3) * 0.5 + 0.5); if (s > 0.6) o.lerp(PAL.rock, 0.5); },
        trees: [{ kind: 'palm', count: 26, r0: R0 + 6, r1: R0 + 160 }, { kind: 'bush', count: 140, r0: R0 + 4, r1: 1400 }],
      };
    case 'garden': case 'park':
      return {
        nearTex: 'lawn', fog: 5000,
        h: (u, v) => rolling(u, v, id === 'park' ? 10 : 6, 300) * ramp(u, v),
        color: (u, v, _h, _s, o) => { o.copy(PAL.lawn).lerp(PAL.grass2, fbm(n2, u / 60, v / 60, 3) * 0.3 + 0.2); },
        trees: id === 'garden'
          ? [{ kind: 'broad', count: 380, r0: R0 + 3, r1: 500 }, { kind: 'bush', count: 600, r0: R0 + 1, r1: 260 }, { kind: 'cypress', count: 80, r0: R0 + 3, r1: 300 }, { kind: 'olive', count: 80, r0: R0 + 3, r1: 300 }]
          : [{ kind: 'broad', count: 700, r0: R0 + 15, r1: 1200 }, { kind: 'pine', count: 120, r0: R0 + 15, r1: 900 }, { kind: 'bush', count: 200, r0: R0 + 5, r1: 500 }],
        houses: [{ kind: 'house', count: 50, r0: 600, r1: 2500 }],
      };
    case 'neighborhood': case 'urban': {
      const urban = id === 'urban';
      return {
        nearTex: 'lawn', fog: urban ? 7000 : 5000,
        h: (u, v) => rolling(u, v, urban ? 8 : 14, 800) * ramp(u, v),
        color(u, v, _h, _s, o) {
          // Streets on a grid, gardens between them.
          const g = urban ? 120 : 70;
          const su = ((u % g) + g) % g, sv = ((v % g) + g) % g;
          const r = Math.hypot(u, v);
          if (r > nearR / M + 20 && (su < 9 || sv < 9)) { o.copy(PAL.asphalt); return; }
          o.copy(PAL.lawn).lerp(PAL.dry, fbm(n2, u / 80, v / 80, 2) * 0.3 + 0.2);
          if (urban && r > 300) o.lerp(C('#9a968e'), 0.6);
        },
        trees: [{ kind: 'broad', count: urban ? 500 : 900, r0: R0 + 8, r1: urban ? 1500 : 1300, filter: (u, v) => { const g = urban ? 120 : 70; const su = ((u % g) + g) % g, sv = ((v % g) + g) % g; return su > 11 && sv > 11; } }, { kind: 'palm', count: urban ? 60 : 120, r0: R0 + 8, r1: 800 }],
        houses: urban
          ? [{ kind: 'tower', count: 420, r0: 260, r1: 4200 }, { kind: 'house', count: 160, r0: 90, r1: 600 }]
          : [{ kind: 'house', count: 620, r0: R0 + 25, r1: 2400 }],
      };
    }
    case 'open': case 'none': default:
      return {
        nearTex: 'grass', fog: 12000,
        h: (u, v) => (id === 'none' ? 0 : rolling(u, v, 6, 900) * ramp(u, v)),
        color: (u, v, h, s, o) => { grassy(u, v, h, s, o); if (id === 'none') o.set('#c9cfbd'); },
        trees: id === 'none' ? [] : [{ kind: 'broad', count: 40, r0: 400, r1: 3000 }],
      };
  }
}

// ---------------------------------------------------------------- textures of the near ground

const groundTexCache = new Map<string, THREE.CanvasTexture>();
function groundTexture(kind: Shape['nearTex']): THREE.CanvasTexture {
  const hit = groundTexCache.get(kind);
  if (hit) return hit;
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const r = rng(kind.length * 977 + 3);
  const base = { grass: '#5f7c39', lawn: '#557f33', sand: '#d8c39a', dry: '#8c8a55' }[kind];
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  if (kind === 'sand') {
    for (let i = 0; i < 26000; i++) { const v = r(); g.fillStyle = v > 0.5 ? 'rgba(255,248,230,0.25)' : 'rgba(140,115,80,0.22)'; g.fillRect(r() * S, r() * S, 1 + r() * 1.5, 1 + r() * 1.5); }
    for (let i = 0; i < 18; i++) { g.strokeStyle = 'rgba(160,135,95,0.12)'; g.lineWidth = 6; g.beginPath(); const y = r() * S; g.moveTo(0, y); for (let x = 0; x <= S; x += 32) g.lineTo(x, y + Math.sin(x / 40 + i) * 8); g.stroke(); }
  } else {
    // Blades of grass: thousands of short strokes in several greens (and a little dry straw in the dry kind).
    const cols = kind === 'dry' ? ['#7d7c47', '#9a9459', '#6a6f3c', '#a99f68', '#5d6a36'] : ['#4a6b2c', '#6a8d3e', '#567a33', '#7c9a48', '#3f5d27', '#8aa457'];
    for (let i = 0; i < 52000; i++) {
      g.strokeStyle = cols[Math.floor(r() * cols.length)];
      g.globalAlpha = 0.55 + r() * 0.45;
      g.lineWidth = 0.8 + r() * 0.9;
      const x = r() * S, y = r() * S, a = -Math.PI / 2 + (r() - 0.5) * 1.2, l = 3 + r() * 6;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    g.globalAlpha = 1;
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  groundTexCache.set(kind, t);
  return t;
}

// ---------------------------------------------------------------- vegetation and houses (instanced, low detail)

function jitter(g: THREE.BufferGeometry, amt: number, seed: number) {
  const r = rng(seed);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const map = new Map<string, [number, number, number]>();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    let d = map.get(k);
    if (!d) { d = [(r() - 0.5) * amt, (r() - 0.5) * amt, (r() - 0.5) * amt]; map.set(k, d); }
    p.setXYZ(i, p.getX(i) + d[0], p.getY(i) + d[1], p.getZ(i) + d[2]);
  }
  g.computeVertexNormals();
  return g;
}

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

/** One tree / house shape, 1 unit = 1 m, standing on z = 0. */
function protoGeometry(kind: TreeKind | 'med' | 'house' | 'tower' | 'farm'): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = (r: number, h: number, col = '#5a4632') => { const g = new THREE.CylinderGeometry(r * 0.7, r, h, 6); g.rotateX(Math.PI / 2); g.translate(0, 0, h / 2); parts.push(colored(g, col, 0.1)); };
  const blob = (r: number, z: number, sx: number, sz: number, col: string, seed: number, x = 0, y = 0) => { const g = jitter(new THREE.IcosahedronGeometry(r, 1), r * 0.35, seed); g.scale(sx, sx, sz); g.translate(x, y, z); parts.push(colored(g, col, 0.14, seed)); };
  switch (kind) {
    case 'broad': trunk(0.25, 3.2); blob(2.6, 4.6, 1, 0.85, '#4d6b2e', 3); blob(1.8, 5.8, 1, 0.8, '#5a7a35', 5, 0.9, 0.4); blob(1.7, 4.3, 1, 0.8, '#44612a', 7, -1, -0.5); break;
    case 'olive': trunk(0.22, 1.7, '#6b5a47'); blob(2.2, 3.0, 1.15, 0.62, '#7d8a5c', 11); blob(1.5, 3.5, 1, 0.6, '#8a9668', 13, 1, 0.6); break;
    case 'cypress': { trunk(0.18, 1.2); const g = jitter(new THREE.ConeGeometry(1.15, 10, 8, 3), 0.25, 17); g.rotateX(Math.PI / 2); g.translate(0, 0, 6); parts.push(colored(g, '#2f4a26', 0.12, 17)); const b = jitter(new THREE.SphereGeometry(1.1, 8, 6), 0.2, 19); b.scale(1, 1, 1.4); b.translate(0, 0, 2.4); parts.push(colored(b, '#2f4a26', 0.12, 19)); break; }
    case 'pine': trunk(0.28, 7.5, '#6a4b33'); blob(3.6, 8.4, 1, 0.38, '#3f5a2c', 23); blob(2.4, 8.8, 1, 0.4, '#4a6633', 29, 1.8, 1); break;
    case 'conifer': { trunk(0.25, 2); for (let i = 0; i < 3; i++) { const g = jitter(new THREE.ConeGeometry(2.6 - i * 0.7, 4.2, 8, 1), 0.3, 31 + i); g.rotateX(Math.PI / 2); g.translate(0, 0, 3.4 + i * 2.6); parts.push(colored(g, '#2d4428', 0.12, 31 + i)); } break; }
    case 'palm': {
      const g = new THREE.CylinderGeometry(0.16, 0.24, 8, 6, 4); g.rotateX(Math.PI / 2); g.translate(0, 0, 4);
      const p = g.getAttribute('position') as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + Math.pow(p.getZ(i) / 8, 2) * 0.9);
      g.computeVertexNormals(); parts.push(colored(g, '#7a6650', 0.1));
      for (let i = 0; i < 9; i++) {
        const f = new THREE.ConeGeometry(0.5, 4.2, 4, 1); f.scale(1, 1, 0.15); f.translate(0, 2.1, 0); f.rotateX(-0.5 - (i % 3) * 0.18); f.rotateZ((i / 9) * Math.PI * 2); f.translate(0.9, 0, 8);
        parts.push(colored(f, '#4f7a34', 0.15, 41 + i));
      }
      break;
    }
    case 'bush': blob(1.1, 0.7, 1.2, 0.7, '#4c6a2f', 51); blob(0.8, 0.8, 1, 0.8, '#58783a', 53, 0.7, 0.3); break;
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

export function buildLandscape(o: LandscapeOpts, sky: SkyUniforms): Landscape {
  const seed = o.seed ?? 7;
  const shape = makeShape(o.id, o.nearR, seed, o.plateau ?? o.nearR);
  const inner = (a: number) => shape.inner?.(a) ?? o.nearR / M;
  const far = new THREE.Group();
  const near = new THREE.Group();
  far.name = 'landscape-far';
  near.name = 'landscape-near';
  const ang = (o.dir * Math.PI) / 180, cu = Math.cos(ang), su = Math.sin(ang);
  /** World (mm) from local (u, v) metres. */
  const W = (u: number, v: number, z: number) => new THREE.Vector3(o.cx + (u * cu - v * su) * M, o.cy + (u * su + v * cu) * M, o.groundZ + z * M);
  const disposables: { dispose(): void }[] = [];

  // ---- far terrain: rings from the edge of the near ground to the horizon (closer rings are denser) ----
  const r1 = 24000;
  const NR = 150, NA = 256;
  const pos: number[] = [], col: number[] = [];
  const hs: number[][] = [];
  const c = new THREE.Color();
  // Ring radii per angle: from the edge of the near ground at that angle to the horizon (closer rings are denser).
  const rad = (i: number, j: number) => { const r0 = inner((j / NA) * Math.PI * 2) * 0.995, t = i / NR; return r0 * Math.pow(r1 / r0, t * t * 0.6 + t * 0.4); };
  for (let i = 0; i <= NR; i++) {
    const row: number[] = [];
    for (let j = 0; j < NA; j++) {
      const a = (j / NA) * Math.PI * 2, r = rad(i, j);
      row.push(shape.h(Math.cos(a) * r, Math.sin(a) * r));
    }
    hs.push(row);
  }
  for (let i = 0; i <= NR; i++) for (let j = 0; j < NA; j++) {
    const a = (j / NA) * Math.PI * 2, r = rad(i, j);
    const u = Math.cos(a) * r, v = Math.sin(a) * r, h = hs[i][j];
    const dr = i < NR ? rad(i + 1, j) - r : r - rad(i - 1, j);
    const slope = Math.min(1, Math.abs((i < NR ? hs[i + 1][j] : h) - h) / Math.max(0.5, dr) + Math.abs(hs[i][(j + 1) % NA] - h) / Math.max(0.5, (r * 2 * Math.PI) / NA));
    shape.color(u, v, h, slope, c);
    const p = W(u, v, h);
    pos.push(p.x, p.y, p.z);
    col.push(c.r, c.g, c.b);
  }
  const idx: number[] = [];
  for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) {
    const a = i * NA + j, b = i * NA + ((j + 1) % NA), cc = (i + 1) * NA + j, d = (i + 1) * NA + ((j + 1) % NA);
    // Counter-clockwise seen from above (the terrain faces up; seen from below it is culled).
    idx.push(a, d, b, a, cc, d);
  }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  tg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  tg.setIndex(idx);
  tg.computeVertexNormals();
  const landMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  const terrain = new THREE.Mesh(tg, landMat);
  terrain.name = 'far-terrain';
  far.add(terrain);
  disposables.push(tg, landMat);
  // Average ground colour (for the sky below the horizon and the haze).
  const avg = new THREE.Color(0, 0, 0);
  for (let i = 0; i < col.length; i += 3 * 97) avg.r += col[i], avg.g += col[i + 1], avg.b += col[i + 2];
  avg.multiplyScalar(1 / Math.max(1, Math.floor(col.length / (3 * 97))));

  // ---- water ----
  let waterZ: number | null = null;
  if (shape.sea) {
    waterZ = o.groundZ + shape.sea.level * M;
    const wg = new THREE.CircleGeometry(60000 * M, 96);
    const lake = o.id === 'lake' || o.id === 'river';
    const wm = waterMaterial(sky, { deep: lake ? new THREE.Color(0.02, 0.06, 0.06) : new THREE.Color(0.012, 0.085, 0.14), scale: lake ? 2.5 : 5 });
    (wm.uniforms.fogFar as { value: number }).value = shape.fog * M * 1.4;
    const water = new THREE.Mesh(wg, wm);
    water.position.set(o.cx, o.cy, waterZ);
    water.name = 'far-water';
    far.add(water);
    disposables.push(wg, wm);
  }

  // ---- trees and houses (instanced) ----
  const hAt = (u: number, v: number) => shape.h(u, v);
  const r = rng(seed * 13 + 5);
  const vegMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, flatShading: false });
  disposables.push(vegMat);
  const placeAll = (kind: Parameters<typeof protoGeometry>[0], count: number, ra: number, rb: number, filter: ((u: number, v: number, h: number) => boolean) | undefined, size: [number, number], minGap = 0) => {
    const n = Math.max(0, Math.round(count * o.density));
    if (!n) return;
    const geo = protoGeometry(kind);
    disposables.push(geo);
    const tower = kind === 'tower';
    let mat: THREE.Material = vegMat;
    let nightMat: THREE.MeshStandardMaterial | null = null;
    if (tower) {
      const [day, nightT] = towerTexture();
      nightMat = new THREE.MeshStandardMaterial({ map: day, emissiveMap: nightT, emissive: new THREE.Color(0xffd9a0), emissiveIntensity: 0, roughness: 0.6, metalness: 0.2 });
      mat = nightMat;
      disposables.push(day, nightT, nightMat);
    }
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const tint = new THREE.Color();
    let k = 0, tries = 0;
    const placed: [number, number][] = [];
    while (k < n && tries < n * 12) {
      tries++;
      // Area-uniform in the ring: denser near the building.
      const rr = Math.sqrt(ra * ra + (rb * rb - ra * ra) * Math.pow(r(), 1.6));
      const a = r() * Math.PI * 2;
      const u = Math.cos(a) * rr, v = Math.sin(a) * rr;
      const h = hAt(u, v);
      if (shape.sea && h < shape.sea.level + 1.2) continue;
      if (filter && !filter(u, v, h)) continue;
      if (minGap && placed.some(([x, y]) => Math.abs(x - u) < minGap && Math.abs(y - v) < minGap)) continue;
      // On steep ground no trees (a quick slope test).
      if (Math.abs(hAt(u + 3, v) - h) > 4 || Math.abs(hAt(u, v + 3) - h) > 4) continue;
      const sc = size[0] + (size[1] - size[0]) * r();
      const wp = W(u, v, h - 0.2);
      p.copy(wp);
      if (tower) {
        const floors = 6 + Math.floor(Math.pow(r(), 1.8) * 30);
        s.set(18 * M * (0.8 + r() * 0.6), 18 * M * (0.8 + r() * 0.6), floors * 3.1 * M);
      } else s.setScalar(sc * M);
      q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), tower || kind === 'house' || kind === 'med' || kind === 'farm' ? ang + Math.round(r() * 4) * (Math.PI / 2) + (r() - 0.5) * 0.3 : r() * Math.PI * 2);
      m.compose(p, q, s);
      mesh.setMatrixAt(k, m);
      tint.setRGB(1, 1, 1).offsetHSL((r() - 0.5) * 0.03, (r() - 0.5) * 0.1, (r() - 0.5) * 0.12);
      mesh.setColorAt(k, tint);
      if (minGap) placed.push([u, v]);
      k++;
    }
    mesh.count = k;
    mesh.frustumCulled = false;
    mesh.name = `far-${kind}`;
    far.add(mesh);
    if (nightMat) nights.push(nightMat);
  };
  const nights: THREE.MeshStandardMaterial[] = [];
  const SIZES: Record<string, [number, number]> = { broad: [0.8, 1.5], olive: [0.8, 1.3], cypress: [0.75, 1.25], pine: [0.85, 1.4], conifer: [0.9, 1.7], palm: [0.85, 1.25], bush: [0.6, 1.4] };
  for (const t of shape.trees) placeAll(t.kind, t.count, Math.max(t.r0, (o.plateau ?? o.nearR) / M + 2), t.r1, (u, v, h) => Math.hypot(u, v) > inner(Math.atan2(v, u)) + 2 && (!t.filter || t.filter(u, v, h)), SIZES[t.kind]);
  for (const hset of shape.houses ?? []) placeAll(hset.kind, hset.count, hset.r0, hset.r1, hset.filter, [0.85, 1.3], hset.kind === 'tower' ? 26 : 13);

  // ---- near ground: a textured disc at the project's ground level (the building stands in it) ----
  // A polar disc whose radius follows the near ground's edge at each angle (straight edge in front of water).
  const NG = 160, NK = 28;
  const gp: number[] = [0, 0, 0], gi: number[] = [];
  for (let k = 1; k <= NK; k++) for (let j = 0; j < NG; j++) {
    const a = (j / NG) * Math.PI * 2, t = Math.pow(k / NK, 0.75), r = inner(a) * M * t;
    // Local angle a is measured from the view direction: turn to the world.
    gp.push(Math.cos(a + ang) * r, Math.sin(a + ang) * r, 0);
  }
  for (let j = 0; j < NG; j++) gi.push(0, 1 + j, 1 + ((j + 1) % NG));
  for (let k = 1; k < NK; k++) for (let j = 0; j < NG; j++) {
    const a0 = 1 + (k - 1) * NG + j, b0 = 1 + (k - 1) * NG + ((j + 1) % NG), a1 = a0 + NG, b1 = b0 + NG;
    gi.push(a0, a1, b1, a0, b1, b0);
  }
  const ng = new THREE.BufferGeometry();
  ng.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
  ng.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(gp.length).fill(0).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  ng.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((gp.length / 3) * 2).fill(0), 2));
  ng.setIndex(gi);
  const uvs = ng.getAttribute('uv') as THREE.BufferAttribute;
  const pp = ng.getAttribute('position') as THREE.BufferAttribute;
  const tile = shape.nearTex === 'sand' ? 3500 : 2400;
  const nc: number[] = [];
  const n2 = simplex2(seed + 99);
  for (let i = 0; i < pp.count; i++) {
    uvs.setXY(i, pp.getX(i) / tile, pp.getY(i) / tile);
    // Large patches of lighter and darker ground break the repetition of the texture.
    const v = fbm(n2, pp.getX(i) / 9000, pp.getY(i) / 9000, 3) * 0.16;
    // The edge takes the colour of the far terrain, so the two meet without a visible seam.
    const a = Math.atan2(pp.getY(i), pp.getX(i)) - ang;
    const edgeR = inner(a) * M;
    const e = smooth(edgeR * 0.72, edgeR * 0.995, Math.hypot(pp.getX(i), pp.getY(i)));
    shape.color(Math.cos(a) * (edgeR / M), Math.sin(a) * (edgeR / M), 0, 0, c);
    const base = new THREE.Color(1, 1, 1).multiplyScalar(1 + v);
    const edge = c.clone().multiplyScalar(1 / Math.max(0.05, (c.r + c.g + c.b) / 3 / 0.42));
    base.lerp(edge.multiplyScalar(0.9), e * 0.85);
    nc.push(base.r, base.g, base.b);
  }
  ng.setAttribute('color', new THREE.Float32BufferAttribute(nc, 3));
  const nearMat = withHoles(new THREE.MeshStandardMaterial({ map: groundTexture(shape.nearTex), vertexColors: true, roughness: 0.95, metalness: 0 }));
  const nearMesh = new THREE.Mesh(ng, nearMat);
  nearMesh.position.set(o.cx, o.cy, o.groundZ - 30);
  nearMesh.receiveShadow = true;
  nearMesh.userData.ground = true;
  nearMesh.name = 'near-ground';
  near.add(nearMesh);
  disposables.push(ng, nearMat);

  far.userData.fog = shape.fog * M;
  return {
    far, near, groundColor: avg, waterZ,
    setLight(night: number) { for (const m of nights) m.emissiveIntensity = night * 1.4; },
    dispose() { for (const d of disposables) d.dispose(); far.clear(); near.clear(); },
  };
}

/** Radius of the near ground for a project of this size (mm). */
export const nearRadius = (R: number) => Math.max(45000, R * 2.6 + 15000);
