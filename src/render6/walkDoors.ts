// 6.1: doors that open by themselves for whoever walks through the house, and close again behind them. Only the picture
// changes: the project's doors stay as they were set.

import * as THREE from 'three';
import type { BSolid, BuildingModel, OpeningModel } from '../building/model';
import type { BuildingData } from '../building/types';
import { openAmount } from '../building/doors61';
import { openingSolids } from '../building/openingSolids';
import type { Place, WalkDoor } from '../building/walk';
import type { Batcher } from './batch';
import { solidObject, type SceneOpts } from './buildingScene';

/** How long a door takes to open, and how long it stays open when nobody is there, seconds. */
const TIME = 0.75, STAY = 1.1;
/** A door in motion is drawn in this many positions (each is kept, so opening it again costs nothing). */
const STEPS = 20;

interface Door { d: WalkDoor; om: OpeningModel; levelId: string; z: number; /** As the project has it. */ from: number; /** 0 … 1 on the way to fully open. */ at: number; drawn: number; idle: number; wanted: boolean; group: THREE.Object3D | null }

/** Does the way from a to b lead through the door? */
export function leadsThrough(o: WalkDoor, a: Place, b: Place): boolean {
  if (Math.abs(a.z - o.z) > 900) return false;
  const da = (a.x - o.c.x) * o.n.x + (a.y - o.c.y) * o.n.y, db = (b.x - o.c.x) * o.n.x + (b.y - o.c.y) * o.n.y;
  if (da > 0 === db > 0 || da === db) return false;
  const k = da / (da - db), x = a.x + (b.x - a.x) * k - o.c.x, y = a.y + (b.y - a.y) * k - o.c.y;
  return Math.hypot(x, y) < o.hw + 120;
}

export class WalkDoors {
  /** The doors in motion; the view adds this group to its scene. */
  readonly group = new THREE.Group();
  private readonly batcher: Batcher;
  private readonly content: THREE.Object3D;
  private doors: Door[] = [];
  private model: BuildingModel | null = null;

  constructor(batcher: Batcher, content: THREE.Object3D) { this.batcher = batcher; this.content = content; }

  /** The doors of this model (those that stood open for the walker before stay open). */
  private take(m: BuildingModel, list: WalkDoor[]) {
    const old = new Map(this.doors.map((x) => [x.d.id, x]));
    this.doors = [];
    for (const d of list) {
      const lm = m.levels.find((l) => l.level.id === d.levelId);
      for (const wm of lm?.walls ?? []) for (const om of wm.openings) if (om.o.id === d.id) {
        this.doors.push({ d, om, levelId: d.levelId, z: lm!.level.elevation, from: openAmount(om.o, om.def), at: old.get(d.id)?.at ?? 0, drawn: -1, idle: 0, wanted: false, group: null });
      }
    }
    this.model = m;
  }

  /**
   * The next moment. ahead: where the walker is now and will be in the next second or so. True: the picture changed.
   */
  frame(dt: number, data: BuildingData, m: BuildingModel, list: WalkDoor[], ahead: Place[], o: SceneOpts): boolean {
    if (this.model !== m) { this.clear(); this.take(m, list); }
    let changed = false;
    const me = ahead[0];
    for (const x of this.doors) {
      const { d } = x, near = Math.hypot(me.x - d.c.x, me.y - d.c.y) < d.hw + 300 && Math.abs(me.z - d.z) < 900;
      if (near || ahead.some((p, i) => i > 0 && leadsThrough(d, ahead[i - 1], p))) { x.wanted = true; x.idle = 0; } else if (x.wanted && (x.idle += dt) > STAY) x.wanted = false;
      const goal = x.wanted ? 1 : 0;
      if (x.at === goal && x.drawn >= 0) continue;
      if (x.at === 0 && !goal) continue;
      x.at = goal ? Math.min(1, x.at + dt / TIME) : Math.max(0, x.at - dt / TIME);
      changed = this.draw(x, data, o) || changed;
    }
    return changed;
  }

  /** How many stand open for the walker now. */
  get open() { return this.doors.filter((x) => x.at > 0.5).length; }

  /** Still moving, or open? */
  get busy() { return this.doors.some((x) => x.at > 0); }

  private draw(x: Door, data: BuildingData, o: SceneOpts): boolean {
    const e = x.at * x.at * (3 - 2 * x.at), step = Math.round(e * STEPS);
    if (step === x.drawn) return false;
    x.drawn = step;
    const own = this.content.children.find((g) => g.userData.id === x.d.id);
    if (x.group) { this.group.remove(x.group); x.group = null; }
    if (!step || !own) { x.drawn = -1; if (own) this.batcher.back(own); return true; }
    const open = x.from + (1 - x.from) * (step / STEPS), om = { ...x.om, o: { ...x.om.o, open } };
    const s: BSolid = { id: x.d.id, type: 'opening', levelId: x.levelId, phase: x.om.o.phase, prims: openingSolids(om, x.z, x.om.wall.thickness) };
    // (The view keeps every picture of an element by what it looks like; its own one stays in the building.)
    x.group = solidObject(data, s, o);
    if (x.group.parent !== this.group) this.group.add(x.group);
    this.batcher.lend(own);
    return true;
  }

  /** Everything as the project has it. */
  clear() {
    for (const x of this.doors) {
      if (x.group) this.group.remove(x.group);
      const own = this.content.children.find((g) => g.userData.id === x.d.id);
      if (own) this.batcher.back(own);
      x.group = null; x.drawn = -1;
    }
    this.group.clear();
    this.model = null;
  }
  /** The same, and forgets which doors stood open. */
  reset() { this.clear(); this.doors = []; }
}
