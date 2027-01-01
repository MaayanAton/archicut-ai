// 6.1: drawing of measurements in plans, sections, elevations and sheets (SVG).

import type { ReactNode } from 'react';
import type { Vec2 } from '../geometry/vec';
import { Dimension } from '../drawing/dimension';
import type { ViewCtx } from '../drawing/viewport';
import { Halo } from '../site/render/plan';
import { type DrawnMeasure, labelAt, type Measure, type MeasureGeo } from './model';

export const MEASURE_COLOR = '#0b6e8f';
const SEL = '#e8590c';

const path = (pts: Vec2[], ctx: ViewCtx, closed: boolean) => `M${pts.map((p) => { const q = ctx.T(p); return `${q.x.toFixed(2)} ${q.y.toFixed(2)}`; }).join('L')}${closed ? 'Z' : ''}`;

export function renderMeasure(m: Pick<Measure, 'id' | 'kind' | 'color'>, g: MeasureGeo, ctx: ViewCtx, o: { selected?: boolean; draft?: boolean } = {}): ReactNode {
  const pu = ctx.pu, col = o.selected ? SEL : ctx.bw ? '#111' : m.color ?? MEASURE_COLOR;
  const out: ReactNode[] = [];
  const thin = 0.18 * pu;
  if (g.outline) {
    const fill = !ctx.bw && (m.kind === 'area' || m.kind === 'rect');
    out.push(<path key="o" d={path(g.outline, ctx, g.closed)} fill={fill ? col : 'none'} fillOpacity={fill ? 0.07 : undefined} stroke={col} strokeWidth={(m.kind === 'item' || m.kind === 'room' ? 0.15 : 0.22) * pu} strokeDasharray={m.kind === 'rect' ? undefined : `${1.6 * pu} ${0.8 * pu}`} strokeLinejoin="round" />);
  }
  g.rays.forEach(([a, b], i) => { const p = ctx.T(a), q = ctx.T(b); out.push(<line key={`r${i}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={col} strokeWidth={thin} />); });
  if (g.arrow) {
    const a = ctx.T(g.arrow.from), b = ctx.T(g.arrow.to), L = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / L, uy = (b.y - a.y) / L, h = Math.min(3.2 * pu, L * 0.4);
    out.push(<path key="head" d={`M${b.x} ${b.y}L${b.x - ux * h - uy * h * 0.32} ${b.y - uy * h + ux * h * 0.32}L${b.x - ux * h + uy * h * 0.32} ${b.y - uy * h - ux * h * 0.32}Z`} fill={col} />);
  }
  g.marks?.forEach((k, i) => { const q = ctx.T(k.p), size = 2.3 * pu; out.push(<circle key={`c${i}`} cx={q.x} cy={q.y} r={0.7 * pu} fill={col} />, <Halo key={`k${i}`} width={size * 0.35} text={<text x={q.x + 1.5 * pu} y={q.y - 1.5 * pu} fontSize={size} direction="ltr" fontFamily="Rubik, Arial, sans-serif" fill={col}>{k.text}</text>} />); });
  let spot = g.label ? ctx.T(labelAt(g, pu / ctx.k)) : null, anchor: 'middle' | 'start' = 'middle';
  if (g.arc) {
    // The arc keeps a readable size on paper: neither tiny nor longer than the measured sides.
    const { c, a0, a1, reach } = g.arc, r = Math.min(reach * ctx.k * 0.8, 9 * pu), n = Math.max(8, Math.ceil((a1 - a0) * 12)), C = ctx.T(c);
    const at = (t: number, rr: number) => ({ x: C.x + rr * Math.cos(t), y: C.y - rr * Math.sin(t) });
    out.push(<path key="arc" d={`M${Array.from({ length: n + 1 }, (_, i) => { const q = at(a0 + ((a1 - a0) * i) / n, r); return `${q.x.toFixed(2)} ${q.y.toFixed(2)}`; }).join('L')}`} fill="none" stroke={col} strokeWidth={0.3 * pu} />);
    spot = at((a0 + a1) / 2, r + 4.6 * pu);
  }
  g.dims.forEach((x, i) => out.push(<Dimension key={`d${i}`} a={x.a} b={x.b} offset={x.off} ctx={ctx} color={col} text={x.text} width={0.18} halo />));
  if (g.label && spot) {
    const size = 2.7 * pu, gap = size * 1.35, L = g.label;
    if (m.kind === 'path') { spot = { x: spot.x + 2 * pu, y: spot.y - 4 * pu }; anchor = 'middle'; }
    L.lines.forEach((t, i) => {
      const y = spot!.y + (i - (L.lines.length - 1) / 2) * gap;
      out.push(<Halo key={`t${i}`} width={size * 0.35} text={<text x={spot!.x} y={y} fontSize={size} textAnchor={anchor} dominantBaseline="middle" direction="rtl" fontFamily="Rubik, Arial, sans-serif" fontWeight={i <= L.head ? 700 : 400} fill={col} style={{ pointerEvents: 'none' }}>{t}</text>} />);
    });
  }
  return <g key={m.id} data-measure={m.id} data-kind={m.kind} opacity={o.draft ? 0.85 : undefined}>{out}</g>;
}

export const renderMeasures = (list: DrawnMeasure[], ctx: ViewCtx, selected?: Set<string>): ReactNode[] => list.map((x) => (x.geo && !x.m.hidden ? renderMeasure(x.m, x.geo, ctx, { selected: selected?.has(x.m.id) }) : null));
