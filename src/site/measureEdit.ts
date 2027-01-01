// 6.1: typing a new number in a dimension of a site changes the site: what stands at one of its ends moves, or its size
// changes when both ends are on the same element (the side of a plot, the width of a path, a street or a bench). In
// sections and elevations the heights of walls, fences, plants and buildings are set the same way.

import type { Vec2 } from '../geometry/vec';
import { lineIndex, type LineOf } from '../measure/anchor';
import type { Change, Measure } from '../measure/model';
import { sectionLines } from '../measure/shapes';
import { translateEl } from './edit';
import { lib, prm } from './library';
import { add, dist, dot, mul, norm, polyArea, signedArea, sub } from './poly';
import { drawingOf, elementLines, elementTitle } from './measures';
import type { SectionResult, SiteModel } from './section';
import type { SiteData, SiteElement } from './types';

type End = 0 | 1;
const has = (e: SiteElement, key: string) => lib(e.kind).fields.some((f) => f.key === key);
/** The element with another size; its limits are those of its field. */
function sized(e: SiteElement, key: string, mm: number): SiteElement | string {
  const f = lib(e.kind).fields.find((q) => q.key === key);
  if (f?.min !== undefined && mm < f.min) return `המידה קטנה מדי: לפחות ${f.min / 1000} מ׳.`;
  if (f?.max !== undefined && mm > f.max) return `המידה גדולה מדי: עד ${f.max / 1000} מ׳.`;
  return { ...e, params: { ...e.params, [key]: mm } };
}

/** What moves when the distance x gets another number, at its first or its second end; null: nothing that can move stands there. */
export function siteChangeAt(d: SiteData, model: SiteModel, x: Measure, end: End, res?: SectionResult | null): Change<SiteData> | null {
  if (x.kind !== 'dist' || !x.on?.[end]?.length || dist(x.pts[0], x.pts[1]) < 1) return null;
  const ids = new Set(x.on.flatMap((a) => (a ?? []).map(([id]) => id)));
  const line = lineIndex(x.sectionId ? (res ? sectionLines(drawingOf(res)) : []) : elementLines(model.items.filter((i) => ids.has(i.e.id))));
  const a = across(x, end, line), o = across(x, end ? 0 : 1, line), e = a && d.elements.find((q) => q.id === a.id);
  if (!a || !e) return null;
  const c = x.sectionId ? inSection(e, a.k, x, end) : inPlan(e, a.k, o?.id === e.id && o.k !== a.k ? o.k : null, x, end);
  if (!c) return null;
  const locked = d.layers.find((l) => l.id === e.layer)?.locked, title = elementTitle(e);
  return { id: e.id, label: title, note: c.note, apply: (mm) => {
    if (mm < 1) return 'המידה קטנה מדי.';
    if (locked) return `${title}: השכבה שלו נעולה.`;
    const next = c.to(mm);
    return typeof next === 'string' ? next : { ...d, elements: d.elements.map((q) => (q.id === e.id ? next : q)) };
  } };
}

/** The edge at an end that stands across the measured line. */
function across(x: Measure, end: End, line: LineOf): { id: string; k: string } | null {
  const u = norm(sub(x.pts[1], x.pts[0]));
  let best: { id: string; k: string } | null = null, bd = 0.3;
  for (const [id, k] of x.on?.[end] ?? []) {
    const l = line(id, k), c = l ? Math.abs(dot(norm(sub(l.b, l.a)), u)) : 1;
    if (c < bd - 1e-6) { bd = c; best = { id, k }; }
  }
  return best;
}

type To = { note: string; to: (mm: number) => SiteElement | string };

/** A side of an area moved along, without turning it inside out. */
function moveSide(e: SiteElement, i: number, by: Vec2): SiteElement | string {
  if (e.geom.type !== 'area') return e;
  const was = e.geom.pts, n = was.length, pts = was.map((p, k) => (k === i || k === (i + 1) % n ? add(p, by) : p));
  return polyArea(pts) < 1e4 || signedArea(pts) > 0 !== signedArea(was) > 0 ? 'אין מקום לצורה במידה הזו.' : { ...e, geom: { ...e.geom, pts } };
}

/** other: the edge of the same element at the other end, if that is where it is. */
function inPlan(e: SiteElement, k: string, other: string | null, x: Measure, end: End): To | null {
  const g = e.geom, L = dist(x.pts[0], x.pts[1]), out = mul(norm(sub(x.pts[1], x.pts[0])), end ? 1 : -1), by = (mm: number) => mul(out, mm - L), i = Number(k.slice(1));
  const moves: To = { note: 'הפריט זז.', to: (mm) => translateEl(e, by(mm)) };
  if (g.type === 'area') {
    // A plot stays where it is: only the side that is measured moves.
    if (other || e.kind === 'lot') return { note: 'הצלע הזו זזה, והשטח משתנה.', to: (mm) => moveSide(e, i, by(mm)) };
    return moves;
  }
  if (!other) return moves;
  if (g.type === 'point') {
    // Edges 0 and 2 are the front and the back; 1 and 3 are the sides. The other edge stays where it is.
    const key = i % 2 ? 'w' : 'd';
    if (!k.startsWith('e') || !other.startsWith('e') || i % 2 !== Number(other.slice(1)) % 2 || !has(e, key)) return null;
    return { note: 'מידת הפריט משתנה.', to: (mm) => { const next = sized(e, key, mm); return typeof next === 'string' ? next : { ...next, geom: { ...g, p: add(g.p, mul(by(mm), 0.5)) } }; } };
  }
  if (g.type !== 'line') return null;
  if (e.kind === 'road') {
    const pair = [k[0], other[0]].sort().join('');
    if (k.slice(1) !== other.slice(1)) return null;
    if (pair === 'LR') return { note: 'רוחב הכביש משתנה.', to: (mm) => sized(e, 'width', mm) };
    if (pair === 'Lm' || pair === 'Rm') return { note: 'רוחב הכביש משתנה.', to: (mm) => sized(e, 'width', mm * 2) };
    if (pair === 'Ll' || pair === 'Rr') return { note: 'רוחב המדרכות משתנה.', to: (mm) => sized(e, 'sidewalk', mm) };
    if (pair === 'lr') return { note: 'רוחב המדרכות משתנה.', to: (mm) => sized(e, 'sidewalk', prm(e, 'sidewalk') + (mm - L) / 2) };
    return null;
  }
  // The outline of a path or a wall: one long side, its end, the other long side, its start.
  const n = g.pts.length, at = (q: string): 'end' | 'start' | number => { const j = Number(q.slice(1)); return j === n - 1 ? 'end' : j === 2 * n - 1 ? 'start' : j < n ? j : 2 * n - 2 - j; };
  const here = at(k), there = at(other);
  if (typeof here === 'number' && here === there && has(e, 'width')) return { note: 'הרוחב משתנה.', to: (mm) => sized(e, 'width', mm) };
  if (here === 'end' || here === 'start') {
    const v = here === 'end' ? n - 1 : 0;
    return { note: 'הקו מתארך או מתקצר.', to: (mm) => { const pts = g.pts.map((p, j) => (j === v ? add(p, by(mm)) : p)); return dist(pts[v], pts[v ? v - 1 : 1]) < 50 ? 'אין מקום לקו במידה הזו.' : { ...e, geom: { ...g, pts } }; } };
  }
  return null;
}

function inSection(e: SiteElement, k: string, x: Measure, end: End): To | null {
  const a = x.pts[end ? 0 : 1], b = x.pts[end], dz = b.y - a.y;
  if (Math.abs(b.x - a.x) > 1 || k !== 'z1' || !has(e, 'h')) return null;
  return { note: 'הגובה משתנה.', to: (mm) => sized(e, 'h', prm(e, 'h') + (mm - Math.abs(dz)) * Math.sign(dz)) };
}
