// 6.1: what lies around a house, in its drawings: the garden and the neighbours, light, under its ground floor plan; the
// plan of the surroundings, with the house seen from above; and what stands beside and behind it in its sections and
// elevations. All of it is drawn from the same elements as the 3D view (building/outside.ts).

import type { ReactNode } from 'react';
import { type Vec2, v2 } from '../../geometry/vec';
import { addPt, type Box, emptyBox, type ViewCtx } from '../../drawing/viewport';
import { linAt } from '../../site/prims';
import { elementOutline } from '../../site/outline';
import { centroid, clipHalfPlane, convexHull, insetPolygon, pointInPoly } from '../../site/poly';
import { renderSitePlan, tone } from '../../site/render/plan';
import { computeSection, type SecShape, type SiteModel } from '../../site/section';
import type { SiteSection } from '../../site/types';
import { sunlit } from '../../town/parts';
import type { BuildingModel } from '../model';
import { sortedLevels } from '../model';
import { levelSite, type Outside } from '../outside';
import type { BldSection, BuildingData, Level } from '../types';
import { furnitureSymbol } from './plan';

const NOTHING = levelSite([], 0);
const pathD = (pts: Vec2[], ctx: ViewCtx) => `M${pts.map((p) => { const q = ctx.T(p); return `${q.x.toFixed(2)} ${q.y.toFixed(2)}`; }).join('L')}Z`;
const boxPts = (b: Box) => [v2(b.minX, b.minY), v2(b.maxX, b.minY), v2(b.maxX, b.maxY), v2(b.minX, b.maxY)];

/** The level that stands on the ground: its plan shows what is around the house. */
export function groundFloor(d: BuildingData): Level | undefined {
  const l = sortedLevels(d);
  return l.find((x) => x.elevation > d.groundLevel - 700) ?? l[l.length - 1];
}

/** What of the surroundings is drawn, and how much paler than in a drawing of its own (0 to 1). */
export interface OutsideShow { garden: boolean; around: boolean; pale?: { garden: number; around: number } }
const PALE = { garden: 0.3, around: 0.55 };

const grounds = new WeakMap<SiteModel, Vec2[]>();
/** The ground that a neighbourhood covers: what shows between its plots and its streets. */
function groundOf(m: SiteModel): Vec2[] {
  const hit = grounds.get(m) ?? convexHull(m.items.flatMap((it) => (it.e.geom.type === 'area' || it.e.geom.type === 'line' ? elementOutline(it.e) : [])));
  grounds.set(m, hit);
  return hit;
}

/** The garden and the neighbours from above, with an empty place for the house. */
export function renderOutsidePlan(o: Outside, ctx: ViewCtx, { garden, around, pale = PALE }: OutsideShow): ReactNode {
  // (Grey lawns are for the printer, not for the eye: in black and white the ground is nearly white.)
  const light = (k: number) => (ctx.bw ? Math.max(k, 0.65) : k);
  const veil = (pts: Vec2[], k: number) => k > 0 && pts.length > 2 && <path d={pathD(pts, ctx)} fill="#fff" fillOpacity={k} />;
  const near = o.around && around ? o.around : null, own = garden ? o.own : null;
  return (
    <g data-testid="outside-plan" pointerEvents="none">
      {near && <g data-part="around"><path d={pathD(groundOf(near.model), ctx)} fill={tone('#c3dbab', ctx.bw, 0)} />{renderSitePlan(NOTHING, near.model, ctx, { areaLabels: false, plain: true })}{veil(boxPts(outsideBox(o)), light(pale.around))}</g>}
      {near && !own && <path d={pathD(o.lot, ctx)} fill="#fff" />}
      {own && <g data-part="garden">{renderSitePlan(NOTHING, own, ctx, { areaLabels: false })}{veil(o.lot, light(pale.garden))}</g>}
      {(near || own) && o.covered.length > 0 && <path d={o.covered.map((p) => pathD(p, ctx)).join('')} fill="#fff" />}
    </g>
  );
}

/** All that is around the house (reach: only so far from the edge of its plot, mm), or only its garden (reach 0). */
export function outsideBox(o: Outside, reach = Infinity): Box {
  let plot = emptyBox(), all = emptyBox();
  for (const p of o.lot) plot = addPt(plot, p);
  for (const e of reach > 0 && o.around ? o.around.made.elements : []) { const g = e.geom; for (const p of g.type === 'point' ? [g.p] : g.type === 'dim' ? [g.a, g.b] : g.pts) all = addPt(all, p, 3000); }
  for (const p of o.lot) all = addPt(all, p);
  return { minX: Math.max(all.minX, plot.minX - reach), minY: Math.max(all.minY, plot.minY - reach), maxX: Math.min(all.maxX, plot.maxX + reach), maxY: Math.min(all.maxY, plot.maxY + reach) };
}

/** The house from above: its roofs as light falls on them from the upper left, its terraces and what stands on them. */
export function renderHouseAbove(d: BuildingData, m: BuildingModel, ctx: ViewCtx): ReactNode {
  const { bw } = ctx, lw = (mm: number) => mm * ctx.pu, out: ReactNode[] = [], levels = [...m.levels].sort((a, b) => a.level.elevation - b.level.elevation);
  // What has a room or a roof over it is not seen from above.
  const tops = levels.map((l) => [...l.gross, ...l.roofs.map((r) => r.g.outline)].filter((p) => p.length > 2)), open = (p: Vec2, i: number) => !tops.slice(i).flat().some((t) => pointInPoly(p, t));
  levels.forEach((lm, i) => {
    const id = lm.level.id;
    for (const s of m.solids) if (s.levelId === id && (s.type === 'slab' || s.type === 'stair' || s.type === 'column' || s.type === 'beam')) {
      s.prims.forEach((p, k) => { if (p.t === 'prism' && p.role !== 'ceiling' && p.role !== 'railing' && p.role !== 'glass' && open(centroid(p.poly), i)) out.push(<path key={`${s.id}${k}`} d={pathD(p.poly, ctx)} fill={tone(p.color, bw, 0.4)} stroke="#55524c" strokeWidth={lw(0.13)} />); });
    }
    for (const f of d.furniture) if (f.levelId === id && m.solids.some((s) => s.id === f.id) && open(f.p, i)) out.push(<g key={f.id}>{furnitureSymbol(f, ctx)}</g>);
    lm.gross.forEach((g, k) => {
      if (g.length < 3) return;
      out.push(<path key={`g${id}${k}`} d={pathD(g, ctx)} fill={bw ? '#f0f0f0' : '#f1eee7'} stroke="#1f1d1a" strokeWidth={lw(0.35)} strokeLinejoin="round" />, <path key={`p${id}${k}`} d={pathD(insetPolygon(g, 230), ctx)} fill="none" stroke="#8d877b" strokeWidth={lw(0.1)} />);
    });
    for (const { id: rid, g } of lm.roofs) {
      const r = d.roofs.find((x) => x.id === rid), color = r?.color ?? '#b5654a', high = (p: (typeof g.prims)[number]) => linAt(p.z1, centroid(p.poly));
      for (const [k, p] of g.prims.map((q, n) => [n, q] as const).sort((a, b) => high(a[1]) - high(b[1]))) {
        if (p.part === 'gable' || p.part === 'lining') continue;
        const steep = Math.hypot(p.z1.cx, p.z1.cy) > 0.02;
        const fill = p.part === 'glass' ? (bw ? '#e6e6e6' : '#cfe3ee') : p.part === 'parapet' ? '#f4f1ea' : p.part === 'roof' ? (steep ? tone(sunlit(color, p.z1.cx, p.z1.cy), bw) : tone(color, bw, 0.35)) : tone(p.color ?? '#7a7a7a', bw);
        out.push(<path key={`r${rid}${k}`} d={pathD(p.poly, ctx)} fill={fill} stroke={p.part === 'roof' ? fill : '#6f6a60'} strokeWidth={lw(0.1)} strokeLinejoin="round" />);
      }
      (g.lines ?? (g.ridge ? [g.ridge] : [])).forEach((l, k) => { const a = ctx.T(l[0]), b = ctx.T(l[1]); out.push(<line key={`l${rid}${k}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={bw ? '#333' : '#5a3b30'} strokeWidth={lw(0.2)} />); });
      if (g.outline.length > 2) out.push(<path key={`o${rid}`} d={pathD(g.outline, ctx)} fill="none" stroke="#1f1d1a" strokeWidth={lw(0.5)} strokeLinejoin="round" />);
    }
  });
  return <g data-testid="house-above">{out}</g>;
}

/** What is seen beside and behind the house in a section or an elevation: from far to near, and how far it reaches along the drawing. */
export interface Behind { shapes: SecShape[]; s0: number; s1: number }

/** Looks past both ends of the line as far as `reach`, mm. */
export function outsideBehind(o: Outside, sec: BldSection, reach = 60_000): Behind | null {
  const L = Math.hypot(sec.b.x - sec.a.x, sec.b.y - sec.a.y);
  if (L < 1) return null;
  const ux = (sec.b.x - sec.a.x) / L, uy = (sec.b.y - sec.a.y) / L;
  const line: SiteSection = { id: sec.id, label: sec.label, mode: 'elevation', side: sec.side, a: v2(sec.a.x - ux * reach, sec.a.y - uy * reach), b: v2(sec.b.x + ux * reach, sec.b.y + uy * reach), depth: Math.max(sec.depth, 90_000), showDims: false, showLevels: false };
  const shapes: SecShape[] = [];
  for (const m of [o.around?.model, o.own]) if (m) for (const x of computeSection(m, line)?.beyond ?? []) {
    if (x.ell) { shapes.push({ ...x, ell: { ...x.ell, cs: x.ell.cs - reach } }); continue; }
    // (Basins of pools lie in the earth.)
    const poly = clipHalfPlane(x.poly!.map((q) => v2(q.s - reach, q.z)), v2(0, m.terrain.base - 200), v2(0, 1));
    if (poly.length > 2 && poly.some((q) => q.y > m.terrain.base)) shapes.push({ ...x, poly: poly.map((q) => ({ s: q.x, z: q.y })) });
  }
  shapes.sort((p, q) => q.depth - p.depth);
  return { shapes, s0: -reach, s1: L + reach };
}

/** Paler the farther away: the house is the drawing, this is only where it stands. */
export function renderBehind(v: Behind, ctx: ViewCtx): ReactNode {
  const lw = (mm: number) => mm * ctx.pu;
  return (
    <g data-testid="outside-behind" pointerEvents="none">
      {v.shapes.map((c, i) => {
        const k = 0.6 + Math.min(0.28, c.depth / 250_000), look = { fill: ctx.bw ? '#fff' : tone(c.color, false, k), stroke: tone('#5f5f5f', false, Math.min(0.75, k - 0.1)), strokeWidth: lw(0.1) };
        if (c.ell) { const q = ctx.T(v2(c.ell.cs, c.ell.cz)); return <ellipse key={i} cx={q.x} cy={q.y} rx={c.ell.rs * ctx.k} ry={c.ell.rz * ctx.k} {...look} />; }
        return <path key={i} d={pathD(c.poly!.map((q) => v2(q.s, q.z)), ctx)} {...look} strokeLinejoin="round" />;
      })}
    </g>
  );
}

/** For a drawing that is made once (a sheet, a print): what renderBSection draws behind the house. */
export const behindIn = (v: Behind | null | undefined, ctx: ViewCtx) => (v ? { s0: v.s0, s1: v.s1, node: renderBehind(v, ctx) } : null);

/** Drawings of surroundings are thousands of lines: each is made once, for as long as the surroundings are the same. */
const kept = new WeakMap<Outside, Map<string, unknown>>();
export function once<T>(o: Outside, key: string, make: () => T): T {
  let m = kept.get(o);
  if (!m) kept.set(o, (m = new Map()));
  const hit = m.has(key), v = hit ? (m.get(key) as T) : make();
  if (hit) m.delete(key);
  m.set(key, v);
  if (m.size > 8) m.delete(m.keys().next().value!);
  return v;
}
