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
import { designsIn } from '../site/homeItems';
import { elementGroup, landCuts, piecesAt, surfaceLayers } from '../site/three';
import { loadModels } from '../library/store';
import type { SiteElement } from '../site/types';
import { inFinalMaterials } from '../materials/three';
import { linear } from '../surface/compose';
import type { LampDef } from './engine';
import { Batcher, joined, kindOf } from './batch';
import { covers, holds, inside, shades, sightOf, type Tall } from './inTheWay';
import type { Lawn } from './land/lawn';
import { leafMaterial, woodMaterial } from './plants/leaves';
import { paintOf, type PlantDetail, type PlantKind, plantShapes, SITE_PLANTS } from './plants/plants';
import { QUALITY, type QualityMode } from './quality';
import { siteLamps } from './siteLamps';
import { seedOf } from './vegetation';
import { AROUND, SHADE, type WideArea } from './wideShadow';
import { breathe } from './breath';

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

/** What the finished neighbourhood is, for the engine: where the ground is cut out for its streets, and its lamps. */
export interface Town { cuts: Vec2[][]; lamps: LampDef[] }

/** Some of the triangles of a joined mesh, one plant of a row, or a whole mesh (full: null). full: the numbers with nothing left out. */
interface Part { mesh: THREE.Mesh; from: number; count: number; full: Uint32Array | Float32Array | null }
/**
 * A house, a tree, a lamp post…: it can stand in the way of a view (inTheWay.ts). dark: what gives its shadow. off: it is
 * left out; gone: and its shadow with it. falls: its shadow reaches the project (missing: not asked yet for this sun).
 */
interface Thing extends Tall { parts: Part[]; dark: Part[]; off: boolean; gone: boolean; falls?: boolean }
/** Lower things never do, mm above the ground. */
const LOW = 1000;
interface Made { meshes: THREE.Object3D[]; things: Thing[] }

interface Row { kind: PlantKind; detail: PlantDetail; variant: number; paint: ReturnType<typeof paintOf>; second?: [number, number, number]; list: { at: THREE.Vector3; dia: number; h: number; trunkH: number; trunkD: number; turn: number; seed: number; thing: Thing | null }[] }

const middle = (e: SiteElement): Vec2 => { const g = e.geom; if (g.type === 'point') return g.p; if (g.type === 'dim') return g.a; const n = g.pts.length || 1; return g.pts.reduce((s, p) => ({ x: s.x + p.x / n, y: s.y + p.y / n }), { x: 0, y: 0 }); };

/** Things of an element that are high enough to stand in the way. */
function thingOf(it: SiteModel['items'][number]): Thing | null {
  const hull = convexHull(elementOutline(it.e)), top = Math.max(-Infinity, ...it.s.prims.map((p) => primTop(p)).filter(Number.isFinite));
  if (hull.length < 3 || !Number.isFinite(top)) return null;
  const c = { x: hull.reduce((a, p) => a + p.x, 0) / hull.length, y: hull.reduce((a, p) => a + p.y, 0) / hull.length };
  return { hull, c, r: Math.max(...hull.map((p) => dist(p, c))), top, parts: [], dark: [], off: false, gone: false };
}

/** Makes the neighbours; it stops after every small step, so that the page keeps answering. */
function* build(model: SiteModel, house: Outside['house'], look: OutsideLook): Generator<void, Made, void> {
  const near = NEAR[look.mode], layers = surfaceLayers(model), rows = new Map<string, Row>(), sides = new Map<string, { m: THREE.Mesh; thing: Thing | null }[][]>(), out: THREE.Object3D[] = [], things: Thing[] = [], shadows = QUALITY[look.mode].shadows;
  yield;
  for (const it of model.items) {
    const e = it.e, p = middle(e), far = Math.max(0, dist(p, house.c) - house.r), plant = SITE_PLANTS[e.kind], t = thingOf(it), thing = t && t.top > model.terrain.z(p) + LOW ? t : null;
    if (thing) things.push(thing);
    if (plant && e.geom.type === 'point') { addPlant(rows, e, plant, far < near.plant ? 1 : 0, model.terrain.z(p), thing); continue; }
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
      if (Array.isArray(m.material) || mat.transparent || !m.geometry.getAttribute('normal')) {
        const own = m.clone(); own.matrixAutoUpdate = false; own.matrix.copy(m.matrixWorld); own.layers.set(AROUND);
        thing?.parts.push({ mesh: own, from: 0, count: 0, full: null });
        out.push(own);
        return;
      }
      const lawn = m.userData.lawn as Lawn | undefined, key = `${mat.uuid}|${kindOf(m)}|${lawn ? `${lawn.color.join()}/${lawn.length}/${lawn.bloom ?? 0}` : ''}`;
      let l = sides.get(key);
      if (!l) sides.set(key, l = [[], [], [], [], []]);
      l[side].push({ m, thing });
    });
    yield;
  }
  for (const l of sides.values()) {
    const size = l.flat().reduce((s, { m }) => s + (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3, 0);
    for (const list of size < SPLIT ? [l.flat()] : l) if (list.length) {
      const f = list[0].m, { g, index, from } = joined(list.map((x) => x.m)), m = new THREE.Mesh(g, f.material);
      m.receiveShadow = f.receiveShadow; m.renderOrder = f.renderOrder;
      if (f.userData.lawn) m.userData.lawn = f.userData.lawn;
      m.name = `around-${f.name || 'part'}`;
      const tall = list.some((x) => x.thing), full = tall ? index.slice() : index;
      if (tall) list.forEach(({ thing }, i) => thing?.parts.push({ mesh: m, from: from[i], count: from[i + 1] - from[i], full }));
      if (f.castShadow && shadows) {
        if (!tall) m.castShadow = true;
        else {
          const twin = new THREE.BufferGeometry(), dark = shade(new THREE.Mesh(twin, f.material));
          for (const [k, a] of Object.entries(g.attributes)) twin.setAttribute(k, a);
          twin.setIndex(new THREE.BufferAttribute(full.slice(), 1)); twin.boundingSphere = g.boundingSphere;
          list.forEach(({ thing }, i) => thing?.dark.push({ mesh: dark, from: from[i], count: from[i + 1] - from[i], full }));
          out.push(dark);
        }
      }
      out.push(m);
      yield;
    }
  }
  for (const r of rows.values()) { out.push(...plants(r, look.wind, shadows)); yield; }
  for (const o of out as THREE.Mesh[]) {
    if (o.layers.mask !== 1 << SHADE) { o.layers.set(AROUND); if (o.castShadow) o.layers.enable(SHADE); }
    // Their shadows are the sun's; the lamps of the project do not ask about them.
    o.matrixAutoUpdate = false; o.userData.sunOnly = true;
  }
  return { meshes: out, things };
}

/** Takes a part out of its mesh, or puts it back. */
function leave({ mesh, from, count, full }: Part, out: boolean) {
  if (!full) { mesh.visible = !out; return; }
  const row = mesh as THREE.InstancedMesh, a = row.isInstancedMesh ? row.instanceMatrix : mesh.geometry.index!;
  if (out) a.array.fill(0, from, from + count); else a.array.set(full.subarray(from, from + count), from);
  a.addUpdateRange(from, count); a.needsUpdate = true;
}

/** What only gives a shadow: the same shape, with everything that a view may leave out. */
function shade<T extends THREE.Mesh>(m: T): T { m.castShadow = true; m.layers.set(SHADE); m.name = 'around-shade'; m.userData.viewOnly = true; return m; }

/** Plants of one kind, paint and fineness stand in one row: they are the same few shapes, each in its own size. */
function addPlant(rows: Map<string, Row>, e: SiteElement, kind: PlantKind, detail: PlantDetail, z: number, thing: Thing | null) {
  const L = lib(e.kind), q = (k: string) => (k in L.params ? prm(e, k) : 0), seed = seedOf(e.id), tree = q('trunkH') > 0, variant = tree ? seed % 3 : 0, tell = `${kind}|${detail}|${variant}|${e.color}|${e.color2 ?? ''}`;
  if (e.geom.type !== 'point') return;
  let r = rows.get(tell);
  if (!r) rows.set(tell, r = { kind, detail, variant, paint: paintOf(e.color, L.color ?? MATERIALS[L.material].color), ...(e.color2 && e.color2 !== L.color2 ? { second: linear(e.color2) as [number, number, number] } : {}), list: [] });
  r.list.push({ at: new THREE.Vector3(e.geom.p.x, e.geom.p.y, z), dia: q('dia') || 1000, h: q('h') || 1000, trunkH: q('trunkH'), trunkD: q('trunkD'), turn: ((seed >> 3) % 360) * (Math.PI / 180), seed, thing });
}
function plants(r: Row, wind: boolean, shadows: boolean): THREE.Mesh[] {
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
    x.receiveShadow = true; x.name = 'around-plants';
    x.computeBoundingSphere();
    const tall = r.list.some((p) => p.thing), full = x.instanceMatrix.array.slice() as Float32Array;
    r.list.forEach((p, i) => p.thing?.parts.push({ mesh: x, from: i * 16, count: 16, full }));
    if (!shadows) return [x];
    if (!tall) { x.castShadow = true; return [x]; }
    const twin = shade(new THREE.InstancedMesh(g, mat, n));
    twin.instanceMatrix = new THREE.InstancedBufferAttribute(full.slice(), 16); twin.instanceColor = x.instanceColor; twin.boundingSphere = x.boundingSphere;
    r.list.forEach((p, i) => p.thing?.dark.push({ mesh: twin, from: i * 16, count: 16, full }));
    return [x, twin];
  });
}

/** Up to which distance from the camera (mm, for a usual lens) a professional render takes the finest shapes, and beyond which the plain ones. */
const FINE = { plant: 40e3, house: 45e3, car: 35e3, thing: 30e3, plain: 260e3 };
export interface FinalLook { /** A picture of everything around the camera. */ all: boolean; /** What stands before the house is left out, as in the view. */ hide: boolean; /** The box of the house, and the height of the ground it stands on. */ house: THREE.Box3; ground: number; /** Towards the sun or the moon. */ sun: THREE.Vector3 }
/**
 * 6.1: the surroundings for a professional render, as fine as this camera can show them. What the view leaves out before
 * the house is not in the picture either; when its shadow reaches the project, that shadow and its mirror image are.
 * Works in short steps, so that the page keeps answering.
 */
export async function finalOutside(o: Outside, camera: THREE.Camera, { all, hide, house, ground, sun }: FinalLook): Promise<THREE.Object3D[]> {
  const out: THREE.Object3D[] = [], lens = camera as THREE.PerspectiveCamera, at = camera.getWorldPosition(new THREE.Vector3()), sight = hide && !all ? sightOf(camera, house, ground) : null;
  // A long lens brings things nearer; a parallel view shows all of them, and from far away.
  const k = all ? 1 : Math.tan(THREE.MathUtils.degToRad(lens.isPerspectiveCamera ? lens.getEffectiveFOV() : 50) / 2) / 0.45, flat = !all && !lens.isPerspectiveCamera;
  const away = (c: Vec2, r: number) => (flat ? 60e3 : Math.hypot(Math.max(0, dist(c, at) - r), at.z - ground) * k);
  const onto = targets(o, house);
  let mark = performance.now();
  const rest = async () => { if (performance.now() - mark > 40) { await breathe(); mark = performance.now(); } };
  for (const [model, covered] of [[o.around?.model, undefined], [o.own, o.covered]] as const) {
    if (!model) continue;
    await loadModels(designsIn(model), 'full');
    const layers = surfaceLayers(model, covered), rows = new Map<string, Row>(), past = new Map<string, Row>();
    for (const it of model.items) {
      const e = it.e, t = thingOf(it), c = t?.c ?? middle(e), d = away(c, t?.r ?? 0), plant = SITE_PLANTS[e.kind], fine = d < FINE.plant ? 2 : 1, off = hide && !!t && model !== o.own && t.top > ground + LOW && (holds(t, at) || (!!sight && covers(sight, t)));
      if (off && !shades(t, sun, ground, onto)) continue;
      // (The plants of the garden are made one by one, as in the view: there each has its own shape.)
      if (plant && e.geom.type === 'point' && model !== o.own) { addPlant(off ? past : rows, e, plant, fine, model.terrain.z(e.geom.p), null); continue; }
      const g = inFinalMaterials(() => elementGroup(e.id, it.s, model.terrain, STEP, {
        kind: e.kind, wind: false, fresh: true, e, detail: fine, houses: d < (it.s.house ? FINE.house : it.s.car ? FINE.car : FINE.thing) ? 2 : d < FINE.plain ? 1 : 0,
      }, layers.get(it.s)));
      if (off) g.traverse((x) => { x.userData.unseen = true; });
      out.push(g);
      await rest();
    }
    for (const r of rows.values()) { out.push(...inFinalMaterials(() => plants(r, false, false))); await rest(); }
    // (These get a name of their own, by which the camera knows what to look past.)
    for (const [key, r] of past) { for (const m of inFinalMaterials(() => plants(r, false, false))) { m.userData.id = `past ${key}`; m.userData.unseen = true; out.push(m); } await rest(); }
  }
  return out;
}

/** The project, from above: a house and its garden, or a whole site. Who casts a shadow on it, casts it also when it is not seen itself. */
function targets(o: Outside | null | undefined, house: THREE.Box3): Vec2[][] {
  const { min: a, max: b } = house, ring = house.isEmpty() ? [] : [{ x: a.x, y: a.y }, { x: b.x, y: a.y }, { x: b.x, y: b.y }, { x: a.x, y: b.y }], own = o?.own && areaOf(o.own).hull;
  return [o?.site ? inside(ring) : ring, own ? inside(own) : []].filter((l) => l.length > 2);
}

const areas = new WeakMap<SiteModel, WideArea>();
/** Ends of the outlines of everything, and the highest point. */
function areaOf(model: SiteModel): WideArea {
  const hit = areas.get(model);
  if (hit) return hit;
  const pts: Vec2[] = [];
  let top = -Infinity;
  for (const it of model.items) { pts.push(...elementOutline(it.e)); for (const p of it.s.prims) { const t = primTop(p); if (Number.isFinite(t)) top = Math.max(top, t); } }
  const a = { hull: convexHull(pts), top };
  areas.set(model, a);
  return a;
}

export class OutsideView {
  /** All that is drawn; the view adds it to its scene. */
  readonly group = new THREE.Group();
  /** The elements of the garden, as in a site. */
  private garden = new THREE.Group();
  private batcher = new Batcher(this.garden);
  private town = new THREE.Group();
  private things: Thing[] = [];
  private shown = '';
  private model: SiteModel | null = null;
  private last: [Outside | null, OutsideLook] | null = null;
  private job: Generator<void, Made, void> | null = null;
  /** The new neighbours, until the graphics card is ready for them. */
  private next: { town: THREE.Group; things: Thing[] } | null = null;
  /** The ground of the neighbourhood, known before its houses are made; null: there is none. */
  area: WideArea | null = null;
  /** The garden with everything in it; null: there is none. */
  yard: THREE.Box3 | null = null;
  /** The neighbours that are to be seen now; null: there are none (yet). */
  now: Town | null = null;
  /** Called when the neighbours are there, or gone. */
  onTown: (() => void) | null = null;
  /** Called when the shadows of the neighbours are other ones. */
  onShade: (() => void) | null = null;
  /** For which sun and which project it is known whose shadows reach it. */
  private asked = '';
  /** Prepares the graphics card for things that will be shown; true when it is ready (missing: it need not be asked). */
  ahead: ((o: THREE.Object3D) => boolean) | null = null;

  constructor() { this.group.add(this.town, this.garden, this.batcher.group); }

  /** What is to be seen now. The same surroundings as before cost nothing. */
  set(o: Outside | null, look: OutsideLook) {
    const model = o?.around?.model ?? null, key = model ? `${look.mode}|${look.wind}|${look.key}` : '';
    this.last = [o, look];
    if (model !== this.model || key !== this.shown) {
      this.model = model; this.shown = key; this.next = null;
      this.area = model && areaOf(model);
      this.job = model ? build(model, o!.house, look) : null;
      if (!model && this.now) this.put(null);
    }
    this.plant(o, look);
  }

  private plant(o: Outside | null, look: OutsideLook) {
    const m = o?.own, keep = new Set<THREE.Object3D>();
    this.yard = null;
    if (m) {
      const layers = surfaceLayers(m, o!.covered), many = m.items.filter((it) => it.e.kind in SITE_PLANTS || it.e.kind === 'hedge').length, detail: PlantDetail = look.mode === 'performance' || many > 150 ? 0 : look.mode === 'pro' && many < 60 ? 2 : 1;
      for (const it of m.items) {
        const g = elementGroup(it.e.id, it.s, m.terrain, STEP, { kind: it.e.kind, wind: look.wind, e: it.e, detail, houses: piecesAt(look.mode, it) }, layers.get(it.s));
        keep.add(g);
        if (g.parent !== this.garden) this.garden.add(g);
      }
      const { hull, top } = areaOf(m), z = m.terrain.base;
      if (hull.length) this.yard = new THREE.Box3().setFromPoints(hull.flatMap((p) => [new THREE.Vector3(p.x, p.y, z), new THREE.Vector3(p.x, p.y, Math.max(z, top))]));
    }
    for (const c of this.garden.children.slice()) if (!keep.has(c)) { this.garden.remove(c); c.traverse((x) => { if (!x.userData.shared) (x as THREE.Mesh).geometry?.dispose(); }); }
    this.batcher.sync();
  }

  /** A detailed model of something in the garden has arrived. */
  arrived(): boolean { const o = this.last; if (!o?.[0]?.own || !designsIn(o[0].own).size) return false; this.plant(...o); return true; }

  get pending() { return !!this.job || !!this.next || this.batcher.pending; }
  /** Neighbours are on their way. */
  get coming() { return !!this.job || !!this.next; }

  /** Goes on for about `ms` milliseconds. */
  work(ms: number) {
    if (this.batcher.pending) { this.batcher.work(ms); return; }
    const t0 = performance.now();
    while (this.job) {
      const s = this.job.next();
      if (s.done) { const town = new THREE.Group(); if (s.value.meshes.length) town.add(...s.value.meshes); this.job = null; this.next = { town, things: s.value.things }; }
      if (performance.now() - t0 > ms) return;
    }
    if (this.next && (!this.ahead || this.ahead(this.next.town))) { const n = this.next; this.next = null; this.put(n); }
  }

  /** Shows other neighbours than before, or none. */
  private put(n: { town: THREE.Group; things: Thing[] } | null) {
    this.empty();
    if (n) { this.town = n.town; this.group.add(n.town); this.things = n.things; this.now = { cuts: landCuts(this.model!), lamps: siteLamps(this.model!) }; }
    this.onTown?.();
  }

  /** Everything at once (for pictures that are made once). */
  finish() { while (this.pending) this.work(Infinity); }

  /**
   * Leaves out what stands between the camera and the house (its box, on the ground), or only what the camera itself
   * stands in (all: a picture of everything around it); without a camera everything is shown. Shadows that reach the
   * house or its garden stay (sun: towards the sun or the moon). True: the picture is another one now.
   */
  open(cam: THREE.Camera | null, house: THREE.Box3, ground: number, sun: THREE.Vector3, all = false): boolean {
    const w = cam && !all && this.things.length ? sightOf(cam, house, ground) : null, own = this.last?.[0]?.own;
    const key = this.things.length ? [...sun.toArray(), ...house.min.toArray(), ...house.max.toArray(), ground].map((v) => v.toFixed(3)).join() : '';
    if (key !== this.asked || own !== this.of) { this.asked = key; this.of = own; for (const t of this.things) t.falls = undefined; }
    let any = false, dark = false, onto: Vec2[][] | null = null;
    for (const t of this.things) {
      const off = !!cam && (holds(t, cam.position) || (!!w && covers(w, t))), gone = off && t.dark.length > 0 && !(t.falls ??= shades(t, sun, ground, onto ??= targets(this.last?.[0], house)));
      if (off !== t.off) { t.off = off; any = true; for (const p of t.parts) leave(p, off); }
      if (gone !== t.gone) { t.gone = gone; dark = true; for (const p of t.dark) leave(p, gone); }
    }
    if (dark) this.onShade?.();
    return any || dark;
  }
  private of: SiteModel | null | undefined = null;

  /** How many things are left out now (for tests). */
  get left() { return this.things.reduce((n, t) => n + (t.off ? 1 : 0), 0); }

  private empty() {
    this.now = null; this.things = [];
    this.group.remove(this.town);
    // (Shapes of plants are kept for others; their places are not.)
    for (const c of this.town.children) if ((c as THREE.InstancedMesh).isInstancedMesh) (c as THREE.InstancedMesh).dispose(); else (c as THREE.Mesh).geometry.dispose();
    this.town = new THREE.Group();
  }

  /** The materials are made anew (another quality): what is shown stays until it is set again. */
  clear() { this.shown = ''; this.model = null; this.job = null; this.next = null; this.batcher.clear(); }

  /** The graphics card was reset, and what only it had is gone: everything is made again. */
  restored() { this.clear(); this.empty(); this.onTown?.(); if (this.last) this.set(...this.last); }

  dispose() { this.onTown = null; this.onShade = null; this.last = null; this.clear(); this.empty(); }
}
