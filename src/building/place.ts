// 4.0: smart placement of library items: on the floor, against a wall (back to the wall, facing the room), on top of
// another item (a vase on a table, books on a shelf) or under the ceiling. The geometry of the item never changes:
// only its position, rotation and height above the floor.

import { type Vec2, v2 } from '../geometry/vec';
import { closestOnSegment, dot, norm, pointInPoly, sub } from '../site/poly';
import type { BuildingData, CeilingDesign, Level } from './types';
import type { BuildingModel } from './model';
import { furnitureOutline, shownEl } from './model';
import { furn, itemParts, partBottom, partTop, type Mount } from './furniture';
import { ceilingDown } from './cove61';

export interface Placement { p: Vec2; rot: number; elev: number; mount: Mount; on?: string; note?: string }

/** Height of the top of a placed item above its level's floor. */
export function furnitureTop(f: BuildingData['furniture'][number]): number {
  const parts = itemParts(f);
  return f.elev + (parts.length ? Math.max(...parts.map(partTop)) : f.h);
}

/**
 * 5.0: height of the surface of an item at the point p, where an accessory placed there stands. Under wall cabinets
 * (a kitchen run) it is the worktop, not the top of the cabinets: the lowest surface between 0.60 and 1.25 m with
 * at least 0.40 m free above it. Otherwise the top of the item, as in 4.0.
 */
export function surfaceTop(f: BuildingData['furniture'][number], p: Vec2): number {
  const parts = itemParts(f);
  if (!parts.length) return f.elev + f.h;
  const a = (-f.rot * Math.PI) / 180, dx = p.x - f.p.x, dy = p.y - f.p.y;
  const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
  // Small parts (a tap, a handle, a lever) are not surfaces: only parts at least 15 cm across both ways count.
  const big = (q: (typeof parts)[number]) => q.t === 'cyl' ? q.r >= 75 : q.t === 'poly' ? (() => { const xs = q.pts.map((t) => t[0]), ys = q.pts.map((t) => t[1]); return Math.max(...xs) - Math.min(...xs) >= 150 && Math.max(...ys) - Math.min(...ys) >= 150; })() : q.x1 - q.x0 >= 150 && q.y1 - q.y0 >= 150;
  const over = parts.filter((q) => big(q) && (q.t === 'cyl' ? Math.hypot(lx - q.cx, ly - q.cy) <= q.r : q.t === 'poly' ? pointInPoly(v2(lx, ly), q.pts.map(([x, y]) => v2(x, y))) : lx >= q.x0 - 1 && lx <= q.x1 + 1 && ly >= q.y0 - 1 && ly <= q.y1 + 1));
  const spans = over.map((q) => [partBottom(q), partTop(q)] as [number, number]).sort((x, y) => x[0] - y[0]);
  const merged: [number, number][] = [];
  for (const sp of spans) { const last = merged[merged.length - 1]; if (last && sp[0] <= last[1] + 5) last[1] = Math.max(last[1], sp[1]); else merged.push([...sp]); }
  for (let i = 0; i + 1 < merged.length; i++) {
    const top = merged[i][1];
    if (top >= 600 && top <= 1250 && merged[i + 1][0] - top >= 400) return f.elev + top;
  }
  return furnitureTop(f);
}

/** Where an item of this kind goes when the user clicks at p. */
export function placeItem(d: BuildingData, m: BuildingModel | null, level: Level, kind: string, p: Vec2, rot: number, size?: { w: number; d: number; h: number }, ignoreId?: string): Placement {
  const it = furn(kind);
  const mount: Mount = it.mount ?? 'floor';
  const D = size?.d ?? it.d, H = size?.h ?? it.h;
  if (mount === 'wall') {
    // The nearest wall face within reach: the item's back (+y) against it.
    let best: { q: Vec2; n: Vec2; side: number; dd: number; t: number } | null = null;
    for (const w of d.walls.filter((x) => x.levelId === level.id && shownEl(d, x))) {
      const c = closestOnSegment(p, w.a, w.b);
      const reach = w.thickness / 2 + Math.max(D, 300) + 400;
      if (c.d > reach || (best && c.d >= best.dd)) continue;
      const u = norm(sub(w.b, w.a)), n = v2(-u.y, u.x);
      const side = dot(sub(p, w.a), n) >= 0 ? 1 : -1;
      best = { q: c.q, n, side, dd: c.d, t: w.thickness };
    }
    if (!best) return { p, rot, elev: it.elev, mount, note: 'לא נמצא קיר קרוב. הפריט הוצב במקום שנבחר; קרבי אותו לקיר כדי להצמיד.' };
    const out = v2(best.n.x * best.side, best.n.y * best.side); // from the wall into the room
    const off = best.t / 2 + D / 2 + 2;
    const c = v2(best.q.x + out.x * off, best.q.y + out.y * off);
    // Local +y (back) must point to the wall: (−sin r, cos r) = −out.
    const r = (Math.atan2(out.x, -out.y) * 180) / Math.PI;
    return { p: c, rot: Math.round(r * 1000) / 1000, elev: it.elev, mount };
  }
  if (mount === 'surface') {
    // The smallest item under the point that is not itself an accessory: a table, a shelf, a counter.
    const under = d.furniture
      .filter((f) => f.levelId === level.id && f.id !== ignoreId && shownEl(d, f) && (furn(f.kind).mount ?? 'floor') !== 'surface' && (furn(f.kind).mount ?? 'floor') !== 'ceiling' && pointInPoly(p, furnitureOutline(f)))
      .sort((a, b) => a.w * a.d - b.w * b.d)[0];
    if (!under) return { p, rot, elev: 0, mount, note: 'אין מתחת לנקודה שולחן או משטח. הפריט הוצב על הרצפה; אפשר לשנות את הגובה במאפיינים.' };
    return { p, rot, elev: Math.round(surfaceTop(under, p)), mount, on: under.id };
  }
  if (mount === 'ceiling') {
    const room = m?.levels.find((l) => l.level.id === level.id)?.rooms.find((r) => r.net && pointInPoly(p, r.net));
    const top = level.ceilingHeight - (room ? ceilingDown(room.room.ceiling, room.net!, p) : 0);
    return { p, rot, elev: Math.max(0, top - H), mount };
  }
  return { p, rot, elev: it.elev, mount };
}

/** 6.1: a room's ceiling changes: the lamps that touch it go up or down with the part they hang from. */
export function withCeiling(d: BuildingData, m: BuildingModel, roomId: string, ceiling: CeilingDesign | undefined): BuildingData {
  const lm = m.levels.find((l) => l.rooms.some((r) => r.room.id === roomId)), rm = lm?.rooms.find((r) => r.room.id === roomId), room = d.rooms.find((r) => r.id === roomId);
  const rooms = d.rooms.map((r) => { if (r.id !== roomId) return r; const { ceiling: _old, ...rest } = r; return ceiling ? { ...rest, ceiling } : rest; });
  if (!rm?.net || !lm || !room) return { ...d, rooms };
  const net = rm.net, H = lm.level.ceilingHeight;
  return {
    ...d, rooms,
    furniture: d.furniture.map((f) => {
      if (f.levelId !== lm.level.id || (furn(f.kind).mount ?? 'floor') !== 'ceiling' || !pointInPoly(f.p, net)) return f;
      const was = ceilingDown(room.ceiling, net, f.p), by = was - ceilingDown(ceiling, net, f.p);
      // (Older projects may have lamps that hang from the bare ceiling, just above its finish.)
      return by && Math.abs(H - was - f.elev - f.h) < 60 ? { ...f, elev: Math.max(0, f.elev + by) } : f;
    }),
  };
}

/**
 * 5.0: in 4.0 a sink or a tap placed on a kitchen run with wall cabinets went to the top of the wall cabinets
 * (it showed in the plan but was hidden inside the cabinets in 3D). Such items are moved down to the worktop.
 * Only sinks and taps that sit exactly at the top of the item under them are touched. Returns how many moved.
 */
export function repairSinks(d: BuildingData): number {
  let n = 0;
  for (const f of d.furniture) {
    const it = furn(f.kind);
    if (it.mount !== 'surface' || !(it.cutout || /faucet|^tap-/.test(f.kind))) continue;
    const under = d.furniture.find((u) => u !== f && u.levelId === f.levelId && (furn(u.kind).mount ?? 'floor') !== 'surface' && pointInPoly(f.p, furnitureOutline(u)) && Math.abs(furnitureTop(u) - f.elev) < 1);
    if (!under) continue;
    const top = Math.round(surfaceTop(under, f.p));
    if (top < f.elev - 300) { f.elev = top; n++; }
  }
  return n;
}
