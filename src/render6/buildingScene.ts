// 6.0: the building model as a scene for the visualisation engine. The same solids as the plan and the sections are
// used (walls with real holes, openings, slabs, roofs); furniture may be shown with its detailed model, which fills
// exactly the item's box at the item's position. Windows add soft sky light into the rooms behind them.

import * as THREE from 'three';
import type { BuildingData, Furniture } from '../building/types';
import type { BSolid, BuildingModel } from '../building/model';
import { solidGroup } from '../building/three';
import { openingDef } from '../building/openings';
import { pointInPoly } from '../site/poly';
import { v2 } from '../geometry/vec';
import { detailGroup } from './models';
import type { WindowLight } from './engine';

export interface SceneOpts {
  /** Detailed furniture models (high and professional quality). */
  detail: boolean;
  /** Curtains move gently (wind). */
  wind: boolean;
  /** Changes when textures are drawn at another size (cache key). */
  texKey: string;
}

/** One 3D group per solid. Furniture gets its detailed model when asked and possible. */
export function solidObject(d: BuildingData, s: BSolid, o: SceneOpts): THREE.Object3D {
  if (o.detail && s.type === 'furniture') {
    const f = furnById(d, s.id);
    if (f) {
      const lz = d.levels.find((l) => l.id === f.levelId)?.elevation ?? 0;
      const g = detailGroup(f, s, lz, o);
      if (g) return g;
    }
  }
  return solidGroup(s);
}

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
