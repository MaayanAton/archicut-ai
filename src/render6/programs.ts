// 6.1: the programs (shaders) of the graphics card. Preparing one can take a good part of a second, above all on
// Windows, and a frame that needs a program that is not ready freezes the page until it is. So they are asked for
// ahead: the card prepares all of them side by side, and the view keeps its last picture in the meantime.

import * as THREE from 'three';

interface Program { isReady(): boolean }

/** A few objects of a scene, as one (three.js prepares what it finds in an object's tree). */
class Few extends THREE.Object3D {
  private list: THREE.Object3D[];
  constructor(list: THREE.Object3D[]) { super(); this.list = list; }
  override traverse(fn: (o: THREE.Object3D) => void) { this.list.forEach(fn); }
  override traverseVisible() { /* it holds no lights */ }
}

const materialsOf = (o: THREE.Object3D) => { const m = (o as THREE.Mesh).material; return !m ? [] : Array.isArray(m) ? m : [m]; };

export class Programs {
  private renderer: THREE.WebGLRenderer;
  private wait: Program[] = [];
  /** The version each material was asked for with. */
  private seen = new WeakMap<THREE.Material, number>();

  constructor(renderer: THREE.WebGLRenderer) { this.renderer = renderer; }

  /**
   * Asks for the programs of everything in `root` that has none yet (all: of everything, because the lights changed),
   * lit as in `scene` and drawn into `target`. One object stands for all that share its material.
   */
  ask(root: THREE.Object3D, scene: THREE.Scene, camera: THREE.Camera, target: THREE.WebGLRenderTarget | null, all = false) {
    const list: THREE.Object3D[] = [], mats = new Set<THREE.Material>();
    root.traverse((o) => {
      const fresh = materialsOf(o).filter((m) => !mats.has(m) && (all || this.seen.get(m) !== m.version));
      if (fresh.length) { list.push(o); fresh.forEach((m) => mats.add(m)); }
    });
    if (!list.length) return;
    const r = this.renderer, old = r.getRenderTarget();
    r.setRenderTarget(target);
    try { r.compile(new Few(list), camera, scene); } finally { r.setRenderTarget(old); }
    const known = (r as unknown as { properties: { get(m: THREE.Material): { programs?: Map<string, Program> } } }).properties;
    for (const m of mats) {
      this.seen.set(m, m.version);
      known.get(m).programs?.forEach((p) => { if (!this.wait.includes(p) && !p.isReady()) this.wait.push(p); });
    }
  }

  /** Everything that was asked for can be used without waiting. */
  get ready() {
    if (this.wait.length) this.wait = this.wait.filter((p) => !p.isReady());
    return !this.wait.length;
  }

  /** The graphics card was reset: nothing is there any more. */
  clear() { this.wait = []; this.seen = new WeakMap(); }
}
