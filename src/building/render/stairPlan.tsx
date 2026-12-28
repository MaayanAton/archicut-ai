// 6.1: stairs and railings in the floor plan. A new stair is cut like the walls, 1.20 m above its floor: up to a break
// line its steps are drawn, what goes on above that is dashed. On the level it leads to one looks down on it through
// its opening.

import type { ReactNode } from 'react';
import { type Vec2, v2 } from '../../geometry/vec';
import type { ViewCtx } from '../../drawing/viewport';
import { add, closestOnSegment, dist, mul, norm, perpL, pointInPoly, ribbon, sub } from '../../site/poly';
import { tone } from '../../site/render/plan';
import type { RailLine } from '../railings';
import { bandPoly, buildOf, goingOf, type Flight, type StairGeom } from '../stairs';
import { BEAM } from '../stairs61';
import type { Stair } from '../types';

/** Height at which a plan cuts, mm above the floor. */
const CUT = 1200;

/** Where a stair passes that height: in which run, and at which step on its right and on its left side. Null: it stays below. */
export interface Break { run: number; right: number; left: number }
export function breakOf(s: Stair, g: StairGeom): Break | null {
  for (const [run, f] of g.flights.entries()) {
    if (f.z + (f.k + 1) * g.riser <= CUT) continue;
    // The break line runs at a slant, and stays between the first and the last edge.
    const lean = Math.min(f.k / 4, (0.3 * s.width) / Math.max(100, f.deep(0))), c = Math.max(lean + 0.2, Math.min(f.k - lean - 0.2, (CUT - f.z) / g.riser));
    return { run, right: c - lean, left: c + lean };
  }
  return null;
}

const D = (pts: Vec2[], ctx: ViewCtx, closed = true) => (pts.length ? `M${pts.map((p) => { const q = ctx.T(p); return `${q.x.toFixed(2)} ${q.y.toFixed(2)}`; }).join('L')}${closed ? 'Z' : ''}` : '');

/** Points along a run at v, from step a to step b (either way). */
const side = (f: Flight, v: number, a: number, b: number): Vec2[] => {
  const n = f.parts === 1 ? 1 : Math.max(1, Math.ceil(Math.abs(b - a) * f.parts));
  return Array.from({ length: n + 1 }, (_, i) => f.at(a + ((b - a) * i) / n, v));
};

/** The lines of a run of steps: its edges, its sides and its side beams, on the lower or on the upper side of the break line. */
function runLines(s: Stair, f: Flight, cut: Break | null, part: 'low' | 'high'): Vec2[][] {
  const h = s.width / 2, out: Vec2[][] = [], low = part === 'low', t0 = cut?.right ?? (low ? f.k : 0), t1 = cut?.left ?? t0, A = f.at(t0, -h), B = f.at(t1, h), u = sub(B, A);
  for (let i = 0; i <= f.k; i++) {
    // Where the break line crosses this edge.
    const p = f.at(i, -h), q = sub(f.at(i, h), p), c = cross(q, u), x = i <= t0 ? 0 : i >= t1 ? 1 : c ? Math.max(0, Math.min(1, cross(sub(A, p), u) / c)) : 0, at = (k: number) => add(p, mul(q, k));
    if (low ? x < 0.999 : x > 0.001) out.push(low ? [at(x), at(1)] : [at(0), at(x)]);
  }
  for (const v of buildOf(s) === 'sides' ? [-h, -h + BEAM.w, h - BEAM.w, h] : [-h, h]) { const x = t0 + ((t1 - t0) * (v + h)) / (2 * h), [a, b] = low ? [0, x] : [x, f.k]; if (b - a > 0.01) out.push(side(f, v, a, b)); }
  return out;
}
const cross = (a: Vec2, b: Vec2) => a.x * b.y - a.y * b.x;

/** walls: their outlines, which hide a text. */
export interface StairLook { line: string; bw: boolean; walls?: Vec2[][] }
interface Mark { p: Vec2; text: string; size: number; color: string }
export interface StairDrawing { nodes: ReactNode[]; marks: Mark[] }

/** An arrow along a line, with a small ring where it starts. */
function arrow(pts: Vec2[], ctx: ViewCtx, col: string, key: string): ReactNode[] {
  const pw = (x: number) => x * ctx.pu, n = pts.length;
  if (n < 2) return [];
  const a = ctx.T(pts[n - 2]), b = ctx.T(pts[n - 1]), u = norm(sub(b, a)), p = perpL(u), h = pw(1.8), s = ctx.T(pts[0]);
  return [
    <path key={`${key}l`} d={D(pts, ctx, false)} fill="none" stroke={col} strokeWidth={pw(0.15)} />,
    <path key={`${key}h`} d={`M${b.x} ${b.y}L${b.x - u.x * h + p.x * h * 0.4} ${b.y - u.y * h + p.y * h * 0.4}L${b.x - u.x * h - p.x * h * 0.4} ${b.y - u.y * h - p.y * h * 0.4}Z`} fill={col} />,
    <circle key={`${key}s`} cx={s.x} cy={s.y} r={pw(0.55)} fill="#fff" stroke={col} strokeWidth={pw(0.15)} />,
  ];
}
/** Lines of text beside a place, on the side the direction u points to; where a wall is in the way, at the other place. Sizes in mm on paper. */
function beside(p: Vec2, u: Vec2, lines: [string, number][], look: StairLook, ctx: ViewCtx, other: Vec2): Mark[] {
  const mm = ctx.pu / ctx.k, gap = 0.5, H = lines.reduce((a, l) => a + l[1] + gap, -gap), W = Math.max(...lines.map(([t, z]) => t.length * z * 0.5)), color = look.line;
  let c = add(p, mul(u, (Math.abs(u.x) * W * 0.5 + Math.abs(u.y) * H * 0.5 + 1) * mm));
  if (look.walls?.some((w) => [-0.4, 0, 0.4].some((k) => pointInPoly(v2(c.x + k * W * mm, c.y), w)))) c = other;
  let y = H / 2;
  return lines.map(([text, size]) => { y -= size / 2; const q = v2(c.x, c.y + y * mm); y -= size / 2 + gap; return { p: q, text, size, color }; });
}

const tint = (s: Stair, bw: boolean, k: number) => (bw ? '#ffffff' : tone(s.treadFin?.color ?? s.color, false, k));

/** The runs of a stair as far as the break line. */
const lowRuns = (s: Stair, g: StairGeom, cut: Break | null): Vec2[][] => g.flights.slice(0, cut ? cut.run + 1 : undefined).map((f, n) => {
  const h = s.width / 2;
  return n === cut?.run ? [...side(f, -h, 0, cut.right), ...side(f, h, cut.left, 0)] : bandPoly(f, 0, f.k, -h, h);
});
/** A stair with its geometry. */
export interface Placed { s: Stair; g: StairGeom }

/** A stair on the level it starts from. numbers: with the number and the size of its steps. below: the stairs that come
 *  up here; where one of them is seen through its opening, the upper part of this one is not dashed over it. */
export function stairUp({ s, g }: Placed, ctx: ViewCtx, look: StairLook, numbers = false, below: Placed[] = []): StairDrawing {
  const pw = (x: number) => x * ctx.pu, { line } = look, cut = breakOf(s, g), h = s.width / 2, fill = tint(s, look.bw, 0.62), at = cut?.run ?? g.flights.length, low: Vec2[][] = [], high: Vec2[][] = [];
  const nodes: ReactNode[] = lowRuns(s, g, cut).map((p, n) => <path key={`f${n}`} d={D(p, ctx)} fill={fill} stroke="none" />);
  for (const [n, f] of g.flights.entries()) {
    if (n <= at) low.push(...runLines(s, f, n === at ? cut : null, 'low'));
    if (n >= at) high.push(...runLines(s, f, n === at ? cut : null, 'high'));
  }
  const landing = g.treads.find((t) => t.landing);
  if (landing) {
    if (at > 0) nodes.push(<path key="ld" d={D(landing.poly, ctx)} fill={fill} stroke={line} strokeWidth={pw(0.15)} />);
    else high.push([...landing.poly, landing.poly[0]]);
  }
  const all = high.flat(), mid = mul(all.reduce(add, v2(0, 0)), 1 / Math.max(1, all.length)), seen = below.some((b) => b.s.cutUpper && pointInPoly(mid, b.g.hole ?? b.g.outline));
  if (high.length && !seen) nodes.push(<path key="hi" d={high.map((l) => D(l, ctx, false)).join('')} fill="none" stroke={line} strokeWidth={pw(0.13)} strokeDasharray={`${pw(1.1)} ${pw(0.7)}`} />);
  nodes.push(<path key="lo" d={low.map((l) => D(l, ctx, false)).join('')} fill="none" stroke={line} strokeWidth={pw(0.15)} />);
  if (cut) {
    const f = g.flights[at], A = f.at(cut.right, -h), B = f.at(cut.left, h), l = dist(A, B), u = norm(sub(B, A)), p = perpL(u), P = (x: number, y = 0) => add(add(A, mul(u, x)), mul(p, y)), z = Math.min(90, l / 9);
    nodes.push(<path key="br" data-break={s.id} d={D([P(-90), P(l / 2 - z * 1.3), P(l / 2 - z * 0.5, -z), P(l / 2 + z * 0.5, z), P(l / 2 + z * 1.3), P(l + 90)], ctx, false)} fill="none" stroke={line} strokeWidth={pw(0.22)} strokeLinejoin="round" />);
  }
  if (g.pole) { const c = ctx.T(g.centre!); nodes.push(<circle key="po" cx={c.x} cy={c.y} r={g.pole * ctx.k} fill={look.bw ? '#2b2b2b' : '#353b43'} stroke="none" />); }
  // The way up, as far as the break line.
  const f = g.flights[at], end = cut ? Math.max(0.5, (cut.right + cut.left) / 2 - 0.55) : 0;
  const way = !cut ? g.path : g.centre ? g.path.slice(0, Math.max(2, Math.round(end * f.parts) + 1)) : [...(at ? g.path.slice(0, -1) : g.path.slice(0, 1)), f.at(end, 0)];
  nodes.push(...arrow(way, ctx, line, 'up'));
  // The dashed part belongs to the stair too: a click on it selects the stair.
  nodes.push(<path key="hit" data-el={s.id} d={D(g.outline, ctx)} fill="none" stroke="none" pointerEvents="all" />);
  return { nodes, marks: beside(way[0], norm(sub(way[0], way[1])), [['עלייה', 1.8], ...(numbers ? [[`${s.risers} רומים ${cm(g.riser)}/${cm(goingOf(s))}`, 1.5] as [string, number]] : [])], look, ctx, aside(way, s.width / 4)) };
}

/** The same stair on the level it leads to, seen from above through its opening. above: the stairs that start there. */
export function stairDown({ s, g }: Placed, ctx: ViewCtx, look: StairLook, above: Placed[] = []): StairDrawing {
  const pw = (x: number) => x * ctx.pu, { line } = look, nodes: ReactNode[] = [], fill = tint(s, look.bw, 0.8), thin = { stroke: line, strokeWidth: pw(0.1) };
  if (s.cutUpper) nodes.push(<path key="op" data-stair-opening={s.id} d={D(g.hole ?? g.outline, ctx)} fill="#ffffff" stroke={line} strokeWidth={pw(0.2)} />);
  // From the lowest step up: what is higher covers what is under it.
  g.treads.forEach((t, i) => nodes.push(<path key={`t${i}`} d={D(t.poly, ctx)} fill={fill} {...thin} />));
  if (buildOf(s) === 'sides') for (const [n, f] of g.flights.entries()) for (const v of [-s.width / 2 + BEAM.w, s.width / 2 - BEAM.w]) nodes.push(<path key={`b${n}${v}`} d={D(side(f, v, 0, f.k), ctx, false)} fill="none" {...thin} />);
  if (g.plate) nodes.push(<path key="pl" d={D(g.plate, ctx)} fill={fill} {...thin} />);
  if (g.pole) { const c = ctx.T(g.centre!); nodes.push(<circle key="po" cx={c.x} cy={c.y} r={g.pole * ctx.k} fill="#ffffff" stroke={line} strokeWidth={pw(0.18)} />); }
  // The way down, as far as it is seen: a stair that goes on up covers the rest.
  const over = above.flatMap((a) => lowRuns(a.s, a.g, breakOf(a.s, a.g))), fine = [...g.path].reverse().flatMap((p, i, l) => (i ? steps(l[i - 1], p) : [p])), end = fine.findIndex((p) => over.some((o) => pointInPoly(p, o)));
  const way = end < 0 ? [...g.path].reverse() : fine.slice(0, Math.max(0, end - 3));
  nodes.push(...arrow(way, ctx, line, 'dn'));
  const on = g.plate ? g.arrive[Math.floor(g.arrive.length / 2)] : way[0];
  return { nodes, marks: way.length > 1 ? beside(on, norm(g.plate ? sub(on, g.centre!) : sub(way[0], way[1])), [['ירידה', 1.8]], look, ctx, aside(way, s.width / 4)) : [] };
}
/** A place beside the start of a way, on the steps. */
const aside = (way: Vec2[], by: number) => { const u = norm(sub(way[1], way[0])); return add(add(way[0], mul(u, 420)), mul(perpL(u), by)); };
/** Points from a (left out) to b, 50 mm apart. */
const steps = (a: Vec2, b: Vec2) => { const n = Math.max(1, Math.ceil(dist(a, b) / 50)); return Array.from({ length: n }, (_, i) => add(a, mul(sub(b, a), (i + 1) / n))); };
/** Centimetres, with a decimal only where there is one. */
const cm = (mm: number) => String(+(mm / 10).toFixed(1));

/** A railing, drawn from its line; on the level a stair starts from only as far as the break line. */
export function railDrawing(l: RailLine, ctx: ViewCtx, look: StairLook, key: string, id: string, upTo?: { s: Stair; g: StairGeom; z: number }): ReactNode {
  let { pts } = l;
  const cut = upTo && breakOf(upTo.s, upTo.g);
  if (upTo && cut) {
    const { s, g, z } = upTo, f = g.flights[cut.run], h = s.width / 2, near = (p: Vec2) => Math.min(...l.pts.slice(1).map((q, i) => closestOnSegment(p, l.pts[i], q).d)), t = near(f.at(cut.right, -h)) < near(f.at(cut.left, h)) ? cut.right : cut.left;
    // Railings count their height from the front edges of the steps: one step more than where they stand.
    const top = z + f.z + (t + 1) * g.riser, n = l.z.findIndex((q) => q > top);
    if (n === 0) return null;
    if (n > 0) { const k = (top - l.z[n - 1]) / (l.z[n] - l.z[n - 1]); pts = [...l.pts.slice(0, n), add(l.pts[n - 1], mul(sub(l.pts[n], l.pts[n - 1]), k))]; }
  }
  if (pts.length < 2) return null;
  // Never thinner than what can be seen on paper.
  const w = Math.max(l.t, (0.3 * ctx.pu) / ctx.k), glass = l.t < 20, ring = pts.length > 3 && dist(pts[0], pts[pts.length - 1]) < 1;
  const long = ring ? [pts[pts.length - 2], ...pts, pts[1]] : pts, both = ribbon(long, w), half = both.length / 2;
  const d = ring ? `${D(both.slice(1, half - 1), ctx)}${D(both.slice(half + 1, -1), ctx)}` : D(both, ctx);
  return <path key={key} data-el={id} data-rail={id} d={d} fillRule="evenodd" fill={look.bw || !glass ? (l.t >= 90 ? '#d5d8dc' : '#ffffff') : '#cfe6f2'} stroke={look.line} strokeWidth={0.12 * ctx.pu} strokeLinejoin="round" />;
}
