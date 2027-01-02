// 6.1: the walk in a 3D view: brings together the walker, the ways it can take, the guided tour and the doors that open
// for it, moves the camera, and tells the view's card where the walker is and what it is doing. It knows nothing of the
// screen: the view draws, fades and shows.

import * as THREE from 'three';
import type { Goal, Stand, TourPart } from '../../building/tour';
import type { Place, WalkWorld } from '../../building/walk';
import { Walker } from '../../building/walker';

/** What the walker is busy with. */
export interface WalkTask { kind: 'go' | 'tour'; name: string; /** Which stop of how many. */ n?: number; of?: number; paused?: boolean }
/** Where the walker is; spot: what part of the outside. In a site: what the place is called, and its height (to 5 cm). */
export interface Here { levelId: string | null; roomId: string | null; spot?: 'garden' | 'street' | 'around'; name?: string; z?: number }
export interface WalkNews extends Here { task: WalkTask | null }

/** What there is to walk in: a building, or a site. */
export interface WalkSource {
  world(): WalkWorld;
  stand(g: Goal): Stand | null;
  tour(): TourPart[];
  where(p: Place): Here;
}

interface Hooks {
  camera: THREE.PerspectiveCamera;
  /** Draws the view again. */
  draw(): void;
  news(n: WalkNews): void;
  /** Darkens the picture, calls fn, and lights it again. */
  fade(fn: () => void): void;
  /** The walker moved (for the small map). */
  moved(who: Walker): void;
  /** It is at another place all at once. */
  arrive(): void;
  /** Doors near the walker. True: the picture changed. */
  doors?(dt: number, world: WalkWorld, ahead: Place[]): boolean;
}

export const lookAngles = (from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): [number, number] => [Math.atan2(to.y - from.y, to.x - from.x), Math.atan2(to.z - from.z, Math.hypot(to.x - from.x, to.y - from.y))];
const point = ([x, y, z]: readonly [number, number, number]) => ({ x, y, z });

export class WalkControl {
  on = false;
  readonly who = new Walker();
  source: WalkSource | null = null;
  private readonly h: Hooks;
  private tour: { parts: TourPart[]; part: number; of: number } | null = null;
  private goal = '';
  private told = '';
  private asked = 0;
  private readonly to = new THREE.Vector3();

  constructor(h: Hooks) { this.h = h; this.who.onEnd = () => this.arrived(); }

  /** Starts at a saved view exactly, else at the first of the goals where one can stand. */
  begin(at: { pos: Place; target: Place } | Goal[]) {
    this.stop();
    this.on = true;
    const { who } = this, w = (who.world = this.source!.world());
    if (Array.isArray(at)) {
      let s: Stand | null = null;
      for (const g of at) if ((s = this.source!.stand(g))) break;
      if (s) this.put(s); else { const [x0, y0, x1] = w.bounds, p = w.near((x0 + x1) / 2, y0 + 9000, 0, 9000) ?? { x: 0, y: 0, z: 0 }; who.place({ x: p.x, y: p.y, z: p.z + who.eye }, Math.PI / 2, -0.05); }
    } else who.place(at.pos, ...lookAngles(at.pos, at.target));
    this.h.arrive();
    this.show();
  }
  /** Stands at a place at once. */
  private put(s: Stand) { const eyes = { ...s.place, z: s.place.z + this.who.eye }; this.who.place(eyes, ...lookAngles(eyes, point(s.look))); this.h.arrive(); }

  end() { this.stop(); this.on = false; this.who.keys.clear(); this.told = ''; }

  /** The project changed. */
  renew() { if (this.on && this.source) this.who.world = this.source.world(); }

  /** Puts the camera where the walker's eyes are. */
  show() {
    const p = this.who.pose, c = this.h.camera;
    c.position.set(p.x, p.y, p.z);
    c.lookAt(this.to.set(p.x + Math.cos(p.pitch) * Math.cos(p.yaw), p.y + Math.cos(p.pitch) * Math.sin(p.yaw), p.z + Math.sin(p.pitch)));
    this.h.moved(this.who);
    this.h.draw();
  }

  /** The next moment. */
  frame(dt: number, now: number) {
    if (!this.on) return;
    const { who, h } = this, moved = who.frame(dt), swing = who.world && !who.fly ? h.doors?.(dt, who.world, who.ahead) : false;
    if (moved) this.show(); else if (swing) h.draw();
    if (now - this.asked > 140) { this.asked = now; this.tell(); }
  }

  /** Tells the card what is new. */
  private tell() {
    const { who, source } = this;
    if (!source) return;
    const at = source.where(who.feet), task = this.task, k = JSON.stringify([at, task]);
    if (k !== this.told) { this.told = k; this.h.news({ ...at, task }); }
  }

  get task(): WalkTask | null {
    const { who, tour } = this;
    if (tour) {
      const p = tour.parts[tour.part], i = Math.min(p.stops.length - 1, this.leg), before = tour.parts.slice(0, tour.part).reduce((s, x) => s + x.stops.length, 0);
      return { kind: 'tour', name: p.stops[i].name, n: before + i + 1, of: tour.of, paused: who.paused };
    }
    return who.path && this.goal ? { kind: 'go', name: this.goal } : null;
  }
  /** Which stop of the path one is at, or on the way to. */
  private get leg() { const { path, t } = this.who; if (!path || !this.tour) return 0; const m = path.marks, stops = this.tour.parts[this.tour.part].stops; let i = 0; while (i < m.length - 1 && t > m[i] + stops[i].stay + 0.8) i++; return i; }

  /** Walks to a goal; appears there where no way leads. */
  go(g: Goal) {
    const { who, source } = this, s = source?.stand(g);
    if (!s || !who.world) return false;
    this.stop();
    if (who.fly) who.land();
    const way = who.world.route(who.feet, s.place);
    if (way) { this.goal = g.name; who.go([{ way, look: s.look }]); } else this.h.fade(() => { this.put(s); this.show(); });
    this.tell();
    return true;
  }

  /** Walks to a place that was pointed at. False: no way leads there. */
  goTo(p: Place): boolean {
    const { who } = this, w = who.world, to = w?.near(p.x, p.y, p.z, 900);
    if (!w || !to) return false;
    if (Math.hypot(to.x - who.feet.x, to.y - who.feet.y) < 250) return true;
    this.stop();
    const way = w.route(who.feet, to);
    if (!way) return false;
    this.goal = '';
    who.go([{ way }]);
    return true;
  }

  /** The guided tour from the front of the house on. */
  startTour(): boolean {
    this.stop();
    const parts = this.source?.tour() ?? [];
    if (!parts.length) return false;
    if (this.who.fly) this.who.land();
    this.tour = { parts, part: -1, of: parts.reduce((s, p) => s + p.stops.length, 0) };
    this.part(0);
    return true;
  }
  private part(i: number, at = 0) {
    const { tour, who } = this;
    if (!tour) return;
    tour.part = i;
    const p = tour.parts[i];
    // (Until it is dark, one stands still.)
    who.paused = true;
    this.h.fade(() => {
      if (this.tour !== tour || tour.part !== i) return;
      this.put(p.from ?? p.stops[0]);
      who.go(p.legs);
      if (at && who.path) who.jump(who.path.marks[Math.min(at, p.legs.length - 1)]);
      this.show(); this.tell();
    });
  }
  private arrived() {
    const { tour } = this;
    this.goal = '';
    if (!tour) { this.tell(); return; }
    if (tour.part + 1 < tour.parts.length) this.part(tour.part + 1); else { this.tour = null; this.tell(); }
  }

  /** Straight to the end of the way, or to the next (or an earlier) stop of the tour. */
  skip(by = 1) {
    const { tour, who } = this, { path } = who;
    if (!path) return;
    const jump = (t: number) => this.h.fade(() => { if (who.path !== path) return; who.jump(t); this.h.arrive(); this.show(); this.tell(); });
    if (!tour) { jump(path.end); return; }
    const p = tour.parts[tour.part], i = this.leg, there = who.t >= path.marks[i] - 0.05, to = by > 0 ? (there ? i + 1 : i) : there && who.t < path.marks[i] + 1.5 ? i - 1 : i;
    if (to >= p.legs.length) { if (tour.part + 1 < tour.parts.length) this.part(tour.part + 1); else { this.tour = null; who.stop(); this.tell(); } return; }
    if (to < 0) { if (tour.part > 0) this.part(tour.part - 1, 1e9); return; }
    jump(path.marks[to]);
  }

  pause(on = !this.who.paused) { if (!this.who.path) return; this.who.paused = on; this.tell(); }

  /** Stands still where it is. */
  stop() { this.tour = null; this.goal = ''; this.who.paused = false; if (this.who.path) this.who.stop(); if (this.on && this.told) this.tell(); }
}
