// 6.1: the shadows of the lamps in the rooms. A lamp under the ceiling looks straight down with a very wide view, and what
// it sees first is lit: under the table it is dark. All lamps share one picture of depths, a square for each. A square is
// drawn again only when something in the project moves, so walking through the house costs nothing.

import * as THREE from 'three';
import { depthOf } from '../batch';

/** Side of a square, px, and squares in a row. */
export const SIDE = 512, ROW = 4;
/** Half of the lamp's view as a tangent (70°), and how far it sees, mm. */
export const SPREAD = 2.747, FAR = 8000;
/** How far around a lamp things matter, mm. */
const REACH = 7000;

/** near: things closer below the lamp belong to the lamp itself, mm. */
export interface ShadeLamp { key: string; x: number; y: number; z: number; near: number }

const plain = new Map<string, THREE.Material>();
/** Writes depth alone. */
function depthMat(side: THREE.Side, many: boolean): THREE.Material {
  const key = `${side}${many ? 'i' : ''}`;
  let m = plain.get(key);
  if (!m) {
    m = new THREE.RawShaderMaterial({
      name: 'LampShade', side, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2,
      vertexShader: `attribute vec3 position; ${many ? 'attribute mat4 instanceMatrix;' : ''} uniform mat4 projectionMatrix; uniform mat4 modelViewMatrix; void main() { gl_Position = projectionMatrix * modelViewMatrix * ${many ? 'instanceMatrix * ' : ''}vec4( position, 1.0 ); }`,
      fragmentShader: 'precision mediump float; void main() { gl_FragColor = vec4( 1.0 ); }',
    });
    plain.set(key, m);
  }
  return m;
}
const cut = new WeakMap<THREE.Material, THREE.Material>();
function shadeOf(m: THREE.MeshStandardMaterial, many: boolean): THREE.Material {
  if (!m.alphaTest) return depthMat(m.side, many);
  let d = depthOf.get(m) ?? cut.get(m);
  if (!d) { d = new THREE.MeshBasicMaterial({ map: m.map, alphaMap: m.alphaMap, alphaTest: m.alphaTest, side: m.side, colorWrite: false }); cut.set(m, d); }
  return d;
}

export class LampShades {
  readonly rt: THREE.WebGLRenderTarget;
  /** The lamp of every square; fresh: its picture shows things as they are now; seen: it was drawn at least once. */
  private tiles: ({ lamp: ShadeLamp; fresh: boolean; seen: boolean } | null)[];
  private cam = new THREE.PerspectiveCamera((Math.atan(SPREAD) * 360) / Math.PI, 1, 100, FAR);
  private scene = new THREE.Scene();

  constructor(count: number) {
    this.tiles = Array.from({ length: count }, () => null);
    const w = ROW * SIDE, h = Math.ceil(count / ROW) * SIDE, depth = new THREE.DepthTexture(w, h, THREE.UnsignedShortType);
    depth.compareFunction = THREE.LessEqualCompare;
    depth.minFilter = depth.magFilter = THREE.LinearFilter;
    this.rt = new THREE.WebGLRenderTarget(w, h, { format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: depth });
    this.rt.scissorTest = true;
    this.scene.matrixWorldAutoUpdate = false;
  }

  /** Materials that will be used, to prepare them ahead. */
  static get ahead() { return [THREE.FrontSide, THREE.DoubleSide].map((s) => depthMat(s, false)); }

  get count() { return this.tiles.length; }
  /** Squares that wait to be drawn. */
  get left() { return this.tiles.filter((t) => t && !t.fresh).length; }

  /** The lamps that should have shadows, the most important first. Lamps keep their square as long as they are nearly among them. */
  want(list: ShadeLamp[]) {
    const n = this.tiles.length, rank = new Map(list.map((l, i) => [l.key, i]));
    const place = (l: ShadeLamp) => `${l.x}|${l.y}|${l.z}|${l.near}`;
    this.tiles = this.tiles.map((t) => {
      const at = t ? rank.get(t.lamp.key) : undefined;
      if (at === undefined || at >= n * 1.5) return null;
      return place(list[at]) === place(t!.lamp) ? t : { lamp: list[at], fresh: false, seen: false };
    });
    const have = new Set(this.tiles.flatMap((t) => (t ? [t.lamp.key] : [])));
    for (const l of list) {
      if (have.has(l.key)) continue;
      const free = this.tiles.indexOf(null);
      if (free < 0) break;
      this.tiles[free] = { lamp: l, fresh: false, seen: false };
    }
  }

  /** The picture of depths (null until something was drawn into it: the card refuses to read an empty one). */
  get picture(): THREE.DepthTexture | null { return this.tiles.some((t) => t?.seen) ? this.rt.depthTexture : null; }

  /** The graphics card was reset: everything is drawn again. */
  forget() { for (const t of this.tiles) if (t) t.fresh = t.seen = false; }

  /** Things moved. */
  touch() { for (const t of this.tiles) if (t) t.fresh = false; }

  /** What the shader needs to know: the square (from 1) and, behind the point, where the lamp's own body ends. 0: no shadow yet. */
  code(key: string): number {
    const i = this.tiles.findIndex((t) => t?.lamp.key === key);
    return i >= 0 && this.tiles[i]!.seen ? i + 1 + Math.min(4000, this.tiles[i]!.lamp.near) / 4096 : 0;
  }

  /** Draws squares that are not up to date, at most so many. Returns whether there were any. */
  draw(r: THREE.WebGLRenderer, from: THREE.Object3D, most: number): boolean {
    const due = this.tiles.flatMap((t, i) => (t && !t.fresh ? [{ t, i }] : [])).slice(0, most);
    if (!due.length) return false;
    this.scene.children = this.casters(from, due.map(({ t }) => t.lamp));
    const old = r.getRenderTarget(), auto = r.autoClear;
    r.autoClear = false;
    for (const { t, i } of due) {
      const { x, y, z, near } = t.lamp, c = this.cam;
      c.position.set(x, y, z); c.up.set(0, 1, 0); c.near = near; c.lookAt(x, y, z - 1000); c.updateProjectionMatrix();
      this.rt.viewport.set((i % ROW) * SIDE, Math.floor(i / ROW) * SIDE, SIDE, SIDE);
      this.rt.scissor.copy(this.rt.viewport);
      r.setRenderTarget(this.rt);
      r.clear();
      r.render(this.scene, c);
      t.fresh = t.seen = true;
    }
    this.scene.children = [];
    r.setRenderTarget(old);
    r.autoClear = auto;
    return true;
  }

  /** Stand-ins for all things near the lamps that cast a shadow: the same shapes, as plain depth. */
  private casters(from: THREE.Object3D, lamps: ShadeLamp[]): THREE.Object3D[] {
    const out: THREE.Object3D[] = [], ball = new THREE.Sphere();
    from.traverseVisible((o) => {
      const m = o as THREE.Mesh, im = o as THREE.InstancedMesh;
      if (!m.isMesh || !m.castShadow || m.userData.sunOnly) return;
      const g = m.geometry, mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
      if (im.isInstancedMesh) { if (!im.boundingSphere) im.computeBoundingSphere(); ball.copy(im.boundingSphere!); } else { if (!g.boundingSphere) g.computeBoundingSphere(); ball.copy(g.boundingSphere!); }
      ball.applyMatrix4(m.matrixWorld);
      if (!lamps.some((l) => Math.hypot(ball.center.x - l.x, ball.center.y - l.y, ball.center.z - l.z) < ball.radius + REACH)) return;
      let q: THREE.Mesh;
      if (im.isInstancedMesh) { const k = new THREE.InstancedMesh(g, shadeOf(mat, true), 0); k.instanceMatrix = im.instanceMatrix; k.count = im.count; k.boundingSphere = im.boundingSphere; q = k; } else q = new THREE.Mesh(g, shadeOf(mat, false));
      q.matrixAutoUpdate = false;
      q.matrixWorld.copy(m.matrixWorld);
      out.push(q);
    });
    return out;
  }

  dispose() { this.rt.depthTexture?.dispose(); this.rt.dispose(); }
}
