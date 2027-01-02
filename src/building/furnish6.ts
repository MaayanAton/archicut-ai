// 6.0: automatic furnishing by rules (no outside service). For a room and its use, items are placed one by one:
// against walls (back to the wall, facing the room), in front of other items (a coffee table before the sofa, a TV
// unit on the opposite wall), as free-standing sets (a dining table with chairs) and in corners (plants). Every
// position is checked against the room outline, the other items (in 3D: a picture above a sofa is fine), the swing
// zone of doors, tall items in front of windows and the free space needed in front of each item. What does not fit
// is reported, never forced. The items are ordinary items of the library: the user moves, resizes or deletes them.

import { type Vec2, v2 } from '../geometry/vec';
import { add, centroid, dot, mul, norm, pointInPoly, polyArea, rectAround, signedArea, sub } from '../site/poly';
import type { BuildingData, CeilingDesign, Furniture, Opening } from './types';
import type { BuildingModel } from './model';
import { columnOutline, furnitureOutline, shownEl } from './model';
import { furn } from './furniture';
import { mat } from '../materials/catalog';
import { newFurniture } from './factories';
import { surfaceTop } from './place';
import { ceilingDown } from './cove61';
import { UPPER } from './kitchen61';
import { roomUseOf, type RoomUse } from './roomUse';
import { styleById, styleItem, STYLES6, type StyleDef } from './styles6';
import { designPatch, designSize, type Design } from '../library/designs';
import { standing } from './designItem';
import { lookFor } from './looks61';

// ---------------------------------------------------------------- geometry

const deg = (r: number) => (r * 180) / Math.PI;

/** Separating-axis test for two convex polygons; `shrink` mm of overlap are tolerated. */
export function convexOverlap(a: Vec2[], b: Vec2[], shrink = 0): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const n = norm(v2(-(q.y - p.y), q.x - p.x));
      let amin = Infinity, amax = -Infinity, bmin = Infinity, bmax = -Infinity;
      for (const x of a) { const t = dot(x, n); amin = Math.min(amin, t); amax = Math.max(amax, t); }
      for (const x of b) { const t = dot(x, n); bmin = Math.min(bmin, t); bmax = Math.max(bmax, t); }
      if (amax - shrink <= bmin || bmax - shrink <= amin) return false;
    }
  }
  return true;
}

/** A rectangle lies inside a (possibly concave) room outline. */
function rectInside(rect: Vec2[], net: Vec2[], tol = 5): boolean {
  const c = centroid(rect);
  const inner = rect.map((p) => add(p, mul(norm(sub(c, p)), tol)));
  if (!inner.every((p) => pointInPoly(p, net))) return false;
  // A corner of the room poking into the rectangle (an L-shaped room).
  return !net.some((p) => pointInPoly(p, inner));
}

interface Edge { a: Vec2; b: Vec2; u: Vec2; n: Vec2; len: number; i: number; ops: { s0: number; s1: number; o: Opening }[]; /** 6.1: the parts of the edge that have a real wall behind them (an open plan has edges with none). */ walls: [number, number][] }

interface Body { id: string; poly: Vec2[]; z0: number; z1: number; soft: boolean; kind: string }

interface Zone { poly: Vec2[]; z0: number; z1: number; door: boolean }

const isDoor = (o: Opening) => o.kind.startsWith('door') || o.kind === 'vitrine' || o.sill < 100;
const SOFT = /^rug|^throw$/;
const CURTAIN = /^curtain|^blind/;

/** Everything the furnisher needs to know about one room. */
interface RoomCtx { d: BuildingData; levelId: string; net: Vec2[]; edges: Edge[]; bodies: Body[]; zones: Zone[]; /** 6.1: floor in front of what was placed already, which has to stay free. */ keep: Vec2[][]; ceiling: number; /** 6.1: the ceiling design, for the height at a point. */ design?: CeilingDesign; area: number; center: Vec2 }

function roomCtx(d: BuildingData, m: BuildingModel, roomId: string, skip?: (f: Furniture) => boolean): RoomCtx | null {
  const lm = m.levels.find((l) => l.rooms.some((r) => r.room.id === roomId));
  const rm = lm?.rooms.find((r) => r.room.id === roomId);
  if (!lm || !rm?.net) return null;
  const net = rm.net, ccw = signedArea(net) > 0;
  const walls = d.walls.filter((w) => w.levelId === lm.level.id && shownEl(d, w));
  const edges: Edge[] = net.map((a, i) => {
    const b = net[(i + 1) % net.length], u = norm(sub(b, a)), len = Math.hypot(b.x - a.x, b.y - a.y);
    const n = ccw ? v2(-u.y, u.x) : v2(u.y, -u.x);
    const ops: Edge['ops'] = [], solid: Edge['walls'] = [];
    for (const w of walls) {
      const wu = norm(sub(w.b, w.a));
      if (Math.abs(dot(wu, u)) < 0.98) continue;
      // The wall runs along this edge: the edge is one of its faces.
      const off = Math.abs(dot(sub(a, w.a), v2(-wu.y, wu.x)));
      if (Math.abs(off - w.thickness / 2) > 40) continue;
      const t0 = dot(sub(w.a, a), u), t1 = dot(sub(w.b, a), u), pad = w.thickness / 2 + 20;
      if ((w.height ?? 3000) >= 1800) solid.push([Math.min(t0, t1) - pad, Math.max(t0, t1) + pad]);
      for (const o of d.openings.filter((x) => x.wallId === w.id && shownEl(d, x))) {
        const c = add(w.a, mul(wu, o.pos));
        const t = dot(sub(c, a), u), hw = (o.width / 2) * Math.abs(dot(wu, u));
        if (t + hw < 0 || t - hw > len) continue;
        ops.push({ s0: t - hw, s1: t + hw, o });
      }
    }
    return { a, b, u, n, len, i, ops, walls: solid.sort((x, y) => x[0] - y[0]) };
  });
  const bodies: Body[] = d.furniture.filter((f) => f.levelId === lm.level.id && shownEl(d, f) && !(skip && skip(f))).map((f) => ({ id: f.id, poly: furnitureOutline(f), z0: f.elev, z1: f.elev + f.h, soft: SOFT.test(f.kind) || f.h <= 20, kind: f.kind }));
  for (const c of d.columns.filter((x) => x.levelId === lm.level.id)) bodies.push({ id: c.id, poly: columnOutline(c), z0: 0, z1: 1e5, soft: false, kind: 'column' });
  const zones: Zone[] = [];
  for (const e of edges) for (const { s0, s1, o } of e.ops) {
    const door = isDoor(o);
    const depth = door ? Math.max(800, Math.min(o.width, 1000)) : 350;
    const p0 = add(e.a, mul(e.u, s0 - (door ? 100 : 0))), p1 = add(e.a, mul(e.u, s1 + (door ? 100 : 0)));
    zones.push({ poly: [p0, p1, add(p1, mul(e.n, depth)), add(p0, mul(e.n, depth))], z0: door ? 0 : o.sill - 30, z1: door ? 2100 : o.sill + o.height, door });
  }
  return { d, levelId: lm.level.id, net, edges, bodies, zones, keep: [], ceiling: lm.level.ceilingHeight - (rm.room.ceiling?.drop ?? 0), design: rm.room.ceiling, area: polyArea(net), center: pointInPoly(rm.center, net) ? rm.center : centroid(net) };
}

// ---------------------------------------------------------------- placing

interface Cand { p: Vec2; rot: number; w: number; d: number; h: number; elev: number }

/** (The 0 makes a plain zero of −0, which a saved file could not keep.) */
const rotFacing = (n: Vec2) => Math.round(deg(Math.atan2(n.x, -n.y)) * 1000) / 1000 + 0;
const front = (rot: number) => { const r = (rot * Math.PI) / 180; return v2(Math.sin(r), -Math.cos(r)); };
const right = (rot: number) => { const r = (rot * Math.PI) / 180; return v2(Math.cos(r), Math.sin(r)); };

interface Check { /** This much of the space in front stays free of the items that come later. */ keep?: number; /** A high window may be behind it (a glass shower). */ high?: boolean; front?: number; sides?: number; bothSides?: boolean; ignoreKinds?: RegExp; noZones?: boolean; curtain?: boolean }

/** Is an item at this place free: inside the room, not hitting other items, doors, windows; space in front of it. */
function fits(ctx: RoomCtx, c: Cand, o: Check = {}): boolean {
  const rect = rectAround(c.p, c.w, c.d, c.rot);
  if (!rectInside(rect, ctx.net)) return false;
  const z0 = c.elev, z1 = c.elev + c.h;
  for (const b of ctx.bodies) {
    if (b.soft || (o.ignoreKinds && o.ignoreKinds.test(b.kind))) continue;
    if (b.z1 <= z0 + 1 || b.z0 >= z1 - 1) continue;
    if (convexOverlap(rect, b.poly, -30)) return false;
  }
  if (!o.noZones) for (const zn of ctx.zones) {
    if (o.curtain && !zn.door) continue;
    if (!zn.door && (z1 <= zn.z0 || (o.high && zn.z0 >= 1300))) continue;
    if (zn.door && z0 >= zn.z1) continue;
    if (convexOverlap(rect, zn.poly, 0)) return false;
  }
  if (c.elev < 900 && c.d > 120 && ctx.keep.some((k) => convexOverlap(rect, k, 5))) return false;
  const F = front(c.rot), R = right(c.rot);
  const clear = (poly: Vec2[]) => rectInside(poly, ctx.net, 15) && !ctx.bodies.some((b) => !b.soft && b.z0 < 900 && !(o.ignoreKinds && o.ignoreKinds.test(b.kind)) && convexOverlap(poly, b.poly, 5));
  if (o.front) {
    const fc = add(c.p, mul(F, c.d / 2 + o.front / 2));
    if (!clear(rectAround(fc, c.w, o.front, c.rot))) return false;
  }
  if (o.sides) {
    const l = clear(rectAround(add(c.p, mul(R, -(c.w / 2 + o.sides / 2))), o.sides, c.d * 0.8, c.rot));
    const r = clear(rectAround(add(c.p, mul(R, c.w / 2 + o.sides / 2)), o.sides, c.d * 0.8, c.rot));
    if (o.bothSides ? !(l && r) : !(l || r)) return false;
  }
  return true;
}

/** Is there a wall behind this part of an edge. */
function backed(e: Edge, s0: number, s1: number): boolean {
  let at = s0;
  for (const [a, b] of e.walls) if (a <= at + 30 && b > at) at = b;
  return at >= s1 - 30;
}

interface WallPref {
  /** Cost of using an edge (null = never). */
  edge?: (e: Edge) => number | null;
  /** 6.1: cost of a place with no wall behind it, in an open plan (null = never; what hangs always needs a wall). */
  open?: number | null;
  /** Where along the edge: the middle, near a corner, or near a point (projected on the edge). */
  at?: 'center' | 'corner' | Vec2;
  gap?: number;
}

/** The best place for an item against a wall of the room. */
function onWall(ctx: RoomCtx, size: { w: number; d: number; h: number; elev: number }, pref: WallPref, chk: Check): Cand | null {
  let best: { c: Cand; cost: number } | null = null;
  const gap = pref.gap ?? 15, open = pref.open !== undefined ? pref.open : size.elev > 300 ? null : 0;
  for (const e of ctx.edges) {
    if (e.len < size.w + 20) continue;
    const ec = pref.edge ? pref.edge(e) : 0;
    if (ec === null) continue;
    const step = Math.max(50, Math.min(200, (e.len - size.w) / 40));
    for (let t = size.w / 2 + 10; t <= e.len - size.w / 2 - 10 + 1e-6; t += step) {
      let cost = ec;
      const at = pref.at ?? 'center';
      if (at === 'center') cost += Math.abs(t - e.len / 2) * 0.5;
      else if (at === 'corner') cost += Math.min(t - size.w / 2, e.len - t - size.w / 2) * 0.8;
      else { const target = dot(sub(at, e.a), e.u); cost += Math.abs(t - target) * 0.8; }
      if (!backed(e, t - size.w / 2, t + size.w / 2)) { if (open === null) continue; cost += open; }
      if (best && cost >= best.cost) continue;
      const c: Cand = { p: add(add(e.a, mul(e.u, t)), mul(e.n, size.d / 2 + gap)), rot: rotFacing(e.n), ...size };
      if (fits(ctx, c, chk)) best = { c, cost };
    }
  }
  return best?.c ?? null;
}

/** The best free-standing place for a rectangle (a table with its chairs), near the room centre. */
function freeSpot(ctx: RoomCtx, w: number, dd: number, h: number, near?: Vec2, chk: Check = {}): Cand | null {
  const long = ctx.edges.reduce((a, e) => (e.len > a.len ? e : a));
  const rots = [rotFacing(long.n) + 90, rotFacing(long.n)];
  const c0 = near ?? ctx.center;
  const pts: Vec2[] = [];
  for (let r = 0; r <= 4000; r += 150) for (let k = 0; k < Math.max(1, Math.round((2 * Math.PI * r) / 150)); k++) { const a = (2 * Math.PI * k) / Math.max(1, Math.round((2 * Math.PI * r) / 150)); pts.push(v2(c0.x + r * Math.cos(a), c0.y + r * Math.sin(a))); }
  for (const p of pts) for (const rot of rots) {
    const c: Cand = { p, rot, w, d: dd, h, elev: 0 };
    if (fits(ctx, c, chk)) return c;
  }
  return null;
}

// ---------------------------------------------------------------- the furnisher

export interface FurnishResult { data: BuildingData; added: Furniture[]; missing: string[]; use: RoomUse; run: string }

let rn = 0;

class Furnisher {
  added: Furniture[] = [];
  missing: string[] = [];
  private n = 0;
  ctx: RoomCtx;
  s: StyleDef;
  run: string;
  constructor(ctx: RoomCtx, s: StyleDef, run: string) { this.ctx = ctx; this.s = s; this.run = run; }

  /** 6.1: the detailed design of a kind in this style: one for all items of the kind (null: the basic shape). */
  design(kind: string): Design | null { return lookFor(this.s.id, kind); }

  /** Adds an item at a place (and makes it an obstacle for the next ones). */
  put(kind: string, c: Cand, more: Partial<Furniture> = {}): Furniture {
    const x = this.design(kind), extra: Partial<Furniture> = { ...(x ? designPatch(x, false) : {}), ...more };
    const f = newFurniture(`${this.run}-${(this.n++).toString(36)}`, this.ctx.levelId, kind, v2(Math.round(c.p.x) + 0, Math.round(c.p.y) + 0), c.rot, this.ctx.d.drawPhase ?? 'new', { w: Math.round(c.w), d: Math.round(c.d), h: Math.round(c.h), elev: Math.round(c.elev), auto: this.run, ...extra });
    this.added.push(f);
    this.ctx.bodies.push({ id: f.id, poly: furnitureOutline(f), z0: f.elev, z1: f.elev + f.h, soft: SOFT.test(kind) || f.h <= 20, kind });
    return f;
  }

  /** Tries something, and takes it back when it is not good enough. */
  attempt(run: () => boolean): boolean {
    const { added, missing, ctx } = this, at = [added.length, missing.length, ctx.bodies.length, ctx.keep.length, this.n];
    if (run()) return true;
    added.length = at[0]; missing.length = at[1]; ctx.bodies.length = at[2]; ctx.keep.length = at[3]; this.n = at[4];
    return false;
  }

  /** The size of a kind: of its design where it has one. A width that is asked for is kept when the design's own is far from it. */
  size(kind: string, w?: number) {
    const it = furn(kind), x = this.design(kind), z = x ? designSize(x) : it;
    return { w: w === undefined || (x && z.w <= w * 1.08 && z.w >= w * 0.72) ? z.w : w, d: z.d, h: z.h, elev: standing(kind, x) ? 0 : it.elev };
  }

  /** Against a wall, trying the sizes in order; reports the item when nothing fits. */
  wall(kinds: (string | [string, number])[], pref: WallPref, chk: Check, label?: string): Furniture | null {
    for (const k of kinds) {
      const [kind, w] = typeof k === 'string' ? [k, undefined] : k;
      const c = onWall(this.ctx, this.size(kind, w), pref, chk);
      if (!c) continue;
      if (chk.keep) this.ctx.keep.push(rectAround(add(c.p, mul(front(c.rot), (c.d + chk.keep) / 2)), c.w, chk.keep, c.rot));
      return this.put(kind, c);
    }
    if (label !== '') this.missing.push(label ?? furn(typeof kinds[0] === 'string' ? kinds[0] : kinds[0][0]).label);
    return null;
  }

  /** An item placed relative to another one (local offset from its centre, own rotation offset). */
  rel(kind: string, host: Furniture, local: Vec2, drot: number, chk: Check, o: { w?: number; h?: number; elev?: number } = {}): Furniture | null {
    const own = this.size(kind, o.w), sz = { ...own, ...(o.h ? { h: o.h } : {}), ...(o.elev !== undefined ? { elev: o.elev } : {}) };
    const p = add(add(host.p, mul(right(host.rot), local.x)), mul(front(host.rot), -local.y));
    const c: Cand = { p, rot: host.rot + drot, ...sz };
    return fits(this.ctx, c, chk) ? this.put(kind, c) : null;
  }

  /** A rug under a point, as large as fits (down to 60%). */
  rug(kind: string, at: Vec2, rot: number, w: number, dd: number) {
    const x = this.design(kind), own = x ? designSize(x) : null, D = own ? Math.min(dd * 1.1, (w * own.d) / own.w) : dd;
    for (let k = 1; k >= 0.6; k -= 0.1) {
      const c: Cand = { p: at, rot, w: Math.round((w * k) / 10) * 10, d: Math.round((D * k) / 10) * 10, h: own?.h ?? 10, elev: 0 };
      if (rectInside(rectAround(c.p, c.w, c.d, c.rot), this.ctx.net, 60)) { this.put(kind, c, own ? {} : { color: this.s.rug }); return; }
    }
  }

  /** A ceiling light (pick of the style, or the given kind) at a point, if the room has none there. Over a table a hanging lamp comes down to about 85 cm above it. */
  lamp(at: Vec2, kind = this.s.pick.lamp, table?: Furniture) {
    if (this.ctx.bodies.some((b) => /lamp|pendant|chandelier|ceiling-|downlight|globe|spots/.test(b.kind) && b.z0 > 1500 && pointInPoly(at, b.poly))) return;
    const sz = this.size(kind), { design, net } = this.ctx;
    // (Below the part of the ceiling that is lowered for hidden light.)
    const top = this.ctx.ceiling - (design?.cove ? ceilingDown(design, net, at) - design.drop : 0);
    if (table && this.design(kind)?.hang) sz.h = Math.max(sz.h, Math.min(1500, Math.round(top - table.h - 850)));
    this.put(kind, { p: at, rot: 0, ...sz, elev: Math.max(0, top - sz.h) });
  }

  /** Curtains over the windows and glass doors of the room (none where one already hangs). */
  curtains() {
    const done: Vec2[] = [];
    for (const e of this.ctx.edges) for (const { s0, s1, o } of e.ops) {
      if (o.kind.startsWith('door') && o.kind !== 'door-glass') continue;
      const mid = add(e.a, mul(e.u, (s0 + s1) / 2));
      if (done.some((q) => Math.hypot(q.x - mid.x, q.y - mid.y) < 600)) continue;
      if (this.ctx.bodies.some((b) => CURTAIN.test(b.kind) && b.poly.some((q) => Math.hypot(q.x - mid.x, q.y - mid.y) < (s1 - s0) / 2 + 600))) continue;
      const it = furn(this.s.curtain.kind);
      const w = Math.min(s1 - s0 + 400, e.len - 40), h = Math.min(this.ctx.ceiling - 30, Math.max(o.sill + o.height + 250, 2200));
      const t = Math.min(Math.max((s0 + s1) / 2, w / 2 + 20), e.len - w / 2 - 20);
      const c: Cand = { p: add(add(e.a, mul(e.u, t)), mul(e.n, it.d / 2 + 2)), rot: rotFacing(e.n), w, d: it.d, h, elev: 0 };
      if (!fits(this.ctx, c, { noZones: true })) continue;
      // (Thick cloth is drawn to the sides: closed, it would leave the room dark by day.)
      this.put(this.s.curtain.kind, c, mat(this.s.curtain.mat).opacity > 0.95 && !/tie|double/.test(this.s.curtain.kind) ? { opt: { open: 65 } } : {});
      done.push(mid);
    }
  }

  /** Plants and other floor decor in free corners. */
  corner(kind: string) {
    const sz = this.size(kind);
    const c = onWall(this.ctx, sz, { at: 'corner', gap: 60 }, { front: 300 });
    if (c) this.put(kind, c);
  }

  /** An accessory on top of an item (a vase on a table, a lamp on a nightstand). */
  onTop(kind: string, host: Furniture | null, offset = v2(0, 0)) {
    if (!host) return;
    const p = add(add(host.p, mul(right(host.rot), offset.x)), mul(front(host.rot), -offset.y));
    const sz = this.size(kind);
    this.put(kind, { p, rot: host.rot, ...sz, elev: Math.round(surfaceTop(host, p)) }, {});
  }

  /** A wall item above another item (a picture over the sofa, a mirror over the basin). */
  above(kind: string, host: Furniture | null, elev?: number) {
    if (!host) return;
    const sz = this.size(kind);
    const back = mul(front(host.rot), -1);
    const p = add(host.p, mul(back, host.d / 2 - sz.d / 2 - 2));
    const z = elev ?? Math.max(sz.elev, host.elev + host.h + 200);
    if (!this.wallAt(p, front(host.rot), sz.w)) return;
    const c: Cand = { p, rot: host.rot, ...sz, elev: Math.min(z, this.ctx.ceiling - sz.h - 50) };
    if (fits(this.ctx, c, { noZones: false })) this.put(kind, c);
  }

  /** Is there a wall just behind a point, for an item of this width that looks along `n`. */
  wallAt(p: Vec2, n: Vec2, w: number): boolean {
    return this.ctx.edges.some((e) => { const t = dot(sub(p, e.a), e.u); return dot(e.n, n) > 0.98 && Math.abs(dot(sub(p, e.a), e.n)) < 200 && backed(e, t - w / 2, t + w / 2); });
  }

  /** A table with chairs around it. */
  diningSet(table: string, chair: string, near?: Vec2): Furniture | null {
    const it = this.size(table), ch = this.size(chair);
    const round = /round/.test(table);
    const n = round ? 4 : it.w >= 2000 ? 3 : 2;
    const ext = ch.d - 120;
    const c = freeSpot(this.ctx, it.w + (round ? 2 * ext : 0), it.d + 2 * ext, it.h, near, { sides: 0 });
    if (!c) { this.missing.push(furn(table).label); return null; }
    const t = this.put(table, { ...c, w: it.w, d: it.d, h: it.h, elev: 0 });
    const R = right(t.rot), F = front(t.rot);
    const seats: { p: Vec2; rot: number }[] = [];
    if (round) for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2; const dir = add(mul(R, Math.cos(a)), mul(F, Math.sin(a))); seats.push({ p: add(t.p, mul(dir, it.w / 2 + ch.d / 2 - 120)), rot: rotFacing(dir) + 180 }); }
    else for (const side of [-1, 1]) for (let k = 0; k < n; k++) {
      const x = -it.w / 2 + (it.w * (k + 0.5)) / n;
      const dir = mul(F, side);
      seats.push({ p: add(add(t.p, mul(R, x)), mul(dir, it.d / 2 + ch.d / 2 - 120)), rot: rotFacing(dir) + 180 });
    }
    // 6.1: a table of 1.60 m and more also seats one at each end, where the room lets it.
    if (!round && it.w >= 1600) for (const side of [-1, 1]) { const dir = mul(R, side); seats.push({ p: add(t.p, mul(dir, it.w / 2 + ch.d / 2 - 60)), rot: rotFacing(dir) + 180 }); }
    // Chairs face the table: their front (−y) points back to it.
    const seat = (sp: { p: Vec2; rot: number }): Cand => ({ p: sp.p, rot: sp.rot, w: ch.w, d: ch.d, h: ch.h, elev: 0 });
    const free = (sp: { p: Vec2; rot: number }) => fits(this.ctx, seat(sp), { noZones: false, ignoreKinds: new RegExp(`^${table}$`) });
    const ends = !round && it.w >= 1600 ? seats.splice(-2) : [];
    for (const sp of [...seats, ...(ends.every(free) ? ends : [])]) if (free(sp)) this.put(chair, seat(sp));
    return t;
  }
}

const hasOp = (e: Edge, door: boolean) => e.ops.some((x) => isDoor(x.o) === door);
/** Is there a wall (for the television) opposite an edge. */
const facingWall = (ctx: RoomCtx, e: Edge) => ctx.edges.some((o) => dot(o.n, e.n) < -0.9 && o.len > 1200 && backed(o, o.len / 2 - 600, o.len / 2 + 600));
const opsCost = (e: Edge, doorCost: number, winCost: number) => (hasOp(e, true) ? doorCost : 0) + (hasOp(e, false) ? winCost : 0);

function living(F: Furnisher) {
  const { s, ctx } = F;
  F.curtains();
  const sofa = F.wall([s.pick.sofa, ['sofa-3', 2200], ['sofa-2', 1600]], { edge: (e) => opsCost(e, 2500, 900) - Math.min(e.len, 6000) * 0.3 + (facingWall(ctx, e) ? 0 : 2500), open: 300 }, { front: 1300 });
  let coffee: Furniture | null = null;
  if (sofa) {
    const at = (k: string) => v2(0, -(sofa.d / 2 + 420 + F.size(k).d / 2));
    coffee = F.rel(s.pick.coffee, sofa, at(s.pick.coffee), 0, {}) ?? F.rel('coffee-round', sofa, at('coffee-round'), 0, {});
    if (!coffee) F.missing.push('שולחן סלון');
    const Fd = front(sofa.rot);
    // TV unit on the wall the sofa looks at.
    const tv = F.wall([['tv-unit', 2000], ['tv-unit', 1600], ['tv-unit', 1200]], { edge: (e) => (dot(e.n, Fd) < -0.9 ? 0 : null), at: sofa.p, open: 3000 }, { front: 500 }, 'מזנון טלוויזיה');
    // The screen is not wider than its unit; it hangs above it, or stands on it where there is no wall.
    if (tv) { const t = furn('tv'), w = Math.min(t.w, Math.max(1000, tv.w - 80)); F.rel('tv', tv, v2(0, tv.d / 2 - 60), 0, { noZones: true }, { w, h: Math.round((t.h * w) / t.w), elev: F.wallAt(sub(tv.p, mul(front(tv.rot), tv.d / 2)), front(tv.rot), tv.w) ? Math.max(t.elev, tv.h + 110) : tv.h }); }
    F.rug(s.pick.rug, add(sofa.p, mul(Fd, sofa.d / 2 + 600)), sofa.rot, Math.max(2000, sofa.w + 300), 1900);
    if (ctx.area >= 14e6 && coffee) {
      const aw = F.size(s.pick.armchair).w;
      for (const side of [1, -1]) {
        const a = F.rel(s.pick.armchair, coffee, v2(side * (coffee.w / 2 + 350 + aw / 2), 0), -side * 90, {});
        if (a) break;
      }
    }
    F.above('wall-art', sofa, 1350);
    const st = F.size('side-table'), side = F.rel('side-table', sofa, v2(sofa.w / 2 + 50 + st.w / 2, sofa.d / 2 - 20 - st.d / 2), 0, {});
    if (side) F.onTop('lamp-table', side);
    // 6.1: a standing lamp on the other side.
    const fl = F.size('lamp-floor');
    if (ctx.area >= 14e6 && !s.pick.decor.includes('lamp-floor')) F.rel('lamp-floor', sofa, v2(-(sofa.w / 2 + 60 + fl.w / 2), sofa.d / 2 - 40 - fl.d / 2), 0, {});
  }
  for (const k of s.pick.decor) if (!/wall-art|mirror|shelf|vase|flowers/.test(k)) F.corner(k);
  if (coffee) {
    const wide = coffee.w >= 1000 && coffee.d >= 480;
    F.onTop(s.pick.decor.includes('flowers-vase') ? 'flowers-vase' : 'vase', coffee, v2(wide ? coffee.w * 0.22 : 0, 0));
    if (wide) F.onTop('bowl', coffee, v2(-coffee.w * 0.2, 0));
  }
  F.lamp(coffee?.p ?? ctx.center, s.pick.lamp === 'globe-lights' ? 'pendant' : s.pick.lamp);
}

function bedroom(F: Furnisher, kids: boolean) {
  const { s, ctx } = F;
  F.curtains();
  const beds: (string | [string, number])[] = kids ? ['bed-kids', 'bed-single'] : [s.pick.bed, ['bed-queen', 1760], ['bed-double', 1600], ['bed-double', 1400], 'bed-single'];
  const bed = F.wall(beds, { edge: (e) => opsCost(e, 4000, 1500) - Math.min(e.len, 4500) * 0.2, at: kids ? 'corner' : 'center', open: 3000 }, { front: 650, sides: kids ? 0 : 550, bothSides: false });
  if (bed && !kids) {
    for (const side of [-1, 1]) {
      const z = F.size('nightstand'), ns = F.rel('nightstand', bed, v2(side * (bed.w / 2 + 50 + z.w / 2), bed.d / 2 - 10 - z.d / 2), 0, {});
      if (ns) F.onTop('lamp-table', ns);
    }
    F.rug(s.pick.rug === 'rug-round' ? 'rug' : s.pick.rug, add(bed.p, mul(front(bed.rot), bed.d * 0.22)), bed.rot, bed.w + 1000, 1800);
    F.above('wall-art', bed, Math.max(1350, bed.h + 250));
  }
  F.wall([['wardrobe-sliding', 2400], ['wardrobe-sliding', 1800], ['wardrobe', 1200]], { edge: (e) => opsCost(e, 300, 2500), at: 'corner', open: 4000 }, { front: 700 }, 'ארון בגדים');
  if (kids) {
    const desk = F.wall([['desk', 1200], ['desk', 1000]], { edge: (e) => (hasOp(e, false) ? -500 : 0) }, { front: 750 }, 'שולחן כתיבה');
    if (desk) { F.rel('office-chair', desk, v2(0, -(desk.d / 2 + 150)), 180, { ignoreKinds: /^desk/ }); F.onTop('lamp-table', desk, v2(-desk.w * 0.36, desk.d * 0.15)); }
    F.rug('rug-round', ctx.center, 0, 1600, 1600);
  } else if (ctx.area >= 13e6) F.wall([['dresser', 1200]], { edge: (e) => opsCost(e, 800, 0) }, { front: 600 }, '');
  F.corner(s.pick.decor.find((k) => /plant/.test(k)) ?? 'plant-snake');
  F.lamp(bed ? add(bed.p, mul(front(bed.rot), bed.d * 0.3)) : ctx.center, s.pick.lamp === 'chandelier' ? 'pendant' : s.pick.lamp === 'globe-lights' ? 'pendant' : s.pick.lamp);
}

/** 6.1: whether a window behind an item against a wall reaches up to where its wall cabinets would hang. */
function windowBehind(ctx: RoomCtx, f: Furniture): boolean {
  return ctx.edges.some((e) => {
    if (dot(front(f.rot), e.n) < 0.98 || Math.abs(dot(sub(f.p, e.a), e.n) - f.d / 2) > 150) return false;
    const t = dot(sub(f.p, e.a), e.u);
    return e.ops.some(({ s0, s1, o }) => !isDoor(o) && o.sill + o.height > UPPER.z0 + 30 && o.sill < UPPER.z1 && Math.min(s1, t + f.w / 2) - Math.max(s0, t - f.w / 2) > 60);
  });
}

function kitchen(F: Furnisher) {
  const { s, ctx } = F;
  const hasRun = ctx.bodies.some((b) => /^kitchen-(straight|l|u|base)/.test(b.kind));
  if (!hasRun) {
    // Wall cabinets need a wall behind them; on the open side of a plan only the low cabinets can stand.
    const edge = (e: Edge) => opsCost(e, 900, 200) - e.len * 0.5;
    const run = F.wall([['kitchen-straight', 3600], ['kitchen-straight', 3000], ['kitchen-straight', 2400], ['kitchen-straight', 1800]], { edge, open: null }, { front: 1000 }, '') ?? F.wall([['kitchen-base', 3000], ['kitchen-base', 2400], ['kitchen-base', 1800]], { edge }, { front: 1000 }, 'מטבח');
    if (run) {
      // (No cabinets over a window: it stays free above the worktop.)
      if (run.kind === 'kitchen-straight' && windowBehind(ctx, run)) run.opt = { ...run.opt, upper: 'none' };
      const fr = furn('fridge-double');
      for (const side of [1, -1]) {
        if (F.rel('fridge-double', run, v2(side * (run.w / 2 + 20 + fr.w / 2), run.d / 2 - fr.d / 2), 0, { front: 900 })) break;
      }
    }
  }
  if (ctx.area >= 11e6) {
    const t = F.diningSet(s.pick.dining === 'dining-oval' ? 'dining-table' : s.pick.dining, s.pick.chair);
    if (t) { F.lamp(t.p, s.pick.lamp === 'ceiling-flush' ? 'pendant' : s.pick.lamp, t); F.onTop('flowers-vase', t); }
  } else F.lamp(ctx.center);
}

function dining(F: Furnisher) {
  const { s } = F;
  F.curtains();
  const t = F.diningSet(s.pick.dining, s.pick.chair);
  const board = F.wall([['sideboard', 1800], ['sideboard', 1400]], { edge: (e) => opsCost(e, 1500, 800) }, { front: 700 }, '');
  if (board) { F.above('mirror-deco', board, board.h + 250); F.onTop('lamp-table', board, v2(-board.w * 0.33, 0)); F.onTop('vase', board, v2(board.w * 0.3, 0)); }
  if (t) { F.lamp(t.p, s.pick.lamp === 'ceiling-flush' ? 'pendant' : s.pick.lamp === 'globe-lights' ? 'pendant' : s.pick.lamp, t); F.onTop('flowers-vase', t); }
}

function office(F: Furnisher) {
  const { s, ctx } = F;
  F.curtains();
  const desk = F.wall([['desk', 1400], ['desk', 1200]], { edge: (e) => (hasOp(e, false) ? -800 : 0) + (hasOp(e, true) ? 2000 : 0) }, { front: 800 }, 'שולחן עבודה');
  if (desk) {
    F.rel('office-chair', desk, v2(0, -(desk.d / 2 + 150)), 180, { ignoreKinds: /^desk/ });
    F.onTop('monitor', desk, v2(0, desk.d / 2 - F.size('monitor').d / 2 - 60));
    F.onTop('lamp-table', desk, v2(-desk.w * 0.38, desk.d * 0.2));
  }
  F.wall(['bookcase', ['bookcase', 900]], { edge: (e) => opsCost(e, 1500, 2500), at: 'corner' }, { front: 600 }, 'ספרייה');
  if (ctx.area >= 10e6) F.wall([s.pick.armchair], { at: 'corner' }, { front: 500 }, '');
  F.corner('plant-large');
  F.lamp(ctx.center, 'pendant');
}

/** The wash basins of a bathroom: a double one, or a cabinet with one bowl, or a small one on the wall. */
const BASINS = { double: ['basin-double', 1400], wide: ['vanity-cabinet', 900], narrow: ['vanity-cabinet', 700], small: ['basin', undefined] } as const;

/**
 * A bathroom: toilet, basin, shower and, where there is room, a bathtub. Each keeps the floor in front of it free, so the
 * sizes and places are tried one after the other, from the most comfortable, until all of it fits.
 */
function bath(F: Furnisher, wc: boolean) {
  const { ctx } = F, { area } = ctx;
  type Set = { basin: keyof typeof BASINS; tub?: boolean; shower?: boolean };
  const shower: Set[] = [...(area >= 5e6 ? [{ basin: 'double' } as Set] : []), { basin: 'wide' }, { basin: 'narrow' }, { basin: 'small' }].map((x) => ({ ...x, shower: true }) as Set);
  const sets: Set[] = wc ? [{ basin: 'small' }] : [...(area >= 6e6 ? shower.slice(0, 2).map((x) => ({ ...x, tub: true })) : []), ...shower, { basin: 'narrow' }, { basin: 'small' }];
  const place = ({ basin, tub, shower }: Set, side: Edge | null, all: boolean): boolean => {
    const done: (Furniture | null)[] = [], [kind, w] = BASINS[basin], tall = { front: 600, keep: 550 };
    done.push(F.wall(['toilet'], { edge: (e) => opsCost(e, 3000, 300) + (side && e !== side ? 6000 : 0), at: 'corner', gap: 10 }, { front: 550, keep: 520, sides: 150, bothSides: true }));
    const b = F.wall([w ? [kind, w] : kind], { edge: (e) => opsCost(e, 2000, 600) }, { front: wc ? 600 : 700, keep: 600 }, 'כיור');
    done.push(b);
    if (shower) {
      const kinds: (string | [string, number])[] = ['shower-rect', 'shower-corner', 'shower', ['shower', 800]], pref: WallPref = { edge: (e) => opsCost(e, 4000, 600), at: 'corner', gap: 5 };
      done.push(F.wall(kinds, pref, tall, '') ?? F.wall(kinds, pref, { ...tall, high: true }, 'מקלחון'));
    } else if (!wc) F.missing.push('מקלחון');
    if (tub) done.push(F.wall(['bathtub', ['bathtub', 1500]], { edge: (e) => opsCost(e, 4000, 0), at: 'corner', gap: 5 }, { front: 550 }, ''));
    if (b && kind === 'vanity-cabinet') F.onTop('basin-inset', b);
    if (b) F.above(!wc && b.w >= 900 ? 'mirror-lit' : 'mirror-round', b, b.w >= 900 ? 1000 : 1050);
    return !all || done.every(Boolean);
  };
  const sides = [null, ...ctx.edges.filter((e) => e.len > 800)];
  if (!sets.some((x) => sides.some((side) => F.attempt(() => place(x, side, true))))) place(sets[sets.length - 1], null, false);
  if (!wc) {
    F.wall(['towel-rail'], { edge: (e) => opsCost(e, 500, 1000) }, {}, '');
    // One washing machine in a home, and none in a bathroom when there is a laundry.
    if (area >= 5.5e6 && !ctx.d.furniture.some((f) => f.kind === 'washer') && !ctx.d.rooms.some((r) => /כביסה/.test(r.name))) F.wall(['washer'], { edge: (e) => opsCost(e, 2000, 0), at: 'corner' }, { front: 650 }, '');
  }
  F.lamp(ctx.center, 'ceiling-flush');
}

function balcony(F: Furnisher) {
  const { ctx } = F;
  if (ctx.area >= 8e6) {
    const sofa = F.wall(['garden-sofa'], { edge: (e) => opsCost(e, 2500, 800) - e.len * 0.2 }, { front: 1200 }, 'ספת גן');
    if (sofa) F.rel('coffee-square', sofa, v2(0, -(sofa.d / 2 + 400 + 450)), 0, {}, { w: 800 });
    if (sofa) F.rel('garden-armchair', sofa, v2(sofa.w / 2 + 600, -(sofa.d / 2 + 900)), -90, {});
  } else {
    const a = F.wall(['garden-armchair'], { at: 'corner' }, { front: 500 }, 'כורסת גן');
    if (a) F.rel('side-table', a, v2(a.w / 2 + 300, 0), 0, {});
    F.wall(['garden-armchair'], { at: 'corner' }, { front: 500 }, '');
  }
  F.wall([['planter-box', 1200], ['planter-box', 800]], { at: 'corner' }, { front: 300 }, '');
  F.corner('plant-large');
}

function garden(F: Furnisher) {
  const { ctx } = F;
  const sofa = F.wall(['garden-sofa'], { edge: (e) => opsCost(e, 2500, 500) }, { front: 1500 }, 'ספת גן');
  if (sofa) for (const side of [1, -1]) if (F.rel('garden-armchair', sofa, v2(side * (sofa.w / 2 + 500), -(sofa.d / 2 + 1000)), -side * 90, {})) break;
  if (ctx.area >= 25e6) { const t = F.diningSet('garden-table', 'dining-chair'); if (t) F.rel('parasol', t, v2(0, 0), 0, { ignoreKinds: /^garden-table$|^dining-chair$/ }); }
  F.wall([['planter-box', 1200]], { at: 'corner' }, { front: 300 }, '');
  F.corner('outdoor-lamp');
  F.corner('outdoor-lamp');
  if (ctx.area >= 30e6) F.corner('tree-olive');
}

function hall(F: Furnisher) {
  F.corner('coat-rack');
  F.wall(['mirror-deco'], { edge: (e) => opsCost(e, 1500, 1500) }, {}, '');
  F.corner('plant-large');
  F.lamp(F.ctx.center, 'ceiling-flush');
}

/**
 * Furnishes a room for its use with the furniture of a style, as one change. Existing items stay; with replace,
 * the items an earlier automatic furnishing put in this room (still marked as such) are taken out first.
 */
export function furnishRoom(d: BuildingData, m: BuildingModel, roomId: string, use?: RoomUse, styleId?: string, replace = false): FurnishResult {
  const room = d.rooms.find((r) => r.id === roomId);
  const u = use ?? roomUseOf(room?.name ?? '');
  const s = styleById(styleId) ?? STYLES6[0];
  const run = `auto${Date.now().toString(36)}${(rn++).toString(36)}`;
  const lm = m.levels.find((l) => l.rooms.some((r) => r.room.id === roomId));
  const net = lm?.rooms.find((r) => r.room.id === roomId)?.net;
  const old = (f: Furniture) => replace && !!f.auto && !f.locked && !!net && f.levelId === lm!.level.id && pointInPoly(f.p, net);
  const ctx = roomCtx(d, m, roomId, old);
  if (!room || !ctx || u === 'other') return { data: d, added: [], missing: [], use: u, run };
  const F = new Furnisher(ctx, s, run);
  switch (u) {
    case 'living': living(F); break;
    case 'bedroom': bedroom(F, false); break;
    case 'kids': bedroom(F, true); break;
    case 'kitchen': kitchen(F); break;
    case 'dining': dining(F); break;
    case 'office': office(F); break;
    case 'bath': bath(F, false); break;
    case 'wc': bath(F, true); break;
    case 'balcony': balcony(F); break;
    case 'garden': garden(F); break;
    case 'hall': hall(F); break;
  }
  const styled = F.added.map((f) => styleItem(f, s, { furniture: true, curtains: true, lights: true }));
  const kept = d.furniture.filter((f) => !old(f));
  return { data: { ...d, furniture: [...kept, ...styled] }, added: styled, missing: F.missing, use: u, run };
}

// ---------------------------------------------------------------- checking a layout

export type IssueKind = 'overlap' | 'outside' | 'door' | 'window' | 'passage';
export interface LayoutIssue { kind: IssueKind; ids: string[]; msg: string }

/** Free space needed in front of items (mm), for the passage check. */
const FRONT: [RegExp, number, string][] = [
  [/^wardrobe|^pantry|^walkin/, 700, 'ארון'],
  [/^kitchen-(straight|base|l|u)|^dishwasher|^oven|^fridge/, 900, 'מטבח'],
  [/^bed-|^bed$/, 500, 'מיטה'],
  [/^desk|^work-desk/, 700, 'שולחן עבודה'],
  [/^toilet/, 500, 'אסלה'],
  [/^basin|^vanity/, 600, 'כיור'],
  [/^dresser|^bookcase|^sideboard|^file-cabinet/, 600, 'שידה / ספרייה'],
  [/^sofa|^armchair|^garden-sofa/, 350, 'ספה / כורסה'],
];

const nameOf = (f: Furniture) => f.name || furn(f.kind).label;
const cm = (mm: number) => `${Math.round(mm / 10)} ס״מ`;

/**
 * Basic checks of the furniture in a room: items that overlap (in 3D), go through the walls, stand in a door's way
 * or in front of a window, or have too little space in front of them. Hints for a draft, not a standard.
 */
export function checkRoomLayout(d: BuildingData, m: BuildingModel, roomId: string): LayoutIssue[] {
  const ctx = roomCtx(d, m, roomId);
  if (!ctx) return [];
  const items = d.furniture.filter((f) => f.levelId === ctx.levelId && shownEl(d, f) && pointInPoly(f.p, ctx.net));
  const out: LayoutIssue[] = [];
  const isRug = (f: Furniture) => SOFT.test(f.kind) || f.h <= 20;
  const mount = (f: Furniture) => furn(f.kind).mount ?? 'floor';
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i], b = items[j];
    if (isRug(a) || isRug(b) || mount(a) === 'surface' || mount(b) === 'surface') continue;
    if (a.elev + a.h <= b.elev + 1 || b.elev + b.h <= a.elev + 1) continue;
    // Chairs pushed under their table are not a clash.
    if ([a, b].some((x) => /chair|stool/.test(x.kind)) && [a, b].some((x) => /^dining|^garden-table|^desk|^work-desk|^island|^peninsula/.test(x.kind))) continue;
    if (convexOverlap(furnitureOutline(a), furnitureOutline(b), 20)) out.push({ kind: 'overlap', ids: [a.id, b.id], msg: `${nameOf(a)} ו${nameOf(b)} חופפים זה לזה` });
  }
  for (const f of items) {
    if (isRug(f)) continue;
    const poly = furnitureOutline(f);
    if (!rectInside(poly, ctx.net, 40)) out.push({ kind: 'outside', ids: [f.id], msg: `${nameOf(f)} חורג מגבולות החדר (נכנס לקיר)` });
    if (mount(f) === 'ceiling' || CURTAIN.test(f.kind)) continue;
    for (const z of ctx.zones) {
      if (z.door ? f.elev >= z.z1 : f.elev + f.h <= z.z0 || f.elev >= z.z1) continue;
      // (A shower of glass under a high window hides nothing.)
      if (!z.door && z.z0 >= 1300 && f.kind.startsWith('shower')) continue;
      if (convexOverlap(poly, z.poly, 10)) { out.push({ kind: z.door ? 'door' : 'window', ids: [f.id], msg: z.door ? `${nameOf(f)} חוסם את המעבר בדלת` : `${nameOf(f)} עומד לפני חלון ומסתיר אותו` }); break; }
    }
    const req = FRONT.find(([re]) => re.test(f.kind));
    if (req && mount(f) === 'floor') {
      const F = front(f.rot);
      const others = items.filter((o) => o !== f && !isRug(o) && mount(o) !== 'ceiling' && mount(o) !== 'surface' && o.elev < 900 && !(/^sofa|^armchair/.test(f.kind) && /coffee|side-table|ottoman/.test(o.kind)) && !(/^desk|^work-desk/.test(f.kind) && /chair/.test(o.kind)));
      let free = 0;
      for (let dd = 50; dd <= req[1]; dd += 50) {
        const zone = rectAround(add(f.p, mul(F, f.d / 2 + dd / 2)), f.w * 0.9, dd, f.rot);
        if (!rectInside(zone, ctx.net, 5) || others.some((o) => convexOverlap(zone, furnitureOutline(o), 5))) break;
        free = dd;
      }
      if (free < req[1]) out.push({ kind: 'passage', ids: [f.id], msg: `לפני ${nameOf(f)} יש רק ${cm(free)} פנויים (מומלץ לפחות ${cm(req[1])})` });
    }
  }
  return out;
}

export const ISSUE_LABELS: Record<IssueKind, string> = { overlap: 'התנגשות', outside: 'חריגה מהחדר', door: 'חסימת דלת', window: 'חסימת חלון', passage: 'מעבר צר' };
