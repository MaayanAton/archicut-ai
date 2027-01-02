import { renderDraft, useDraft6 } from './Detect6';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useStore } from '../../document/store';
import { uid } from '../../document/factory';
import type { Project } from '../../document/types';
import { type Vec2, v2 } from '../../geometry/vec';
import { useStill } from '../still';
import { PanZoomCanvas, SCREEN_PU, type PointerApi } from '../PanZoomCanvas';
import { addPt, boxH, boxValid, boxW, padBox, type ViewCtx } from '../../drawing/viewport';
import { renderBackground, renderGrid, bgWorldSize } from '../../drawing/drawingRender';
import { add, dist, dot, mul, norm, pointInPoly, sub } from '../../site/poly';
import { roofFrame } from '../../building/roofs';
import { fmtLenU, fmtM, mToStr } from '../../site/units';
import { Dialog, toast } from '../common';
import { Icons } from '../icons';
import type { Furniture, BuildingData } from '../../building/types';
import type { BuildingModel } from '../../building/model';
import { levelOf } from '../../building/model';
import { renderBuildingPlan, levelBox, furnitureSymbol, SEL } from '../../building/render/plan';
import { findEl, hitTestAll, moveWallEnd, nearestWall, placeOpening, snapPoint, translateIds, type SnapKind } from '../../building/edit';
import { findSurface, surfaceFromPoint, toggleSurf } from '../../building/surfaces';
import { faceAt } from '../../building/geom';
import { newBeam, newColumn, newFloorZone, newFurniture, newOpening, newRoof, newRoom, newSlab, newStair, newWall, presetOpening, richFloor } from '../../building/factories';
import { openingDef, openingPreset, fitOpening, wallLength } from '../../building/openings';
import { pocketReach } from '../../building/doors61';
import { placeItem } from '../../building/place';
import { nextBSectionLabel } from '../../building/section';
import { furn } from '../../building/furniture';
import { designById, designPatch } from '../../library/designs';
import { type DrawnMeasure, measureHandles, measureKind } from '../../measure/model';
import { autoDims, autoDimSides, bakeMeasures, levelMeasures, shownMeasurePts } from '../../building/measures';
import { renderPlanDims, renderYardDims } from '../../building/render/measures';
import { groundFloor, renderOutsidePlan } from '../../building/render/outside';
import { yardPlan } from '../../building/yardMeasures';
import { dragMeasure, grabMeasure, useMeasuring, type Grab } from '../measure/measuring';
import { LengthEntry, typeInto } from '../measure/LengthEntry';
import { planSheet } from './measureSheets';
import { useBldUi, type BTool } from './bldUi';
import { useOutside } from './useOutside';
import { MField } from '../site/fields';
import { typing } from '../keys';

type BProject = Extract<Project, { type: 'building' }>;
export type SetB = (fn: (d: BuildingData) => BuildingData, record?: boolean) => void;

const POLY_TOOLS = new Set(['roomPoly', 'slab', 'roof', 'lot', 'floorZone']);
/** Tools whose next point can be given by a typed length. */
const LENGTH_TOOLS = new Set([...POLY_TOOLS, 'wall', 'beam', 'section']);

/** Hint for the active tool, shown above the drawing. */
export function toolHint(t: ReturnType<typeof useBldUi.getState>['tool'], drafting: boolean): string {
  switch (t.t) {
    case 'select': return 'לחיצה: בחירה · Shift+לחיצה: הוספה לבחירה · גרירה: הזזה · גרירת קצה של קיר נבחר: שינוי אורך · גרירה ברקע: הזזת התצוגה';
    case 'wall': return drafting ? 'לחצי על הנקודה הבאה, או הקלידי אורך בחלונית ולחצי Enter. לחיצה על נקודת ההתחלה סוגרת. Esc או Enter מסיימים.' : 'לחצי על נקודת ההתחלה של הקיר. הקירות נצמדים לקצוות, לקירות ולרשת; זוויות של 45° נשמרות.';
    case 'room': return 'לחצי בתוך שטח סגור בקירות: החדר נוצר עם שטח והיקף מחושבים.';
    case 'roomPoly': case 'slab': case 'roof': case 'lot': case 'floorZone': return drafting ? 'לחצי על הנקודות הבאות. Enter או לחיצה על הנקודה הראשונה סוגרים.' : 'לחצי על הפינה הראשונה של הצורה.';
    case 'opening': return 'רחפי מעל קיר ולחצי כדי למקם את הפתח (הדלת נפתחת לצד שבו לחצת). הכלי נשאר פעיל; Esc לסיום, ואז לחיצה על הפתח לעריכת מידותיו.';
    case 'furniture': return 'לחצי במקום שבו יוצב הפריט. פריטי קיר נצמדים לקיר הקרוב, אביזרים מונחים על השולחן או המדף שמתחתם. R מסובב ב-90°. Esc לסיום.';
    case 'stair': return 'לחצי על אמצע המדרגה הראשונה. כיוון העלייה נקבע בחלונית (אפשר לסובב אחר כך).';
    case 'column': return 'לחצי על מיקום העמוד.';
    case 'measure': { const s = measureKind(t.kind).steps; return `${s[drafting ? s.length - 1 : 0]} הסמן נצמד לפינות, לקירות ולאמצעים. הכלי נשאר פעיל; Esc לסיום.`; }
    case 'beam': case 'section': case 'calibrate': return drafting ? 'לחצי על הנקודה השנייה.' : t.t === 'calibrate' ? 'לחצי על שתי נקודות בתוכנית שהמרחק ביניהן ידוע (למשל קו מידה).' : 'לחצי על הנקודה הראשונה.';
    case 'text': return 'לחצי במקום הטקסט.';
  }
}

/** 6.1: what a new item takes from the chosen design. */
const itemOf = (tool: { model?: string }): Partial<Furniture> => { const x = designById(tool.model); return x ? designPatch(x) : {}; };

export function PlanEditor({ project, model, setData, levelId, plain = false, whole = false }: { project: BProject; model: BuildingModel; setData: SetB; levelId: string; /** 6.1: without the measurements (the small plan beside a section). */ plain?: boolean; /** 6.1: the view begins with all lines of sections in sight. */ whole?: boolean }) {
  const d = project.data, noM = plain || !!d.measureView?.hide;
  const level = levelOf(d, levelId);
  const ui = useBldUi();
  const draft6 = useDraft6();
  const tool = ui.tool;
  const [draft, setDraft] = useState<Vec2[]>([]);
  const [hover, setHover] = useState<{ p: Vec2; kind: SnapKind } | null>(null);
  const [calib, setCalib] = useState<[Vec2, Vec2] | null>(null);
  const [textAt, setTextAt] = useState<Vec2 | null>(null);
  const lenRef = useRef<HTMLInputElement>(null);
  /** Where the pointer was last, for the direction of a typed length (the pointer may be over the panel by then). */
  const lastHover = useRef<Vec2 | null>(null);
  const planCache = useRef<{ key: unknown[]; node: ReactNode } | null>(null), still = useStill();
  // 6.1: the garden and the neighbours around the floor that stands on the ground.
  const around = useOutside(project.id, d, model), outside = d.around?.plan === false || groundFloor(d)?.id !== levelId ? null : around;
  const drag = useRef<null | { kind: 'move'; start: Vec2; ids: string[]; orig: BuildingData; moved: boolean } | { kind: 'end'; wallId: string; end: 'a' | 'b'; orig: BuildingData; moved: boolean } | { kind: 'opening'; id: string; orig: BuildingData; moved: boolean; off: number } | { kind: 'roofWin'; roof: string; win: string; start: Vec2; orig: BuildingData; moved: boolean } | { kind: 'measure'; m: DrawnMeasure; grab: Grab; start: Vec2; orig: BuildingData; moved: boolean }>(null);
  const kRef = useRef(1);
  const lastClick = useRef(0);
  /** 5.0: the last click of the select tool and the elements under it (a second click at the same point picks the next one). */
  const lastSel = useRef<Vec2 | null>(null);
  const cycle = useRef<string[] | null>(null);

  useEffect(() => { setDraft([]); lastHover.current = null; }, [tool, levelId]);

  // 6.1: measurements.
  const sheet = useMemo(() => planSheet(d, model, levelId, setData), [d, model, levelId, setData]);
  const ms = useMeasuring(tool.t === 'measure' ? tool.kind : null, sheet);
  const drawnM = levelMeasures(d, model, levelId);

  const lm = model.levels.find((l) => l.level.id === levelId);
  const sorted = [...d.levels].sort((a, b) => a.elevation - b.elevation);
  const below = sorted[sorted.findIndex((l) => l.id === levelId) - 1];
  const ghost = ui.ghost && below ? model.levels.find((l) => l.level.id === below.id) ?? null : null;
  const phase = d.renovation ? d.drawPhase : 'new';
  /** The opening that a click puts on a wall (its place along the wall comes later). */
  const opened = (t: Extract<BTool, { t: 'opening' }>, wallId: string, id = uid()) => {
    const def = openingDef(t.kind), pr = openingPreset(t.preset), { openW, openH, openSill } = ui.presets;
    const base = pr ? presetOpening(id, wallId, pr, 0, { phase }) : newOpening(id, wallId, t.kind, 0, { phase });
    return { ...base, width: openW ?? pr?.w ?? def.w, height: openH ?? pr?.h ?? def.h, sill: def.door ? 0 : openSill ?? pr?.sill ?? def.sill };
  };

  // What the chains of dimensions take beside the house, px; without them the house keeps a margin of its own.
  const chains = useMemo(() => (noM ? null : autoDimSides(autoDims(d, model, levelId))), [d, model, levelId, noM]);
  const margin = useMemo(() => { const at = (k: number) => (k ? 14 + k * SCREEN_PU : 36); return chains ? { l: at(chains.l), r: at(chains.r), t: at(chains.t), b: at(chains.b) } : 44; }, [chains]);
  const [box, wide] = useMemo(() => {
    const of = (lines: boolean) => {
      let b = levelBox(d, model, levelId, lines);
      if (level.background) { const { w, h } = bgWorldSize(level.background); b = addPt(addPt(b, level.bgOrigin), add(level.bgOrigin, v2(w, h))); }
      for (const p of noM ? [] : shownMeasurePts(levelMeasures(d, model, levelId))) b = addPt(b, p);
      if (!boxValid(b)) b = { minX: -1000, minY: -1000, maxX: 12000, maxY: 9000 };
      return padBox(b, lines || !chains || !(chains.l || chains.r || chains.t || chains.b) ? 1500 : 300);
    };
    // 6.1: the lines of elevations may lie far out. The house does not become small for them: they are one press away.
    const all = of(true), house = of(false);
    return whole || Math.max(boxW(all) / boxW(house), boxH(all) / boxH(house)) < 1.2 ? [all] : [house, all];
  }, [d, model, levelId, level.background, level.bgOrigin, noM, whole, chains]);

  const tolPx = 9;
  const snap = (w: Vec2, opts: { from?: Vec2 | null; free?: boolean } = {}) => {
    const tol = tolPx / kRef.current;
    if (opts.free) return { p: w, kind: null as SnapKind };
    return snapPoint(d, levelId, w, tol, { grid: true, from: opts.from ?? null, ortho: !!opts.from, extra: draft });
  };

  const add1 = (fn: (dd: BuildingData) => BuildingData) => setData(fn);

  const finishPoly = (pts: Vec2[]) => {
    if (pts.length < 3) { toast('צריך לפחות 3 נקודות.'); return; }
    const id = uid();
    if (tool.t === 'roomPoly') add1((dd) => ({ ...dd, rooms: [...dd.rooms, newRoom(id, levelId, ui.presets.roomName || `חדר ${dd.rooms.length + 1}`, centroidSimple(pts), { mode: 'manual', pts })] }));
    else if (tool.t === 'slab') add1((dd) => ({ ...dd, slabs: [...dd.slabs, newSlab(id, levelId, tool.kind, pts, level, phase)] }));
    else if (tool.t === 'roof') add1((dd) => ({ ...dd, roofs: [...dd.roofs, newRoof(id, levelId, pts, level, phase)] }));
    else if (tool.t === 'lot') add1((dd) => ({ ...dd, lot: pts }));
    else if (tool.t === 'floorZone') add1((dd) => ({ ...dd, floorZones: [...(dd.floorZones ?? []), newFloorZone(id, levelId, pts, richFloor('tile-hex'), `אזור רצפה ${(dd.floorZones ?? []).filter((z) => z.levelId === levelId).length + 1}`)] }));
    setDraft([]);
    if (tool.t !== 'lot') useBldUi.setState({ tool: { t: 'select' }, sel: [id] });
    else useBldUi.setState({ tool: { t: 'select' } });
  };

  const addWallSegment = (from: Vec2, to: Vec2) => {
    if (dist(from, to) < 10) return false;
    const id = uid();
    add1((dd) => ({ ...dd, walls: [...dd.walls, newWall(id, levelId, from, to, { thickness: ui.presets.wallThickness, height: ui.presets.wallHeight, kind: ui.presets.wallKind, phase })] }));
    return true;
  };

  /** The second point of a beam or a section line. */
  const finishLine = (a: Vec2, p: Vec2) => {
    setDraft([]);
    if (dist(a, p) < 1) return;
    const id = uid();
    if (tool.t === 'beam') add1((dd) => ({ ...dd, beams: [...dd.beams, newBeam(id, levelId, a, p, phase)] }));
    else if (tool.t === 'calibrate') setCalib([a, p]);
    else {
      add1((dd) => ({ ...dd, sections: [...dd.sections, { id, label: nextBSectionLabel(dd.sections), mode: 'section', a, b: p, side: 1, depth: 30000, showDims: true, showLevels: true, showFurniture: true }] }));
      if (useBldUi.getState().tab !== 'sections') toast('נוצר קו חתך. החתך מוצג בלשונית "חתכים וחזיתות".');
      useBldUi.setState({ tool: { t: 'select' } });
    }
  };

  /** 6.1: a typed length puts the next point exactly that far, towards the pointer. */
  const typedLength = (mm: number) => {
    if (tool.t === 'measure') { ms.length(mm); return; }
    const from = draft[draft.length - 1];
    if (!from) return;
    const to = add(from, mul(lastHover.current && dist(lastHover.current, from) > 1 ? norm(sub(lastHover.current, from)) : v2(1, 0), mm));
    if (tool.t === 'wall') { if (addWallSegment(from, to)) setDraft([...draft, to]); }
    else if (POLY_TOOLS.has(tool.t)) setDraft([...draft, to]);
    else finishLine(from, to);
  };

  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandler.current = (e: KeyboardEvent) => {
    const inField = typing(e);
    // The section beside this plan is being measured: its keys are not for the plan.
    if (useBldUi.getState().measuring === 'section') return;
    if (e.key === 'Escape') { if (ms.key('Escape')) return; if (draft.length) setDraft([]); else if (tool.t !== 'select') ui.setTool({ t: 'select' }); else ui.select([]); return; }
    if (!inField && ms.key(e.key)) { e.preventDefault(); return; }
    if (!inField && (draft.length > 0 || ms.drafting) && typeInto(lenRef.current, e)) return;
    if (e.key === 'Enter') {
      if (inField) return;
      if (tool.t === 'wall') setDraft([]);
      else if (POLY_TOOLS.has(tool.t) && draft.length) finishPoly(draft);
      return;
    }
    if (inField) return;
    if (e.key === 'Backspace' && draft.length) { e.preventDefault(); setDraft(draft.slice(0, -1)); return; }
    if (tool.t === 'furniture' && e.key.toLowerCase() === 'r') { useBldUi.setState({ presets: { ...ui.presets, furnRot: (ui.presets.furnRot + (e.shiftKey ? -90 : 90)) % 360 } }); }
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (document.querySelector('.overlay')) return; const tb = useBldUi.getState().tab; if (tb === 'plan' || tb === 'sections') keyHandler.current(e); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  const pointer: PointerApi = {
    down: (e, w) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return false;
      const tol = tolPx / kRef.current;
      if (tool.t === 'select') {
        // Ends of a selected wall.
        if (ui.sel.length === 1) {
          const wl = d.walls.find((x) => x.id === ui.sel[0]);
          if (wl) for (const end of ['a', 'b'] as const) if (dist(wl[end], w) < tol * 1.4) { drag.current = { kind: 'end', wallId: wl.id, end, orig: d, moved: false }; return true; }
        }
        // 6.1: a window of the selected roof is moved by dragging it.
        const rf = ui.sel.length === 1 ? d.roofs.find((x) => x.id === ui.sel[0]) : undefined;
        const rw = rf?.windows ? lm?.roofs.find((x) => x.id === rf.id)?.g.windows?.find((q) => pointInPoly(w, q.poly)) : undefined;
        if (rf && rw) { drag.current = { kind: 'roofWin', roof: rf.id, win: rw.id, start: w, orig: d, moved: false }; useBldUi.setState({ roofWin: rw.id }); return true; }
        // 6.1: a measurement: a point of the selected one, or the line or text of any.
        const gm = noM || e.shiftKey ? null : grabMeasure(drawnM, w, tol, ui.sel.length === 1 ? ui.sel[0] : null);
        if (gm) {
          const base = bakeMeasures(d, model), m = drawnM.find((x) => x.m.id === gm.id)!;
          if (!ui.sel.includes(gm.id)) ui.select([gm.id]);
          drag.current = m.m.locked ? { kind: 'move', start: w, ids: [], orig: d, moved: false } : { kind: 'measure', m, grab: gm.grab, start: w, orig: base, moved: false };
          lastSel.current = null;
          return true;
        }
        const hits = hitTestAll(d, model, levelId, w, tol);
        const again = !!lastSel.current && dist(lastSel.current, w) < tol * 0.8;
        lastSel.current = w;
        cycle.current = null;
        if (!hits.length) { if (!e.shiftKey) ui.select([]); return false; }
        // The selected element stays selected (and can be dragged) when it is anywhere under the pointer.
        const cur = ui.sel.length === 1 && hits.includes(ui.sel[0]) ? ui.sel[0] : null;
        const id = cur ?? hits[0];
        if (cur && again && hits.length > 1) cycle.current = hits;
        else if (!cur && hits.length > 1) hintBelow(d, hits);
        // 5.0: a wall is chosen with the surface on the clicked side (and the room there): no left / right guessing.
        const hitWall = d.walls.find((x) => x.id === id);
        const sref = hitWall ? surfaceFromPoint(model, hitWall, w) : null;
        if (e.shiftKey) {
          if (sref) { const surf = toggleSurf(ui.surf, sref); const sel = [...new Set([...ui.sel.filter((x) => x !== id || surf.some((r) => r.wallId === id)), ...surf.map((r) => r.wallId)])]; ui.select(sel, surf); return true; }
          ui.select(ui.sel.includes(id) ? ui.sel.filter((x) => x !== id) : [...ui.sel, id]); return true;
        }
        const ids = ui.sel.includes(id) ? ui.sel : [id];
        if (!ui.sel.includes(id)) ui.select([id], sref ? [sref] : []);
        else if (sref && ids.length === 1) ui.select(ids, [sref]);
        const f = findEl(d, id);
        if (f?.type === 'opening' && ids.length === 1) {
          const o = d.openings.find((x) => x.id === id)!;
          const wl = d.walls.find((x) => x.id === o.wallId)!;
          const u = norm(sub(wl.b, wl.a));
          drag.current = { kind: 'opening', id, orig: d, moved: false, off: dot(sub(w, wl.a), u) - o.pos };
        } else drag.current = { kind: 'move', start: w, ids, orig: ids.some((x) => d.measures?.some((q) => q.id === x)) ? bakeMeasures(d, model) : d, moved: false };
        return true;
      }
      if (tool.t === 'measure') return ms.down(w, tol, e.altKey);
      const sp = LENGTH_TOOLS.has(tool.t) && draft.length
        ? snap(w, { from: draft[draft.length - 1], free: e.altKey })
        : snap(w, { free: e.altKey || tool.t === 'calibrate' });
      const p = sp.p;
      switch (tool.t) {
        case 'wall': {
          const now = Date.now();
          const dbl = now - lastClick.current < 350;
          lastClick.current = now;
          if (!draft.length) { setDraft([p]); return true; }
          const from = draft[draft.length - 1];
          if (dbl && dist(from, p) < tol * 2) { setDraft([]); return true; }
          if (addWallSegment(from, p)) {
            if (draft.length >= 2 && dist(p, draft[0]) < 1) setDraft([]); else setDraft([...draft, p]);
          }
          return true;
        }
        case 'roomPoly': case 'slab': case 'roof': case 'lot': {
          if (draft.length >= 3 && dist(p, draft[0]) < tol * 1.5) { finishPoly(draft); return true; }
          setDraft([...draft, p]);
          return true;
        }
        case 'room': {
          const f = lm ? faceAt(lm.faces, w) : null;
          if (!f) { toast('הנקודה אינה בתוך שטח סגור בקירות. סגרי את הקירות, או השתמשי ב"מצולע ידני".'); return true; }
          // One automatic room per closed area.
          const same = lm?.rooms.find((r) => r.room.mode === 'auto' && r.room.levelId === levelId && faceAt(lm.faces, r.room.seed) === f);
          if (same) { toast(`כבר יש חדר באזור הזה ("${same.room.name}"). הוא נבחר לעריכה.`); useBldUi.setState({ tool: { t: 'select' }, sel: [same.room.id] }); return true; }
          const id = uid();
          add1((dd) => ({ ...dd, rooms: [...dd.rooms, newRoom(id, levelId, ui.presets.roomName || `חדר ${dd.rooms.filter((r) => r.levelId === levelId).length + 1}`, w, d.renovation ? { state: d.drawPhase === 'existing' ? 'existing' : 'proposed' } : {})] }));
          useBldUi.setState({ tool: { t: 'select' }, sel: [id] });
          return true;
        }
        case 'opening': {
          const nw = nearestWall(d, levelId, w, tol * 2);
          if (!nw) { toast('יש ללחוץ על קיר.'); return true; }
          const base = opened(tool, nw.wall.id);
          const wh = nw.wall.height ?? level.ceilingHeight;
          if (base.sill + base.height > wh) { toast(`הפתח גבוה מהקיר (${fmtM(wh)}).`); return true; }
          const r = placeOpening(d, nw.wall, base, nw.s);
          if ('error' in r) { toast(r.error); return true; }
          // Door swing towards the side the user clicked on.
          const n = v2(-(nw.wall.b.y - nw.wall.a.y), nw.wall.b.x - nw.wall.a.x);
          const side = dot(sub(w, nw.wall.a), n) >= 0 ? 'L' : 'R';
          add1((dd) => ({ ...dd, openings: [...dd.openings, { ...r.o, side }] }));
          return true;
        }
        case 'furniture': {
          const id = uid();
          const own = itemOf(tool), pl = placeItem(d, model, level, tool.kind, p, ui.presets.furnRot, own.w ? (own as { w: number; d: number; h: number }) : undefined);
          if (pl.note) toast(pl.note);
          else if (pl.on) { const u = d.furniture.find((x) => x.id === pl.on); if (u) toast(`הפריט הונח על "${furn(u.kind).label}" בגובה ${(pl.elev / 1000).toFixed(2)} מ׳.`); }
          add1((dd) => ({ ...dd, furniture: [...dd.furniture, newFurniture(id, levelId, tool.kind, pl.p, pl.rot, phase, { ...own, elev: pl.elev })] }));
          return true;
        }
        case 'stair': {
          const id = uid();
          add1((dd) => ({ ...dd, stairs: [...dd.stairs, newStair(id, dd, level, p, 0, phase)] }));
          useBldUi.setState({ tool: { t: 'select' }, sel: [id] });
          return true;
        }
        case 'column': {
          const id = uid();
          add1((dd) => ({ ...dd, columns: [...dd.columns, newColumn(id, levelId, p, phase)] }));
          return true;
        }
        case 'beam': case 'section': case 'calibrate': {
          if (!draft.length) setDraft([p]); else finishLine(draft[0], p);
          return true;
        }
        case 'text': setTextAt(p); return true;
      }
      return false;
    },
    move: (e, w) => {
      const dr = drag.current;
      if (!dr) return;
      const tol = tolPx / kRef.current;
      if (!dr.moved) { dr.moved = true; useStore.getState().checkpoint(project.id); }
      if (dr.kind === 'move') {
        let dv = sub(w, dr.start);
        if (d.grid.snap && !e.altKey) { const g = d.grid.size; dv = v2(Math.round(dv.x / g) * g, Math.round(dv.y / g) * g); }
        setData(() => translateIds(dr.orig, dr.ids, dv), false);
      } else if (dr.kind === 'end') {
        const wl = dr.orig.walls.find((x) => x.id === dr.wallId)!;
        const other = dr.end === 'a' ? wl.b : wl.a;
        const sp = e.altKey ? { p: w } : snapPoint({ ...dr.orig, walls: dr.orig.walls.filter((x) => x.id !== dr.wallId) }, levelId, w, tol, { grid: true, from: other, ortho: true });
        setData(() => moveWallEnd(dr.orig, dr.wallId, dr.end, sp.p), false);
        setHover({ p: sp.p, kind: 'end' });
      } else if (dr.kind === 'measure') {
        const next = dragMeasure(dr.orig.measures!.find((x) => x.id === dr.m.m.id)!, dr.m, dr.grab, dr.start, w, sheet, tol, e.altKey);
        setData(() => ({ ...dr.orig, measures: dr.orig.measures!.map((x) => (x.id === next.id ? next : x)) }), false);
      } else if (dr.kind === 'roofWin') {
        const rf = dr.orig.roofs.find((x) => x.id === dr.roof)!, f = roofFrame(rf.pts), dv = sub(w, dr.start);
        const L = Math.max(1, f.u1 - f.u0), B = Math.max(1, f.v1 - f.v0);
        const at = (from: number, len: number, by: number) => { const mm = from * len + by; return Math.max(0, Math.min(1, (e.altKey ? mm : Math.round(mm / 50) * 50) / len)); };
        setData(() => ({ ...dr.orig, roofs: dr.orig.roofs.map((r) => (r.id !== dr.roof ? r : { ...r, windows: r.windows?.map((x) => (x.id !== dr.win ? x : { ...x, x: at(x.x, L, dot(dv, f.u)), y: at(x.y, B, dot(dv, f.v)) })) })) }), false);
      } else {
        const o = dr.orig.openings.find((x) => x.id === dr.id)!;
        const wl = dr.orig.walls.find((x) => x.id === o.wallId)!;
        const u = norm(sub(wl.b, wl.a));
        let s = dot(sub(w, wl.a), u) - dr.off;
        if (!e.altKey) s = Math.round(s / 50) * 50;
        // (A pocket door stops where its pocket ends. One whose pocket has no room anywhere can still be moved.)
        const fit = (reach?: [number, number]) => fitOpening(wl, dr.orig.openings, o.width, s, o.id, o.phase, reach), pos = fit(pocketReach(o)) ?? fit();
        if (pos !== null) setData(() => ({ ...dr.orig, openings: dr.orig.openings.map((x) => (x.id === o.id ? { ...x, pos } : x)) }), false);
      }
    },
    up: (e) => {
      const dr = drag.current;
      drag.current = null;
      setHover(null);
      // A click (no drag) at the same point as the previous one selects the next element under it (e.g. the floor).
      if (cycle.current && dr && !dr.moved && !e.shiftKey) {
        const hits = cycle.current, now = useBldUi.getState().sel[0];
        const next = hits[(hits.indexOf(now) + 1) % hits.length];
        if (next && next !== now) ui.select([next]);
      }
      cycle.current = null;
    },
    hover: (w) => {
      if (tool.t === 'measure') { ms.move(w, tolPx / kRef.current, false); return; }
      if (!w) { setHover(null); return; }
      if (tool.t === 'select' || tool.t === 'room') { if (hover) setHover(null); return; }
      const from = draft.length ? draft[draft.length - 1] : null;
      const h = snap(w, { from: tool.t === 'calibrate' ? null : from, free: tool.t === 'calibrate' });
      lastHover.current = h.p;
      setHover(h);
    },
  };

  const selSet = useMemo(() => new Set(ui.sel), [ui.sel]);
  const warnSet = useMemo(() => new Set(model.warnings.map((x) => x.id)), [model.warnings]);

  const render = (ctx: ViewCtx, _inv: (q: Vec2) => Vec2, size: { w: number; h: number }) => {
    kRef.current = ctx.k;
    const nodes: ReactNode[] = [];
    const vb = { minX: _inv(v2(0, size.h)).x, minY: _inv(v2(0, size.h)).y, maxX: _inv(v2(size.w, 0)).x, maxY: _inv(v2(size.w, 0)).y };
    if (level.background && level.background.visible) {
      const o = level.bgOrigin;
      const c2: ViewCtx = { ...ctx, T: (p) => ctx.T(add(p, o)) };
      nodes.push(<g key="bg">{renderBackground(level.background, c2)}</g>);
    }
    const o0 = ctx.T(v2(0, 0));
    if (outside) nodes.push(still('outside', [outside], ctx, (c) => renderOutsidePlan(outside, c, { garden: true, around: true })));
    if (d.grid.show && d.grid.size * ctx.k >= 6) nodes.push(<g key="grid">{renderGrid(d.grid.size, ctx, vb)}</g>);
    // 6.1: the plan is drawn again only when it or the view changed, not at every move of the pointer.
    const mv = d.measureView, key = [d, model, levelId, ctx.k, o0.x, o0.y, selSet, ghost, warnSet, noM, outside];
    if (!planCache.current || planCache.current.key.some((x, i) => x !== key[i])) planCache.current = { key, node: (
      <>
        <g>{renderBuildingPlan(d, model, levelId, ctx, { selected: selSet, furniture: true, ghost, sections: d.sections, dims: !!mv?.outer && !mv.chain && !mv.hide, warn: warnSet })}</g>
        {!noM && renderPlanDims(d, model, levelId, ctx, selSet)}
        {!noM && outside && renderYardDims(yardPlan(d, model, outside.garden), ctx)}
      </>
    ) };
    nodes.push(<g key="plan">{planCache.current.node}</g>);
    if (draft6.draft && draft6.levelId === levelId) nodes.push(<g key="draft6" pointerEvents="none">{renderDraft(draft6.draft, ctx)}</g>);
    // 5.0: chosen wall surfaces: a bold line along the face, only over the part of the side being designed.
    for (const r of ui.surf) {
      const wl = d.walls.find((x) => x.id === r.wallId);
      if (!wl || wl.levelId !== levelId) continue;
      const sf = findSurface(model, wl, r);
      if (!sf) continue;
      const L = wallLength(wl);
      if (L < 1) continue;
      const u = v2((wl.b.x - wl.a.x) / L, (wl.b.y - wl.a.y) / L), n = v2(-u.y, u.x);
      const off = (r.side === 'L' ? 1 : -1) * (wl.thickness / 2 + 3 / ctx.k);
      sf.parts.forEach(([s0, s1], i) => {
        const a = ctx.T(add(wl.a, add(mul(u, s0), mul(n, off)))), b = ctx.T(add(wl.a, add(mul(u, s1), mul(n, off))));
        nodes.push(<line key={`surf${r.wallId}${r.side}${r.room}${i}`} data-testid="surf-mark" x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={SEL} strokeWidth={6} strokeLinecap="round" strokeOpacity={0.85} />);
      });
    }
    // Handles: ends of the selected wall, and its length.
    if (ui.sel.length === 1) {
      const wl = d.walls.find((x) => x.id === ui.sel[0]);
      if (wl) {
        for (const p of [wl.a, wl.b]) { const q = ctx.T(p); nodes.push(<rect key={`h${p.x},${p.y}`} x={q.x - 6} y={q.y - 6} width={12} height={12} fill="#fff" stroke={SEL} strokeWidth={2} />); }
        const m = ctx.T(v2((wl.a.x + wl.b.x) / 2, (wl.a.y + wl.b.y) / 2));
        nodes.push(<text key="wlen" x={m.x} y={m.y - 14} fontSize={13} textAnchor="middle" fill={SEL} fontFamily="Rubik, Arial, sans-serif" fontWeight={700} direction="rtl">{fmtLenU(wallLength(wl), d.units)}</text>);
      }
      const dm = noM ? undefined : drawnM.find((x) => x.m.id === ui.sel[0]);
      if (dm?.geo && !dm.m.hidden && !dm.m.locked) for (const [i, p] of measureHandles(dm.m).entries()) { const q = ctx.T(p); nodes.push(<rect key={`mh${i}`} data-testid="measure-handle" x={q.x - 5} y={q.y - 5} width={10} height={10} rx={2} fill="#fff" stroke={SEL} strokeWidth={2} />); }
    }
    // Drafts and previews.
    const hp = hover?.p;
    if (draft.length) {
      const pts = hp ? [...draft, hp] : draft;
      const s = pts.map((p) => ctx.T(p));
      nodes.push(<polyline key="draft" points={s.map((q) => `${q.x},${q.y}`).join(' ')} fill="none" stroke={SEL} strokeWidth={tool.t === 'wall' ? Math.max(2, ui.presets.wallThickness * ctx.k) : 2} strokeOpacity={tool.t === 'wall' ? 0.45 : 1} strokeDasharray={tool.t === 'wall' ? undefined : '6 4'} />);
      if (hp) {
        const a = draft[draft.length - 1];
        const m = ctx.T(v2((a.x + hp.x) / 2, (a.y + hp.y) / 2));
        nodes.push(<text key="dl" x={m.x} y={m.y - 10} fontSize={13} textAnchor="middle" fill={SEL} fontFamily="Rubik, Arial, sans-serif" fontWeight={700} direction="rtl">{fmtLenU(dist(a, hp), d.units)}</text>);
      }
      for (const [i, q] of s.entries()) if (i < draft.length) nodes.push(<circle key={`dp${i}`} cx={q.x} cy={q.y} r={4} fill="#fff" stroke={SEL} strokeWidth={2} />);
    }
    if (hp && tool.t === 'opening') {
      const nw = nearestWall(d, levelId, hp, (tolPx * 2) / ctx.k);
      if (nw) {
        const r = placeOpening(d, nw.wall, opened(tool, nw.wall.id, 'pv'), nw.s);
        if ('o' in r) {
          const u = norm(sub(nw.wall.b, nw.wall.a)), { pos, width } = r.o, [before, after] = pocketReach(r.o), at = (s: number) => ctx.T(add(nw.wall.a, mul(u, s))), thick = Math.max(4, nw.wall.thickness * ctx.k);
          const part = (key: string, from: number, to: number, op: number) => { const a = at(from), b = at(to); nodes.push(<line key={key} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={SEL} strokeWidth={thick} strokeOpacity={op} />); };
          part('opv', pos - width / 2, pos + width / 2, 0.6);
          if (before) part('opv-b', pos - width / 2 - before, pos - width / 2, 0.25);
          if (after) part('opv-a', pos + width / 2, pos + width / 2 + after, 0.25);
        }
      }
    }
    if (hp && tool.t === 'furniture') {
      const own = itemOf(tool), pl = placeItem(d, model, level, tool.kind, hp, ui.presets.furnRot, own.w ? (own as { w: number; d: number; h: number }) : undefined);
      const f = newFurniture('pv', levelId, tool.kind, pl.p, pl.rot, 'new', { ...own, elev: pl.elev });
      nodes.push(<g key="fpv" opacity={0.6}>{furnitureSymbol(f, ctx, { color: SEL })}</g>);
    }
    if (hp && hover?.kind) {
      const q = ctx.T(hp);
      nodes.push(hover.kind === 'end' ? <rect key="sn" x={q.x - 5} y={q.y - 5} width={10} height={10} fill="none" stroke="#1f6feb" strokeWidth={2} /> : hover.kind === 'mid' ? <path key="sn" d={`M${q.x} ${q.y - 6}L${q.x + 6} ${q.y + 5}L${q.x - 6} ${q.y + 5}Z`} fill="none" stroke="#1f6feb" strokeWidth={2} /> : <circle key="sn" cx={q.x} cy={q.y} r={4} fill="#1f6feb" />);
    }
    const mn = ms.render(ctx);
    if (mn) nodes.push(<g key="measuring">{mn}</g>);
    return nodes;
  };

  const drafting = draft.length > 0 || ms.drafting;
  const hint = toolHint(tool, drafting);

  return (
    <div className="stage-col">
      <div className="hint-bar small" role="status">
        {Icons.info}<span>{hint}</span>
        {drafting && (LENGTH_TOOLS.has(tool.t) || ms.typed) && <LengthEntry inputRef={lenRef} onEnter={typedLength} />}
        {tool.t === 'furniture' && <span style={{ marginInlineStart: 'auto' }}>{designById(tool.model)?.label ?? furn(tool.kind).label} · סיבוב {ui.presets.furnRot}°</span>}
      </div>
      <PanZoomCanvas box={box} wide={wide} fitKey={`${project.id}-${levelId}`} margin={margin} render={render} pointer={pointer} testId="bld-plan" cursor={tool.t === 'select' ? 'default' : 'crosshair'}
        label={<span>{level.name} · {d.renovation ? ({ existing: 'מצב קיים', demolition: 'תוכנית הריסה', proposed: 'מצב מוצע', compare: 'השוואה' } as const)[ui.state] : 'תוכנית'}</span>} />
      {calib && <CalibrateDialog meas={dist(calib[0], calib[1])} onClose={() => setCalib(null)} onSave={(mm) => {
        const bg = level.background;
        if (!bg) { setCalib(null); return; }
        const k = mm / dist(calib[0], calib[1]);
        const mmPerPx = (bg.mmPerPx ?? 1) * k;
        // Keep the first clicked point where it is.
        const o = level.bgOrigin;
        const rel = sub(calib[0], o);
        const newO = sub(calib[0], mul(rel, k));
        setData((dd) => ({ ...dd, levels: dd.levels.map((l) => (l.id === levelId && l.background ? { ...l, background: { ...l.background, mmPerPx, calibration: { a: calib[0], b: calib[1], mm } }, bgOrigin: newO } : l)) }));
        setCalib(null);
        useBldUi.setState({ tool: { t: 'select' } });
        toast('קנה המידה של התוכנית כויל.');
      }} />}
      {textAt && <TextDialog onClose={() => setTextAt(null)} onSave={(text) => { const id = uid(); setData((dd) => ({ ...dd, annotations: [...dd.annotations, { id, levelId, type: 'text', p: textAt, text, size: 3 }] })); setTextAt(null); }} />}
    </div>
  );
}

let belowHintShown = false;
/** Once per session: tells that a second click at the same point selects what is under the item (the floor). */
export function hintBelow(d: BuildingData, hits: string[]) {
  if (belowHintShown) return;
  const top = findEl(d, hits[0]);
  const floor = hits.slice(1).map((id) => findEl(d, id)).find((f) => f?.type === 'room' || f?.type === 'floorZone');
  if (!top || !floor || top.type === 'room' || top.type === 'floorZone') return;
  belowHintShown = true;
  toast('לבחירת הרצפה שמתחת: לחיצה נוספת באותה נקודה (או "בחירת הרצפה שמתחת" בחלונית).');
}

function centroidSimple(pts: Vec2[]): Vec2 {
  return v2(pts.reduce((a, p) => a + p.x, 0) / pts.length, pts.reduce((a, p) => a + p.y, 0) / pts.length);
}

function CalibrateDialog({ meas, onClose, onSave }: { meas: number; onClose: () => void; onSave: (mm: number) => void }) {
  const [v, setV] = useState<number | null>(null);
  return (
    <Dialog title="כיול קנה מידה" onClose={onClose}>
      <p style={{ margin: 0 }}>מה המרחק האמיתי בין שתי הנקודות שסימנת? (נמדד כעת: {mToStr(meas, 3)} יחידות)</p>
      <MField label="המרחק האמיתי" value={v} onChange={setV} min={1} />
      <div className="small muted">יש להזין מידה ידועה מהתוכנית (למשל קו מידה רשום). האפליקציה אינה משלימה מידות חסרות.</div>
      <div className="btns"><button className="btn primary" disabled={!v} onClick={() => v && onSave(v)}>כיול</button><button className="btn" onClick={onClose}>ביטול</button></div>
    </Dialog>
  );
}

function TextDialog({ onClose, onSave }: { onClose: () => void; onSave: (t: string) => void }) {
  const [t, setT] = useState('');
  return (
    <Dialog title="טקסט בתוכנית" onClose={onClose}>
      <input className="input" autoFocus value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && t.trim() && onSave(t.trim())} aria-label="טקסט" />
      <div className="btns"><button className="btn primary" disabled={!t.trim()} onClick={() => onSave(t.trim())}>הוספה</button><button className="btn" onClick={onClose}>ביטול</button></div>
    </Dialog>
  );
}
