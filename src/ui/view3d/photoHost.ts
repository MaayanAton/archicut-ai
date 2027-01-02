// 6.1: what a 3D view lends to the photo tab of the studio: its camera as the camera of a picture (a lens, upright
// lines, the frame beside the panel), the angles to take pictures from, small pictures of them, and the distance that is
// sharp. Afterwards the view is given back as it was.

import { useRef, useState } from 'react';
import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Point3 } from '../../film/air';
import type { Box } from '../../film/paint';
import type { Angles } from '../../photo/angles';
import { pause } from '../../render6/breath';
import type { VizEngine } from '../../render6/engine';
import { fovOfLens, lensMm, type LensCamera } from '../../render6/lens';
import type { RoomsSource } from '../../render6/light/rooms';
import type { Live } from '../../render6/live';
import type { SeatOrtho } from '../../render6/seatOrtho';
import { AROUND } from '../../render6/wideShadow';
import { usePro } from './proStore';
import type { WalkControl } from './walkControl';

/** The shape that the field of view of a saved angle is told for, whatever the shape of its picture. */
export const WIDE = 16 / 9;
/** The shortest and the longest lens, mm. */
export const MM: [number, number] = [12, 120];

/** Where a picture is taken from. */
export interface Pose {
  eye: Point3; target: Point3; mm: number; upright: boolean;
  /** Someone stands there (otherwise the camera goes around what it looks at). */
  foot: boolean;
  /** The house as the view shows it, without its ceilings, or also without its roof; missing: all of it. */
  open?: 'view' | 'open' | 'bare';
  /** Only the storeys up to this one. */
  upTo?: string;
  /** A parallel projection. */
  flat?: boolean;
}

/** The parts of a view's state that the photo tab uses. */
export interface PhotoView { eng: VizEngine; persp: LensCamera; ortho: SeatOrtho; camera: THREE.Camera; controls: OrbitControls; tween: unknown; live: Live; walk: WalkControl; content: THREE.Group; outside: { group: THREE.Group }; render(): void; before(): void }
export interface PhotoHooks {
  angles(): Angles;
  /** Puts the camera there, and shows the building as it is in reality (unless the pose says otherwise). */
  stand(p: Pose): void;
  /** The tab is open, or closed: the view makes room for it. */
  shooting(on: boolean): void;
  /** Darkens the picture, calls fn, and lights it again. */
  fade(fn: () => void): void;
  /** Is anything still on its way: models, neighbours, joined parts? */
  calm(): boolean;
  /** For small pictures of the whole house, or of it without its ceilings or roof: what is not in the view now, and what is but should not be; null: these cannot be made now. */
  lid(open: 'open' | 'bare' | undefined, upTo: string | undefined): Lid | null;
  /** The rooms have the light again that belongs to the house as the view shows it now. */
  light(): void;
  /** Takes something out of the view for a moment, or puts it back. */
  hide(o: THREE.Object3D, on: boolean): void;
  /** The height of the ground around. */
  ground(): number;
}

/** A house as a small picture wants it: what is added to the view and what is taken out of it, and the rooms whose light it needs (missing: that of the view will do). */
export interface Lid { more: THREE.Object3D[]; less: THREE.Object3D[]; rooms?: RoomsSource }

interface Old { fov: number }
/** The view before the first angle was chosen. */
interface Home { flat: boolean; pos: THREE.Vector3; target: THREE.Vector3; fov: number; zoom: number; walk: boolean; mm: number; upright: boolean }

const round = (v: THREE.Vector3): Point3 => [Math.round(v.x), Math.round(v.y), Math.round(v.z)];

export class PhotoHost {
  on = false;
  /** The lens, mm (of a camera with film 36 mm wide). */
  mm = 30;
  aspect = WIDE;
  /** A small picture is being taken: someone stands there (the camera comes near to walls), or not. */
  small: null | 'foot' | 'air' = null;
  /** The next click on the picture says what is sharp. */
  focusing: ((m: number) => void) | null = null;
  private box: Box | null = null; private size = { w: 1, h: 1 };
  private zoom = 1;
  private old: Old | null = null;
  /** A picture is being made with the view's own camera. */
  private held = false;
  /** Between two small pictures: the camera is where it was, and may be moved. */
  private between = false;
  /** Small pictures are being made: resolves when the view has its camera again. */
  private taking: Promise<void> | null = null;
  private home: Home | null = null;
  /** The light meter: what was asked of the view, and whether its rooms were still dark, when it last measured; the exposure found for each angle. */
  private metered = { asked: -1, dark: false }; private timer = 0; private found = new Map<string, number>();
  private readonly view: () => PhotoView | null;
  private readonly hooks: PhotoHooks;

  constructor(view: () => PhotoView | null, hooks: PhotoHooks) { this.view = view; this.hooks = hooks; }

  get eng(): VizEngine { return this.view()!.eng; }
  angles(): Angles { return this.hooks.angles(); }
  /** The view shows a parallel projection: there is no lens, and no place of the camera. */
  get flat(): boolean { const v = this.view(); return !!v && v.camera === v.ortho; }
  /** Someone stands at the camera. */
  get foot(): boolean { return !!this.view()?.walk.on; }
  get upright(): boolean { return !!this.view()?.persp.upright; }
  set upright(on: boolean) { const v = this.view(); if (v) { v.persp.upright = on; this.fit(); } }

  // ---------------------------------------------------------------- coming and going

  begin() {
    const v = this.view();
    if (!v || this.on) return;
    this.on = true;
    this.old = { fov: v.persp.fov };
    this.seen(v.persp.fov);
    this.hooks.shooting(true);
    this.metered.asked = -1;
    this.timer = window.setInterval(() => this.meter(), 150);
  }

  /** The light meter of the camera: measures what is in the frame whenever the view rests. True: the picture becomes another. */
  private meter(): boolean {
    const v = this.view(), { box: b, size: z, metered: m } = this;
    // (While small pictures are made, the rooms may have the light of the open house.)
    if (!v || !this.on || !b || v.eng.busy || !v.live.calm || this.taking) return false;
    const dark = v.eng.lighting;
    if (m.asked === v.live.asked && m.dark === dark) return false;
    m.asked = v.live.asked; m.dark = dark;
    if (Math.abs(v.eng.measureLight(b.x / z.w, b.y / z.h, b.w / z.w, b.h / z.h)) < 0.07) return false;
    v.live.request();
    return true;
  }

  /** The view gets its own camera back; if an angle was chosen, the view is the one it was before. */
  end() {
    const v = this.view(), { old } = this;
    if (!this.on) return;
    this.on = false; this.old = null; this.box = null; this.focusing = null; this.small = null;
    window.clearInterval(this.timer);
    this.hooks.shooting(false);
    if (!v || !old) { this.home = null; return; }
    const { persp: p, ortho: o } = v;
    v.eng.photoLight = 0; v.eng.finish.frame = null; v.eng.arrive();
    p.upright = false; p.seat.x = p.seat.y = 0; p.fov = old.fov; p.updateProjectionMatrix();
    o.seat.x = o.seat.y = 0; o.zoom /= this.zoom; this.zoom = 1; o.updateProjectionMatrix();
    this.back();
    v.render();
  }
  /** To the view as it was before the first angle was chosen. */
  back() {
    const v = this.view(), { home: h } = this;
    this.home = null;
    if (!v || !h) return;
    v.tween = null;
    this.hooks.stand({ eye: [h.pos.x, h.pos.y, h.pos.z], target: [h.target.x, h.target.y, h.target.z], mm: h.mm, upright: h.upright, foot: h.walk, open: 'view', flat: h.flat });
    if (h.flat) { v.ortho.zoom = h.zoom * this.zoom; v.ortho.updateProjectionMatrix(); }
    if (this.on) { if (this.old) this.old.fov = h.fov; this.mm = h.mm; v.persp.upright = h.upright; this.fit(); } else { v.persp.fov = h.fov; v.persp.updateProjectionMatrix(); }
    v.eng.arrive();
    v.render();
  }
  /** The view is moved by something else (a button for the directions, a saved camera): it is this one that stays. */
  leave() { this.home = null; }

  // ---------------------------------------------------------------- the lens and the frame

  /** The lens that shows in the picture what a whole view with this field of view (degrees, upright) shows. */
  seen(fov: number) {
    const v = this.view();
    if (!v) return;
    const { clientWidth: W, clientHeight: H } = v.eng.canvas, a = W && H ? W / H : WIDE, k = Math.tan(THREE.MathUtils.degToRad(fov / 2)) * Math.min(1, a / WIDE);
    this.mm = lensMm(THREE.MathUtils.radToDeg(2 * Math.atan(k)), WIDE);
    if (this.old) this.old.fov = fov;
    this.fit();
  }

  /** The frame lies there in the view (px), for a picture of this shape. */
  frame(box: Box, w: number, h: number, aspect: number) { this.box = box; this.size = { w, h }; this.aspect = aspect; this.fit(); }

  /** The camera of the view, so that the frame shows what the lens sees. */
  fit() {
    const v = this.view(), { box: b, size: { w, h } } = this;
    if (!v || !this.on || !b || (v.eng.busy && !this.between) || this.held) return;
    const { persp: p, ortho: o } = v, x = (2 * (b.x + b.w / 2)) / w - 1, y = 1 - (2 * (b.y + b.h / 2)) / h;
    p.fov = THREE.MathUtils.radToDeg(2 * Math.atan((Math.tan(THREE.MathUtils.degToRad(fovOfLens(this.mm, this.aspect) / 2)) * h) / b.h));
    p.seat.x = o.seat.x = x; p.seat.y = o.seat.y = y;
    v.eng.finish.frame = { x: b.x / w, y: b.y / h, w: b.w / w, h: b.h / h };
    p.updateProjectionMatrix();
    // (A parallel view: what the whole view showed is in the frame.)
    const k = Math.min(b.h / h, b.w / w);
    o.zoom *= k / this.zoom; this.zoom = k;
    o.updateProjectionMatrix();
    v.render();
  }

  /** Calls fn with the camera of the picture itself: without the view around it. */
  async framed<T>(fn: (cam: THREE.PerspectiveCamera | THREE.OrthographicCamera) => Promise<T>): Promise<T> {
    // (Small pictures stop at once for it.)
    this.held = true;
    await this.taking;
    const look = this.view()!.eng.finish, { frame } = look;
    look.frame = null;
    try { return await this.bare(fn); } finally { look.frame = frame; this.held = false; this.fit(); }
  }
  private async bare<T>(fn: (cam: THREE.PerspectiveCamera | THREE.OrthographicCamera) => Promise<T>): Promise<T> {
    const v = this.view()!, { persp: p, ortho: o } = v, A = this.aspect;
    if (v.camera !== o) {
      const keep = { fov: p.fov, x: p.seat.x, y: p.seat.y };
      p.fov = fovOfLens(this.mm, A); p.seat.x = p.seat.y = 0; p.updateProjectionMatrix();
      try { return await fn(p); } finally { p.fov = keep.fov; p.seat.x = keep.x; p.seat.y = keep.y; p.updateProjectionMatrix(); }
    }
    const keep = [o.left, o.right, o.top, o.bottom, o.seat.x, o.seat.y], b = this.box, part = b ? b.h / this.size.h : 1, half = ((o.top - o.bottom) / 2) * part;
    o.top = half; o.bottom = -half; o.right = half * A; o.left = -half * A; o.seat.x = o.seat.y = 0; o.updateProjectionMatrix();
    try { return await fn(o); } finally { [o.left, o.right, o.top, o.bottom, o.seat.x, o.seat.y] = keep; o.updateProjectionMatrix(); }
  }

  // ---------------------------------------------------------------- where the camera is

  /** To an angle (key: that of its small picture, which tells how much light it needs). */
  choose(a: Pose, then?: () => void, key = '') {
    const v = this.view();
    if (!v || !this.on) return;
    this.home ??= { flat: v.camera === v.ortho, pos: v.camera.position.clone(), target: v.walk.on ? this.ahead(v, 3000) : v.controls.target.clone(), fov: this.old!.fov, zoom: v.ortho.zoom / this.zoom, walk: v.walk.on, mm: this.mm, upright: v.persp.upright };
    const go = () => {
      if (!this.on) return;
      v.tween = null;
      this.hooks.stand(a);
      const { who } = v.walk;
      // One who takes pictures stands between the furniture, and keeps the camera at its height.
      if (v.walk.on) { who.things = false; who.eye = Math.max(200, Math.min(6000, a.eye[2] - who.feet.z)); }
      this.mm = Math.max(MM[0], Math.min(MM[1], a.mm));
      v.persp.upright = a.upright;
      this.fit();
      // (Not yet measured there: as the eye sees it. What was right in the sun is too much in a room.)
      v.eng.photoLight = this.found.get(key) ?? 0;
      v.eng.arrive();
      v.render();
      then?.();
    };
    // (In a tab that is not seen nothing needs to get dark first.)
    if (document.hidden) go(); else this.hooks.fade(go);
  }
  /** After choose(): when the view stands there, with everything that belongs to it. */
  async there(): Promise<void> {
    await pause(260);
    for (let i = 0; i < 200; i++) {
      const v = this.view();
      if (!v) return;
      if (!v.eng.busy && (document.hidden ? i > 2 : v.live.calm && this.hooks.calm())) break;
      await pause(120);
    }
    const v = this.view();
    // (Nobody sees the view of a hidden tab: it is drawn once all the same, for what is made on the way.)
    if (v && document.hidden) { v.before(); v.eng.render(); }
    await v?.eng.lightReady();
  }
  /** An angle was chosen: there is another view to go back to. */
  get away(): boolean { return !!this.home; }

  private ahead(v: PhotoView, by: number) { return v.persp.position.clone().addScaledVector(v.persp.aim(), by); }

  /** The camera as it is now. */
  pose(): Pose | null {
    const v = this.view();
    if (!v || v.camera === v.ortho) return null;
    const foot = v.walk.on;
    return { eye: round(v.persp.position), target: round(foot ? this.ahead(v, 3000) : v.controls.target), mm: this.mm, upright: v.persp.upright, foot };
  }

  /** A step of the camera, mm: to its right, ahead, and up. */
  step(right: number, ahead: number, up: number) {
    const v = this.view();
    if (!v || !this.on) return;
    v.tween = null;
    const { who } = v.walk, cam = v.camera;
    if (v.walk.on) {
      v.walk.stop();
      const c = Math.cos(who.yaw), s = Math.sin(who.yaw), q = who.world && (right || ahead) ? who.world.step(who.feet, c * ahead + s * right, s * ahead - c * right, false) : who.feet;
      const eye = Math.max(150, Math.min(8000, who.eye + up));
      who.place({ x: q.x, y: q.y, z: q.z + eye }, who.yaw, who.pitch);
      who.feet = { ...q }; who.eye = eye;
      v.walk.show();
      return;
    }
    const f = cam.getWorldDirection(new THREE.Vector3()).setZ(0);
    if (f.lengthSq() < 1e-6) f.set(0, 1, 0).applyQuaternion(cam.quaternion).setZ(0);
    f.normalize();
    const by = new THREE.Vector3(f.y * right + f.x * ahead, -f.x * right + f.y * ahead, up);
    cam.position.add(by);
    // (Up and down the camera keeps looking at the same place.)
    v.controls.target.add(by.setZ(0));
    v.controls.update();
    v.render();
  }
  /** Height of the camera over the floor or the ground below it, mm. */
  get height(): number {
    const v = this.view();
    if (!v) return 0;
    return v.walk.on ? v.walk.who.eyes - v.walk.who.feet.z : v.persp.position.z - this.hooks.ground();
  }

  // ---------------------------------------------------------------- what is sharp

  /** How far in front of the camera the thing is that is seen there (x, y: parts of the view), m; null: the sky. */
  sharpAt(x: number, y: number): number | null {
    const v = this.view();
    if (!v) return null;
    const ray = new THREE.Raycaster(), cam = v.camera;
    ray.layers.enable(AROUND);
    cam.updateMatrixWorld();
    ray.setFromCamera(new THREE.Vector2(2 * x - 1, 1 - 2 * y), cam);
    const hit = ray.intersectObjects([v.content, v.outside.group], true).find((h) => !h.object.userData.mark)?.point;
    const { origin: o, direction: d } = ray.ray, down = d.z < -1e-3 ? (this.hooks.ground() - o.z) / d.z : Infinity, p = hit && hit.distanceTo(o) < down ? hit : Number.isFinite(down) && down > 0 ? o.clone().addScaledVector(d, down) : null;
    return p && -p.applyMatrix4(cam.matrixWorldInverse).z / 1000;
  }
  /** A click on the view (px of the page). True: it was meant for the picture. */
  click(ev: { clientX: number; clientY: number }): boolean {
    const v = this.view(), f = this.focusing;
    if (!v || !this.on || !f) return false;
    const r = v.eng.canvas.getBoundingClientRect(), m = this.sharpAt((ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height);
    if (m !== null) f(Math.max(0.3, Math.round(m * 100) / 100));
    return true;
  }

  // ---------------------------------------------------------------- small pictures

  /**
   * Small pictures of angles (w × h), one after the other while the view rests; each is handed over when it is there.
   * The picture of the view lies over it meanwhile. Ends when stop() says so, or when someone moves the view.
   */
  async pictures(list: { key: string; pose: Pose }[], w: number, h: number, got: (key: string, c: HTMLCanvasElement) => void, stop: () => boolean): Promise<void> {
    const todo = [...list];
    // (The light of the rooms first, but nobody waits for it forever.)
    const dark = performance.now() + 25_000;
    for (let wait = 60; todo.length && !stop(); wait = 120) {
      await pause(wait);
      const v = this.view();
      if (stop() || !v || !this.on) return;
      // (A render that is being prepared reads the light of the house from the view: it is not taken away for a picture of the open house.)
      if (document.hidden || this.held || usePro.getState().preparing || v.eng.busy || !v.live.calm || !this.hooks.calm() || (v.eng.lighting && performance.now() < dark) || this.meter()) continue;
      this.taking = this.series(v, todo, w, h, got, stop);
      await this.taking;
      this.taking = null;
    }
  }

  private async series(v: PhotoView, todo: { key: string; pose: Pose }[], w: number, h: number, got: (key: string, c: HTMLCanvasElement) => void, stop: () => boolean) {
    const { eng, persp: p, live } = v, { canvas } = eng;
    /** The house as the next pictures want it: with its ceilings and its roof, without them, or only up to a storey. */
    let now: { key: string; more: THREE.Group; less: THREE.Object3D[]; on: boolean } | null = null, lit = false;
    const house = async (a: Pose): Promise<boolean> => {
      const key = `${a.open ?? ''}|${a.upTo ?? ''}`;
      if (now?.key === key) return true;
      const lid = this.hooks.lid(a.open === 'view' ? undefined : a.open, a.upTo);
      if (!lid) return false;
      now = { key, more: new THREE.Group(), less: lid.less, on: false };
      if (lid.more.length) now.more.add(...lid.more);
      // (Its programs are made beside the work, as for everything that is new in a view.)
      if (lid.more.length) for (let i = 0; i < 100 && !eng.ahead(now.more); i++) { await pause(50); if (gone()) return false; }
      // Without its roof a house is lit by the sky: that light is worked out first. (It is kept, for when the angle is chosen.)
      if (lid.rooms) {
        lit = true;
        eng.setRooms(lid.rooms);
        // (Nothing is worked out while the view is busy. It is never seen meanwhile.)
        eng.busy = false;
        for (const end = performance.now() + 20_000; eng.lighting && performance.now() < end;) { await pause(60); if (gone()) return false; }
      } else if (lit) { lit = false; this.hooks.light(); }
      return true;
    };
    const dress = (on: boolean) => { if (!now || now.on === on) return; now.on = on; if (!now.less.length && !now.more.children.length) return; if (on) eng.scene.add(now.more); else now.more.removeFromParent(); for (const o of now.less) this.hooks.hide(o, on); eng.touchShadows(); };
    const { asked } = live, gone = () => stop() || !this.on || this.held || live.asked !== asked || this.view() !== v;
    eng.mirrorHeld = true;
    const cover = document.createElement('canvas');
    cover.className = 'photo-cover'; cover.width = canvas.width; cover.height = canvas.height;
    cover.getContext('2d')!.drawImage(canvas, 0, 0);
    canvas.parentElement!.appendChild(cover);
    const here = () => ({ cam: v.camera, pos: p.position.clone(), q: p.quaternion.clone(), fov: p.fov, up: p.upright, x: p.seat.x, y: p.seat.y, light: eng.photoLight, frame: eng.finish.frame });
    let old: ReturnType<typeof here> | null = null;
    const back = () => {
      dress(false); eng.busy = false; this.small = null;
      if (!old) return;
      v.camera = old.cam; p.position.copy(old.pos); p.quaternion.copy(old.q); p.fov = old.fov; p.upright = old.up; p.seat.x = old.x; p.seat.y = old.y; p.updateProjectionMatrix(); eng.photoLight = old.light; eng.finish.frame = old.frame; eng.arrive();
      old = null;
    };
    try {
      // (Pictures that need the same light and the same parts of the house follow each other.)
      const kind = (a: Pose) => (a.open && a.open !== 'view' ? `1${a.open}${a.upTo ?? ''}` : '0');
      todo.sort((a, b) => kind(a.pose).localeCompare(kind(b.pose)));
      while (todo.length && !gone()) {
        const { key, pose: a } = todo[0], W = canvas.clientWidth, H = canvas.clientHeight, A = w / h, part = Math.min(1, (A * H) / W);
        if (!(await house(a)) || gone()) break;
        dress(true);
        eng.busy = true;
        this.small = a.foot ? 'foot' : 'air';
        old = here();
        v.camera = p; p.up.set(0, 0, 1);
        p.position.set(...a.eye); p.lookAt(...a.target); p.upright = a.upright; p.seat.x = p.seat.y = 0;
        // The picture is the middle of the view, all of its width or all of its height.
        const fov = fovOfLens(a.mm, A), fh = part < 1 ? 1 : W / H / A;
        p.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov / 2)) / fh));
        p.updateProjectionMatrix();
        const c = document.createElement('canvas'), sh = canvas.height * fh, sw = sh * A, draw = (k: number) => { eng.arrive(); v.before(); eng.renderQuick(k); };
        eng.finish.frame = { x: (1 - sw / canvas.width) / 2, y: (1 - fh) / 2, w: sw / canvas.width, h: fh };
        // First with few pixels, for the light meter.
        eng.photoLight = this.found.get(key) ?? 0;
        draw(0.2);
        eng.measureLight((1 - sw / canvas.width) / 2, (1 - fh) / 2, sw / canvas.width, fh);
        this.found.set(key, eng.photoLight);
        draw(Math.min(1, Math.max(0.3, (1.5 * h) / (canvas.height * fh))));
        c.width = w; c.height = h;
        const g = c.getContext('2d')!;
        g.imageSmoothingQuality = 'high';
        g.drawImage(canvas, (canvas.width - sw) / 2, (canvas.height - sh) / 2, sw, sh, 0, 0, w, h);
        todo.shift();
        got(key, c);
        back();
        eng.busy = true; this.between = true;
        await pause(0);
        this.between = false;
      }
    } finally {
      back();
      eng.mirrorHeld = false;
      if (lit) { this.hooks.light(); eng.arrive(); }
      this.fit();
      live.request();
      // (Until the view has drawn itself again.)
      for (let i = 0; i < 60 && !live.shown; i++) await pause(16);
      cover.remove();
    }
  }
}

/** The photo host of a view, for as long as the view is there. */
export function usePhotoHost(view: () => PhotoView | null, hooks: PhotoHooks): PhotoHost {
  const now = useRef(hooks);
  now.current = hooks;
  const [host] = useState(() => new PhotoHost(view, {
    angles: () => now.current.angles(), stand: (p) => now.current.stand(p), shooting: (on) => now.current.shooting(on), fade: (fn) => now.current.fade(fn),
    calm: () => now.current.calm(), lid: (open, upTo) => now.current.lid(open, upTo), light: () => now.current.light(), hide: (o, on) => now.current.hide(o, on), ground: () => now.current.ground(),
  }));
  return host;
}
