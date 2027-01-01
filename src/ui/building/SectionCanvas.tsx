// 6.1: the drawing of a section or an elevation, which can be measured: the tool, choosing a measurement and dragging it.

import { useEffect, useMemo, useRef } from 'react';
import { useStore } from '../../document/store';
import { deleteUnlocked } from '../../building/edit';
import { sectionMeasures, shownMeasurePts } from '../../building/measures';
import type { BuildingModel } from '../../building/model';
import { renderMeasures } from '../../building/render/measures';
import { type Behind, renderBehind } from '../../building/render/outside';
import { bSectionBox, renderBSection } from '../../building/render/section';
import type { BSectionResult } from '../../building/section';
import type { BldSection, BuildingData } from '../../building/types';
import { addPt, boxValid, padBox, type ViewCtx } from '../../drawing/viewport';
import { type Vec2, v2 } from '../../geometry/vec';
import { measureHandles, measureKind } from '../../measure/model';
import { PanZoomCanvas, type PointerApi } from '../PanZoomCanvas';
import { toast } from '../common';
import { Icons } from '../icons';
import { LengthEntry, typeInto } from '../measure/LengthEntry';
import { dragMeasure, grabMeasure, useMeasuring, type Grab } from '../measure/measuring';
import type { DrawnMeasure } from '../../building/measures';
import type { SetB } from './PlanEditor';
import { useBldUi } from './bldUi';
import { sectionSheet } from './measureSheets';

const SEL = '#e8590c', TOL = 9;

/** behind: the neighbours and the garden, which stand behind the house in this drawing. */
export function SectionCanvas({ projectId, d, model, res, sec, title, setData, behind = null }: { projectId: string; d: BuildingData; model: BuildingModel; res: BSectionResult; sec: BldSection; title: string; setData: SetB; behind?: Behind | null }) {
  const tool = useBldUi((s) => s.tool), sel = useBldUi((s) => s.sel);
  const kind = tool.t === 'measure' && measureKind(tool.kind).inSection ? tool.kind : null, U = d.units ?? 'm';
  const sheet = useMemo(() => sectionSheet(d, model, res, sec.id, setData), [d, model, res, sec.id, setData]);
  const ms = useMeasuring(kind, sheet);
  const list = useMemo(() => sectionMeasures(d, model, res, sec.id), [d, model, res, sec.id]);
  const hide = !!d.measureView?.hide, k = useRef(1), len = useRef<HTMLInputElement>(null);
  const box = useMemo(() => (hide ? [] : shownMeasurePts(list)).reduce((b, p) => addPt(b, p, 300), bSectionBox(res)), [res, list, hide]);
  const drag = useRef<{ m: DrawnMeasure; grab: Grab; start: Vec2; orig: BuildingData; moved: boolean } | null>(null);
  const hl = useMemo(() => new Set(sel), [sel]);

  // While a measurement is being drawn here, the plan beside it leaves the keyboard alone.
  useEffect(() => { useBldUi.setState({ measuring: ms.drafting ? 'section' : null }); return () => useBldUi.setState({ measuring: null }); }, [ms.drafting]);
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    const t = e.target as HTMLElement, field = !!t && ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName);
    if (document.querySelector('.overlay')) return;
    if (ms.drafting && (e.key === 'Escape' || !field) && ms.key(e.key)) { e.preventDefault(); return; }
    if (field) return;
    if (ms.drafting && typeInto(len.current, e)) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      const ids = sel.filter((id) => d.measures?.some((x) => x.id === id));
      if (!ids.length || tool.t !== 'select') return;
      e.preventDefault();
      const r = deleteUnlocked(d, ids);
      setData(() => r.data);
      useBldUi.getState().select(r.kept);
      if (r.note) toast(r.note);
    }
  };
  // Before the plan's own handler (capture), so that one Escape ends the measurement and not the tool as well.
  useEffect(() => { const f = (e: KeyboardEvent) => keys.current(e); window.addEventListener('keydown', f, true); return () => window.removeEventListener('keydown', f, true); }, []);

  const pointer: PointerApi = {
    down: (e, w) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return false;
      const tol = TOL / k.current;
      if (kind) return ms.down(w, tol, e.altKey);
      if (tool.t !== 'select' || hide) return false;
      const g = grabMeasure(list, w, tol, sel.length === 1 ? sel[0] : null), m = g && list.find((x) => x.m.id === g.id);
      if (!g || !m) { if (sel.some((id) => list.some((x) => x.m.id === id))) useBldUi.getState().select([]); return false; }
      useBldUi.getState().select([g.id]);
      // From where its points are now.
      if (!m.m.locked) drag.current = { m, grab: g.grab, start: w, orig: { ...d, measures: d.measures!.map((x) => (x.id === g.id ? m.m : x)) }, moved: false };
      return true;
    },
    move: (e, w) => {
      const q = drag.current;
      if (!q) return;
      if (!q.moved) { q.moved = true; useStore.getState().checkpoint(projectId); }
      const next = dragMeasure(q.m.m, q.m, q.grab, q.start, w, sheet, TOL / k.current, e.altKey);
      setData(() => ({ ...q.orig, measures: q.orig.measures!.map((x) => (x.id === next.id ? next : x)) }), false);
    },
    up: () => { drag.current = null; },
    hover: (w) => { if (kind) ms.move(w, TOL / k.current, false); },
  };
  const selM = hide ? undefined : list.find((x) => sel.length === 1 && x.m.id === sel[0] && x.geo && !x.m.hidden);

  // The drawing itself is made again only when it or the view changes.
  const cache = useRef<{ key: unknown[]; node: React.ReactNode } | null>(null), back = useRef<{ key: unknown[]; node: React.ReactNode } | null>(null);
  /** As in the plan: what is around the house is drawn once and moved with the view, and drawn again only when it was zoomed a lot. */
  const surroundings = (v: Behind, ctx: ViewCtx) => {
    const k2 = 2 ** Math.round(Math.log2(ctx.k)), key = [v, k2, ctx.bw], o = ctx.T(v2(0, 0));
    if (!back.current || back.current.key.some((x, i) => x !== key[i])) back.current = { key, node: renderBehind(v, { ...ctx, k: k2, T: (p) => v2(p.x * k2, -p.y * k2) }) };
    return { s0: v.s0, s1: v.s1, node: <g transform={`translate(${o.x} ${o.y}) scale(${ctx.k / k2})`}>{back.current.node}</g> };
  };
  return (
    <div className="stage-col">
      {kind && (
        <div className="hint-bar small" role="status">
          {Icons.info}<span>{measureKind(kind).steps[Math.min(ms.pts.length, measureKind(kind).steps.length - 1)]}</span>
          {ms.drafting && ms.typed && <LengthEntry inputRef={len} onEnter={(mm) => ms.length(mm)} />}
        </div>
      )}
      <PanZoomCanvas testId="bld-section" box={boxValid(box) ? box : padBox(bSectionBox(res), 0)} fitKey={`${sec.id}-${sec.mode}-${sec.side}`} label={title} keepInView pointer={pointer} cursor={kind ? 'crosshair' : 'default'}
        render={(ctx) => {
          k.current = ctx.k;
          const o = ctx.T({ x: 0, y: 0 }), key = [res, sec, ctx.k, o.x, o.y, hl, U, hide, list, behind];
          if (!cache.current || cache.current.key.some((x, i) => x !== key[i])) cache.current = { key, node: (
            <>
              {renderBSection(res, ctx, { mode: sec.mode, showDims: sec.showDims && !hide, showLevels: sec.showLevels, highlight: hl, units: U, behind: behind && surroundings(behind, ctx) })}
              {!hide && <g>{renderMeasures(list, ctx, hl)}</g>}
            </>
          ) };
          return (
            <>
              {cache.current.node}
              {selM && !selM.m.locked && measureHandles(selM.m).map((p, i) => { const q = ctx.T(p); return <rect key={i} data-testid="measure-handle" x={q.x - 5} y={q.y - 5} width={10} height={10} rx={2} fill="#fff" stroke={SEL} strokeWidth={2} />; })}
              {ms.render(ctx)}
            </>
          );
        }} />
    </div>
  );
}
