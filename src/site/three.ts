// Three.js scene of a site, built only from the engine's solids and terrain model.
// Z is up, units are millimetres, exactly as in the engine.

import * as THREE from 'three';
import { finishMaterial, finishRepeat, inFinalMaterials } from '../materials/three';
import { richFinish, type FinishLike } from '../materials/finish';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { type Vec2, v2 } from '../geometry/vec';
import type { SiteData, SiteElement } from './types';
import type { SiteModel } from './section';
import type { ElementSolids, Prim } from './prims';
import { linAt, primTop } from './prims';
import { insetPolygon, offsetPath, pointInPoly, segmentInsideIntervals, signedArea, triangulate } from './poly';
import { KERB, lowered } from './streets';
import { elementOutline } from './outline';
import { groundGrid } from './drape';
import { orderOf } from './order';
import type { TerrainModel } from './terrain';
import { linear } from '../surface/compose';
import { hedgeMeshes, paintOf, plantMeshes, SITE_PLANTS, type PlantDetail } from '../render6/plants/plants';
import { lib, MATERIALS, prm } from './library';
import { hasStrip } from './lights';
import { siteLook } from './look';
import { lawnOf } from '../render6/land/lawn';
import { barkMaterial, coniferGeometry, crownGeometry, foliageAttrs, foliageMaterial, seedOf, trunkGeometry } from '../render6/vegetation';
import { waterMaterial } from '../render6/water';
import type { Detail as HouseDetail } from '../town/mesh';
import { SurfaceMaterial } from '../surface/material';
import { carGroup, houseGroup, townMeshes } from '../town/three';
import { markMesh, streetMeshes } from '../town/streetMesh';
import { hiddenStrip, inYard, stonesOf, yardMesh } from '../town/yardMesh';
import { loadModels, modelNow, viewLook } from '../library/store';
import type { QualityMode } from '../render6/quality';
import { breathe } from '../render6/breath';
import { stays, viewOpened } from '../render6/release';
import { detailGroup } from '../render6/models';
import { designsIn, homeOf, NO_SOLID } from './homeItems';

const matCache = new Map<string, THREE.Material>();
export function material(color: string, role: string): THREE.Material {
  const key = `${color}|${role}`;
  let m = matCache.get(key);
  if (!m) {
    if (role === 'water') m = new THREE.MeshStandardMaterial({ color, roughness: 0.15, metalness: 0.05, transparent: true, opacity: 0.8 });
    else if (role === 'glass') m = new THREE.MeshStandardMaterial({ color, roughness: 0.3, emissive: new THREE.Color(color), emissiveIntensity: 0.25 });
    else m = new THREE.MeshStandardMaterial({ color, roughness: role === 'foliage' ? 0.9 : 0.75, metalness: 0, flatShading: role !== 'foliage' });
    matCache.set(key, m);
  }
  return m;
}

/**
 * 6.1: the sides of a thing's pieces that lie against another piece and are covered by it (the thin slices that make an
 * arch): for each piece the numbers of these sides. Left in, they show as light lines where the pieces meet.
 */
export function coveredSides(prims: Prim[]): Map<Prim, Set<number>> {
  const out = new Map<Prim, Set<number>>(), key = (p: Vec2) => `${Math.round(p.x * 5)},${Math.round(p.y * 5)}`;
  const sides = new Map<string, { pr: Prim; i: number; b0: number; t0: number; b1: number; t1: number }[]>();
  for (const pr of prims) {
    if (pr.t !== 'prism' || pr.role !== 'solid' || pr.material === 'glass' || (pr.tex?.opacity ?? 1) < 1 || pr.poly.length < 3) continue;
    const n = pr.poly.length, left = signedArea(pr.poly) > 0, ks = pr.poly.map(key);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, [p, q] = left ? [i, j] : [j, i], k = `${ks[p]}>${ks[q]}`, one = { pr, i, b0: linAt(pr.z0, pr.poly[p]), t0: linAt(pr.z1, pr.poly[p]), b1: linAt(pr.z0, pr.poly[q]), t1: linAt(pr.z1, pr.poly[q]) };
      const old = sides.get(k);
      if (old) old.push(one); else sides.set(k, [one]);
    }
  }
  for (const [k, list] of sides) {
    const [p, q] = k.split('>'), near = sides.get(`${q}>${p}`);
    if (near) for (const a of list) if (near.some((b) => b.pr !== a.pr && b.b1 < a.b0 + 0.6 && b.t1 > a.t0 - 0.6 && b.b0 < a.b1 + 0.6 && b.t0 > a.t1 - 0.6)) { const s = out.get(a.pr); if (s) s.add(a.i); else out.set(a.pr, new Set([a.i])); }
  }
  return out;
}

function prismGeometry(pr: Extract<Prim, { t: 'prism' }>, hidden?: Set<number>): THREE.BufferGeometry | null {
  const poly = pr.poly;
  if (poly.length < 3) return null;
  const tris = triangulate(poly);
  const pos: number[] = [];
  const b = poly.map((p) => linAt(pr.z0, p)), t = poly.map((p) => linAt(pr.z1, p));
  for (const [i, j, k] of tris) {
    pos.push(poly[i].x, poly[i].y, t[i], poly[j].x, poly[j].y, t[j], poly[k].x, poly[k].y, t[k]);
    pos.push(poly[i].x, poly[i].y, b[i], poly[k].x, poly[k].y, b[k], poly[j].x, poly[j].y, b[j]);
  }
  const n = poly.length;
  const ccw = tris.length ? (poly[tris[0][1]].x - poly[tris[0][0]].x) * (poly[tris[0][2]].y - poly[tris[0][0]].y) - (poly[tris[0][1]].y - poly[tris[0][0]].y) * (poly[tris[0][2]].x - poly[tris[0][0]].x) > 0 : true;
  for (let i = 0; i < n; i++) {
    if (hidden?.has(i)) continue;
    const j = (i + 1) % n;
    const [p, q] = ccw ? [i, j] : [j, i];
    pos.push(poly[p].x, poly[p].y, b[p], poly[q].x, poly[q].y, b[q], poly[q].x, poly[q].y, t[q]);
    pos.push(poly[p].x, poly[p].y, b[p], poly[q].x, poly[q].y, t[q], poly[p].x, poly[p].y, t[p]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function primGeometry(pr: Prim, hidden?: Set<number>): THREE.BufferGeometry | null {
  if (pr.t === 'prism') return prismGeometry(pr, hidden);
  if (pr.t === 'sheet') return null; // only in the drawings
  if (pr.t === 'cyl') {
    const h = pr.z1 - pr.z0;
    if (h <= 0 || pr.r <= 0) return null;
    const g = new THREE.CylinderGeometry(pr.r, pr.r, h, 20);
    g.rotateX(Math.PI / 2);
    g.translate(pr.c.x, pr.c.y, pr.z0 + h / 2);
    return g;
  }
  if (pr.t === 'ell') {
    if (pr.r <= 0 || pr.rz <= 0) return null;
    const g = new THREE.SphereGeometry(1, 18, 12);
    g.scale(pr.r, pr.r, pr.rz);
    g.translate(pr.c.x, pr.c.y, pr.zc);
    return g;
  }
  const h = pr.z1 - pr.z0;
  if (h <= 0 || pr.r <= 0) return null;
  const g = new THREE.ConeGeometry(pr.r, h, 20);
  g.rotateX(Math.PI / 2);
  g.translate(pr.c.x, pr.c.y, pr.z0 + h / 2);
  return g;
}

/** 4.0: texture coordinates in repeats: horizontal faces by plan x/y, walls by their horizontal direction and z. */
function boxUV(geo: THREE.BufferGeometry, f: FinishLike): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.getAttribute('position');
  const { w: rw, h: rh } = finishRepeat(f);
  const a = ((f.angle ?? 0) * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i + 2 < pos.count; i += 3) {
    const ax = pos.getX(i), ay = pos.getY(i), az = pos.getZ(i);
    const ux = pos.getX(i + 1) - ax, uy = pos.getY(i + 1) - ay, uz = pos.getZ(i + 1) - az;
    const vx = pos.getX(i + 2) - ax, vy = pos.getY(i + 2) - ay, vz = pos.getZ(i + 2) - az;
    const nx = Math.abs(uy * vz - uz * vy), ny = Math.abs(uz * vx - ux * vz), nz = Math.abs(ux * vy - uy * vx);
    for (let k = 0; k < 3; k++) {
      const x = pos.getX(i + k), y = pos.getY(i + k), z = pos.getZ(i + k);
      let u: number, v: number;
      if (nz >= nx && nz >= ny) { u = x * ca + y * sa; v = -x * sa + y * ca; } else if (nx >= ny) { u = y; v = z; } else { u = x; v = z; }
      uv[(i + k) * 2] = u / Math.max(rw, 1);
      uv[(i + k) * 2 + 1] = v / Math.max(rh, 1);
    }
  }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/**
 * Surfaces that lie on the ground are drawn a few steps of depth in front of the ground under them. Never more with the
 * slope (polygonOffsetFactor): the side of a flower bed seen along itself has no end of slope, and it showed as a thin
 * line through the walls before it; and a lawn covered the doorsteps and the feet of what stands on it.
 */
export const ON_GROUND = { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -6 };
/** A finish material for surfaces that lie on the ground. */
const offsetMats = new WeakMap<THREE.Material, THREE.Material>();
function offsetMaterial(base: THREE.Material): THREE.Material {
  let hit = offsetMats.get(base);
  if (!hit) { hit = base.clone(); if (hit instanceof SurfaceMaterial) hit.broad(); Object.assign(hit, ON_GROUND); offsetMats.set(base, hit); }
  return hit;
}

/** The bare ground of the site: soft patches over its texture. */
const wideMats = new WeakMap<THREE.Material, THREE.Material>();
function wideGround(base: THREE.Material): THREE.Material {
  if (!(base instanceof SurfaceMaterial)) return base;
  let hit = wideMats.get(base);
  if (!hit) wideMats.set(base, hit = (base.clone() as SurfaceMaterial).broad());
  return hit;
}

/** 6.1: where a ground surface lies among the others: its height above the ground, and what lies over it. */
export interface SurfaceLayer { lift: number; cut: Vec2[][] }

/** Height of a surface above the ground by its place in the drawing order: lawns lowest, then paving, then paths. */
const ROAD_LIFT = 25;
/** Streets close their own edges: the parts of streets that meet have no sides between them. */
const LANE = new Set(['street-shared']);
const liftOf = (order: number) => (order <= 1 ? 8 : order <= 2 ? 14 : order <= 3 ? 20 : ROAD_LIFT);

/** Outline of the hole an element digs in the ground (a pond, a pool, a fountain basin). */
export function dugOutline(e: SiteElement): Vec2[] | null {
  if (e.kind === 'pond') return insetPolygon(elementOutline(e), 150);
  // 6.0: swimming pools are dug out too (their water was hidden under the ground).
  if (e.kind === 'pool' || e.kind === 'pool-kids') return insetPolygon(elementOutline(e), 300);
  if (e.kind === 'fountain' && e.geom.type === 'point') return elementOutline(e);
  return null;
}

type Bx = [number, number, number, number];
const boxOf = (p: Vec2[]): Bx => { const b: Bx = [Infinity, Infinity, -Infinity, -Infinity]; for (const q of p) { b[0] = Math.min(b[0], q.x); b[1] = Math.min(b[1], q.y); b[2] = Math.max(b[2], q.x); b[3] = Math.max(b[3], q.y); } return b; };
const meet = (a: Bx, b: Bx) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** Things that cover the ground they stand on: no grass grows under them. */
const COVERS = new Set(['deck', 'bed', 'trampoline', 'fire-pit', 'sandbox', 'veg-bed', 'garden-shed', 'playhouse', 'carousel', 'bbq', 'fountain-wall', 'planter-box', 'planter-round', 'kiosk', 'toilets', 'fountain', 'fountain-tiered', 'gazebo', 'splash-pad', 'info-pillar']);
/** Where the surfaces under an element are left out: under what covers the ground, and under the stones of a stepping path. */
function coveredBy(e: SiteElement, s: ElementSolids): Vec2[][] {
  if (e.kind === 'path-stepping') return stonesOf(s, Math.round(e.params.style ?? 0)).map(({ o, turn, pts }) => pts.map(([x, y]) => v2(o[0] + x * Math.cos(turn) - y * Math.sin(turn), o[1] + x * Math.sin(turn) + y * Math.cos(turn))));
  return COVERS.has(e.kind) && e.elevMode !== 'absolute' && !e.elev ? [elementOutline(e)] : [];
}

/** The ground under the kerb stones of a street, as strips: what lies below the street ends there too. */
export function underKerbs(kerbs: { pts: Vec2[] }[]): Vec2[][] {
  return kerbs.flatMap(({ pts }) => {
    if (pts.length < 2) return [];
    const back = offsetPath(pts, -KERB), shut = pts.length > 3 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 1, half = Math.floor(pts.length / 2);
    // (Around an island in two halves: each is a strip without a hole.)
    return (shut ? [[0, half], [half, pts.length - 1]] : [[0, pts.length - 1]]).map(([a, b]) => [...pts.slice(a, b + 1), ...back.slice(a, b + 1).reverse()]);
  });
}
/**
 * 6.1: the stacking of the surfaces that lie on the ground, in the plan's drawing order. Each surface gets the outlines
 * of the surfaces above it (and of the ponds and pools dug in the ground), which are cut out of it, so a lawn never
 * shows through a path. covered: ground under a building, where none of them is drawn.
 */
export function surfaceLayers(model: SiteModel, covered: Vec2[][] = []): Map<ElementSolids, SurfaceLayer> {
  const list: { s: ElementSolids; order: number; poly: Vec2[]; box: Bx; /** Only a place that is taken, by the kerb stones of a street. */ taken?: true }[] = [];
  const dug: { poly: Vec2[]; box: Bx }[] = covered.map((poly) => ({ poly, box: boxOf(poly) }));
  for (const it of model.items) {
    const hole = dugOutline(it.e);
    if (hole && hole.length >= 3) dug.push({ poly: hole, box: boxOf(hole) });
    for (const poly of coveredBy(it.e, it.s)) if (poly.length >= 3) dug.push({ poly, box: boxOf(poly) });
    for (const sf of it.s.surfaces) if (sf.poly.length >= 3) list.push({ s: it.s, order: orderOf(it.e), poly: sf.poly, box: boxOf(sf.poly) });
    for (const poly of it.s.street ? underKerbs(it.s.street.kerbs) : []) list.push({ s: it.s, order: orderOf(it.e), poly, box: boxOf(poly), taken: true });
  }
  list.sort((a, b) => a.order - b.order); // stable: equal orders keep the elements' own order, as in the plan
  const out = new Map<ElementSolids, SurfaceLayer>();
  list.forEach((a, i) => {
    if (a.taken) return;
    // One list for all surfaces of an element (a street has many).
    const cut = out.get(a.s)?.cut ?? [], add = (p: Vec2[]) => { if (!cut.includes(p)) cut.push(p); };
    for (let k = i + 1; k < list.length; k++) if (list[k].s !== a.s && meet(a.box, list[k].box)) add(list[k].poly);
    for (const h of dug) if (meet(a.box, h.box)) add(h.poly);
    out.set(a.s, { lift: liftOf(a.order), cut });
  });
  return out;
}

const sameCut = (a: SurfaceLayer | undefined, b: SurfaceLayer | undefined) =>
  a === b || (!!a && !!b && a.lift === b.lift && a.cut.length === b.cut.length && a.cut.every((p, i) => samePoly(p, b.cut[i])));
const samePoly = (p: Vec2[], q: Vec2[]) => p === q || (p.length === q.length && p.every((v, i) => v.x === q[i].x && v.y === q[i].y));

/** Meshes of an element's ground surfaces. */
function addSurfaces(g: THREE.Group, id: string, s: ElementSolids, t: TerrainModel, step: number, layer: SurfaceLayer | undefined, real: boolean) {
  for (const o of g.children.slice()) if (o.userData.surface) { g.remove(o); (o as THREE.Mesh).geometry.dispose(); }
  const grid = groundGrid(t, step);
  for (const sf of s.surfaces) {
    const geo0 = grid.surface(sf.poly, (layer?.lift ?? 25) - (sf.drop ?? 0), layer?.cut, s.street && !LANE.has(sf.kind) ? 0 : 110);
    if (!geo0) continue;
    const tex = sf.tex ?? (real ? siteLook('ground', sf.kind, sf.material, sf.color) : null);
    const m = new THREE.Mesh(tex ? boxUV(geo0, tex) : geo0, tex ? offsetMaterial(finishMaterial(tex)) : groundMaterial(sf.color));
    m.receiveShadow = true;
    // Blades of grass grow here (render6/land/meadow.ts).
    const lawn = tex && lawnOf(tex);
    if (lawn) m.userData.lawn = lawn;
    m.userData.id = id;
    m.userData.surface = true;
    g.add(m);
  }
  g.userData.layer = layer;
}

const groundMats = new Map<string, THREE.Material>();
function groundMaterial(color: string): THREE.Material {
  let m = groundMats.get(color);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...ON_GROUND }); groundMats.set(color, m); }
  return m;
}

const groupCache = new WeakMap<ElementSolids, THREE.Group>();
const groupCache6 = new WeakMap<ElementSolids, { key: string; g: THREE.Group }>();

/** 6.0 look of plants: the element's kind and whether the quality has wind. */
export interface VegDetail { kind: string; wind: boolean; /** 6.1: the element, and how detailed its plants are. */ e?: SiteElement; detail?: PlantDetail; /** 6.1: make a new object and do not keep it. */ fresh?: boolean; /** 6.1: how detailed the neighbours' houses, the cars and the garden pieces are (-1: far away). */ houses?: HouseDetail | -1 }
/** 6.1: is an element drawn as the plain pieces of its drawings, so that their corners and edges are what is seen? */
export const plainShape = (e: SiteElement, s: ElementSolids): boolean => !s.house && !s.car && !s.street && !homeOf(e) && !inYard(e.kind) && !(e.kind in SITE_PLANTS) && s.prims.length <= 80 && s.prims.some((p) => p.t === 'prism' && p.role === 'solid');
/** 6.1: how finely a house, a car or a piece of the garden is drawn: at the lowest level only the pieces of the garden keep their fine parts. */
export const piecesAt = (mode: QualityMode, { e, s }: { e: SiteElement; s: ElementSolids }): HouseDetail => (mode === 'pro' ? 2 : mode === 'performance' && (s.house || s.car || e.kind.startsWith('fence') || e.kind === 'railing') ? 0 : 1);
/** Trimmed shapes keep a smooth outline (only a gentle ripple and the leafy surface). */
const CLIPPED = new Set(['shrub-boxwood', 'shrub-topiary', 'hedge', 'planter-box', 'planter-round']);
const CONIFERS = new Set(['tree-conifer']);
/** 6.0 water: a pool is clear (the tiles show), a pond is greener and deeper looking. */
const WATER_OPACITY: Record<string, number> = { pool: 0.4, 'pool-kids': 0.35, pond: 0.72, 'water-channel': 0.6, fountain: 0.5 };
/** The element's water colour, seen through depth: a pond is deeper and greener, a pool a clearer blue. */
function waterTint(color: string, kind: string): string {
  const deep = kind === 'pond' ? ['#2f5f5c', 0.5] as const : kind === 'pool' || kind === 'pool-kids' ? ['#1b8fb8', 0.35] as const : null;
  return deep ? `#${new THREE.Color(color).lerp(new THREE.Color(deep[0]), deep[1]).getHexString()}` : color;
}
const NO_LIMBS = new Set(['palm', 'tree-cypress', 'tree-conifer', 'tree-pine', 'tree-willow']);

/** 6.0: leafy crowns, ragged conifers and trunks with limbs instead of the plain shapes (same envelopes). */
function vegGeometry(pr: Prim, s: ElementSolids, i: number, id: string, kind: string): THREE.BufferGeometry | null | undefined {
  if (pr.role === 'foliage') {
    if (pr.t === 'ell') return crownGeometry({ cx: pr.c.x, cy: pr.c.y, zc: pr.zc, r: pr.r, rz: pr.rz, seed: seedOf(id, i), clipped: CLIPPED.has(kind) });
    if (pr.t === 'cone' && CONIFERS.has(kind)) return coniferGeometry(pr.c.x, pr.c.y, pr.z0, pr.z1, pr.r, seedOf(id, i));
    const g = primGeometry(pr);
    return g ? foliageAttrs(g) : null;
  }
  if (pr.role === 'trunk' && pr.t === 'cyl') {
    // Limbs into the largest crown above the trunk.
    let crown: Extract<Prim, { t: 'ell' }> | null = null;
    for (const q of s.prims) if (q.t === 'ell' && q.role === 'foliage' && q.zc > pr.z0 && (!crown || q.r > crown.r)) crown = q;
    const limbs: THREE.Vector3[] = [];
    if (crown && !NO_LIMBS.has(kind) && crown.r > pr.r * 4) {
      const R = seedOf(id, 99);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + (R % 100) / 30;
        limbs.push(new THREE.Vector3(crown.c.x + Math.cos(a) * crown.r * 0.42, crown.c.y + Math.sin(a) * crown.r * 0.42, crown.zc - crown.rz * 0.05));
      }
    }
    return trunkGeometry(pr.c.x, pr.c.y, pr.z0, pr.z1, pr.r, limbs);
  }
  return undefined;
}

/** Where a plant stands: the lowest point of its trunk and crown (not of an edging around it). */
function heightsOf(s: ElementSolids): number {
  const own = s.prims.filter((p) => p.role === 'trunk' || p.role === 'foliage');
  return lowest(own.length ? own : s.prims);
}
/** The lowest point of solids: what a piece of the garden stands on. */
const lowest = (prims: Prim[]) => Math.min(...prims.map((p) => (p.t === 'ell' ? p.zc - p.rz : p.t === 'prism' ? Math.min(...p.poly.map((q) => linAt(p.z0, q))) : p.t === 'sheet' ? Infinity : p.z0)));
/** 6.1: a plant made of real leaves and branches, with the crown, height and trunk of the element; null for anything else. */
function plantOf(id: string, s: ElementSolids, veg: VegDetail): THREE.Mesh[] | null {
  const e = veg.e, d = veg.detail ?? 1;
  if (!e || s.prims.some((p) => p.tex && (p.role === 'foliage' || p.role === 'trunk'))) return null;
  const L = lib(e.kind), paint = paintOf(e.color, L.color ?? MATERIALS[L.material].color), kind = SITE_PLANTS[e.kind];
  if (kind && e.geom.type === 'point') {
    const q = (k: string) => (k in L.params ? prm(e, k) : 0), size = { dia: q('dia'), h: q('h'), trunkH: q('trunkH'), trunkD: q('trunkD'), paint, ...(e.color2 && e.color2 !== L.color2 ? { second: linear(e.color2) } : {}) };
    return plantMeshes(kind, size, seedOf(id) + Math.round(e.geom.rot), d, veg.wind, { x: e.geom.p.x, y: e.geom.p.y, z: heightsOf(s) });
  }
  if (e.kind === 'hedge') return s.prims.flatMap((p, i) => {
    if (p.t !== 'prism' || p.poly.length !== 4) return [];
    const [a, b, c, o] = p.poly, A = mid(a, o), B = mid(b, c), za = linAt(p.z0, A), zb = linAt(p.z0, B);
    return hedgeMeshes(new THREE.Vector3(A.x, A.y, za), new THREE.Vector3(B.x, B.y, zb), Math.hypot(a.x - o.x, a.y - o.y), linAt(p.z1, A) - za, paint, seedOf(id, i), d, veg.wind);
  });
  return null;
}
const mid = (a: Vec2, b: Vec2): Vec2 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** One group per element (merged by material), cached per solids object. */
export function elementGroup(id: string, s: ElementSolids, t: TerrainModel, step: number, veg?: VegDetail, layer?: SurfaceLayer): THREE.Group {
  const item = veg?.e ? homeOf(veg.e) : null, look = item && modelNow(item.model!, veg?.fresh ? 'full' : viewLook())?.look;
  const vkey = veg ? `${look ?? ''}|${veg.kind}|${veg.wind}|${veg.detail ?? 1}|${s.house || s.car || inYard(veg.kind) ? veg.houses ?? 1 : ''}` : '';
  const old = veg ? groupCache6.get(s) : undefined;
  const cached = veg?.fresh ? undefined : veg ? (old && old.key === vkey ? old.g : undefined) : groupCache.get(s);
  if (cached) {
    // 6.1: a surface is cut again when what lies over it has changed.
    if (s.surfaces.length && !sameCut(cached.userData.layer, layer)) addSurfaces(cached, id, s, t, step, layer, !!veg);
    return cached;
  }
  const g = new THREE.Group();
  g.userData.id = id;
  const grown = veg ? plantOf(id, s, veg) : null;
  for (const m of grown ?? []) { m.userData.id = id; g.add(m); }
  const byMat = new Map<string, { color: string; role: string; geos: THREE.BufferGeometry[] }>();
  const byTex = new Map<string, { f: FinishLike; geos: THREE.BufferGeometry[] }>();
  // 6.1: a house of the neighbourhood has a shape of its own; only the foundation under it comes from its solids.
  const fine = Math.max(0, veg?.houses ?? 1) as HouseDetail;
  if (s.house) {
    const h = houseGroup(s.house.house, fine);
    h.position.set(s.house.p.x, s.house.p.y, s.house.z); h.rotation.z = (s.house.rot * Math.PI) / 180;
    for (const m of h.children) m.userData.id = id;
    g.add(h);
  }
  if (s.car) {
    const c = carGroup(s.car.car, veg?.houses ?? 1), { p, rot, z, tilt } = s.car, up = new THREE.Vector3(-tilt.x, -tilt.y, 1).normalize();
    c.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), (rot * Math.PI) / 180).multiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), up));
    // The drawn road lies a little above the ground.
    c.position.set(p.x, p.y, z + 12);
    for (const m of c.children) m.userData.id = id;
    g.add(c);
  }
  // A design of the house library (drawn softly from its blocks until its model is here).
  const home = item && detailGroup(item, NO_SOLID, lowest(s.prims), { wind: false, texKey: 'yard', fresh: veg?.fresh });
  if (home) { home.userData = { id }; g.add(home); }
  // Fences, gates, lamps and seats are drawn with their bars, boards and shades; the drawings keep the plain solids.
  const yard = veg?.e && inYard(veg.kind) ? yardMesh(veg.e, s, lowest(s.prims), fine) : null;
  if (yard) {
    const y = new THREE.Group();
    y.add(...townMeshes(yard.mesh, 'marseille', yard.own));
    if (yard.at) { y.position.set(yard.at.x, yard.at.y, yard.at.z); y.rotation.z = (yard.at.rot * Math.PI) / 180; }
    for (const m of y.children) m.userData.id = id;
    g.add(y);
  }
  // The edge over a hidden strip of light.
  const hides = veg?.e && hasStrip(veg.e) ? hiddenStrip(veg.e, s, lowest(s.prims), fine) : null;
  if (hides) {
    const y = new THREE.Group();
    y.add(...townMeshes(hides.mesh, 'marseille', hides.own));
    if (hides.at) { y.position.set(hides.at.x, hides.at.y, hides.at.z); y.rotation.z = (hides.at.rot * Math.PI) / 180; }
    for (const m of y.children) m.userData.id = id;
    g.add(y);
  }
  // The streets too: kerbs, ramps and painted lines follow the drawn ground.
  if (s.street) for (const m of streetMeshes(s.street, groundGrid(t, step), ROAD_LIFT, offsetMaterial(finishMaterial(s.street.paving)))) { m.userData.id = id; g.add(m); }
  const paint = s.marks ? markMesh(s.marks, groundGrid(t, step), ROAD_LIFT + 4) : null;
  if (paint) { paint.userData.id = id; g.add(paint); }
  const drawn = s.house ? s.prims.slice(0, s.house.foot > 60 ? 1 : 0) : s.street || s.car || home ? [] : s.prims, hidden = coveredSides(drawn);
  drawn.forEach((pr, i) => {
    // (What grows in a piece of the garden grows in its detailed shape too.)
    if (pr.role === 'void' || (yard && pr.role !== 'foliage')) return;
    if (grown && (pr.role === 'foliage' || pr.role === 'trunk')) return;
    if (veg && !pr.tex && (pr.role === 'foliage' || pr.role === 'trunk')) {
      if (pr.role === 'foliage' && pr.t === 'ell' && veg.e) {
        // Shrubs in planters and on other items.
        for (const m of plantMeshes(CLIPPED.has(veg.kind) ? 'clipped' : veg.kind === 'veg-bed' ? 'leafy' : 'shrub', { dia: pr.r * 2, h: pr.rz * 2, trunkH: 0, trunkD: 0, ...(veg.kind === 'veg-bed' ? { paint: { color: linear(pr.rz < 200 ? '#86ab4a' : '#4c7d35'), share: 1 } } : {}) }, seedOf(id, i), veg.detail ?? 1, veg.wind, { x: pr.c.x, y: pr.c.y, z: pr.zc - pr.rz })) { m.userData.id = id; g.add(m); }
        return;
      }
      const vg = vegGeometry(pr, s, i, id, veg.kind);
      if (vg === null) return;
      if (vg) {
        const role = pr.role === 'foliage' ? 'foliage6' : 'bark6';
        const k = `${pr.color}|${role}`;
        if (!byMat.has(k)) byMat.set(k, { color: pr.color, role, geos: [] });
        byMat.get(k)!.geos.push(vg.index ? vg.toNonIndexed() : vg);
        return;
      }
    }
    const geo = primGeometry(pr, hidden.get(pr));
    if (!geo) return;
    const tex = pr.tex ?? (veg && pr.role === 'solid' ? siteLook('body', veg.kind, pr.material, pr.color) : null);
    if (tex) {
      const k = JSON.stringify(tex);
      if (!byTex.has(k)) byTex.set(k, { f: tex, geos: [] });
      byTex.get(k)!.geos.push(boxUV(geo, tex));
      return;
    }
    const role = pr.material === 'glass' ? 'glass' : veg && pr.role === 'water' ? 'water6' : pr.role;
    const k = `${pr.color}|${role}`;
    if (!byMat.has(k)) byMat.set(k, { color: pr.color, role, geos: [] });
    byMat.get(k)!.geos.push(geo.index ? geo.toNonIndexed() : geo);
  });
  for (const { color, role, geos } of byMat.values()) {
    const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos.map((x) => { if (x.getAttribute('uv')) x.deleteAttribute('uv'); return x; }), false);
    if (!geo) continue;
    const mat = role === 'foliage6' ? foliageMaterial(color, !!veg?.wind) : role === 'bark6' ? barkMaterial(color)
      : role === 'water6' ? waterMaterial(waterTint(color, veg?.kind ?? ''), WATER_OPACITY[veg?.kind ?? ''] ?? 0.55, !!veg?.wind) : material(color, role);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = role !== 'water6';
    m.receiveShadow = true;
    m.userData.id = id;
    g.add(m);
  }
  for (const { f, geos } of byTex.values()) {
    const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos.map((x) => { for (const k of Object.keys(x.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') x.deleteAttribute(k); return x; }), false);
    if (!geo) continue;
    const m = new THREE.Mesh(geo, finishMaterial(f));
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.id = id;
    g.add(m);
  }
  if (s.surfaces.length) addSurfaces(g, id, s, t, step, layer, !!veg);
  if (veg?.fresh) return g;
  stays(g);
  if (veg) groupCache6.set(s, { key: vkey, g });
  else groupCache.set(s, g);
  return g;
}

/**
 * 6.1: all elements of a site for the professional render: leafy plants, relief and fine textures, whatever the working
 * quality of the view is. The view's own objects are not touched. Works in short steps, so the page keeps answering.
 */
export async function finalSiteObjects(model: SiteModel, step: number): Promise<THREE.Group[]> {
  const out: THREE.Group[] = [], layers = surfaceLayers(model);
  await loadModels(designsIn(model), 'full');
  let mark = performance.now();
  for (const it of model.items) {
    out.push(inFinalMaterials(() => elementGroup(it.e.id, it.s, model.terrain, step, { kind: it.e.kind, wind: false, fresh: true, e: it.e, detail: 2 }, layers.get(it.s))));
    if (performance.now() - mark > 40) { await breathe(); mark = performance.now(); }
  }
  return out;
}

/** 6.1: the carriageways that lie below the ground, and the way down to them from the sidewalks: the ground is cut out along them. */
export const siteCuts = (model: SiteModel): Vec2[][] => [...model.terrain.dug.map((g) => g.poly), ...(model.terrain.streets ? lowered(model.terrain.streets) : [])];

const LAND = new WeakMap<SiteModel, Vec2[][]>();
/** 6.1: all places where the ground of the landscape under a site is cut out: its streets, and its ponds, pools and fountains, in their real outlines. */
export function landCuts(model: SiteModel): Vec2[][] {
  let cuts = LAND.get(model);
  if (!cuts) LAND.set(model, cuts = [...model.items.map((it) => dugOutline(it.e)).filter((h): h is Vec2[] => !!h && h.length >= 3), ...siteCuts(model)]);
  return cuts;
}

/** 6.1: bare earth between the surfaces of a plan. */
const SOIL = richFinish('soil', '#b49a74');
/** Terrain as a solid site model: draped top inside the lots (or the site extent) and soil sides. */
/** The pieces of ground that a site draws: its plots, or the box of everything. */
export function groundOutlines(model: SiteModel): Vec2[][] {
  const lots = model.items.filter((it) => it.e.kind === 'lot').map((it) => elementOutline(it.e)).filter((p) => p.length >= 3), dom = model.terrain.domain;
  return lots.length ? lots : [[v2(dom.minX, dom.minY), v2(dom.maxX, dom.minY), v2(dom.maxX, dom.maxY), v2(dom.minX, dom.maxY)]];
}

/** The same pieces, a little smaller: there the ground of the landscape is cut out, so that it does not cover a hollow of the site. */
export const groundCuts = (model: SiteModel): Vec2[][] => groundOutlines(model).map((o) => insetPolygon(o, 60));

const RIM = richFinish('stone-natural');
/** rim: the height of the ground around the site, when there are neighbours: where the edge of the site is higher or lower stands a wall. */
export function terrainGroup(_d: SiteData, model: SiteModel, real = false, rim?: number): { group: THREE.Group; zMin: number; step: number } {
  const t = model.terrain;
  const dom = t.domain, outlines = groundOutlines(model);
  const size = Math.max(dom.maxX - dom.minX, dom.maxY - dom.minY);
  const step = Math.max(size / 110, 250);
  // Holes where the ground is dug out: ponds, pools and fountains, and the streets between their kerbs.
  const holes = landCuts(model);
  const grid = groundGrid(t, step);
  const group = new THREE.Group();
  let zMin = Infinity;
  for (const ol of outlines) {
    const top = grid.surface(ol, 0, holes);
    if (!top) continue;
    const pos = top.getAttribute('position');
    for (let i = 0; i < pos.count; i++) zMin = Math.min(zMin, pos.getZ(i));
    // Colour the ground by a soft tone only; surfaces carry their own colours.
    const mesh = real ? new THREE.Mesh(boxUV(top, SOIL), wideGround(finishMaterial(SOIL))) : new THREE.Mesh(top, new THREE.MeshStandardMaterial({ color: '#cbb994', roughness: 1 }));
    mesh.receiveShadow = true;
    mesh.userData.terrain = true;
    group.add(mesh);
  }
  if (!Number.isFinite(zMin)) zMin = t.base;
  const bottom = zMin - 1500;
  for (const ol of outlines) {
    const pos: number[] = [];
    const wall: number[] = [], out = signedArea(ol) > 0 ? 1 : -1;
    for (let i = 0; i < ol.length; i++) {
      const a = ol[i], b = ol[(i + 1) % ol.length], pts = grid.breaks(a, b), len = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = ((b.y - a.y) / len) * out * 25, ny = (-(b.x - a.x) / len) * out * 25;
      // Where a street runs out of the site the side is as low as the street.
      for (const g of t.dug) for (const [t0, t1] of segmentInsideIntervals(a, b, g.poly)) for (const u of [t0, t1]) pts.push(v2(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u));
      const at = (p: Vec2) => Math.hypot(p.x - a.x, p.y - a.y);
      pts.sort((p, q) => at(p) - at(q));
      for (let k = 0; k + 1 < pts.length; k++) {
        const p = pts[k], q = pts[k + 1];
        if (at(q) - at(p) < 0.01) continue;
        const mid = v2((p.x + q.x) / 2, (p.y + q.y) / 2), low = t.dug.find((g) => pointInPoly(mid, g.poly))?.drop ?? 0, zp = grid.z(p) - low, zq = grid.z(q) - low;
        pos.push(p.x, p.y, bottom, q.x, q.y, bottom, q.x, q.y, zq, p.x, p.y, bottom, q.x, q.y, zq, p.x, p.y, zp);
        if (rim !== undefined && (Math.abs(zp - rim) > 40 || Math.abs(zq - rim) > 40)) {
          const px = p.x + nx, py = p.y + ny, qx = q.x + nx, qy = q.y + ny, lp = Math.min(zp, rim) - 100, lq = Math.min(zq, rim) - 100, hp = Math.max(zp, rim), hq = Math.max(zq, rim);
          // It is seen from the lower side.
          if (zp + zq > 2 * rim === out > 0) wall.push(px, py, lp, qx, qy, lq, qx, qy, hq, px, py, lp, qx, qy, hq, px, py, hp);
          else wall.push(px, py, lp, qx, qy, hq, qx, qy, lq, px, py, lp, px, py, hp, qx, qy, hq);
        }
      }
    }
    if (wall.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(wall, 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(boxUV(g, RIM), finishMaterial(RIM));
      m.receiveShadow = true; m.name = 'rim';
      group.add(m);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    group.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#9b7b57', roughness: 1, side: THREE.DoubleSide })));
  }
  return { group, zMin: bottom, step };
}

export function siteBounds(model: SiteModel, zMin: number) {
  const dom = model.terrain.domain;
  let zMax = zMin + 3000;
  for (const it of model.items) for (const pr of it.s.prims) {
    const top = primTop(pr);
    if (Number.isFinite(top)) zMax = Math.max(zMax, top);
  }
  const c = new THREE.Vector3((dom.minX + dom.maxX) / 2, (dom.minY + dom.maxY) / 2, (zMin + zMax) / 2);
  const R = Math.hypot(dom.maxX - dom.minX, dom.maxY - dom.minY, zMax - zMin) / 2;
  // What has to be in a picture of all of it: the corners of the ground, and the tops of what is high.
  const pts = [v2(dom.minX, dom.minY), v2(dom.maxX, dom.minY), v2(dom.maxX, dom.maxY), v2(dom.minX, dom.maxY)].flatMap((p) => [new THREE.Vector3(p.x, p.y, zMin), new THREE.Vector3(p.x, p.y, model.terrain.z(p))]);
  for (const it of model.items) {
    const tops = it.s.prims.filter((p) => p.role !== 'void' && Number.isFinite(primTop(p))), top = Math.max(-Infinity, ...tops.map((p) => primTop(p)));
    if (top > zMin + 2500) for (const p of elementOutline(it.e)) pts.push(new THREE.Vector3(p.x, p.y, top));
  }
  return { c, R, zMax, pts };
}

export type ViewPreset = 'iso' | 'top' | 'south' | 'north' | 'east' | 'west' | 'persp';

/** Camera direction (from target towards camera) for each preset. */
export function presetDir(v: ViewPreset): THREE.Vector3 {
  switch (v) {
    case 'top': return new THREE.Vector3(0, -0.0001, 1);
    case 'south': return new THREE.Vector3(0, -1, 0.12).normalize();
    case 'north': return new THREE.Vector3(0, 1, 0.12).normalize();
    case 'east': return new THREE.Vector3(1, 0, 0.12).normalize();
    case 'west': return new THREE.Vector3(-1, 0, 0.12).normalize();
    case 'persp': return new THREE.Vector3(-0.55, -1, 0.55).normalize();
    default: return new THREE.Vector3(-1, -1, 1.1).normalize();
  }
}

export function setupLights(scene: THREE.Scene, c: THREE.Vector3, R: number, sun: { az: number; alt: number }, shadows: boolean) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a66, 1.25));
  const dir = new THREE.DirectionalLight(0xfff6e8, 2.0);
  const az = (sun.az * Math.PI) / 180, alt = (sun.alt * Math.PI) / 180;
  dir.position.set(c.x + Math.sin(az) * Math.cos(alt) * R * 2, c.y + Math.cos(az) * Math.cos(alt) * R * 2, c.z + Math.sin(alt) * R * 2);
  dir.target.position.copy(c);
  dir.castShadow = shadows;
  if (shadows) {
    dir.shadow.mapSize.set(2048, 2048);
    const cam = dir.shadow.camera;
    cam.left = -R * 1.2; cam.right = R * 1.2; cam.top = R * 1.2; cam.bottom = -R * 1.2; cam.near = R * 0.2; cam.far = R * 5;
    dir.shadow.bias = -0.0005;
    dir.shadow.normalBias = R * 0.0004;
  }
  scene.add(dir, dir.target);
  return dir;
}

/** Renders a still image of the site (for submission sheets). Returns a PNG data URL, or null without WebGL. */
export function renderSnapshot(d: SiteData, model: SiteModel, view: 'iso' | 'persp', pxW: number, pxH: number): string | null {
  let renderer: THREE.WebGLRenderer, closed = () => {};
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    closed = viewOpened();
  } catch {
    return null;
  }
  try {
    renderer.setSize(pxW, pxH, false);
    renderer.setClearColor(0xffffff);
    renderer.shadowMap.enabled = true;
    const scene = new THREE.Scene();
    const { group, zMin, step } = terrainGroup(d, model);
    scene.add(group);
    const layers = surfaceLayers(model);
    for (const it of model.items) {
      const g = elementGroup(it.e.id, it.s, model.terrain, step, undefined, layers.get(it.s)).clone();
      g.traverse((o) => { o.visible = true; }); // the live 3D view may have hidden them behind its joined meshes
      scene.add(g);
    }
    const { c, R } = siteBounds(model, zMin);
    setupLights(scene, c, R, { az: 210, alt: 50 }, true);
    const aspect = pxW / pxH;
    const dir = presetDir(view);
    let camera: THREE.Camera;
    if (view === 'persp') {
      const pc = new THREE.PerspectiveCamera(40, aspect, R / 100, R * 20);
      pc.up.set(0, 0, 1);
      pc.position.copy(c).addScaledVector(dir, (R * 0.9) / Math.sin(THREE.MathUtils.degToRad(20)));
      pc.lookAt(c);
      camera = pc;
    } else {
      const h = R * 0.78 * Math.max(1, 1.5 / aspect), w = h * aspect;
      const oc = new THREE.OrthographicCamera(-w, w, h, -h, -R * 10, R * 10);
      oc.up.set(0, 0, 1);
      oc.position.copy(c).addScaledVector(dir, R * 3);
      oc.lookAt(c);
      camera = oc;
    }
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/png');
  } finally {
    closed();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
