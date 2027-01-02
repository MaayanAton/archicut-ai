// The building model: everything the plans, the 3D view, the sections, the tables and the sheets need, computed from
// the project data in one place. There is no separate decorative model: every view reads these solids.

import { type Vec2, v2 } from '../geometry/vec';
import { add, closestOnSegment, clipHalfPlane, dist, dot, mul, norm, perpL, pointInPoly, polyArea, polylineLength, rotatePt, segmentQuads, signedArea, sub } from '../site/poly';
import { flat, linAlong, type Lin } from '../site/prims';
import { lightColor } from './light';
import type { BuildingData, CeilingDesign, Column, FloorFinish, Furniture, Level, Opening, Phase, Roof, Room, Slab, Stair, ViewState, Wall, WallZone } from './types';
import { effectiveZones } from './surfaces';
import { isRich, patternAnchor, richFinish, type FinishLike } from '../materials/finish';
import { mat } from '../materials/catalog';
import { roofKind } from '../materials/roofTile';

/** Textures with a direction (wood grain, stone slabs), turned to follow the long side of furniture parts. */
const DIRECTIONAL = /^(woodgrain|slab-)/;
import { faceFrame, faceRange, wallCells, zoneRects, type Cell, type HoleSpan } from './wall4';
import { openingSolids } from './openingSolids';
import { pocketCells } from './doors61';
import { faceAt, faceNet, graphFaces, grossOutlines, wallGraph, wallOutlines, type Face } from './geom';
import { checkWallOpenings, openingDef, wallLength, type OpeningDef } from './openings';
import { goingOf, stairGeom, type StairGeom } from './stairs';
import { floorRails, stairRails, type NearWall, type RailLine, type StairPlace } from './railings';
import { stairBody, stairLight, type Loft } from './stairs61';
import { roofGeom, type RoofGeom, type RoofPrim } from './roofs';
import { faceOf, raisePiece, undersideOf } from './wallTops';
import { furn, itemLights, itemParts, partColor, type LightDef, type Part } from './furniture';
import { boxesMeet, difference, intersection } from '../geometry/polybool';
import { sunkOutline } from './sunken';
import { ceilingBase, coveShape } from './cove61';

export type BRole = 'wall' | 'slab' | 'ceiling' | 'roof' | 'stair' | 'furniture' | 'glass' | 'frame' | 'leaf' | 'column' | 'beam' | 'finish' | 'railing' | 'lamp' | 'screen' | 'water';

/** 6.1: the outer face of a wall: its line in the plan, the way it looks, and its finish. */
export interface Skin { a: Vec2; b: Vec2; n: Vec2; color: string; tex?: FinishLike }
/** The face of a wall that the side p→q of a piece lies in (n: the way this side looks). */
export const skinOf = (skins: Skin[], p: Vec2, q: Vec2, n: Vec2): Skin | undefined => skins.find((k) => {
  if (dot(k.n, n) < 0.9999) return false;
  const m = sub(v2((p.x + q.x) / 2, (p.y + q.y) / 2), k.a), along = sub(k.b, k.a), L = Math.hypot(along.x, along.y) || 1, t = dot(m, along) / L;
  return Math.abs(dot(m, k.n)) < 2 && t > -1 && t < L + 1;
});
/** The faces of walls that go on over the sides of an outline. */
function skinsOn(poly: Vec2[], skins: Skin[]): { skins?: Skin[] } {
  const on = new Set<Skin>(), ccw = signedArea(poly) > 0;
  poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], u = norm(sub(q, p)), k = skinOf(skins, p, q, ccw ? v2(u.y, -u.x) : v2(-u.y, u.x)); if (k) on.add(k); });
  return on.size ? { skins: [...on] } : {};
}

/**
 * A solid piece. 4.0 adds optional texture fields: tex (a finish on all faces), sideTex (finishes of the two faces of
 * a wall, by the direction of their normal). Without them a piece keeps its plain 3.0 colour.
 */
export type BPrim =
  | { t: 'prism'; poly: Vec2[]; holes?: Vec2[][]; z0: Lin; z1: Lin; color: string; role: BRole; side?: { n: Vec2; L: string; R: string }; floor?: FloorFinish; tex?: FinishLike; sideTex?: { n: Vec2; L?: FinishLike; R?: FinishLike }; /** 5.0: direction of a wood grain or slab texture on the top, degrees (sides follow the long edge). */ grain?: number; /** 5.0: top / bottom face left out (bands of a curtain); 6.1 'sheet': only the top face, seen from both sides (curved glass). */ open?: 'top' | 'bottom' | 'both' | 'sheet'; /** 6.0: glass type of a glass piece. */ gt?: string; /** 6.1: part of a curved surface, shaded smoothly with its neighbours. */ smooth?: boolean; /** 6.1: faces of walls that go on over the sides lying in them (plaster over the edge of a floor). */ skins?: Skin[]; /** 6.1: texture coordinates of the top and the under side, mm. */ uv?: [Lin, Lin]; /** 6.1: the under side's own colour and finish. */ under?: { color: string; tex?: FinishLike }; /** 6.1: the sloped face it is set into (T, and its under side U): drawings show it in front of that face. */ on?: { id: string; T: Lin; U?: Lin } }
  | { t: 'cyl'; c: Vec2; r: number; z0: number; z1: number; color: string; role: BRole; tex?: FinishLike };

/** A light of the 3D scene (4.0). decorative lights are drawn but do not light the scene. */
export interface SceneLight { id: string; levelId: string; x: number; y: number; z: number; color: string; power: number; type: 'point' | 'spot' | 'strip'; decorative: boolean; /** 6.1: the light does not go further than this, mm. */ range?: number; /** 6.1: a light strip: half of its length, as a vector (mm). */ half?: [number, number, number]; /** 6.1: a fire, not a lamp. */ fire?: boolean; /** 6.1: how far its own body reaches below the light, mm. */ body?: number; /** 6.1: where a spot shines (default: down) or a strip (square to it; default: all round), length 1. */ dir?: [number, number, number]; /** 6.1: half the angle of a spot's light, degrees (default 60). */ cone?: number; /** 6.1: the element that holds the light, when it has several. */ item?: string; /** 6.1: that element shades the light, like everything else (a strip under a cupboard). */ shaded?: true; /** 6.1: a strip in a case: how far its light gets, mm. */ within?: number }

export type SolidType = 'wall' | 'opening' | 'room' | 'slab' | 'ceiling' | 'stair' | 'roof' | 'furniture' | 'column' | 'beam';

export interface BSolid {
  id: string; type: SolidType; levelId: string; phase: Phase; prims: BPrim[];
  /** 6.1: the pieces the 3D view draws, when they differ: a wall without the hidden cavities of its pocket doors. */
  view?: BPrim[];
  /** 6.1: handrails, cables and panes of glass that only the 3D view draws (prims has simple pieces in their place, view has none). */
  lofts?: Loft[];
  /** 6.1: identifies the content without comparing all pieces (roofs with hundreds of pieces). */
  key?: string;
  /** 6.1: a lowered part of a ceiling: the room goes on above it. */
  hang?: true;
}

export interface OpeningModel { o: Opening; def: OpeningDef; wall: Wall; s0: number; s1: number; u: Vec2; n: Vec2 }

export interface WallModel { w: Wall; outline: Vec2[]; pieces: Vec2[][]; height: number; length: number; openings: OpeningModel[]; /** 5.0: zones as drawn (room zones at their room's current extents). */ zones: WallZone[]; /** 6.1: the area of one face above that height, up to a sloped roof, mm². */ over?: number }

export interface RoomModel { room: Room; net: Vec2[] | null; area: number; perimeter: number; center: Vec2 }

export interface LevelModel {
  level: Level;
  walls: WallModel[];
  faces: Face[];
  rooms: RoomModel[];
  gross: Vec2[][];
  grossArea: number;
  netArea: number;
  stairs: { id: string; g: StairGeom }[];
  /** 6.1: railings of stairs, balconies and openings that stand on this level. */
  rails: (RailLine & { id: string })[];
  roofs: { id: string; g: RoofGeom }[];
}

export interface BuildingModel {
  levels: LevelModel[];
  solids: BSolid[];
  lights: SceneLight[];
  warnings: { id: string; msg: string }[];
  state: ViewState;
}

/** Is an element of this phase shown in this view state? Projects that are not renovations show everything. */
export function inState(phase: Phase, state: ViewState, renovation: boolean): boolean {
  if (!renovation) return true;
  // The demolition plan is the existing state with the parts to be removed marked; new work is not shown in it.
  if (state === 'existing' || state === 'demolition') return phase !== 'new';
  if (state === 'proposed') return phase !== 'demolish';
  return true;
}

/** The state used by solids (3D, sections): the existing building or the proposal. */
export const solidState = (s: ViewState): 'existing' | 'proposed' => (s === 'existing' || s === 'demolition' ? 'existing' : 'proposed');

export const roomInState = (r: Room, state: ViewState, renovation: boolean) =>
  !renovation || r.state === 'all' || r.state === (solidState(state) === 'existing' ? 'existing' : 'proposed');

export const wallHeight = (w: Wall, l: Level) => w.height ?? l.ceilingHeight;

export function levelOf(d: BuildingData, id: string): Level {
  return d.levels.find((l) => l.id === id) ?? d.levels[0];
}

/** Levels sorted from the lowest. */
export const sortedLevels = (d: BuildingData) => [...d.levels].sort((a, b) => a.elevation - b.elevation);

function wallFrame(w: Wall) { const u = norm(sub(w.b, w.a)); return { u, n: perpL(u) }; }

/** Pieces of a wall outline between s0 and s1 along its axis (s measured from a). */
function clipRange(poly: Vec2[], w: Wall, s0: number | null, s1: number | null): Vec2[] {
  const { u } = wallFrame(w);
  let p = poly;
  if (s0 !== null) p = clipHalfPlane(p, add(w.a, mul(u, s0)), u);
  if (s1 !== null && p.length) p = clipHalfPlane(p, add(w.a, mul(u, s1)), mul(u, -1));
  return p.length >= 3 ? p : [];
}

export const rectPoly = (c: Vec2, u: Vec2, n: Vec2, s0: number, s1: number, t0: number, t1: number): Vec2[] => [
  add(c, add(mul(u, s0), mul(n, t0))), add(c, add(mul(u, s1), mul(n, t0))), add(c, add(mul(u, s1), mul(n, t1))), add(c, add(mul(u, s0), mul(n, t1))),
];

/** Heights (absolute) of a piece from s0 to s1 along u from c: flat when both ends agree, else linear along the piece. */
export function zPair(c: Vec2, u: Vec2, s0: number, s1: number, a0: number, a1: number): Lin {
  return Math.abs(a0 - a1) < 0.01 ? flat(a0) : linAlong(add(c, mul(u, s0)), add(c, mul(u, s1)), a0, a1);
}

/** Is an element shown (not hidden, and its layer visible)? */
export function shownEl(d: BuildingData, x: { hidden?: boolean; layer?: string }): boolean {
  if (x.hidden) return false;
  if (!x.layer || !d.layers?.length) return true;
  const l = d.layers.find((q) => q.id === x.layer);
  return !l || l.visible;
}

export { lightColor };
/** Colour of an item's light (6.1: an item may have its own default, such as the blue light inside a spa tub). */
export const itemLightColor = (f: Furniture) => lightColor(f.light?.temp ?? furn(f.kind).light?.temp);

/**
 * 4.0 / 5.0: the finish of an item's part by its colour slot (1, 2, 3), when the slot has a material; otherwise the
 * item keeps its plain 3.0 colour (undefined). 5.0: the slot's full finish (gloss, size) when it was edited, and a
 * see-through fabric when the item has one. Exported for the detailed 3D models of 6.0.
 */
export function slotFinish(f: Furniture, c: Part['c'], color: string): FinishLike | undefined {
  if (typeof c !== 'number') return undefined;
  const item = furn(f.kind);
  if (item.water === c) return undefined;
  const m = f.mats?.[c - 1];
  const fin = f.fins?.[c - 1];
  let t: FinishLike | undefined = m ? (fin && fin.material === m ? { ...fin, color, v: 4 } : richFinish(m, color)) : undefined;
  // The fabric's transparency (0..90 %) when it was set; otherwise the fabric material's own.
  const clear = f.opt?.clear;
  if (item.sheerSlot === c && typeof clear === 'number') t = { ...(t ?? richFinish('cu-cotton', color)), opacity: Math.max(0.1, Math.min(1, 1 - clear / 100)) };
  return t;
}

/** 6.1: the parts of every item as they were last made: dragging one item does not make the others again. */
const madeItems = new WeakMap<Furniture, { key: string; prims: BPrim[] }>();
function furnitureSolids(f: Furniture, levelZ: number): BPrim[] {
  const key = `${levelZ}|${JSON.stringify(f)}`, old = madeItems.get(f);
  if (old?.key === key) return old.prims;
  const prims = makeItem(f, levelZ);
  madeItems.set(f, { key, prims });
  return prims;
}

function makeItem(f: Furniture, levelZ: number): BPrim[] {
  const item = furn(f.kind);
  const z = levelZ + f.elev;
  const out: BPrim[] = [];
  const T = (x: number, y: number) => rotatePt(v2(f.p.x + x, f.p.y + y), f.rot, f.p);
  const lampOn = !!item.light && (f.light?.on ?? true);
  const lampColor = lampOn ? itemLightColor(f) : '#d9d5cc';
  // 4.0: materials of the parts by slot (1, 2, 3). Without mats the item keeps its plain 3.0 colours.
  // 5.0: the slot's full finish (gloss, size) when it was edited, and a see-through fabric when the item has one.
  const texOf = (c: Part['c'], color: string): FinishLike | undefined => slotFinish(f, c, color);
  /** 5.0: wood grain and stone slabs run along the long side of each part (and turn with the item). */
  const grainOf = (p: Part, tex: FinishLike | undefined): { grain: number } | {} => {
    if (!tex || !DIRECTIONAL.test(mat(tex.material).pattern)) return {};
    let w = 0, d = 0;
    if (p.t === 'box' || p.t === 'slice') { w = p.x1 - p.x0; d = p.y1 - p.y0; }
    else if (p.t === 'poly') { const xs = p.pts.map((q) => q[0]), ys = p.pts.map((q) => q[1]); w = Math.max(...xs) - Math.min(...xs); d = Math.max(...ys) - Math.min(...ys); }
    return { grain: f.rot + (w >= d ? 0 : 90) };
  };
  for (const p of itemParts(f)) {
    const color = p.c === 'lamp' ? lampColor : partColor(p.c, f.color, f.color2, f.color3);
    const role: BRole = p.c === 'glass' || p.c === 'mirror' ? 'glass' : p.c === 'lamp' && lampOn ? 'lamp' : p.c === 'water' || (item.water !== undefined && p.c === item.water) ? 'water' : 'furniture';
    const tex = texOf(p.c, color);
    const X = tex ? { tex, ...grainOf(p, tex) } : p.c === 'mirror' ? { gt: 'mirror' } : {};
    if (p.t === 'box') {
      if (p.x1 - p.x0 < 0.5 || p.y1 - p.y0 < 0.5 || p.z1 - p.z0 < 0.5) continue;
      out.push({ t: 'prism', poly: [T(p.x0, p.y0), T(p.x1, p.y0), T(p.x1, p.y1), T(p.x0, p.y1)], z0: flat(z + p.z0), z1: flat(z + p.z1), color, role, ...X });
    } else if (p.t === 'cyl') {
      if (p.r > 0 && p.z1 > p.z0) out.push({ t: 'cyl', c: T(p.cx, p.cy), r: p.r, z0: z + p.z0, z1: z + p.z1, color, role, ...X });
    } else if (p.t === 'slice') {
      if (p.x1 - p.x0 < 0.5 || p.y1 - p.y0 < 0.5 || Math.max(p.t0, p.t1) - Math.min(p.b0, p.b1) < 0.5) continue;
      const a = T(p.x0, 0), b = T(p.x1, 0);
      const lin = (za: number, zb: number) => (Math.abs(za - zb) < 0.01 ? flat(z + za) : linAlong(a, b, z + za, z + zb));
      out.push({ t: 'prism', poly: [T(p.x0, p.y0), T(p.x1, p.y0), T(p.x1, p.y1), T(p.x0, p.y1)], z0: lin(p.b0, p.b1), z1: lin(p.t0, p.t1), color, role, ...X });
    } else if (p.pts.length >= 3 && p.z1 - p.z0 > 0.5) {
      const holes = p.holes?.filter((h) => h.length >= 3).map((h) => h.map(([x, y]) => T(x, y)));
      out.push({ t: 'prism', poly: p.pts.map(([x, y]) => T(x, y)), ...(holes?.length ? { holes } : {}), ...(p.open ? { open: p.open } : {}), z0: flat(z + p.z0), z1: flat(z + p.z1), color, role, ...X });
    }
  }
  return out;
}

/**
 * 5.0: a sink item set on a worktop cuts its bowls out of the worktop (and the cabinet) under it, so its bowl is
 * seen in 3D and in sections whatever the worktop material. Only flat parts that hold the whole bowl outline and
 * reach the sink's height are cut; other items are left as they are.
 */
function cutWorktops(items: Furniture[], solids: BSolid[], levelZ: number) {
  const cutters = items.flatMap((f) => {
    const it = furn(f.kind);
    if (!it.cutout) return [];
    const c = it.cutout(f.w, f.d);
    const T = (x: number, y: number) => rotatePt(v2(f.p.x + x, f.p.y + y), f.rot, f.p);
    return [{ id: f.id, z: levelZ + f.elev, depth: c.depth, holes: c.holes.map((h) => h.map(([x, y]) => T(x, y))) }];
  });
  if (!cutters.length) return;
  for (const so of solids) {
    for (const cu of cutters) {
      if (so.id === cu.id) continue;
      so.prims = so.prims.map((pr) => {
        if (pr.t !== 'prism' || pr.z1.cx || pr.z1.cy || pr.z0.cx || pr.z0.cy) return pr;
        const top = pr.z1.c, bot = pr.z0.c;
        if (top < cu.z - cu.depth - 1 || top > cu.z + 2 || bot >= cu.z) return pr;
        const inside = cu.holes.filter((h) => h.every((q) => pointInPoly(q, pr.poly)) && !(pr.holes ?? []).some((e) => h.some((q) => pointInPoly(q, e))));
        return inside.length ? { ...pr, holes: [...(pr.holes ?? []), ...inside] } : pr;
      });
    }
  }
}

/**
 * 6.1: every spot of the floor shows one finish. Floor zones are cut by the zones drawn after them, the room's floor by
 * all of them (in the 3D pieces), and everything, slabs too, by the openings of sunken pools and tubs. Before this,
 * layers that shared a height flickered through each other in 3D (a lawn showing through a path). open: openings that
 * the slabs already have (of stairs, of a double height): the finishes end there too.
 */
function openFloors(solids: BSolid[], zones: string[], sunk: Vec2[][], z: number, open: Vec2[][]) {
  if (!zones.length && !sunk.length && !open.length) return;
  const order = new Map(zones.map((id, i) => [id, i]));
  const shapes = solids.flatMap((s) => { const i = s.type === 'room' ? order.get(s.id) : undefined, p = s.prims[0]; return i !== undefined && p.t === 'prism' ? [{ i, poly: p.poly }] : []; });
  for (const s of solids) {
    if (s.type === 'room') {
      const own = order.get(s.id);
      const over = shapes.filter((x) => own === undefined || x.i > own).map((x) => x.poly);
      const base = s.prims;
      const deep = [...sunk, ...open];
      s.prims = cutOut(base, own === undefined ? deep : [...over, ...deep]);
      // In 3D a zone fills the opening it makes in the room's floor, down to the slab.
      s.view = cutOut(base, [...over, ...deep], own === undefined ? {} : { z0: flat(z) });
    } else if (s.type === 'slab' && sunk.length) s.prims = cutOut(s.prims, sunk);
  }
}
/** 6.1: pieces without the parts that lie in some outlines. */
const cutOut = (ps: BPrim[], by: Vec2[][], ex: { z0?: Lin } = {}): BPrim[] => ps.flatMap((q): BPrim[] => {
  if (q.t !== 'prism') return [q];
  const p = { ...q, ...ex }, near = by.filter((c) => boxesMeet(p.poly, c));
  if (!near.length) return [p];
  return difference(p.poly, [...(p.holes ?? []), ...near]).map((r) => ({ ...p, poly: r.outer, holes: r.holes.length ? r.holes : undefined }));
});

/**
 * 6.1: in the 3D view a ceiling ends where the floor above it begins. Where the height of a storey does not fit the
 * thickness of the slab above, the two were one inside the other, and their edges flickered on the facade.
 */
function ceilingsEnd(solids: BSolid[]) {
  const floors = solids.filter((s) => s.type === 'slab').flatMap((s) => s.prims.filter((p): p is Extract<BPrim, { t: 'prism' }> => p.t === 'prism' && p.role === 'slab' && !p.z0.cx && !p.z0.cy));
  for (const s of solids) {
    if (s.type !== 'ceiling') continue;
    const was = s.view ?? s.prims;
    const now = was.flatMap((p): BPrim[] => {
      if (p.t !== 'prism' || p.z0.cx || p.z0.cy || p.z1.cx || p.z1.cy) return [p];
      const into = floors.filter((f) => f.z0.c > p.z0.c + 1 && f.z0.c < p.z1.c - 1 && f.z1.c > p.z1.c - 1 && boxesMeet(p.poly, f.poly));
      if (!into.length) return [p];
      const under = into.flatMap((f) => cutOut(intersection(p.poly, f.poly).map((r) => ({ ...p, poly: r.outer, holes: undefined, z1: f.z0 })), p.holes ?? []));
      return [...cutOut([p], into.map((f) => f.poly)), ...under];
    });
    if (now.some((p, i) => p !== was[i])) s.view = now;
  }
}

/** The gap along the eaves of an older roof is not higher than this above the walls, mm. */
const EAVES = 350;
/**
 * 6.1: walls without a height of their own go up to the sloped roofs over them (Roof.walls; see wallTops). Under a roof
 * of an older project they end where they did, and the 3D view only closes the gap along the eaves.
 */
function wallsUp(d: BuildingData, models: LevelModel[], solids: BSolid[]) {
  for (const lm of models) {
    if (!lm.roofs.length) continue;
    const own = new Map(solids.filter((s) => s.levelId === lm.level.id && (s.type === 'wall' || s.type === 'roof')).map((s) => [s.id, s]));
    // (Not into the storey above.)
    const over = models.filter((x) => x.level.elevation > lm.level.elevation + 1000).flatMap((x) => x.gross);
    for (const { id, g } of lm.roofs) {
      const r = d.roofs.find((x) => x.id === id)!, roof = own.get(id), under = undersideOf(g.prims), meet: Vec2[][] = [];
      if (!roof || !under.length || (!r.walls && under.every((u) => !u.z.cx && !u.z.cy))) continue;
      for (const wm of lm.walls) {
        const s = own.get(wm.w.id), top = lm.level.elevation + wm.height;
        if (!s || !boxesMeet(wm.outline, g.outline) || (r.walls ? wm.w.height !== null : Math.abs(r.base - wm.height) > 40)) continue;
        const near = under.filter((u) => boxesMeet(wm.outline, u.poly)), free = (p: Vec2) => !over.some((q) => pointInPoly(p, q));
        const up = (list: BPrim[], count = false) => list.flatMap((p) => raisePiece(p, top, near, { most: r.walls ? Infinity : EAVES, free, on: count && p.role === 'wall' ? (poly, rise) => { wm.over = (wm.over ?? 0) + faceOf(poly, rise, wm.w.thickness); } : undefined }));
        if (r.walls) { if (s.view) s.view = up(s.view); s.prims = up(s.prims, true); if (wm.over) meet.push(wm.outline); } else { const was = s.view ?? s.prims, now = up(was); if (now.some((p, i) => p !== was[i])) s.view = now; }
      }
      // The plain triangles at the ends of the roof stay only where no wall stands.
      if (meet.length) { roof.prims = roof.prims.flatMap((p) => (p.role === 'wall' ? cutOut([p], meet) : [p])); roof.key += `|${JSON.stringify(meet.map((m) => m.map((p) => [Math.round(p.x), Math.round(p.y)])))}`; }
    }
  }
}

/** Plan outline of a furniture item (its footprint rectangle). */
export function furnitureOutline(f: Furniture): Vec2[] {
  return [v2(-f.w / 2, -f.d / 2), v2(f.w / 2, -f.d / 2), v2(f.w / 2, f.d / 2), v2(-f.w / 2, f.d / 2)].map((q) => rotatePt(v2(f.p.x + q.x, f.p.y + q.y), f.rot, f.p));
}

export function columnOutline(c: Column): Vec2[] {
  return [v2(-c.w / 2, -c.d / 2), v2(c.w / 2, -c.d / 2), v2(c.w / 2, c.d / 2), v2(-c.w / 2, c.d / 2)].map((q) => rotatePt(v2(c.p.x + q.x, c.p.y + q.y), c.rot, c.p));
}

/** A piece of a roof as a solid. 5.0: a roof may have a material (its covering); gables and parapets keep their plain
 *  colour. 6.1: glass, bars, window frames, and the under side's own finish. */
function roofPiece(r: Roof, p: RoofPrim): BPrim {
  // Tiles run up the slope: their picture stands on the lower edge.
  const tiled = p.part === 'roof' && !!roofKind(r.finish?.material), t = Math.hypot(p.z1.cx, p.z1.cy), k = Math.hypot(1, t) / t;
  const uv: RoofPrim['uv'] = !tiled ? p.uv : p.uv ? [p.uv[0], { c: -p.uv[1].c, cx: -p.uv[1].cx, cy: -p.uv[1].cy }] : t > 0.02 ? [{ c: 0, cx: p.z1.cy / t, cy: -p.z1.cx / t }, { c: 0, cx: (p.z1.cx / t) * k, cy: (p.z1.cy / t) * k }] : undefined;
  const base = { t: 'prism' as const, poly: p.poly, ...(p.holes?.length ? { holes: p.holes } : {}), z0: p.z0, z1: p.z1, ...(p.smooth ? { smooth: true } : {}), ...(p.on ? { on: p.on } : {}) };
  switch (p.part) {
    case 'gable': return { ...base, color: '#e9e4da', role: 'wall' };
    case 'glass': return { ...base, color: p.color ?? '#a9cde0', role: 'glass', gt: p.gt ?? 'clear', open: 'sheet' };
    case 'bar': case 'frame': return { ...base, color: p.color ?? '#e9eaeb', role: 'frame' };
    case 'lining': return { ...base, color: p.color ?? '#f3f1ec', role: 'finish' };
    case 'parapet': return { ...base, color: r.color, role: 'roof' };
    default: return {
      ...base, color: r.color, role: 'roof', ...(r.finish ? { tex: { ...r.finish, v: 4 as const } } : {}), ...(uv && r.finish ? { uv } : {}),
      ...(r.under ? { under: { color: r.under.color, ...(isRich(r.under) ? { tex: { ...r.under, v: 4 as const } } : {}) } } : {}),
    };
  }
}

/** Room polygon (net) from its seed and the walls, or the drawn polygon. */
function roomNet(room: Room, faces: Face[]): Vec2[] | null {
  if (room.mode === 'manual') return room.pts.length >= 3 ? room.pts : null;
  const f = faceAt(faces, room.seed);
  if (!f) return null;
  const net = faceNet(f);
  return net.length >= 3 ? net : null;
}

const levelSlabZ = (s: Slab, l: Level): [number, number] => {
  const top = l.elevation + s.top;
  if (s.kind === 'ceiling') return [top, top + s.thickness];
  return [top - s.thickness, top];
};

/** 4.0: a room's ceiling design: a finish layer (or a lowered ceiling) and decorative beams, inside the room. */
function ceilingPrims(net: Vec2[], cd: CeilingDesign, top: number): BPrim[] {
  const bottom = top - Math.max(0, cd.drop || 0);
  const tex = isRich(cd.finish) ? { tex: cd.finish } : {};
  const out: BPrim[] = [{ t: 'prism', poly: net, z0: flat(bottom - (cd.drop > 0 ? 40 : 8)), z1: flat(bottom), color: cd.finish.color, role: 'ceiling', ...tex }];
  const base = bottom - (cd.drop > 0 ? 40 : 8), cove = cd.cove && coveShape(net, cd.cove);
  const nb = Math.max(0, Math.min(40, Math.round(cd.beams || 0)));
  if (nb > 0 && cd.beamW > 0 && cd.beamH > 0) {
    const a = (cd.beamDir * Math.PI) / 180, dir = v2(Math.cos(a), Math.sin(a)), q = v2(-dir.y, dir.x);
    const ps = net.map((p) => dot(p, q));
    const lo = Math.min(...ps), hi = Math.max(...ps);
    for (let i = 1; i <= nb; i++) {
      const c = lo + ((hi - lo) * i) / (nb + 1);
      let poly = clipHalfPlane(net, mul(q, c - cd.beamW / 2), q);
      if (poly.length) poly = clipHalfPlane(poly, mul(q, c + cd.beamW / 2), mul(q, -1));
      if (poly.length < 3) continue;
      // (Beams stay in the high part of the ceiling.)
      const parts = !cove ? [poly] : cd.cove!.kind === 'border' ? cove.edges.flatMap((e) => intersection(poly, e).map((r) => r.outer)) : difference(poly, cove.edges).map((r) => r.outer);
      for (const p of parts) out.push({ t: 'prism', poly: p, z0: flat(base - cd.beamH), z1: flat(base), color: cd.beamColor, role: 'beam' });
    }
  }
  return out;
}

/** 6.1: the lowered part of a ceiling that hides light. */
function covePrims(net: Vec2[], cd: CeilingDesign, top: number): BPrim[] {
  const base = top - ceilingBase(cd), tex = isRich(cd.finish) ? { tex: cd.finish } : {};
  return (coveShape(net, cd.cove!)?.pieces ?? []).map((c) => ({ t: 'prism', poly: c.poly, holes: c.holes, z0: flat(base + c.z0), z1: flat(base + c.z1), color: cd.finish.color, role: 'ceiling', ...tex }));
}
/** 6.1: strength of a hidden strip of light, per metre. */
const COVE_LIGHT = 0.12;
/** 6.1: the strips of light behind the edge of a lowered ceiling: they shine up. All together they give as much as the whole edge would. */
function coveLights(room: Room, net: Vec2[], levelId: string, top: number): SceneLight[] {
  const cd = room.ceiling!, c = cd.cove!, s = c.on ? coveShape(net, c) : null;
  if (!s) return [];
  const z = top - ceilingBase(cd) + s.z, len = (q: { a: Vec2; b: Vec2 }) => Math.hypot(q.b.x - q.a.x, q.b.y - q.a.y), all = s.edges.reduce((a, e) => a + polylineLength(e, true), 0), k = Math.min(2, all / Math.max(1, s.strips.reduce((a, q) => a + len(q), 0)));
  return s.strips.map((q) => ({
    id: `cove:${room.id}`, levelId, x: (q.a.x + q.b.x) / 2, y: (q.a.y + q.b.y) / 2, z, color: lightColor(c.temp), power: (COVE_LIGHT * c.dim * k * len(q)) / 1000, type: 'strip' as const, decorative: false,
    half: [(q.b.x - q.a.x) / 2, (q.b.y - q.a.y) / 2, 0] as [number, number, number], dir: [0, 0, 1] as [number, number, number], body: 0,
  }));
}

let cache: { parts: ReturnType<typeof partsOf>; state: ViewState; m: BuildingModel } | null = null;

/** Parts of a project that the model is not made of: changing them (a dimension, a sheet, a title, the garden) keeps the model. */
const NOT_BUILT = new Set<keyof BuildingData>(['annotations', 'measures', 'measureView', 'units', 'sections', 'sheets', 'info', 'grid', 'cameras', 'around', 'yard', 'lot', 'north', 'viz', 'underlay', 'alternatives', 'drawPhase', 'film']);
/** The parts of a project, with the lengths of its lists (a demo that is being put together adds to them in place). */
const partsOf = (d: BuildingData) => new Map(Object.entries(d).filter(([k]) => !NOT_BUILT.has(k as keyof BuildingData)).map(([k, v]) => [k, [v, Array.isArray(v) ? v.length : 0] as const]));
const sameParts = (a: ReturnType<typeof partsOf>, b: ReturnType<typeof partsOf>) => a.size === b.size && [...a].every(([k, [v, n]]) => { const o = b.get(k); return !!o && o[0] === v && o[1] === n; });

/** 6.1: how far a lamp reaches below its light: all of it when it hangs or sits on a wall; a standing lamp has only its shade there, and its foot far below. */
const lampBody = (f: Furniture, lz: number) => Math.round((f.elev > 600 || lz < 700 ? lz : Math.min(lz, 170)) + 8);
/** 6.1: the lights of an item where they are in the building. */
function lampsOfItem(f: Furniture, def: LightDef, levelZ: number): SceneLight[] {
  const a = (f.rot * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), turn = ([x, y, z]: [number, number, number]): [number, number, number] => [x * ca - y * sa, x * sa + y * ca, z];
  return itemLights(f).map((l, i, all) => {
    const [x, y, z] = turn(l.at);
    return {
      id: all.length > 1 ? `${f.id}#${i}` : f.id, levelId: f.levelId, x: f.p.x + x, y: f.p.y + y, z: levelZ + f.elev + z, color: itemLightColor(f), power: l.power * (f.light?.dim ?? 1), type: l.type, decorative: !!def.decorative,
      ...(all.length > 1 ? { item: f.id } : {}), ...(l.inside ? {} : { shaded: true as const }), ...(def.fire ? { fire: true } : {}), body: l.inside ? lampBody(f, l.at[2]) : 0,
      ...(def.reach ? { range: def.reach * Math.max(f.w, f.d) } : {}), ...(l.half ? { half: turn(l.half) } : {}), ...(l.dir ? { dir: turn(l.dir) } : {}), ...(l.cone ? { cone: l.cone } : {}), ...(l.within ? { within: l.within } : {}),
    };
  });
}

/** 6.1: walls as railings see them: low ones do not take the place of a railing. */
const nearWalls = (walls: Wall[], level: Level): NearWall[] => walls.map((w) => { const h = wallHeight(w, level); return { a: w.a, b: w.b, t: w.thickness, top: h > level.ceilingHeight - 100 ? Infinity : level.elevation + h }; });
/** 6.1: has a level a floor at a place? */
function floorOf(d: BuildingData, l: LevelModel, show: (p: Phase) => boolean, holes: Vec2[][]): (p: Vec2) => boolean {
  const slabs = d.slabs.filter((s) => s.levelId === l.level.id && show(s.phase) && s.pts.length >= 3), solid = [...(l.level.autoFloor ? l.gross : []), ...slabs.filter((s) => s.kind === 'floor' || s.kind === 'balcony').map((s) => s.pts)], open = [...holes, ...slabs.filter((s) => s.kind === 'void').map((s) => s.pts)];
  return (p) => solid.some((q) => pointInPoly(p, q)) && !open.some((q) => pointInPoly(p, q));
}

export function buildModel(d: BuildingData, state: ViewState = 'proposed'): BuildingModel {
  const parts = partsOf(d);
  if (cache && cache.state === state && sameParts(cache.parts, parts)) return cache.m;
  const solids: BSolid[] = [];
  const lights: SceneLight[] = [];
  const warnings: { id: string; msg: string }[] = [];
  const ren = d.renovation;
  const show = (ph: Phase) => inState(ph, state, ren);
  const sState = solidState(state);
  const solidShow = (ph: Phase) => inState(ph, sState, ren);
  const levels = sortedLevels(d);
  const levelModels: LevelModel[] = [];
  const risers: { s: Stair; g: StairGeom; z: number; walls: NearWall[] }[] = [];

  // Stair openings cut in the slab of the level they reach. 6.1: ceilings below an opening are open too (by the level they belong to).
  const stairHoles = new Map<string, Vec2[][]>(), openAbove = new Map<string, Vec2[][]>(), addTo = (m: Map<string, Vec2[][]>, id: string, p: Vec2[]) => { const l = m.get(id); if (l) l.push(p); else m.set(id, [p]); };
  for (const s of d.stairs) {
    if (!solidShow(s.phase) || !s.cutUpper) continue;
    const l = levelOf(d, s.levelId);
    const top = l.elevation + s.rise;
    const target = levels.find((x) => x.id !== l.id && Math.abs(x.elevation - top) < 30);
    if (!target) continue;
    const g = stairGeom(s), hole = g.hole ?? g.outline;
    if (hole.length >= 3) { addTo(stairHoles, target.id, hole); addTo(openAbove, l.id, hole); }
  }
  for (const s of d.slabs) { const i = s.kind === 'void' && solidShow(s.phase) && s.pts.length >= 3 ? levels.findIndex((l) => l.id === s.levelId) : 0; if (i > 0) addTo(openAbove, levels[i - 1].id, s.pts); }

  for (const level of levels) {
    const L = level.id;
    const z = level.elevation;
    const levelFirst = solids.length;
    const wallsAll = d.walls.filter((w) => w.levelId === L && show(w.phase));
    const wallsSolid = wallsAll.filter((w) => solidShow(w.phase));
    const outlines = wallOutlines(wallsAll);
    // Room faces always use the solid state (existing building or proposal).
    const faces = graphFaces(wallGraph(wallsSolid));
    // 5.0: room outlines first: room zones of the walls follow them.
    const nets = new Map(d.rooms.filter((r) => r.levelId === L).map((r) => [r.id, roomNet(r, faces)]));
    const wms: WallModel[] = [];
    const skins: Skin[] = [];
    for (const w of wallsAll) {
      if (!shownEl(d, w)) continue;
      const outline = outlines.get(w.id);
      const length = wallLength(w);
      const h = wallHeight(w, level);
      if (!outline || length < 1) { warnings.push({ id: w.id, msg: 'קיר קצר מדי (פחות מ-1 מ״מ).' }); continue; }
      const { u, n } = wallFrame(w);
      const ops = d.openings.filter((o) => o.wallId === w.id && show(o.phase) && (w.phase !== 'demolish' || o.phase !== 'new') && shownEl(d, o));
      for (const p of checkWallOpenings(w, ops, h)) warnings.push({ id: p.id, msg: p.msg });
      const oms: OpeningModel[] = ops.map((o) => ({ o, def: openingDef(o.kind), wall: w, s0: Math.max(0, o.pos - o.width / 2), s1: Math.min(length, o.pos + o.width / 2), u, n })).filter((x) => x.s1 > x.s0).sort((a, b) => a.s0 - b.s0);
      // Plan pieces: the outline with the openings cut out.
      const pieces: Vec2[][] = [];
      let s = null as number | null;
      for (const om of oms) { const p = clipRange(outline, w, s, om.s0); if (p.length) pieces.push(p); s = om.s1; }
      { const p = clipRange(outline, w, s, null); if (p.length) pieces.push(p); }
      const zonesNow = effectiveZones(w, nets, outline);
      wms.push({ w, outline, pieces, height: h, length, openings: oms, zones: zonesNow });
      // Solids: full-height pieces between openings, parts below and above each opening.
      if (solidShow(w.phase)) {
        const solidOps = oms.filter((om) => solidShow(om.o.phase));
        const prims: BPrim[] = [];
        const side = { n, L: w.left.color, R: w.right.color };
        // 4.0: textured faces (finishes edited in 4.0). 3.0 finishes keep their plain colours.
        // A pattern moved by the user starts at the face's left edge (see patternAnchor); others keep the world anchor.
        const anchor = <F extends FinishLike>(f: F, side: 'L' | 'R'): F => (f.ox === undefined && f.oy === undefined ? f : { ...f, ...patternAnchor(f, faceFrame(outline, w, side).a0, z) });
        const sideTex = isRich(w.left) || isRich(w.right) ? { n, ...(isRich(w.left) ? { L: anchor(w.left, 'L') } : {}), ...(isRich(w.right) ? { R: anchor(w.right, 'R') } : {}) } : undefined;
        for (const [q, f, tex] of [[n, w.left, sideTex?.L], [mul(n, -1), w.right, sideTex?.R]] as const) { const o = mul(q, w.thickness / 2); skins.push({ a: add(w.a, o), b: add(w.b, o), n: q, color: f.color, ...(tex ? { tex } : {}) }); }
        const holes: HoleSpan[] = solidOps.map((om) => ({ s0: om.s0, s1: om.s1, o: om.o }));
        const cells = wallCells(h, holes, w.thickness);
        const put = (c: Cell, to: BPrim[]) => {
          let poly = clipRange(outline, w, c.s0, c.s1);
          if (c.tr && poly.length) { poly = clipHalfPlane(poly, add(w.a, mul(n, c.tr[0])), n); if (poly.length) poly = clipHalfPlane(poly, add(w.a, mul(n, c.tr[1])), mul(n, -1)); }
          if (poly.length < 3) return;
          const sa = c.s0 ?? 0, sb = c.s1 ?? length;
          to.push({ t: 'prism', poly, z0: zPair(w.a, u, sa, sb, z + c.b0, z + c.b1), z1: zPair(w.a, u, sa, sb, z + c.t0, z + c.t1), color: w.core, role: 'wall', side, ...(sideTex ? { sideTex } : {}) });
        };
        const hollow = pocketCells(cells, w, solidOps.map((om) => om.o), length);
        for (const c of hollow) put(c, prims);
        const view: BPrim[] | undefined = hollow === cells ? undefined : [];
        if (view) for (const c of cells) put(c, view);
        // 4.0: partial finishes (zones): thin layers on the face, cut around the openings like the wall itself.
        const zones = zonesNow;
        zones.forEach((zn, zi) => {
          const face = faceRange(outline, w, zn.side);
          const k = zones.filter((q, j) => j < zi && q.side === zn.side).length;
          const a0 = w.thickness / 2, a1 = w.thickness / 2 + 4 + 2 * k;
          const tr: [number, number] = zn.side === 'L' ? [a0, a1] : [-a1, -a0];
          const fin: FinishLike = anchor({ ...zn.finish, v: 4 }, zn.side);
          for (const c of zoneRects(zn, face, h, holes, w.thickness)) {
            const sa = c.s0!, sb = c.s1!;
            const pr: BPrim = { t: 'prism', poly: rectPoly(w.a, u, n, sa, sb, tr[0], tr[1]), z0: zPair(w.a, u, sa, sb, z + c.b0, z + c.b1), z1: zPair(w.a, u, sa, sb, z + c.t0, z + c.t1), color: zn.finish.color, role: 'finish', tex: fin };
            prims.push(pr);
            view?.push(pr);
          }
        });
        solids.push({ id: w.id, type: 'wall', levelId: L, phase: w.phase, prims, ...(view ? { view } : {}) });
        for (const om of solidOps) solids.push({ id: om.o.id, type: 'opening', levelId: L, phase: om.o.phase, prims: openingSolids(om, z, w.thickness) });
      }
    }

    // Rooms
    const rms: RoomModel[] = [];
    for (const room of d.rooms.filter((r) => r.levelId === L && roomInState(r, state, ren) && shownEl(d, r))) {
      const net = nets.has(room.id) ? nets.get(room.id)! : roomNet(room, faces);
      if (!net) { warnings.push({ id: room.id, msg: `החדר "${room.name}" אינו סגור בקירות. סגרי את הקירות סביבו או שרטטי את גבולו ידנית.` }); rms.push({ room, net: null, area: 0, perimeter: 0, center: room.seed }); continue; }
      const area = polyArea(net);
      const center = labelPoint(net);
      rms.push({ room, net, area, perimeter: polylineLength(net, true), center });
      solids.push({ id: room.id, type: 'room', levelId: L, phase: 'existing', prims: [{ t: 'prism', poly: net, z0: flat(z), z1: flat(z + 6), color: room.floor.color, role: 'finish', floor: room.floor }] });
      const up = openAbove.get(L) ?? [];
      if (room.ceiling) solids.push({ id: room.id, type: 'ceiling', levelId: L, phase: 'existing', prims: cutOut(ceilingPrims(net, room.ceiling, z + level.ceilingHeight), up) });
      if (room.ceiling?.cove) {
        if (coveShape(net, room.ceiling.cove)) {
          solids.push({ id: room.id, type: 'ceiling', levelId: L, phase: 'existing', prims: cutOut(covePrims(net, room.ceiling, z + level.ceilingHeight), up), hang: true });
          lights.push(...coveLights(room, net, L, z + level.ceilingHeight));
        } else warnings.push({ id: room.id, msg: `"${room.name}": החדר קטן מדי לתקרה עם תאורה נסתרת.` });
      }
    }
    // 4.0: floor zones, a little above the room's finish.
    for (const fz of (d.floorZones ?? []).filter((x) => x.levelId === L && shownEl(d, x) && x.pts.length >= 3)) {
      solids.push({ id: fz.id, type: 'room', levelId: L, phase: 'existing', prims: [{ t: 'prism', poly: fz.pts, z0: flat(z + 6), z1: flat(z + 9), color: fz.floor.color, role: 'finish', floor: fz.floor }] });
    }
    const gross = grossOutlines(faces);
    const grossArea = gross.reduce((a, p) => a + polyArea(p), 0);

    // Slabs: automatic floor from the outline, plus drawn slabs.
    const rails: LevelModel['rails'] = [];
    const holes = [
      ...(stairHoles.get(L) ?? []),
      ...d.slabs.filter((s) => s.levelId === L && s.kind === 'void' && solidShow(s.phase) && s.pts.length >= 3).map((s) => s.pts),
    ];
    if (level.autoFloor) gross.forEach((g, i) => solids.push({ id: `auto-floor-${L}-${i}`, type: 'slab', levelId: L, phase: 'existing', prims: cutOut([{ t: 'prism', poly: g, holes: holesIn(holes, g), z0: flat(z - level.slabThickness), z1: flat(z), color: '#d9d6cf', role: 'slab', ...(levels.some((x) => x.elevation < z - 1) ? skinsOn(g, skins) : {}) }], overEdge(holes, g)) }));
    for (const s of d.slabs.filter((x) => x.levelId === L && x.kind !== 'void' && solidShow(x.phase) && x.pts.length >= 3 && shownEl(d, x))) {
      const [a, b] = levelSlabZ(s, level);
      const prims = cutOut([{ t: 'prism', poly: s.pts, holes: s.kind === 'floor' ? holesIn(holes, s.pts) : undefined, z0: flat(a), z1: flat(b), color: s.color, role: s.kind === 'ceiling' ? 'ceiling' : 'slab' }], s.kind === 'floor' ? overEdge(holes, s.pts) : []);
      const rail = s.rail && (s.railing > 0 || s.kind !== 'balcony') ? floorRails(s.pts, false, b, { ...s.rail, h: s.railing || s.rail.h }, nearWalls(wallsSolid, level)) : null;
      if (rail) rails.push(...rail.lines.map((l) => ({ ...l, id: s.id })));
      if (!rail && s.kind === 'balcony' && s.railing > 0) {
        const ring = [...s.pts, s.pts[0]];
        for (let i = 0; i + 1 < ring.length; i++) {
          const mid = v2((ring[i].x + ring[i + 1].x) / 2, (ring[i].y + ring[i + 1].y) / 2);
          if (wallsSolid.some((w) => closestOnSegment(mid, w.a, w.b).d < w.thickness / 2 + 60)) continue;
          for (const q of segmentQuads([ring[i], ring[i + 1]], 50)) prims.push({ t: 'prism', poly: q.quad, z0: flat(b), z1: flat(b + s.railing), color: '#a9cde0', role: 'railing' });
        }
      }
      solids.push({ id: s.id, type: s.kind === 'ceiling' ? 'ceiling' : 'slab', levelId: L, phase: s.phase, prims: rail ? [...prims, ...rail.o.prims] : prims, ...(rail ? { view: [...prims, ...rail.o.view], lofts: rail.o.lofts } : {}) });
    }
    // 6.1: a railing around an opening in the floor.
    for (const s of d.slabs.filter((x) => x.levelId === L && x.kind === 'void' && x.rail && solidShow(x.phase) && x.pts.length >= 3 && shownEl(d, x))) {
      const { o, lines } = floorRails(s.pts, true, z, s.rail!, nearWalls(wallsSolid, level));
      rails.push(...lines.map((l) => ({ ...l, id: s.id })));
      solids.push({ id: s.id, type: 'slab', levelId: L, phase: s.phase, ...o });
    }
    const roofsHere = d.roofs.filter((r) => r.levelId === L && solidShow(r.phase));
    if (level.autoCeiling && !roofsHere.length) {
      const top = z + level.ceilingHeight;
      const above = levels.some((x) => x.id !== L && x.elevation > z && Math.abs(x.elevation - x.slabThickness - top) < 30);
      if (!above) gross.forEach((g, i) => solids.push({ id: `auto-ceiling-${L}-${i}`, type: 'ceiling', levelId: L, phase: 'existing', prims: [{ t: 'prism', poly: g, z0: flat(top), z1: flat(top + level.slabThickness), color: '#e4e1da', role: 'ceiling', ...skinsOn(g, skins) }] }));
    }

    // Stairs
    const sts: LevelModel['stairs'] = [];
    for (const s of d.stairs.filter((x) => x.levelId === L && show(x.phase) && shownEl(d, x))) {
      const g = stairGeom(s);
      sts.push({ id: s.id, g });
      for (const e of g.errors) warnings.push({ id: s.id, msg: `מדרגות: ${e}` });
      if (solidShow(s.phase) && !g.errors.length) risers.push({ s, g, z, walls: nearWalls(wallsSolid, level) });
    }

    // Roofs
    const rfs: LevelModel['roofs'] = [];
    for (const r of d.roofs.filter((x) => x.levelId === L && show(x.phase) && shownEl(d, x))) {
      const g = roofGeom(r, z);
      rfs.push({ id: r.id, g });
      if (!solidShow(r.phase)) continue;
      solids.push({ id: r.id, type: 'roof', levelId: L, phase: r.phase, prims: g.prims.map((p) => roofPiece(r, p)), key: `${z}|${JSON.stringify(r)}` });
    }

    const furnShown = d.furniture.filter((x) => x.levelId === L && solidShow(x.phase) && shownEl(d, x));
    const furnFirst = solids.length;
    for (const f of furnShown) {
      solids.push({ id: f.id, type: 'furniture', levelId: L, phase: f.phase, prims: furnitureSolids(f, z) });
      const it = furn(f.kind);
      if (it.light && (f.light?.on ?? true)) lights.push(...lampsOfItem(f, it.light, z));
    }
    cutWorktops(furnShown, solids.slice(furnFirst), z);
    openFloors(solids.slice(levelFirst, furnFirst), (d.floorZones ?? []).filter((x) => x.levelId === L).map((x) => x.id), furnShown.flatMap((f) => (f.elev < 100 ? [sunkOutline(f)] : [])).filter((x) => x !== null), z, holes);
    for (const c of d.columns.filter((x) => x.levelId === L && solidShow(x.phase) && shownEl(d, x))) {
      const h = c.height ?? level.ceilingHeight;
      solids.push({ id: c.id, type: 'column', levelId: L, phase: c.phase, prims: [c.round ? { t: 'cyl', c: c.p, r: c.w / 2, z0: z, z1: z + h, color: c.color, role: 'column' } : { t: 'prism', poly: columnOutline(c), z0: flat(z), z1: flat(z + h), color: c.color, role: 'column' }] });
    }
    for (const b of d.beams.filter((x) => x.levelId === L && solidShow(x.phase) && shownEl(d, x))) {
      const q = segmentQuads([b.a, b.b], b.w)[0];
      if (!q) continue;
      const top = z + level.ceilingHeight;
      solids.push({ id: b.id, type: 'beam', levelId: L, phase: b.phase, prims: [{ t: 'prism', poly: q.quad, z0: flat(top - b.h), z1: flat(top), color: b.color, role: 'beam' }] });
    }

    levelModels.push({ level, walls: wms, faces, rooms: rms, gross, grossArea, netArea: rms.reduce((a, r) => a + r.area, 0), stairs: sts, rails, roofs: rfs });
  }
  // Stairs last: what they need depends on their own level and on the one they lead to.
  for (const { s, g, z, walls } of risers) {
    const up = levels.find((x) => x.id !== s.levelId && Math.abs(x.elevation - z - s.rise) < 30), own = levelModels.find((x) => x.level.id === s.levelId)!, on = levelModels.find((x) => x.level === up);
    const upper: StairPlace['upper'] = up && on ? { z: up.elevation, slab: up.slabThickness, walls: nearWalls(on.walls.filter((x) => solidShow(x.w.phase)).map((x) => x.w), up), floor: floorOf(d, on, solidShow, stairHoles.get(up.id) ?? []), starts: risers.flatMap((q) => (q.s.levelId === up.id && q.g.flights.length ? [[q.g.flights[0].at(0, -q.s.width / 2), q.g.flights[0].at(0, q.s.width / 2)] as [Vec2, Vec2]] : [])) } : null;
    const R = stairRails(s, g, { z, walls, upper }), light = stairLight(s, g, z, R.edges, lightColor(s.led?.temp));
    const body = [...stairBody(s, g, z, upper && s.cutUpper ? { z: upper.z, slab: upper.slab } : null, R.edges, goingOf(s)), ...light.prims];
    own.rails.push(...R.lines.map((l) => ({ ...l, id: s.id })));
    lights.push(...light.lights);
    solids.push({ id: s.id, type: 'stair', levelId: s.levelId, phase: s.phase, prims: [...body, ...R.own.prims], ...(R.own.prims.length ? { view: [...body, ...R.own.view], lofts: R.own.lofts } : {}) });
    if (!R.linesAbove.length || !up || !on) continue;
    on.rails.push(...R.linesAbove.map((l) => ({ ...l, id: s.id })));
    solids.push({ id: s.id, type: 'stair', levelId: up.id, phase: s.phase, ...R.above });
  }
  wallsUp(d, levelModels, solids);
  ceilingsEnd(solids);
  const m: BuildingModel = { levels: levelModels, solids, lights, warnings, state };
  cache = { parts, state, m };
  return m;
}

/** A point well inside a polygon for its label: the centroid when it is inside, else the middle of the widest horizontal run. */
export function labelPoint(pts: Vec2[]): Vec2 {
  const c = centroidOf(pts);
  if (pointInPoly(c, pts)) return c;
  let best: Vec2 | null = null, bestW = -1;
  const ys = pts.map((p) => p.y);
  const y0 = Math.min(...ys), y1 = Math.max(...ys);
  for (let i = 1; i < 12; i++) {
    const y = y0 + ((y1 - y0) * i) / 12;
    const xs: number[] = [];
    for (let j = 0; j < pts.length; j++) {
      const a = pts[j], b = pts[(j + 1) % pts.length];
      if ((a.y > y) !== (b.y > y)) xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) if (xs[k + 1] - xs[k] > bestW) { bestW = xs[k + 1] - xs[k]; best = v2((xs[k] + xs[k + 1]) / 2, y); }
  }
  return best ?? c;
}

function centroidOf(pts: Vec2[]): Vec2 {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const c = p.x * q.y - q.x * p.y;
    a += c; cx += (p.x + q.x) * c; cy += (p.y + q.y) * c;
  }
  if (Math.abs(a) < 1e-9) return pts[0];
  return v2(cx / (3 * a), cy / (3 * a));
}

/** Holes that lie inside a slab outline (by their first point). */
function holesIn(holes: Vec2[][], outline: Vec2[]): Vec2[][] | undefined {
  const inside = holes.filter((h) => h.every((p) => pointIn(p, outline)));
  return inside.length ? inside : undefined;
}
/** 6.1: holes that lie over the edge of a slab. */
const overEdge = (holes: Vec2[][], outline: Vec2[]) => holes.filter((h) => !h.every((p) => pointIn(p, outline)) && boxesMeet(h, outline));
function pointIn(p: Vec2, poly: Vec2[]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

export { dist, dot };
