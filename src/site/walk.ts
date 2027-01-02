// 6.1: walking through a site, and around a house through its garden and its neighbourhood (building/walk.ts): what of a
// site's elements one can stand on, and what stands in the way. Leaves and crowns overhead, low flowers, and everything
// that lies flat on the ground do not stop anyone; furniture does when that is wanted.

import { type Vec2, v2 } from '../geometry/vec';
import { type Area, type Floor, HEAD, LOW, type WalkParts } from '../building/walk';
import { lib } from './library';
import { orderOf } from './order';
import { elementOutline } from './outline';
import { clipHalfPlane, convexHull, rectAround } from './poly';
import { type Lin, linAt, type Prim } from './prims';
import type { SiteModel } from './section';
import type { SiteElement } from './types';

/** What one walks over or through: paint, kerbs, narrow water, jets one runs through. */
const OVER = new Set(['curb', 'curb-ramp', 'crosswalk', 'road', 'roundabout', 'street-shared', 'water-channel', 'splash-pad', 'tree-grate', 'path-stepping', 'parking-space', 'sport']);
/** What one climbs: its level tops are floors. */
const CLIMBED = new Set(['stairs', 'ramp', 'deck', 'amphitheater', 'sandbox', 'gazebo', 'trampoline']);
const WATER = new Set(['pond', 'pool', 'pool-kids']);
/** Plants up to this height are stepped over, and a crown that begins lower than this is in the way. */
const LOW_PLANT = 460, CROWN = 1300;
/** A floor is at least this wide, mm. */
const WIDE = 240;

interface Block { poly: Vec2[]; lo: number; hi: number; /** Its top, when it is no level one. */ top?: Lin; level: boolean; water: boolean }
const ring = (c: Vec2, r: number, n = 12) => Array.from({ length: n }, (_, i) => v2(c.x + r * Math.cos((i * 2 * Math.PI) / n), c.y + r * Math.sin((i * 2 * Math.PI) / n)));
/** An upright piece in plan with its heights. (A ball or a cone: as wide as at the chest of someone who stands at g.) */
function blockOf(p: Prim, g: number): Block | null {
  const water = p.role === 'water';
  if (p.t === 'sheet') return null;
  if (p.t === 'prism') { const sloped = !!(p.z1.cx || p.z1.cy); return { poly: p.poly, lo: Math.min(...p.poly.map((q) => linAt(p.z0, q))), hi: Math.max(...p.poly.map((q) => linAt(p.z1, q))), ...(sloped ? { top: p.z1 } : {}), level: !sloped, water }; }
  if (p.t === 'cyl') return { poly: ring(p.c, p.r), lo: p.z0, hi: p.z1, level: true, water };
  const chest = g + 1200, lo = p.t === 'ell' ? p.zc - p.rz : p.z0, hi = p.t === 'ell' ? p.zc + p.rz : p.z1, z = Math.max(lo, Math.min(hi, chest));
  const r = p.t === 'ell' ? p.r * Math.sqrt(Math.max(0, 1 - ((z - p.zc) / (p.rz || 1)) ** 2)) : p.r * (1 - (z - p.z0) / Math.max(1, p.z1 - p.z0));
  return { poly: ring(p.c, Math.max(60, r)), lo, hi, level: false, water };
}
const widthOf = (poly: Vec2[]) => { const a = poly.map((p) => p.x), b = poly.map((p) => p.y); return Math.min(Math.max(...a) - Math.min(...a), Math.max(...b) - Math.min(...b)); };

/** A sloping top in strips of a few centimetres each. */
function strips(poly: Vec2[], top: Lin): Floor[] {
  const k = Math.hypot(top.cx, top.cy);
  if (k < 1e-4) return [{ poly, holes: [], z: linAt(top, poly[0]) }];
  const u = v2(top.cx / k, top.cy / k), at = poly.map((p) => p.x * u.x + p.y * u.y), from = Math.min(...at), to = Math.max(...at), n = Math.max(1, Math.min(60, Math.ceil(((to - from) * k) / 70))), out: Floor[] = [];
  for (let i = 0; i < n; i++) {
    const a = from + ((to - from) * i) / n, b = from + ((to - from) * (i + 1)) / n, q = clipHalfPlane(clipHalfPlane(poly, v2(u.x * a, u.y * a), u), v2(u.x * b, u.y * b), v2(-u.x, -u.y));
    if (q.length > 2) out.push({ poly: q, holes: [], z: top.c + (k * (a + b)) / 2 });
  }
  return out;
}

const middle = (e: SiteElement): Vec2 => { const g = e.geom; if (g.type === 'point') return g.p; if (g.type === 'dim') return g.a; const n = g.pts.length || 1; return g.pts.reduce((s, p) => v2(s.x + p.x / n, s.y + p.y / n), v2(0, 0)); };

/** Ground one walks on rather than on grass, and plants one walks around. */
const PAVED = new Set(['path', 'path-stepping', 'plaza', 'seating', 'gravel', 'parking', 'sport', 'ground-woodchips', 'ground-pebbles', 'splash-pad']);
const BEDS = new Set(['planting', 'ground-flowerbed', 'ground-cover']);
/** Paths, streets and flower beds, in the order in which they lie on each other. */
function waysOf(model: SiteModel): NonNullable<WalkParts['ways']> {
  const all: { poly: Vec2[]; as: 'path' | 'road' | 'bed'; order: number }[] = [], net = model.terrain.streets, put = (polys: Vec2[][], as: 'path' | 'road' | 'bed', order: number) => { for (const poly of polys) if (poly.length > 2) all.push({ poly, as, order }); };
  for (const s of net?.streets.values() ?? []) { put(s.carriage, 'road', 4); put(s.walks, 'path', 4); }
  for (const l of net?.lanes.values() ?? []) put(l.paving, 'path', 4);
  for (const c of net?.crossings.values() ?? []) put([rectAround(c.c, c.w, c.d, c.rot)], 'path', 5);
  for (const { e, s } of model.items) {
    const as = PAVED.has(e.kind) ? 'path' : BEDS.has(e.kind) ? 'bed' : null;
    if (as) put(s.surfaces.length ? s.surfaces.map((x) => x.poly) : [elementOutline(e)], as, orderOf(e));
  }
  return all.sort((a, b) => a.order - b.order);
}

/** What one can walk on in a site, and what is in the way there. */
export function siteParts(model: SiteModel): WalkParts {
  const t = model.terrain, flat = !t.tris.length && !t.mounds.length && !t.pads.length && !t.verts.length;
  const o: WalkParts = { floors: [], lines: [], areas: [], doors: [], dug: [], ground: flat ? () => t.base : (x, y) => t.z(v2(x, y)), ways: waysOf(model) };
  // On level ground the carriageways are floors of their own, a kerb lower.
  if (flat) for (const d of t.dug) { o.dug.push(d.poly); o.floors.push({ poly: d.poly, holes: [], z: t.base - d.drop }); }
  const put = (b: Pick<Block, 'poly' | 'lo' | 'hi'>, kind: Area['kind']) => o.areas.push({ poly: b.poly, lo: b.lo, hi: b.hi, kind, out: true });
  for (const { e, s } of model.items) {
    const L = lib(e.kind);
    if (L.category === 'site' || L.category === 'annot' || L.layer === 'zones' || OVER.has(e.kind) || !s.prims.length) continue;
    const g = t.z(middle(e)), blocks = s.prims.flatMap((p) => blockOf(p, g) ?? []), inTheWay = (b: Block) => b.hi > g + LOW && b.lo < g + HEAD;
    if (s.car) { const l = blocks.filter(inTheWay); put({ poly: convexHull(l.flatMap((b) => b.poly)), lo: g, hi: Math.max(...l.map((b) => b.hi)) }, 'hard'); continue; }
    if (WATER.has(e.kind)) { for (const b of blocks) if (b.water) put({ poly: b.poly, lo: -1e6, hi: g + 1000 }, 'hard'); continue; }
    if (L.category === 'plants' && e.geom.type === 'point' && ('dia' in L.params || 'trunkH' in L.params)) { plant(o, e, s.prims, blocks, g); continue; }
    if (CLIMBED.has(e.kind)) {
      for (const b of blocks) {
        if (!inTheWay(b) && b.lo > g + LOW) continue;
        if (widthOf(b.poly) < WIDE || b.hi > g + 6000 || (!b.level && !b.top)) { if (inTheWay(b)) put(b, 'hard'); continue; }
        for (const f of b.top ? strips(b.poly, b.top) : [{ poly: b.poly, holes: [], z: b.hi }]) { o.floors.push(f); if (f.z > g + LOW) o.areas.push({ poly: f.poly, lo: b.lo, hi: f.z, kind: 'hard', steps: true, out: true }); }
      }
      continue;
    }
    const kind: Area['kind'] = ['furniture', 'leisure', 'play'].includes(L.category) && !blocks.some((b) => b.water) ? 'thing' : 'hard', near = blocks.filter(inTheWay);
    if (!near.length) continue;
    // The steps and the veranda of a house are floors.
    if (s.house) { for (const b of near) if (b.level && b.hi <= g + 450 && widthOf(b.poly) > 600) { o.floors.push({ poly: b.poly, holes: [], z: b.hi }); o.areas.push({ poly: b.poly, lo: b.lo, hi: b.hi, kind: 'hard', steps: true, out: true }); } else put(b, 'hard'); continue; }
    // Gates stand open to whoever looks for a way.
    if (e.kind === 'gate') { for (const b of near) put(b, widthOf(b.poly) > 100 && b.lo < g + 50 ? 'hard' : 'leaf'); continue; }
    // Furniture is one thing; under a roof, a cord or the arm of a lamp one walks between its posts.
    if (kind === 'thing' && near.length > 1 && !blocks.some((b) => b.lo >= g + HEAD)) put({ poly: convexHull(near.flatMap((b) => b.poly)), lo: g, hi: Math.max(...near.map((b) => b.hi)) }, kind); else for (const b of near) put(b, kind);
  }
  return o;
}

/** A tree stops with its trunk, and where its crown hangs low; shrubs with their leaves; low plants not at all. */
function plant(o: WalkParts, e: SiteElement, prims: Prim[], blocks: Block[], g: number) {
  if (e.geom.type !== 'point') return;
  const top = Math.max(...blocks.map((b) => b.hi)), trunk = prims.find((p) => p.role === 'trunk' && p.t === 'cyl'), c = e.geom.p;
  if (top < g + LOW_PLANT) return;
  if (trunk && trunk.t === 'cyl' && trunk.z1 - trunk.z0 > 300) {
    o.areas.push({ poly: ring(c, Math.max(110, trunk.r)), lo: g, hi: top, kind: 'hard', out: true });
    // (The hanging twigs of a willow part for who walks there.)
    if (e.kind !== 'tree-willow') blocks.forEach((b, i) => { if (prims[i].role !== 'trunk' && prims[i].t !== 'cyl' && b.lo < g + CROWN) o.areas.push({ poly: shrunk(b.poly, 0.75), lo: b.lo, hi: b.hi, kind: 'thing', out: true }); });
    return;
  }
  const hull = convexHull(blocks.filter((b) => b.hi > g + LOW && b.lo < g + HEAD).flatMap((b) => b.poly));
  if (hull.length > 2) o.areas.push({ poly: shrunk(hull, 0.75), lo: g, hi: top, kind: 'thing', out: true });
}
function shrunk(poly: Vec2[], k: number): Vec2[] {
  const c = v2(poly.reduce((s, p) => s + p.x, 0) / poly.length, poly.reduce((s, p) => s + p.y, 0) / poly.length);
  return poly.map((p) => v2(c.x + (p.x - c.x) * k, c.y + (p.y - c.y) * k));
}

/** Several worlds as one: the house, its garden, its neighbourhood. The ground is that of the first. */
export function joinParts(first: WalkParts, ...more: WalkParts[]): WalkParts {
  const o: WalkParts = { floors: [...first.floors], lines: [...first.lines], areas: [...first.areas], doors: [...first.doors], dug: [...first.dug], ground: first.ground, ways: [first, ...more].flatMap((m) => m.ways ?? []) };
  for (const m of more) { for (const x of m.floors) o.floors.push(x); for (const x of m.lines) o.lines.push(x); for (const x of m.areas) o.areas.push(x); for (const x of m.doors) o.doors.push(x); for (const x of m.dug) o.dug.push(x); }
  return o;
}
