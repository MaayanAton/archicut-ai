// 6.1: the surroundings of a house in its 3D view (building/outside.ts): the neighbours with their streets, trees and
// cars, and the garden of the plot.
//
// The neighbours do not change while one works, so they are made once, in short steps while the view rests: everything of
// one material is one mesh, plants of a kind are one drawing call, and what stands far from the house is drawn plainly.
// The garden is drawn element by element, like a site, so that it follows every change at once.

import * as THREE from 'three';
import type { Vec2 } from '../geometry/vec';
import type { Outside } from '../building/outside';
import { elementOutline } from '../site/outline';
import { lib, MATERIALS, prm } from '../site/library';
import { primTop } from '../site/prims';
import { convexHull, dist } from '../site/poly';
import type { SiteModel } from '../site/section';
import { elementGroup, siteCuts, surfaceLayers } from '../site/three';
import type { SiteElement } from '../site/types';
import { linear } from '../surface/compose';
import type { LampDef } from './engine';
import { Batcher, joined, kindOf } from './batch';
import type { Lawn } from './land/lawn';
import { leafMaterial, woodMaterial } from './plants/leaves';
import { paintOf, type PlantDetail, type PlantKind, plantShapes, SITE_PLANTS } from './plants/plants';
import type { QualityMode } from './quality';
import { siteLamps } from './siteLamps';
import { seedOf } from './vegetation';
import { AROUND, type WideArea } from './wideShadow';

/** Up to which distance from the house (mm) things are drawn finely, by level: houses, plants, cars, all other things; and beyond which one a car is only its outline. */
const NEAR: Record<QualityMode, { house: number; plant: number; car: number; thing: number; plain: number }> = {
  performance: { house: 45e3, plant: 0, car: 0, thing: 20e3, plain: 35e3 },
  balanced: { house: 90e3, plant: 32e3, car: 25e3, thing: 45e3, plain: 70e3 },
  high: { house: Infinity, plant: 70e3, car: 60e3, thing: 90e3, plain: Infinity },
  pro: { house: Infinity, plant: 120e3, car: 120e3, thing: Infinity, plain: Infinity },
};
/** Distance between the points of the ground (level, so a coarse net is enough), mm. */
const STEP = 4000;
/** A material with fewer triangles than this is one mesh for the whole neighbourhood; otherwise one per direction, so that what is behind the camera is skipped. */
const SPLIT = 5000;

export interface OutsideLook { mode: QualityMode; wind: boolean; /** Changes with everything else that the materials depend on. */ key: string }

/** What the finished neighbourhood is, for the engine. */
export interface Town { area: WideArea; cuts: Vec2[][]; lamps: LampDef[] }

interface Row { kind: PlantKind; detail: PlantDetail; variant: number; paint: ReturnType<typeof paintOf>; second?: [number, number, number]; list: { at: THREE.Vector3; dia: number; h: number; trunkH: number; trunkD: number; turn: number; seed: number }[] }

const middle = (e: SiteElement): Vec2 => { const g = e.geom; if (g.type === 'point') return g.p; if (g.type === 'dim') return g.a; const n = g.pts.length || 1; return g.pts.reduce((s, p) => ({ x: s.x + p.x / n, y: s.y + p.y / n }), { x: 0, y: 0 }); };

/** Makes the neighbours; it stops after every small step, so that the page keeps answering. */
function* build(model: SiteModel, house: Outside['house'], look: OutsideLook): Generator<void, THREE.Object3D[], void> {
  const near = NEAR[look.mode], layers = surfaceLayers(model), rows = new Map<string, Row>(), parts = new Map<string, THREE.Mesh[][]>(), out: THREE.Object3D[] = [];
  yield;
  for (const it of model.items) {
    const e = it.e, p = middle(e), far = Math.max(0, dist(p, house.c) - house.r), plant = SITE_PLANTS[e.kind];
    if (plant && e.geom.type === 'point') { addPlant(rows, e, plant, far < near.plant ? 1 : 0, model.terrain.z(p)); continue; }
    const g = elementGroup(e.id, it.s, model.terrain, STEP, {
      kind: e.kind, wind: look.wind, fresh: true, e, detail: far < near.plant ? 1 : 0,
      houses: it.s.house ? (far < near.house ? 1 : 0) : it.s.car ? (far < near.car ? 1 : far < near.plain ? 0 : -1) : far < near.thing ? 1 : 0,
    }, layers.get(it.s));
    g.updateMatrixWorld(true);
    const side = far < 25e3 ? 0 : 1 + (Math.floor(Math.atan2(p.y - house.c.y, p.x - house.c.x) / (Math.PI / 2) + 4) % 4);
    g.traverse((o) => {
      const m = o as THREE.Mesh, mat = m.material as THREE.Material;
      if (!m.isMesh) return;
      // What one sees through is sorted from far to near, so it stays by itself.
      if (Array.isArray(m.material) || mat.transparent || !m.geometry.getAttribute('normal')) { const own = m.clone(); own.matrixAutoUpdate = false; own.matrix.copy(m.matrixWorld); out.push(own); return; }
      const lawn = m.userData.lawn as Lawn | undefined, key = `${mat.uuid}|${kindOf(m)}|${lawn ? `${lawn.color.join()}/${lawn.length}/${lawn.bloom ?? 0}` : ''}`;
      let l = parts.get(key);
      if (!l) parts.set(key, l = [[], [], [], [], []]);
      l[side].push(m);
    });
    yield;
  }
  for (const sides of parts.values()) {
    const size = sides.flat().reduce((s, m) => s + (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3, 0);
    for (const list of size < SPLIT ? [sides.flat()] : sides) if (list.length) {
      const f = list[0], m = new THREE.Mesh(joined(list).g, f.material);
      m.castShadow = f.castShadow; m.receiveShadow = f.receiveShadow; m.renderOrder = f.renderOrder; m.matrixAutoUpdate = false;
      if (f.userData.lawn) m.userData.lawn = f.userData.lawn;
      m.name = `around-${f.name || 'part'}`;
      out.push(m);
      yield;
    }
  }
  for (const r of rows.values()) { out.push(...plants(r, look.wind)); yield; }
  return out;
}

/** Plants of one kind, paint and fineness stand in one row: they are the same few shapes, each in its own size. */
function addPlant(rows: Map<string, Row>, e: SiteElement, kind: PlantKind, detail: PlantDetail, z: number) {
  const L = lib(e.kind), q = (k: string) => (k in L.params ? prm(e, k) : 0), seed = seedOf(e.id), tree = q('trunkH') > 0, variant = tree ? seed % 3 : 0, tell = `${kind}|${detail}|${variant}|${e.color}|${e.color2 ?? ''}`;
  if (e.geom.type !== 'point') return;
  let r = rows.get(tell);
  if (!r) rows.set(tell, r = { kind, detail, variant, paint: paintOf(e.color, L.color ?? MATERIALS[L.material].color), ...(e.color2 && e.color2 !== L.color2 ? { second: linear(e.color2) as [number, number, number] } : {}), list: [] });
  r.list.push({ at: new THREE.Vector3(e.geom.p.x, e.geom.p.y, z), dia: q('dia') || 1000, h: q('h') || 1000, trunkH: q('trunkH'), trunkD: q('trunkD'), turn: ((seed >> 3) % 360) * (Math.PI / 180), seed });
}
function plants(r: Row, wind: boolean): THREE.Mesh[] {
  const n = r.list.length, mean = (k: 'dia' | 'h' | 'trunkH' | 'trunkD') => r.list.reduce((s, x) => s + x[k], 0) / n, size = { dia: mean('dia'), h: mean('h'), trunkH: mean('trunkH'), trunkD: mean('trunkD'), paint: r.paint, ...(r.second ? { second: r.second } : {}) };
  const shape = plantShapes(r.kind, size, r.variant, r.detail), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 0, 1), k = new THREE.Vector3(), tint = new THREE.Color();
  return ([[shape.leaves, leafMaterial(wind)], [shape.wood, woodMaterial(wind)]] as const).flatMap(([g, mat]) => {
    if (!g) return [];
    const x = new THREE.InstancedMesh(g, mat, n);
    r.list.forEach((p, i) => {
      x.setMatrixAt(i, m.compose(p.at, q.setFromAxisAngle(up, p.turn), k.set(p.dia / size.dia, p.dia / size.dia, p.h / size.h)));
      // No two crowns have quite the same green.
      const a = (p.seed % 97) / 97 - 0.5, b = ((p.seed >> 5) % 89) / 89 - 0.5;
      x.setColorAt(i, tint.setRGB(1 + 0.24 * a + 0.1 * b, 1 + 0.24 * a, 1 + 0.24 * a - 0.12 * b));
    });
    x.castShadow = x.receiveShadow = true; x.name = 'around-plants';
    return [x];
  });
}

/** Ends of the outlines of everything, and the highest point. */
function areaOf(model: SiteModel): WideArea {
  const pts: Vec2[] = [];
  let top = -Infinity;
  for (const it of model.items) { pts.push(...elementOutline(it.e)); for (const p of it.s.prims) { const t = primTop(p); if (Number.isFinite(t)) top = Math.max(top, t); } }
  return { hull: convexHull(pts), top };
}

export class OutsideView {
  /** All that is drawn; the view adds it to its scene. */
  readonly group = new THREE.Group();
  /** The elements of the garden, as in a site. */
  private garden = new THREE.Group();
  private batcher = new Batcher(this.garden);
  private town = new THREE.Group();
  private shown = '';
  private model: SiteModel | null = null;
  private job: Generator<void, THREE.Object3D[], void> | null = null;
  /** What the neighbourhood means for the engine: its ground, its shadows, its lamps. Null: there is none (yet). */
  now: Town | null = null;
  /** Called when the neighbours are there, or gone. */
  onTown: (() => void) | null = null;

  constructor() { this.group.add(this.town, this.garden, this.batcher.group); this.town.matrixAutoUpdate = false; }

  /** What is to be seen now. The same surroundings as before cost nothing. */
  set(o: Outside | null, look: OutsideLook) {
    const model = o?.around?.model ?? null, key = model ? `${look.mode}|${look.wind}|${look.key}` : '';
    if (model !== this.model || key !== this.shown) {
      this.model = model; this.shown = key;
      if (model) this.job = build(model, o!.house, look); else { this.job = null; if (this.now) { this.now = null; this.empty(); this.onTown?.(); } }
    }
    this.plant(o, look);
  }

  private plant(o: Outside | null, look: OutsideLook) {
    const m = o?.own, keep = new Set<THREE.Object3D>();
    if (m) {
      const layers = surfaceLayers(m, o!.covered), many = m.items.filter((it) => it.e.kind in SITE_PLANTS || it.e.kind === 'hedge').length, detail: PlantDetail = look.mode === 'performance' || many > 150 ? 0 : look.mode === 'pro' && many < 60 ? 2 : 1;
      for (const it of m.items) {
        const g = elementGroup(it.e.id, it.s, m.terrain, STEP, { kind: it.e.kind, wind: look.wind, e: it.e, detail, houses: look.mode === 'performance' ? 0 : look.mode === 'pro' ? 2 : 1 }, layers.get(it.s));
        keep.add(g);
        if (g.parent !== this.garden) this.garden.add(g);
      }
    }
    for (const c of this.garden.children.slice()) if (!keep.has(c)) { this.garden.remove(c); c.traverse((x) => (x as THREE.Mesh).geometry?.dispose()); }
    this.batcher.sync();
  }

  get pending() { return !!this.job || this.batcher.pending; }

  /** Goes on for about `ms` milliseconds. True: something new is to be seen. */
  work(ms: number): boolean {
    if (this.batcher.pending) return this.batcher.work(ms);
    const t0 = performance.now();
    while (this.job) {
      const s = this.job.next();
      if (s.done) {
        this.job = null; this.empty();
        for (const x of s.value) { x.layers.set(AROUND); this.town.add(x); }
        this.now = { area: areaOf(this.model!), cuts: siteCuts(this.model!), lamps: siteLamps(this.model!) };
        this.onTown?.();
        return true;
      }
      if (performance.now() - t0 > ms) return false;
    }
    return false;
  }

  /** Everything at once (for pictures that are made once). */
  finish() { while (this.pending) this.work(Infinity); }

  private empty() {
    for (const c of this.town.children.slice()) {
      this.town.remove(c);
      // (Shapes of plants are kept for others; their places are not.)
      if ((c as THREE.InstancedMesh).isInstancedMesh) (c as THREE.InstancedMesh).dispose(); else (c as THREE.Mesh).geometry.dispose();
    }
  }

  /** The materials are made anew (another quality), or the graphics card was reset: everything is made again. */
  clear() { this.shown = ''; this.model = null; this.job = null; this.batcher.clear(); }

  dispose() { this.clear(); this.empty(); this.now = null; }
}
