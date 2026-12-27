// 6.1: typing a new number in a dimension changes the drawing. In a plan the wall, the opening or the item at one of its
// ends moves (walls joined to it stretch), or its size changes when both ends are on the same element. In sections and
// elevations the same works for heights too: a sill, a window, the ceiling of a level.

import { type Vec2, v2 } from '../geometry/vec';
import { lineIndex, type LineOf } from '../measure/anchor';
import type { Measure } from '../measure/model';
import { add, dist, dot, mul, norm, sub } from '../site/poly';
import { pocketReach } from './doors61';
import { EL_LABELS, findEl, isLocked, moveWallEnd, translateIds } from './edit';
import { furn } from './furniture';
import { MIN_CEILING, raiseCeiling } from './levels';
import { planLines, sectionLines } from './measures';
import type { BuildingModel } from './model';
import { checkWallOpenings, fitOpening, openingDef } from './openings';
import type { BSectionResult } from './section';
import type { Beam, BldSection, BuildingData, Column, Furniture, Opening, Roof, Slab, Stair, Wall } from './types';

/** What a measurement lies on: the edges its points are attached to, and for a section, the direction it runs in. */
export interface MeasurePlace { line: LineOf; along?: Vec2 }
export const planPlace = (d: BuildingData, m: BuildingModel, levelId: string): MeasurePlace => ({ line: lineIndex(planLines(d, m, levelId)) });
export const sectionPlace = (res: BSectionResult, sec: Pick<BldSection, 'a' | 'b' | 'side'>): MeasurePlace => ({ line: lineIndex(sectionLines(res)), along: mul(norm(sub(sec.b, sec.a)), sec.side) });

/** What happens at an end of a distance when its number changes. */
export interface Change {
  id: string;
  label: string;
  /** In words, for the side panel. */
  note: string;
  /** The project with the distance set to mm, or why it cannot be. */
  apply: (mm: number) => BuildingData | string;
}

type End = 0 | 1;
const NO_ROOM = 'אין לפתח מקום בקיר במידה הזו.';
const label = (d: BuildingData, id: string) => { const f = findEl(d, id)!; return f.type === 'opening' ? openingDef((f.el as Opening).kind).label : f.type === 'furniture' ? (f.el as Furniture).name || furn((f.el as Furniture).kind).label : EL_LABELS[f.type]; };

/** The edge at an end that stands across the measured line. ok: the elements that count. */
function edgeAt(d: BuildingData, x: Measure, end: End, line: LineOf, ok: (type: string | undefined, id: string) => boolean): { id: string; k: string } | null {
  if (x.kind !== 'dist' || !x.on?.[end]?.length || dist(x.pts[0], x.pts[1]) < 1) return null;
  const u = norm(sub(x.pts[1], x.pts[0]));
  let best: { id: string; k: string } | null = null, bd = 0.3;
  for (const [id, k] of x.on[end]) {
    const l = line(id, k);
    if (!l || !ok(findEl(d, id)?.type, id)) continue;
    const c = Math.abs(dot(norm(sub(l.b, l.a)), u));
    if (c < bd - 1e-6) { bd = c; best = { id, k }; }
  }
  return best;
}

export function changeAt(d: BuildingData, m: BuildingModel, x: Measure, end: End, place?: MeasurePlace): Change | null {
  const c = x.sectionId ? (place?.along ? inSection(d, x, end, place.line, place.along) : null) : inPlan(d, x, end, (place ?? planPlace(d, m, x.levelId)).line);
  if (!c) return null;
  const locked = isLocked(d, c.id);
  return { ...c, apply: (mm) => (mm < 1 ? 'המידה קטנה מדי.' : locked ? `${c.label}: נעול. אפשר לשחרר את הנעילה במאפיינים שלו.` : c.apply(mm)) };
}

export function setDistance(d: BuildingData, m: BuildingModel, x: Measure, mm: number, end: End, place?: MeasurePlace): { data: BuildingData } | { error: string } {
  const c = changeAt(d, m, x, end, place);
  if (!c) return { error: 'אין בקצה הזה קיר, פתח או פריט שאפשר להזיז.' };
  const r = c.apply(mm);
  return typeof r === 'string' ? { error: r } : { data: r };
}

const patch = <T extends { id: string }>(l: T[], id: string, p: Partial<T>): T[] => l.map((q) => (q.id === id ? { ...q, ...p } : q));

/** An opening moved along its wall, or made wider on one side. */
function alongWall(d: BuildingData, op: Opening, dv: Vec2, wider: number): BuildingData | string {
  const w = d.walls.find((q) => q.id === op.wallId) as Wall, along = dot(dv, norm(sub(w.b, w.a)));
  const next = wider ? { ...op, width: op.width + wider, pos: op.pos + along / 2 } : { ...op, pos: op.pos + along };
  const pos = next.width >= 100 ? fitOpening(w, d.openings, next.width, next.pos, op.id, op.phase, pocketReach(next)) : null;
  return pos === null || Math.abs(pos - next.pos) > 0.5 ? NO_ROOM : { ...d, openings: patch(d.openings, op.id, next) };
}

function inPlan(d: BuildingData, x: Measure, end: End, line: LineOf): Change | null {
  const ok = (t?: string) => t === 'wall' || t === 'opening' || t === 'furniture' || t === 'column' || t === 'stair';
  const a = edgeAt(d, x, end, line, ok), o = edgeAt(d, x, end ? 0 : 1, line, ok);
  if (!a) return null;
  const L = dist(x.pts[0], x.pts[1]), out = mul(norm(sub(x.pts[1], x.pts[0])), end ? 1 : -1), dv = (mm: number) => mul(out, mm - L);
  const same = o?.id === a.id && o.k !== a.k, f = findEl(d, a.id)!, base = { id: a.id, label: label(d, a.id) };
  if (f.type === 'opening') return { ...base, note: same ? 'רוחב הפתח משתנה.' : 'הפתח זז לאורך הקיר.', apply: (mm) => alongWall(d, f.el as Opening, dv(mm), same ? mm - L : 0) };
  if (f.type === 'wall') {
    if (same && 'LR'.includes(a.k) && 'LR'.includes(o.k)) return { ...base, note: 'עובי הקיר משתנה.', apply: (mm) => ({ ...d, walls: patch(d.walls, a.id, { thickness: mm }) }) };
    if (a.k === 'a' || a.k === 'b') { const w = f.el as Wall, k = a.k; return { ...base, note: 'הקיר מתארך או מתקצר.', apply: (mm) => moveWallEnd(d, w.id, k, add(w[k], dv(mm))) }; }
    return { ...base, note: 'הקיר זז, ומה שמחובר אליו נמתח איתו.', apply: (mm) => translateIds(d, [a.id], dv(mm)) };
  }
  if (same && (f.type === 'furniture' || f.type === 'column')) {
    // Edges 0 and 2 are the front and the back; 1 and 3 are the sides. The other edge stays where it is.
    return { ...base, note: 'מידת הפריט משתנה.', apply: (mm) => resize(d, a.id, Number(a.k) % 2 ? 'w' : 'd', mm, mul(dv(mm), 0.5)) };
  }
  return { ...base, note: 'הפריט זז.', apply: (mm) => translateIds(d, [a.id], dv(mm)) };
}

/** An item or a column with a new size, moved so that its other side stays where it is. */
function resize(d: BuildingData, id: string, size: 'w' | 'd', mm: number, by: Vec2): BuildingData {
  const fix = <T extends Furniture | Column>(l: T[]): T[] => l.map((q) => (q.id !== id ? q : { ...q, [size]: mm, ...('round' in q && q.round ? { w: mm, d: mm } : {}), p: add(q.p, by) }));
  return { ...d, furniture: fix(d.furniture), columns: fix(d.columns) };
}

const AUTO = /^auto-(ceiling|floor)-(.+)-\d+$/;

/** The level whose ceiling is the under side of something (its own ceiling, or the floor of the level above). */
function ceilingOf(d: BuildingData, id: string, k: string): string | null {
  const m = AUTO.exec(id), f = m ? null : findEl(d, id);
  if (k === 'z0' && m?.[1] === 'ceiling') return m[2];
  if (k === 'z0' && m) { const up = d.levels.find((l) => l.id === m[2]); return d.levels.find((l) => up && l.id !== up.id && Math.abs(l.elevation + l.ceilingHeight - (up.elevation - up.slabThickness)) < 30)?.id ?? null; }
  // Walls and columns without a height of their own reach the ceiling.
  if (k === 'z1' && (f?.type === 'wall' || f?.type === 'column') && (f.el as Wall | Column).height === null) return (f.el as Wall).levelId;
  if (k === 'z0' && (f?.type === 'room' || (f?.type === 'slab' && (f.el as Slab).kind === 'ceiling'))) return (f.el as unknown as Slab).levelId;
  return null;
}

function inSection(d: BuildingData, x: Measure, end: End, line: LineOf, along: Vec2): Change | null {
  const any = (_t: string | undefined, id: string) => id !== 'ground';
  const a = edgeAt(d, x, end, line, any), o = edgeAt(d, x, end ? 0 : 1, line, any), L = dist(x.pts[0], x.pts[1]);
  if (!a) return null;
  const out = mul(norm(sub(x.pts[1], x.pts[0])), end ? 1 : -1), same = o?.id === a.id && o.k !== a.k, f = findEl(d, a.id);
  const base = { id: a.id, label: f ? label(d, a.id) : 'תקרה' };

  if (Math.abs(out.y) > 0.9995) {
    const dz = (mm: number) => (mm - L) * Math.sign(out.y), lv = ceilingOf(d, a.id, a.k);
    if (lv) {
      const level = d.levels.find((l) => l.id === lv)!;
      return { id: a.id, label: 'תקרה', note: `גובה התקרה של "${level.name}" משתנה, וכל מה שמעליה זז איתה.`, apply: (mm) => (level.ceilingHeight + dz(mm) < MIN_CEILING ? 'התקרה תהיה נמוכה מדי.' : raiseCeiling(d, lv, dz(mm))) };
    }
    if (!f) return null;
    switch (f.type) {
      case 'opening': {
        const op = f.el as Opening, w = d.walls.find((q) => q.id === op.wallId), door = openingDef(op.kind).door;
        if (!w || (door && a.k === 'z0')) return null;
        const taller = same || door, wh = w.height ?? d.levels.find((l) => l.id === w.levelId)!.ceilingHeight;
        return { ...base, note: taller ? 'גובה הפתח משתנה.' : 'הפתח עולה או יורד בקיר.', apply: (mm) => {
          const z = dz(mm), next = { ...op, ...(taller ? (a.k === 'z1' ? { height: op.height + z } : { sill: op.sill + z, height: op.height - z }) : { sill: op.sill + z }) };
          if (next.height < 100 || next.sill < 0) return NO_ROOM;
          const e = { ...d, openings: patch(d.openings, op.id, next) }, bad = (q: BuildingData) => checkWallOpenings(w, q.openings, wh).filter((p) => p.id === op.id && p.severe).length;
          return bad(e) > bad(d) ? `${NO_ROOM} גובה הקיר ${wh / 1000} מ׳.` : e;
        } };
      }
      case 'wall': case 'column': {
        const e = f.el as Wall | Column;
        if (a.k !== 'z1' || e.height === null) return null;
        return { ...base, note: f.type === 'wall' ? 'גובה הקיר משתנה.' : 'גובה העמוד משתנה.', apply: (mm) => { const h = e.height! + dz(mm); return h < 100 ? 'הגובה קטן מדי.' : { ...d, walls: patch(d.walls, e.id, { height: h }), columns: patch(d.columns, e.id, { height: h }) }; } };
      }
      case 'furniture': {
        const e = f.el as Furniture, grow = same || (a.k === 'z1' && e.elev === 0);
        return { ...base, note: grow ? 'גובה הפריט משתנה.' : 'הפריט עולה או יורד.', apply: (mm) => {
          const z = dz(mm), next = grow ? (a.k === 'z1' ? { h: e.h + z } : { h: e.h - z, elev: e.elev + z }) : { elev: e.elev + z };
          return (next.h ?? e.h) < 5 || (next.elev ?? e.elev) < 0 ? 'אין מקום לפריט במידה הזו.' : { ...d, furniture: patch(d.furniture, e.id, next) };
        } };
      }
      case 'beam': {
        const e = f.el as Beam;
        return a.k !== 'z0' ? null : { ...base, note: 'גובה הקורה משתנה.', apply: (mm) => { const h = e.h - dz(mm); return h < 20 ? 'הקורה תהיה דקה מדי.' : { ...d, beams: patch(d.beams, e.id, { h }) }; } };
      }
      case 'slab': {
        const e = f.el as Slab;
        return { ...base, note: same ? 'עובי הרצפה משתנה.' : 'המשטח עולה או יורד.', apply: (mm) => (same ? { ...d, slabs: patch(d.slabs, e.id, { thickness: mm, ...(a.k === 'z1' ? { top: e.top + dz(mm) } : {}) }) } : { ...d, slabs: patch(d.slabs, e.id, { top: e.top + dz(mm) }) }) };
      }
      case 'stair': {
        const e = f.el as Stair;
        return a.k !== 'z1' ? null : { ...base, note: 'גובה המדרגות משתנה.', apply: (mm) => { const rise = e.rise + dz(mm); return rise < 100 ? 'המדרגות נמוכות מדי.' : { ...d, stairs: patch(d.stairs, e.id, { rise }) }; } };
      }
      case 'roof': {
        const e = f.el as Roof;
        return same ? null : { ...base, note: 'הגג עולה או יורד.', apply: (mm) => ({ ...d, roofs: patch(d.roofs, e.id, { base: e.base + dz(mm) }) }) };
      }
      default: return null;
    }
  }

  if (Math.abs(out.x) > 0.9995 && f) {
    const dv = (mm: number) => mul(along, (mm - L) * Math.sign(out.x)), side = Math.sign(out.x);
    const across = (u: Vec2) => Math.abs(dot(u, along));
    if (f.type === 'opening') {
      const op = f.el as Opening, w = d.walls.find((q) => q.id === op.wallId);
      return !w || across(norm(sub(w.b, w.a))) < 0.99 ? null : { ...base, note: same ? 'רוחב הפתח משתנה.' : 'הפתח זז לאורך הקיר.', apply: (mm) => alongWall(d, op, dv(mm), same ? mm - L : 0) };
    }
    if (f.type === 'wall') {
      const w = f.el as Wall, c = across(norm(sub(w.b, w.a)));
      if (c < 0.02) {
        if (same) return { ...base, note: 'עובי הקיר משתנה.', apply: (mm) => ({ ...d, walls: patch(d.walls, w.id, { thickness: mm }) }) };
        return { ...base, note: 'הקיר זז, ומה שמחובר אליו נמתח איתו.', apply: (mm) => translateIds(d, [w.id], dv(mm)) };
      }
      if (c < 0.99) return null;
      // The end of a wall that is seen from the front: the wall that crosses it there moves, or the wall itself ends elsewhere.
      const at = line(w.id, a.k)?.a.x ?? 0, turn = d.walls.find((q) => q.id !== w.id && q.levelId === w.levelId && across(norm(sub(q.b, q.a))) < 0.02 && ['s0', 's1'].some((k) => { const l = line(q.id, k); return l && Math.abs(l.a.x - at) < 1; }) && [q.a, q.b].some((p) => dist(p, w.a) < 5 || dist(p, w.b) < 5));
      if (turn) return { id: turn.id, label: 'קיר', note: 'הקיר זז, ומה שמחובר אליו נמתח איתו.', apply: (mm) => translateIds(d, [turn.id], dv(mm)) };
      const k = (dot(w.b, along) - dot(w.a, along)) * side > 0 ? 'b' : 'a';
      return { ...base, note: 'הקיר מתארך או מתקצר.', apply: (mm) => moveWallEnd(d, w.id, k, add(w[k], dv(mm))) };
    }
    if (f.type === 'furniture' || f.type === 'column') {
      const e = f.el as Furniture | Column, r = (e.rot * Math.PI) / 180, c = across(v2(Math.cos(r), Math.sin(r)));
      if (same && c > 0.001 && c < 0.999) return null;
      return { ...base, note: same ? 'מידת הפריט משתנה.' : 'הפריט זז.', apply: (mm) => (same ? resize(d, e.id, c > 0.5 ? 'w' : 'd', mm, mul(dv(mm), 0.5)) : translateIds(d, [e.id], dv(mm))) };
    }
  }
  return null;
}
