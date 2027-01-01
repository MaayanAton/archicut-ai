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
/** A material has a program of its own for rows of the same shape (0: single things, 1: rows, 2: rows with a tint each). */
const rowOf = (o: THREE.Object3D) => { const r = o as THREE.InstancedMesh; return !r.isInstancedMesh ? 0 : r.instanceColor ? 2 : 1; };

export class Programs {
  private renderer: THREE.WebGLRenderer;
  private wait: Program[] = [];
  /** For every scene (its lights and its air mean programs of their own): the version each material was asked for with: for single things, for rows, for tinted rows. */
  private seen = new WeakMap<THREE.Object3D, WeakMap<THREE.Material, number[]>>();

  constructor(renderer: THREE.WebGLRenderer) { this.renderer = renderer; }

  /**
   * Asks for the programs of everything in `root` that has none yet (all: of everything, because the lights changed),
   * lit as in `scene` and drawn into `target`. One object stands for all that share its material.
   */
  ask(root: THREE.Object3D, scene: THREE.Scene, camera: THREE.Camera, target: THREE.WebGLRenderTarget | null, all = false) {
    const list: THREE.Object3D[] = [], kinds = [0, 1, 2].map(() => new Set<THREE.Material>()), mats = new Set<THREE.Material>();
    // (When the lights changed, what was asked for before counts for nothing, also for things that are not there now.)
    const known = (!all && this.seen.get(scene)) || new WeakMap<THREE.Material, number[]>();
    this.seen.set(scene, known);
    root.traverse((o) => {
      // A shape that is not made yet would mean another program.
      if (!(o as THREE.Mesh).geometry?.attributes.position) return;
      const k = rowOf(o), fresh = materialsOf(o).filter((m) => !kinds[k].has(m) && known.get(m)?.[k] !== m.version);
      if (fresh.length) { list.push(o); fresh.forEach((m) => { kinds[k].add(m); mats.add(m); }); }
    });
    if (!list.length) return;
    const r = this.renderer, old = r.getRenderTarget();
    r.setRenderTarget(target);
    try { r.compile(new Few(list), camera, scene); } finally { r.setRenderTarget(old); }
    const props = (r as unknown as { properties: { get(m: THREE.Material): { programs?: Map<string, Program> } } }).properties;
    for (const m of mats) {
      const of = known.get(m) ?? [-1, -1, -1];
      kinds.forEach((l, k) => { if (l.has(m)) of[k] = m.version; });
      known.set(m, of);
      props.get(m).programs?.forEach((p) => { if (!this.wait.includes(p) && !p.isReady()) this.wait.push(p); });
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
