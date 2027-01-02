// 6.1: a room as it looks all around from its middle. What is shiny in the room (a polished floor, lacquer, chrome, a
// dark screen, the window at night) mirrors this picture, moved to where it stands (roomShader.ts, roomPicture). It is
// made when the view rests, one side at a time, and again when things or their light changed.

import * as THREE from 'three';
import type { Lookout } from './lookout';
import { EMPTY, ROOM } from './roomShader';

export type DrawSide = (cam: THREE.PerspectiveCamera, to: THREE.WebGLRenderTarget, side: number) => void;

/** What a picture showed at a time: the room, whether it was up to date, and how many sides were drawn by then. */
export interface Seen { shown: Lookout & { id: number }; fresh: boolean; drawn: number }

export class RoomPicture {
  readonly size: number;
  private rt: THREE.WebGLCubeRenderTarget;
  private cube: THREE.CubeCamera;
  /** What the finished picture shows, and what is being made; the next side of that (6: it is finished). */
  private shown: (Lookout & { id: number }) | null = null;
  private coming: (Lookout & { id: number }) | null = null;
  private side = 0;
  private fresh = false;
  /** Counts the sides that were drawn. */
  private drawn = 0;

  constructor(size: number) {
    this.size = size;
    this.rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    this.cube = new THREE.CubeCamera(40, 1e7, this.rt);
    this.cube.coordinateSystem = THREE.WebGLCoordinateSystem;
    this.cube.updateCoordinateSystem();
  }

  /** Things in the rooms, or their light, are not as they were. */
  stale() { this.fresh = false; this.coming = null; }

  /** Is there something to draw for the room `id`? */
  wants(id: number) { return id > 0 && (this.shown?.id !== id || !this.fresh); }
  /** The room of the picture (0: none yet). */
  get room() { return this.shown?.id ?? 0; }

  /** What it shows, to go back to it: another view of the building may be shown in between (without its roof). */
  get seen(): Seen | null { return this.shown && !this.coming ? { shown: this.shown, fresh: this.fresh, drawn: this.drawn } : null; }
  /** The same view as then is shown again. Nothing was drawn since: the picture is still right. */
  again(s: Seen | null) { if (s?.drawn === this.drawn) { this.shown = s.shown; this.fresh = s.fresh; } }

  /** The rooms have other numbers now: `find` tells the room of a place. */
  renumber(find: (at: readonly number[]) => number) {
    if (this.shown) { const id = find(this.shown.at); if (id) this.shown = { ...this.shown, id }; else this.shown = null; }
    this.coming = null;
  }

  /** Draws one side of the picture of a room; true: it is complete. */
  step(id: number, from: () => Lookout | null, draw: DrawSide): boolean {
    if (this.coming?.id !== id) {
      const l = from();
      if (!l) { this.fresh = true; return false; }
      this.coming = { ...l, id };
      this.side = 0;
      // (Sides of two rooms do not go together.)
      if (this.shown?.id !== id) this.shown = null;
      this.cube.position.set(...l.at);
      this.cube.updateMatrixWorld();
    }
    // The smaller, softer versions are made once, of all sides.
    this.rt.texture.mipmapsAutoUpdate = this.side === 5;
    draw(this.cube.children[this.side] as THREE.PerspectiveCamera, this.rt, this.side);
    this.drawn++;
    if (++this.side < 6) return false;
    this.shown = this.coming; this.coming = null; this.fresh = true;
    return true;
  }

  /** For the materials, while something else than the picture itself is drawn. */
  show() {
    const s = this.shown;
    if (!s) return;
    ROOM.uSeen.value = this.rt.texture;
    ROOM.uSeenAt.value.set(...s.at, s.id);
    ROOM.uSeenLo.value.set(...s.lo, 1.09 * this.size); ROOM.uSeenHi.value.set(...s.hi);
  }
  static hide() { ROOM.uSeen.value = EMPTY.cube; ROOM.uSeenAt.value.w = 0; }

  /** The graphics card was reset, or another view of the building is shown: this picture tells nothing about it. */
  forget() { this.shown = this.coming = null; this.fresh = false; }
  dispose() { this.rt.dispose(); }
}
