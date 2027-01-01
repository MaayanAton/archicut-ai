// 6.1: a drawing that can be measured: the tool, choosing a measurement, dragging its points and lines, and the keys that
// belong to them. The plan of a site and of a garden, and every section and elevation, use it.

import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import type { ViewCtx } from '../../drawing/viewport';
import type { Vec2 } from '../../geometry/vec';
import { type DrawnMeasure, type KindInfo, measureHandles, measureKind, type Measure, type MeasureKind } from '../../measure/model';
import { Icons } from '../icons';
import { LengthEntry, typeInto } from './LengthEntry';
import { dragMeasure, grabMeasure, type Grab, type MeasureSheet, useMeasuring } from './measuring';

const SEL = '#e8590c', TOL = 9;

/** The measurements of one drawing, and where they are kept. */
export interface MeasureSource {
  sheet: MeasureSheet;
  list: DrawnMeasure[];
  hide: boolean;
  /** Keeps a measurement that is being dragged. first: before its first change. */
  put: (m: Measure, first: boolean) => void;
  remove: (id: string) => void;
}
interface Use {
  /** The measuring tool that is in use here. */
  kind: MeasureKind | null;
  kinds: KindInfo[];
  /** Can a measurement be chosen now? */
  choosing: boolean;
  sel: string | null;
  select: (id: string | null) => void;
}

export interface MeasureLayer {
  /** Points of an unfinished measurement were clicked. */
  drafting: boolean;
  /** A measurement is being dragged. */
  dragging: () => boolean;
  /** Each returns true when the pointer was used. tol: from the size of the drawing on the screen, px per mm. */
  down: (e: React.PointerEvent, w: Vec2, k: number) => boolean;
  move: (e: React.PointerEvent, w: Vec2, k: number) => boolean;
  up: () => boolean;
  hover: (w: Vec2 | null, k: number) => void;
  /** The chosen measurement's handles, and what is being measured. */
  over: (ctx: ViewCtx) => ReactNode;
  /** The next step, in words, with the field for an exact length. */
  hint: ReactNode;
}

const NONE: MeasureSheet = { key: '', vertical: false, units: 'm', grid: null, snap: () => ({ corners: [], edges: [] }), lines: () => [], solid: () => false, pick: () => ({ error: '' }), look: () => null, onAdd: () => {} };

export function useMeasureLayer(src: MeasureSource | null, { kind, kinds, choosing, sel, select }: Use): MeasureLayer {
  const on = src ? kind : null, ms = useMeasuring(on, src?.sheet ?? NONE), len = useRef<HTMLInputElement>(null);
  const drag = useRef<{ m: DrawnMeasure; grab: Grab; start: Vec2; moved: boolean } | null>(null);
  const list = src && !src.hide ? src.list : [];

  // Before the other handlers (capture), so that one Escape ends the measurement and not the tool as well.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    const t = e.target as HTMLElement, field = !!t && ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName);
    if (document.querySelector('.overlay')) return;
    if (ms.drafting && (e.key === 'Escape' || !field) && ms.key(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (field) return;
    if (ms.drafting && typeInto(len.current, e)) return;
    if (!choosing || !sel || !src?.list.some((x) => x.m.id === sel)) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopImmediatePropagation(); src.remove(sel); }
  };
  useEffect(() => { const f = (e: KeyboardEvent) => keys.current(e); window.addEventListener('keydown', f, true); return () => window.removeEventListener('keydown', f, true); }, []);

  return {
    drafting: ms.drafting,
    dragging: () => !!drag.current,
    down(e, w, k) {
      if (!src || (e.button !== 0 && e.pointerType === 'mouse')) return false;
      const tol = TOL / k;
      if (on) return ms.down(w, tol, e.altKey);
      if (!choosing || e.shiftKey) return false;
      const g = grabMeasure(list, w, tol, sel), m = g && list.find((x) => x.m.id === g.id);
      if (!g || !m) { if (sel && src.list.some((x) => x.m.id === sel)) select(null); return false; }
      select(g.id);
      if (!m.m.locked) drag.current = { m, grab: g.grab, start: w, moved: false };
      return true;
    },
    move(e, w, k) {
      const q = drag.current;
      if (!q || !src) return false;
      // From where its points are now; a press that hardly moves only chooses.
      if (!q.moved && Math.hypot(w.x - q.start.x, w.y - q.start.y) * k < 3) return true;
      src.put(dragMeasure(q.m.m, q.m, q.grab, q.start, w, src.sheet, TOL / k, e.altKey), !q.moved);
      q.moved = true;
      return true;
    },
    up() { const was = !!drag.current; drag.current = null; return was; },
    hover(w, k) { if (on) ms.move(w, TOL / k, false); },
    over(ctx) {
      const s = choosing ? list.find((x) => x.m.id === sel && x.geo && !x.m.hidden) : undefined;
      return (
        <>
          {s && !s.m.locked && measureHandles(s.m).map((p, i) => { const q = ctx.T(p); return <rect key={i} data-testid="measure-handle" x={q.x - 5} y={q.y - 5} width={10} height={10} rx={2} fill="#fff" stroke={SEL} strokeWidth={2} />; })}
          {ms.render(ctx)}
        </>
      );
    },
    hint: on && <Step kind={on} kinds={kinds} n={ms.pts.length} length={ms.drafting && ms.typed ? ms.length : null} input={len} />,
  };
}

function Step({ kind, kinds, n, length, input }: { kind: MeasureKind; kinds: KindInfo[]; n: number; length: ((mm: number) => boolean) | null; input: RefObject<HTMLInputElement | null> }) {
  const s = measureKind(kind, kinds).steps;
  return <>{Icons.info}<span>{s[Math.min(n, s.length - 1)]}</span>{length && <LengthEntry inputRef={input} onEnter={(mm) => { length(mm); }} />}</>;
}

