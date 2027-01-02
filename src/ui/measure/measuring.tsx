// 6.1: the measuring tool itself, shared by the plan and by sections and elevations: collecting points with snapping,
// typed exact lengths, the live preview, and dragging the points and lines of measurements that already exist.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { create } from 'zustand';
import type { Vec2 } from '../../geometry/vec';
import { v2 } from '../../geometry/vec';
import type { ViewCtx } from '../../drawing/viewport';
import { anchorsFor, type NamedLine } from '../../measure/anchor';
import { autoOffset, type DrawnMeasure, labelAt, measureGeo, measureHandles, measureHit, measureKind, type Looked, type Measure, type MeasureKind } from '../../measure/model';
import { renderMeasure } from '../../measure/render';
import { measureSnap, type SnapAt, type SnapGeo } from '../../measure/snap';
import { add, dist, dot, mul, norm, perpL, sub } from '../../site/poly';
import type { Units } from '../../site/units';
import { toast } from '../common';

/** A drawing that can be measured. */
export interface MeasureSheet {
  /** Changes when another drawing is shown: the unfinished measurement is dropped. */
  key: string;
  vertical: boolean;
  units: Units;
  /** Corners and edges to snap to, and the named edges that points stay attached to. Computed when first needed. */
  snap: () => SnapGeo;
  lines: () => NamedLine[];
  /** Is a point inside something solid (to put a new dimension line on the free side)? */
  solid: (p: Vec2) => boolean;
  /** Steps of the grid when nothing is near, mm. */
  grid: number | null;
  /** The room or item under a point, and where its label goes; or why there is none. */
  pick: (kind: 'room' | 'item', p: Vec2, tol: number) => { ref: string; /** Where its label stands; without it, where there is room. */ at?: Vec2; off?: number } | { error: string };
  look: (m: Measure) => Looked | null;
  /** The height of the ground at a point of a site's plan. */
  level?: (p: Vec2) => number;
  onAdd: (m: Pick<Measure, 'kind' | 'pts' | 'on' | 'ref' | 'off'>) => void;
}

/** What the side panel shows about the measurement being made. */
export const useMeasureLive = create<{ n: number; kind: MeasureKind | null; values: { label: string; text: string }[] }>(() => ({ n: 0, kind: null, values: [] }));

const NEED: Record<MeasureKind, number> = { dist: 2, path: 0, rect: 2, area: 0, angle: 3, room: 1, item: 1, slope: 2 };

export function useMeasuring(kind: MeasureKind | null, sheet: MeasureSheet) {
  const [pts, setPts] = useState<Vec2[]>([]);
  const [hover, setHover] = useState<{ p: Vec2; at: SnapAt } | null>(null);
  const last = useRef<Vec2 | null>(null);
  const clicked = useRef(0);
  useEffect(() => { setPts([]); setHover(null); last.current = null; }, [kind, sheet.key]);

  const snapAt = (w: Vec2, tol: number, free: boolean) => (free ? { p: w, at: null as SnapAt } : measureSnap(sheet.snap(), w, tol, { from: pts.length ? pts[pts.length - 1] : null, extra: pts, grid: sheet.grid }));
  const draft = (q: Vec2[]): Measure => ({ id: 'draft', levelId: '', kind: kind!, pts: q, ...(kind === 'rect' ? { off: 300 } : {}) });
  const geoOf = (q: Vec2[]) => (!kind || q.length < 2 ? null : measureGeo(q.length === 2 && kind === 'area' ? { ...draft(q), kind: 'path' } : q.length === 2 && kind === 'angle' ? { ...draft(q), kind: 'dist' } : draft(q), { units: sheet.units, vertical: sheet.vertical, level: sheet.level }));

  const shown = kind && hover && pts.length && !(pts.length && dist(hover.p, pts[pts.length - 1]) < 1) ? [...pts, hover.p] : pts;
  const live = geoOf(shown);
  const liveKey = JSON.stringify([kind, pts.length, live?.values]);
  useEffect(() => { if (kind) useMeasureLive.setState({ n: pts.length, kind, values: live?.values ?? [] }); }, [liveKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = (q: Vec2[]) => {
    setPts([]);
    if (!kind) return;
    const min = kind === 'area' || kind === 'angle' ? 3 : 2;
    if (q.length < min) return;
    const lines = sheet.lines(), on = q.map((p) => { const a = anchorsFor(p, lines); return a.length ? a : null; });
    const off = kind === 'dist' ? autoOffset(q[0], q[1], sheet.snap().edges, sheet.solid, sheet.vertical ? 350 : 450) : kind === 'rect' ? 300 : 0;
    sheet.onAdd({ kind, pts: q, ...(on.some((a) => a) ? { on } : {}), ...(off ? { off } : {}) });
  };
  const put = (p: Vec2, tol: number, dbl: boolean) => {
    if (!kind) return;
    const e = pts[pts.length - 1];
    if (e && dist(e, p) < Math.max(1, dbl ? tol * 1.5 : 1)) { if (!NEED[kind]) finish(pts); return; }
    if (kind === 'area' && pts.length >= 3 && dist(pts[0], p) < Math.max(1, tol)) { finish(pts); return; }
    const q = [...pts, p];
    if (NEED[kind] && q.length >= NEED[kind]) finish(q); else setPts(q);
  };

  return {
    pts,
    drafting: pts.length > 0,
    /** Kinds that take a typed length for their next point. */
    typed: kind === 'dist' || kind === 'path' || kind === 'area',
    down(w: Vec2, tol: number, free: boolean): boolean {
      if (!kind) return false;
      if (kind === 'room' || kind === 'item') {
        const r = sheet.pick(kind, w, tol);
        if ('error' in r) toast(r.error); else sheet.onAdd({ kind, pts: r.at ? [r.at] : [], ref: r.ref, ...(r.off ? { off: r.off } : {}) });
        return true;
      }
      const now = Date.now(), dbl = now - clicked.current < 350;
      clicked.current = now;
      const s = snapAt(w, tol, free);
      last.current = s.p;
      put(s.p, tol, dbl);
      return true;
    },
    move(w: Vec2 | null, tol: number, free: boolean) {
      if (!w || !kind || kind === 'room' || kind === 'item') { setHover(null); return; }
      const s = snapAt(w, tol, free);
      last.current = s.p;
      setHover(s);
    },
    /** A typed length: the next point is that far from the last one, towards the pointer. */
    length(mm: number): boolean {
      const e = pts[pts.length - 1];
      if (!e || !kind || mm <= 0) return false;
      const to = last.current && dist(last.current, e) > 1 ? norm(sub(last.current, e)) : v2(1, 0);
      put(add(e, mul(to, mm)), 0, false);
      return true;
    },
    /** Enter, Escape and Backspace. Returns true when the key was used. */
    key(k: string): boolean {
      if (!kind || !pts.length) return false;
      if (k === 'Escape') { setPts([]); return true; }
      if (k === 'Backspace') { setPts(pts.slice(0, -1)); return true; }
      if (k === 'Enter' && !NEED[kind]) { finish(pts); return true; }
      return false;
    },
    render(ctx: ViewCtx): ReactNode {
      if (!kind) return null;
      const out: ReactNode[] = [];
      if (live) out.push(<g key="live">{renderMeasure({ id: 'draft', kind }, live, ctx, { draft: true })}</g>);
      pts.forEach((p, i) => { const q = ctx.T(p); out.push(<circle key={`p${i}`} cx={q.x} cy={q.y} r={4} fill="#fff" stroke="#0b6e8f" strokeWidth={2} />); });
      if (hover) out.push(<SnapMark key="snap" p={ctx.T(hover.p)} at={hover.at} />);
      return <g pointerEvents="none">{out}</g>;
    },
  };
}

/** The mark at a snapped point: square = corner, triangle = middle, right angle = perpendicular, dot = on an edge. */
function SnapMark({ p, at }: { p: Vec2; at: SnapAt }) {
  const s = { fill: 'none', stroke: '#1f6feb', strokeWidth: 2 };
  if (at === 'corner') return <rect data-snap={at} x={p.x - 5.5} y={p.y - 5.5} width={11} height={11} {...s} />;
  if (at === 'mid') return <path data-snap={at} d={`M${p.x} ${p.y - 6}L${p.x + 6} ${p.y + 5}L${p.x - 6} ${p.y + 5}Z`} {...s} />;
  if (at === 'perp') return <path data-snap={at} d={`M${p.x - 6} ${p.y - 6}V${p.y + 6}H${p.x + 6}M${p.x - 6} ${p.y}H${p.x}V${p.y + 6}`} {...s} />;
  return <circle data-snap={at ?? 'free'} cx={p.x} cy={p.y} r={at ? 4 : 2.5} fill="#1f6feb" />;
}

// ---------------------------------------------------------------- changing measurements that exist

/** A unit of the paper (4 px on the screen) in reaches of the pointer (9 px). */
const UNIT = 4 / 9;

export type Grab = { t: 'pt'; i: number } | { t: 'off'; dim: number } | { t: 'label' };

/** What a pointer takes hold of: a point of the selected measurement, or the line or the label of any of them. */
export function grabMeasure(list: DrawnMeasure[], w: Vec2, tol: number, selected: string | null): { id: string; grab: Grab } | null {
  const sel = list.find((x) => x.m.id === selected && x.geo && !x.m.hidden);
  if (sel && !sel.m.locked) {
    const i = measureHandles(sel.m).findIndex((p) => dist(p, w) < tol * 1.3);
    if (i >= 0) return { id: sel.m.id, grab: { t: 'pt', i } };
  }
  let best: DrawnMeasure | null = null, bd = tol * 0.75;
  for (const x of list) if (x.geo && !x.m.hidden) { const d = measureHit(x.geo, w, tol * 1.6); if (d < bd || (d <= bd && x === sel)) { bd = d; best = x; } }
  if (!best) return null;
  const g = best.geo!;
  if ((best.m.kind === 'room' || best.m.kind === 'item') && g.label && dist(labelAt(g, tol * UNIT), w) < tol * 2.5) return { id: best.m.id, grab: { t: 'label' } };
  const dim = g.dims.findIndex((x) => { const u = norm(sub(x.b, x.a)), n = mul(perpL(u), x.off), q = sub(w, add(x.a, n)); return Math.abs(dot(q, perpL(u))) < tol && dot(q, u) > -tol && dot(q, u) < dist(x.a, x.b) + tol; });
  return { id: best.m.id, grab: dim >= 0 && best.m.kind !== 'path' ? { t: 'off', dim } : { t: 'label' } };
}

/** The measurement while something of it is dragged from start to w. m: as it was when the drag began. */
export function dragMeasure(m: Measure, drawn: DrawnMeasure, grab: Grab, start: Vec2, w: Vec2, sheet: MeasureSheet, tol: number, free: boolean): Measure {
  if (grab.t === 'pt') {
    const from = m.pts.length > 1 && m.kind !== 'rect' ? m.pts[m.kind === 'angle' ? (grab.i ? 0 : 1) : grab.i ? grab.i - 1 : 1] : null;
    const p = free ? w : measureSnap(sheet.snap(), w, tol, { from, grid: sheet.grid }).p;
    const at = anchorsFor(p, sheet.lines());
    const on = m.pts.map((_, i) => (i === grab.i ? (at.length ? at : null) : m.on?.[i] ?? null));
    const { on: _old, ...rest } = m;
    return { ...rest, pts: m.pts.map((q, i) => (i === grab.i ? p : q)), ...(on.some((a) => a) ? { on } : {}) };
  }
  if (grab.t === 'off') {
    const x = drawn.geo!.dims[grab.dim], n = perpL(norm(sub(x.b, x.a)));
    const mm = dot(sub(w, x.a), n), off = free ? mm : Math.round(mm / 50) * 50;
    // Rectangles and items draw their lines outside: the stored distance is always outwards.
    const v = m.kind === 'dist' ? off : Math.max(0, x.off <= 0 ? -off : off);
    const { off: _old, ...rest } = m;
    return v ? { ...rest, off: v } : rest;
  }
  if (m.kind === 'room' || m.kind === 'item') return { ...m, pts: [add(m.pts[0] ?? labelAt(drawn.geo!, tol * UNIT), sub(w, start))] };
  return m;
}

/** Name of a measurement in lists. */
export const measureTitle = (m: Measure, look: Looked | null) => m.name?.trim() || (m.kind === 'item' || m.kind === 'room' ? look?.title ?? measureKind(m.kind).label : measureKind(m.kind).label);
