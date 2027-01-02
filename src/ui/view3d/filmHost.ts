// 6.1: what a 3D view lends to its film: the camera, the doors, the neighbours and the light, put at any moment of it,
// for the preview and for the recording alike; afterwards the view is given back as it was.

import { useRef, useState } from 'react';
import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Place } from '../../building/walk';
import type { FilmStage } from '../../film/record';
import type { Shot } from '../../film/plan';
import type { FilmSource } from '../../film/source';
import type { EnvSettings, VizEngine } from '../../render6/engine';
import type { LensCamera } from '../../render6/lens';
import type { Live } from '../../render6/live';
import type { QualityMode } from '../../render6/quality';
import { surfacesOf } from '../../surface/store';
import { pause } from '../../render6/breath';
import { BY_HOUR } from './viz';

/** The parts of a view's state that a film uses. */
export interface FilmView { eng: VizEngine; persp: LensCamera; camera: THREE.Camera; controls: OrbitControls; tween: unknown; live: Live; render(): void; /** What the view does before every frame. */ before(): void }
export interface FilmHooks {
  /** What there is to film. */
  source(): FilmSource;
  /** Doors near someone who walks (null: nobody does). jump: one is there all at once. */
  doors?(dt: number, feet: Place[] | null, jump: boolean): void;
  /** The view belongs to the film: everything that is hidden while one works (floors, ceilings, roofs) is shown. */
  filming(on: boolean): void;
  /** Another quality for a while; null: the view's own. */
  hold(mode: QualityMode | null): void;
  /** Is anything still on its way: models, neighbours, joined parts? */
  calm(): boolean;
  roots(): THREE.Object3D[];
  /** The light of the project. */
  env(): Partial<EnvSettings>;
}

/** The vertical angle of an upright or a square film: what is seen in a wide one, turned into a tall picture. */
export const filmFov = (fov: number, aspect: number) => (aspect >= 1 ? fov : THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov / 2)) * aspect ** -0.8)));


export class FilmHost implements FilmStage {
  /** The view belongs to the film. */
  on = false;
  /** Someone is on foot: the camera may come close to walls and doors. */
  feet = false;
  /** The shape of the film's picture. */
  aspect = 16 / 9;
  /** Where that picture is in the view while it is looked at, as parts of it (left, top, width, height); null: it is the whole view. */
  seat: { x: number; y: number; w: number; h: number } | null = null;
  private readonly view: () => FilmView | null;
  private readonly hooks: FilmHooks;
  private old: { cam: THREE.Camera; pos: THREE.Vector3; q: THREE.Quaternion; fov: number; upright: boolean; target: THREE.Vector3; enabled: boolean } | null = null;
  private lit = false;
  /** What was asked of the view when its light was last measured. */
  private metered = -1; private timer = 0;

  constructor(view: () => FilmView | null, hooks: FilmHooks) { this.view = view; this.hooks = hooks; }

  get eng(): VizEngine { return this.view()!.eng; }
  source(): FilmSource { return this.hooks.source(); }

  begin() {
    const v = this.view();
    if (!v || this.on) return;
    this.hooks.filming(true);
    const { persp: p, controls } = v;
    this.old = { cam: v.camera, pos: p.position.clone(), q: p.quaternion.clone(), fov: p.fov, upright: p.upright, target: controls.target.clone(), enabled: controls.enabled };
    this.on = true;
    v.tween = null; v.camera = p; controls.object = p; controls.enabled = false;
    this.metered = -1;
    this.timer = window.setInterval(() => this.meter(), 150);
  }

  /** Is the film playing? (Then its light follows gently, otherwise a moment of it is shown at once as it will be.) */
  rolling = false;
  /** The light meter of the film's camera, for as long as it is only looked at: a recording measures for itself. */
  private meter() {
    const v = this.view(), { seat: s } = this;
    if (!v || !this.on || !s || v.eng.busy || !v.live.shown || v.live.asked === this.metered) return;
    this.metered = v.live.asked;
    if (Math.abs(v.eng.measureLight(s.x, s.y, s.w, s.h)) < 0.05 || this.rolling) return;
    v.eng.arrive();
    v.render();
  }

  place({ pose: { x, y, z, yaw, pitch }, fov, upright, feet }: Shot, dt: number, jump: boolean) {
    const v = this.view();
    if (!v || !this.on) return;
    // (In a recording there is nothing but the film's picture.)
    const { persp: p } = v, seat = v.eng.busy ? null : this.seat, c = Math.cos(pitch), tall = Math.tan(THREE.MathUtils.degToRad(filmFov(fov, this.aspect) / 2)) / (seat ? seat.h : 1);
    p.up.set(0, 0, 1);
    p.position.set(x, y, z);
    p.lookAt(x + c * Math.cos(yaw), y + c * Math.sin(yaw), z + Math.sin(pitch));
    p.upright = !!upright;
    p.fov = THREE.MathUtils.radToDeg(2 * Math.atan(tall));
    p.seat.x = seat ? 2 * seat.x + seat.w - 1 : 0; p.seat.y = seat ? 1 - 2 * seat.y - seat.h : 0;
    v.eng.finish.frame = seat;
    this.feet = !!feet;
    if (dt > 0 || jump) this.hooks.doors?.(dt, feet ?? null, jump);
    if (jump) v.eng.arrive();
    v.before();
    p.updateMatrixWorld();
  }

  hour(h: number | null) {
    const v = this.view();
    if (!v || (h === null && !this.lit)) return;
    this.lit = h !== null;
    v.eng.setEnv(h === null ? this.hooks.env() : { hour: h, ...BY_HOUR });
  }

  /** The view draws the moment that was put there. */
  draw() { this.view()?.render(); }

  /** The look of a level for a recording. Resolves when everything is shown in it; null gives the view its own look back. */
  async finest(mode: QualityMode | null): Promise<void> {
    this.hooks.hold(mode);
    if (!mode) return;
    const end = performance.now() + 120_000, here = () => { const v = this.view(); return !v || (v.eng.mode === mode && v.live.calm && this.hooks.calm()); };
    await pause(80);
    while (!here() && performance.now() < end) await pause(60);
    await surfacesOf(this.hooks.roots());
  }

  end() {
    const v = this.view(), { old } = this;
    if (!this.on) return;
    this.on = this.feet = this.rolling = false; this.old = null;
    window.clearInterval(this.timer);
    if (!v || !old) return;
    v.eng.photoLight = 0; v.eng.finish.frame = null;
    this.hour(null);
    const { persp: p } = v;
    p.position.copy(old.pos); p.quaternion.copy(old.q); p.fov = old.fov; p.upright = old.upright; p.seat.x = p.seat.y = 0; p.updateProjectionMatrix();
    v.camera = old.cam;
    v.controls.object = old.cam as THREE.PerspectiveCamera; v.controls.target.copy(old.target); v.controls.enabled = old.enabled;
    this.hooks.doors?.(0, null, true);
    this.hooks.filming(false);
    v.eng.arrive();
    if (old.enabled) v.controls.update();
    v.render();
  }
}

/** The film's host of a view, for as long as the view is there. */
export function useFilmHost(view: () => FilmView | null, hooks: FilmHooks): FilmHost {
  const now = useRef(hooks);
  now.current = hooks;
  const [host] = useState(() => new FilmHost(view, {
    source: () => now.current.source(), doors: (...a) => now.current.doors?.(...a), filming: (on) => now.current.filming(on), hold: (m) => now.current.hold(m),
    calm: () => now.current.calm(), roots: () => now.current.roots(), env: () => now.current.env(),
  }));
  return host;
}
