// 6.0: the building model as a scene for the visualisation engine. The same solids as the plan and the sections are
// used (walls with real holes, openings, slabs, roofs); furniture may be shown with its detailed model, which fills
// exactly the item's box at the item's position. Windows add soft sky light into the rooms behind them.

import * as THREE from 'three';
import type { BuildingData, Furniture } from '../building/types';
import type { BSolid, BuildingModel } from '../building/model';
import { inFinalLook, solidGroup } from '../building/three';
import { openAmount } from '../building/doors61';
import { openingDef } from '../building/openings';
import { pointInPoly } from '../site/poly';
import { v2 } from '../geometry/vec';
import { designOf } from '../library/designs';
import { linenReady } from '../library/cloth';
import { loadModels, viewLook } from '../library/store';
import { detailGroup } from './models';
import type { LampDef, WindowLight } from './engine';
import type { SpaceLevel } from './light/spaces';
import type { RoomsSource } from './light/rooms';
import { holesOf } from './groundHoles';

export interface SceneOpts {
  /** Detailed furniture models (high and professional quality). */
  detail: boolean;
  /** Curtains move gently (wind). */
  wind: boolean;
  /** Changes when textures are drawn at another size (cache key). */
  texKey: string;
  /** 6.1: make new objects and do not keep them. */
  fresh?: boolean;
  /** 6.1: the height of a cut view: what it passes through shows its section, the rest keeps its look. */
  cutZ?: number;
  /** 6.1: lamps that are switched off as a group (see darkLamps): they are shown unlit. */
  dark?: Set<string>;
}

/**
 * 6.1: the same solids for the professional render: detailed furniture, relief and fine textures, whatever the working
 * quality of the view is. The view itself is not touched. Works in short steps, so the page keeps answering.
 */
export async function finalObjects(d: BuildingData, solids: BSolid[], cutZ?: number, dark?: Set<string>): Promise<THREE.Object3D[]> {
  const out: THREE.Object3D[] = [];
  // The models of the furniture with their finest pictures. What cannot come (no network) is drawn from its blocks.
  await Promise.all([loadModels(modelsIn(d, solids), 'full'), hasBed(d) ? linenReady() : null]);
  let mark = performance.now();
  for (const s of solids) {
    out.push(inFinalLook(() => solidObject(d, s, { detail: true, wind: false, texKey: 'final', fresh: true, cutZ, dark })));
    if (performance.now() - mark > 40) { await new Promise((r) => { setTimeout(r, 0); }); mark = performance.now(); }
  }
  return out;
}

const hasBed = (d: BuildingData) => d.furniture.some((f) => f.kind.startsWith('bed-'));

/** The designs of the furniture among these solids. */
export function modelsIn(d: BuildingData, solids: BSolid[]): Set<string> {
  const ids = new Set<string>();
  for (const s of solids) { const x = s.type === 'furniture' ? furnById(d, s.id) : undefined, q = x && designOf(x); if (q) ids.add(q.id); }
  return ids;
}

/** Before a picture is taken: brings the detailed models of the furniture, for a few seconds at most (what does not come is drawn from its blocks). */
export async function modelsReady(d: BuildingData, ms = 10_000): Promise<void> {
  const ids = new Set(d.furniture.flatMap((f) => designOf(f)?.id ?? []));
  if (ids.size) await Promise.race([Promise.all([loadModels(ids, viewLook()), hasBed(d) ? linenReady() : null]), new Promise((r) => { setTimeout(r, ms); })]);
}

/** How the pictures of sheets and previews draw items that have a design (null: the item is drawn as it always was). */
export const pictureSolid = (d: BuildingData) => (s: BSolid): THREE.Object3D | null => {
  const f = s.type === 'furniture' ? furnById(d, s.id) : undefined;
  return f && designOf(f) ? solidObject(d, s, { detail: true, wind: false, texKey: 'picture' }) : null;
};

/** One 3D group per solid. Furniture gets its detailed model when asked and possible; a design is always shown as it is. */
export function solidObject(d: BuildingData, s: BSolid, o: SceneOpts): THREE.Object3D {
  if (s.type === 'furniture') {
    const own = furnById(d, s.id), off = o.dark?.has(s.id), f = own && off ? unlit(own) : own;
    if (off) s = unlitSolid(s);
    if (f && (o.detail || f.model)) {
      const lz = d.levels.find((l) => l.id === f.levelId)?.elevation ?? 0;
      const g = o.cutZ !== undefined && lz + f.elev + f.h > o.cutZ + 1 ? null : detailGroup(f, s, lz, { ...o, simple: !o.detail });
      if (g) return g;
    }
  }
  return solidGroup(s);
}

const offItems = new WeakMap<Furniture, Furniture>(), offSolids = new WeakMap<BSolid, BSolid>();
/** The same lamp, switched off. */
function unlit(f: Furniture): Furniture { const have = offItems.get(f), x = have ?? { ...f, light: { dim: 1, temp: 'warm', ...f.light, on: false } }; if (!have) offItems.set(f, x); return x; }
function unlitSolid(s: BSolid): BSolid { const have = offSolids.get(s), x: BSolid = have ?? { ...s, prims: s.prims.map((p) => (p.role === 'lamp' ? { ...p, role: 'furniture', color: '#d9d5cc' } : p)) }; if (!have) offSolids.set(s, x); return x; }

const furnIndex = new WeakMap<BuildingData, Map<string, Furniture>>();
function furnById(d: BuildingData, id: string): Furniture | undefined {
  let m = furnIndex.get(d);
  if (!m) { m = new Map(d.furniture.map((f) => [f.id, f])); furnIndex.set(d, m); }
  return m.get(id);
}

/**
 * Glazed openings as window lights: a soft rectangle of sky light on the inner face of the wall, facing into the room.
 * The inner side is the side where a room is. Openings with rooms on both sides (inner windows) are left out.
 */
export function windowLights(m: BuildingModel, levels: Set<string> | null): WindowLight[] {
  const out: WindowLight[] = [];
  for (const lm of m.levels) {
    if (levels && !levels.has(lm.level.id)) continue;
    const rooms = lm.rooms.filter((r) => r.net && r.net.length >= 3).map((r) => r.net!);
    if (!rooms.length) continue;
    const inRoom = (x: number, y: number) => rooms.some((p) => pointInPoly(v2(x, y), p));
    for (const wm of lm.walls) {
      const t = wm.w.thickness;
      for (const om of wm.openings) {
        const def = openingDef(om.o.kind);
        if (!def.glass || om.o.variant === 'passage' || om.o.variant === 'niche') continue;
        const mid = (om.s0 + om.s1) / 2;
        const cx = wm.w.a.x + om.u.x * mid, cy = wm.w.a.y + om.u.y * mid;
        const off = t / 2 + 350;
        const L = inRoom(cx + om.n.x * off, cy + om.n.y * off), R = inRoom(cx - om.n.x * off, cy - om.n.y * off);
        if (L === R) continue;
        const sg = L ? 1 : -1;
        const fw = om.o.frameW ?? 50;
        const z = lm.level.elevation + om.o.sill + om.o.height / 2;
        const glassK = om.o.glassType === 'tinted' ? 0.45 : om.o.glassType === 'reflective' ? 0.5 : om.o.glassType === 'frosted' ? 0.8 : 1;
        out.push({
          c: new THREE.Vector3(cx + om.n.x * sg * (t / 2 + 15), cy + om.n.y * sg * (t / 2 + 15), z),
          n: new THREE.Vector3(om.n.x * sg, om.n.y * sg, 0),
          w: Math.max(100, om.s1 - om.s0 - 2 * fw) * Math.sqrt(glassK),
          h: Math.max(100, om.o.height - 2 * fw) * Math.sqrt(glassK),
        });
      }
    }
  }
  return out;
}

/** Room labels for the dollhouse view: name and area at the room's centre, at its floor level. */
export function roomLabels(m: BuildingModel, levels: Set<string> | null): { id: string; name: string; area: number; p: THREE.Vector3 }[] {
  const out: { id: string; name: string; area: number; p: THREE.Vector3 }[] = [];
  for (const lm of m.levels) {
    if (levels && !levels.has(lm.level.id)) continue;
    for (const r of lm.rooms) {
      if (!r.net || r.area < 1) continue;
      out.push({ id: r.room.id, name: r.room.name, area: r.area / 1e6, p: new THREE.Vector3(r.center.x, r.center.y, lm.level.elevation + 1300) });
    }
  }
  return out;
}

/**
 * Is a point inside a room of a level and how far it may move: used by the walkthrough to stop at walls.
 * Returns the walls of the level as segments with their half thickness.
 */
export function wallSegments(m: BuildingModel, levelId: string): { a: THREE.Vector2; b: THREE.Vector2; r: number; holes: [number, number][] }[] {
  const lm = m.levels.find((l) => l.level.id === levelId);
  if (!lm) return [];
  return lm.walls.map((wm) => ({
    a: new THREE.Vector2(wm.w.a.x, wm.w.a.y),
    b: new THREE.Vector2(wm.w.b.x, wm.w.b.y),
    r: wm.w.thickness / 2,
    // Doors, passages and glass doors down to the floor can be walked through (as if open); windows cannot.
    holes: wm.openings.filter((om) => om.o.sill < 150 && om.o.height > 1800 && (openingDef(om.o.kind).door || om.o.kind === 'vitrine' || om.o.variant === 'passage')).map((om) => [om.s0, om.s1] as [number, number]),
  }));
}

/** 1 when a point is inside a room (between its floor and its ceiling), else 0: inside, less sky light reaches. */
export function interiorAt(m: BuildingModel, p: THREE.Vector3): number {
  for (const lm of m.levels) {
    const z0 = lm.level.elevation, z1 = z0 + lm.level.ceilingHeight;
    if (p.z < z0 - 50 || p.z > z1 + 50) continue;
    for (const r of lm.rooms) if (r.net && r.net.length >= 3 && pointInPoly(v2(p.x, p.y), r.net)) return 1;
  }
  return 0;
}

/** 6.1: the shown levels as the light in the rooms needs them (render6/light/spaces.ts): walls, rooms and open ways between rooms. */
export function spaceLevels(m: BuildingModel, levels: Set<string> | null): SpaceLevel[] {
  return m.levels.filter((lm) => !levels || levels.has(lm.level.id)).map((lm) => ({
    z: lm.level.elevation, h: lm.level.ceilingHeight,
    walls: lm.walls.map((wm) => ({ poly: wm.outline, a: wm.w.a, b: wm.w.b })),
    rooms: lm.rooms.filter((r) => r.net && r.net.length >= 3).map((r) => r.net!),
    gates: lm.walls.flatMap((wm) => wm.openings.filter((om) => om.o.variant !== 'niche' && (om.o.variant === 'passage' || (om.o.sill < 400 && openAmount(om.o, om.def) > 0.2))).map((om) => {
      const mid = (om.s0 + om.s1) / 2;
      return { c: v2(wm.w.a.x + om.u.x * mid, wm.w.a.y + om.u.y * mid), u: om.u, n: om.n, hw: (om.s1 - om.s0) / 2, t: wm.w.thickness / 2 };
    })),
  }));
}

/** 6.1: what the light in the rooms is worked out from: the solids that are shown, and the ground around them. */
export function roomsSource(d: BuildingData, m: BuildingModel, solids: BSolid[], levels: Set<string> | null): RoomsSource {
  const cloth = new Set(d.furniture.flatMap((f) => (f.kind.startsWith('curtain') ? [f.id] : []))), list = spaceLevels(m, levels);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of list) for (const w of l.walls) for (const p of w.poly) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  if (!(x1 > x0)) x0 = y0 = x1 = y1 = 0;
  return {
    solids, levels: list, lamps: new Set(m.lights.flatMap((l) => (l.shaded ? [] : [l.item ?? l.id]))), soft: (id) => cloth.has(id),
    ground: { z: d.groundLevel, x0, y0, x1, y1, below: list.some((l) => l.z < d.groundLevel - 500), holes: holesOf(d) },
  };
}

/** 6.1: the lamps that are off because all lamps inside the rooms, or all those outside, are switched off (fire burns on). */
export function darkLamps(m: BuildingModel, inside: boolean, outside: boolean): Set<string> {
  const off = new Set<string>();
  if (inside && outside) return off;
  for (const l of m.lights) {
    if (l.fire) continue;
    const lm = m.levels.find((x) => x.level.id === l.levelId), p = v2(l.x, l.y);
    if (lm?.rooms.some((r) => r.net && r.net.length >= 3 && pointInPoly(p, r.net)) ? !inside : !outside) off.add(l.item ?? l.id);
  }
  return off;
}

/** The light fittings of the shown levels, for the engine. dark: those that are switched off as a group. */
export function lampDefs(m: BuildingModel, levels: Set<string> | null, dark?: Set<string>): LampDef[] {
  return m.lights
    .filter((l) => !l.decorative && (!levels || levels.has(l.levelId)) && !dark?.has(l.item ?? l.id))
    .map((l) => ({ x: l.x, y: l.y, z: l.z, color: l.color, power: l.power, type: l.type, id: l.id, ...(l.range ? { range: l.range } : {}), ...(l.half ? { half: l.half } : {}), ...(l.fire ? { fire: true } : {}), ...(l.body !== undefined ? { body: l.body } : {}), ...(l.dir ? { dir: l.dir } : {}), ...(l.cone ? { cone: l.cone } : {}), ...(l.item ? { item: l.item } : {}), ...(l.shaded ? { shaded: true } : {}), ...(l.within ? { within: l.within } : {}) }));
}

/**
 * The walkthrough's step against the walls: from p, a move by (dx, dy) that stops at walls (a body radius of
 * `body` mm) and slides along them. Doorways and glass doors down to the floor let the walker through.
 */
export function walkStep(segs: ReturnType<typeof wallSegments>, p: THREE.Vector2, dx: number, dy: number, body = 260): THREE.Vector2 {
  const blocked = (x: number, y: number) => {
    for (const s of segs) {
      const ex = s.b.x - s.a.x, ey = s.b.y - s.a.y, L = Math.hypot(ex, ey);
      if (L < 1) continue;
      const ux = ex / L, uy = ey / L;
      const t = (x - s.a.x) * ux + (y - s.a.y) * uy;
      if (t < -body || t > L + body) continue;
      const tc = Math.max(0, Math.min(L, t));
      const dist = Math.hypot(x - (s.a.x + ux * tc), y - (s.a.y + uy * tc));
      if (dist >= s.r + body) continue;
      // Inside a doorway (with room for the body on both sides): free.
      if (s.holes.some(([h0, h1]) => t > h0 + body * 0.6 && t < h1 - body * 0.6)) continue;
      return true;
    }
    return false;
  };
  if (!blocked(p.x + dx, p.y + dy)) return new THREE.Vector2(p.x + dx, p.y + dy);
  if (!blocked(p.x + dx, p.y)) return new THREE.Vector2(p.x + dx, p.y);
  if (!blocked(p.x, p.y + dy)) return new THREE.Vector2(p.x, p.y + dy);
  return p.clone();
}
