// 6.1: measuring in a site project: its plan and its sections as drawings that can be measured, and the side panels.

import { useMemo } from 'react';
import { useStore } from '../../document/store';
import { uid } from '../../document/factory';
import type { Vec2 } from '../../geometry/vec';
import { type DrawnMeasure, type Looked, type Measure, SITE_KINDS } from '../../measure/model';
import { labelSpot, sectionLines, sectionSnap } from '../../measure/shapes';
import { hitElement } from '../../site/edit';
import { siteChangeAt } from '../../site/measureEdit';
import { drawingOf, elementLines, siteLook, siteMeasures, siteSectionMeasures, siteSnap, siteSolid } from '../../site/measures';
import { orderOf } from '../../site/order';
import { elementOutline } from '../../site/outline';
import { pointInPoly } from '../../site/poly';
import type { SectionResult, SiteModel } from '../../site/section';
import type { SiteData } from '../../site/types';
import type { Units } from '../../site/units';
import { toast } from '../common';
import { addMeasure, endChange, type Measured, type MeasureHost, patchMeasure, putMeasure, setMeasureView, setUnits, type SetMeasured } from '../measure/host';
import type { MeasureSource } from '../measure/layer';
import { MeasurePanel, MeasureProps } from '../measure/MeasurePanel';
import type { MeasureSheet } from '../measure/measuring';
import { useSiteUi } from './siteUi';

type SetData = (fn: (d: SiteData) => SiteData, record?: boolean) => void;
const once = <T,>(f: () => T) => { let v: { x: T } | null = null; return () => (v ??= { x: f() }).x; };
const NO_SURFACE = 'כאן אין משטח. לחצי בתוך מגרש, מדשאה, רחבה, שביל או בריכה.', NO_ITEM = 'לחצי על פריט: קיר, גדר, מבנה, עץ, ספסל, רחוב או מתקן.';

/** What a click in the plan of a site means: the surface that is seen there, or the item. */
export function pickInPlan(model: SiteModel, look: (m: Measure) => Looked | null): MeasureSheet['pick'] {
  const probe = (ref: string, kind: 'room' | 'item') => look({ id: '', levelId: '', kind, pts: [], ref });
  return (kind, p, tol) => {
    if (kind === 'room') {
      const under = model.items.filter(({ e }) => elementOutline(e).length > 2 && pointInPoly(p, elementOutline(e)) && probe(e.id, 'room')).sort((a, b) => orderOf(b.e) - orderOf(a.e));
      // A plot is behind everything that lies in it.
      const top = under.find((x) => x.e.kind !== 'lot' && x.e.kind !== 'zone') ?? under.find((x) => x.e.kind === 'zone') ?? under[0];
      return top ? { ref: top.e.id, at: p } : { error: NO_SURFACE };
    }
    const e = hitElement(model.items.map((x) => x.e).filter((x) => x.geom.type !== 'dim' && x.kind !== 'text'), p, tol), l = e && probe(e.id, 'item');
    return e && l ? { ref: e.id, at: labelSpot(l), off: 600 } : { error: NO_ITEM };
  };
}

function planSheet(d: SiteData, model: SiteModel, add: MeasureSheet['onAdd']): MeasureSheet {
  const look = siteLook(model, d.units ?? 'm');
  return {
    key: 'plan', vertical: false, units: d.units ?? 'm', grid: d.grid.snap && d.grid.size > 0 ? d.grid.size : null,
    snap: once(() => siteSnap(model, d)), lines: once(() => elementLines(model.items)), solid: siteSolid(model), look, level: model.terrain.z, pick: pickInPlan(model, look), onAdd: add,
  };
}

function sectionSheet(d: SiteData, model: SiteModel, res: SectionResult, id: string, add: MeasureSheet['onAdd']): MeasureSheet {
  const look = siteLook(model, d.units ?? 'm', res), r = drawingOf(res), shapes = [...r.beyond, ...r.cut].filter((c) => c.role !== 'surface');
  const at = (c: (typeof shapes)[number]): Vec2[] => c.poly.map((q) => ({ x: q.s, y: q.z }));
  return {
    key: `s${id}`, vertical: true, units: d.units ?? 'm', grid: null, snap: once(() => sectionSnap(r)), lines: once(() => sectionLines(r)), look,
    solid: (p) => shapes.some((c) => c.role !== 'foliage' && pointInPoly(p, at(c))),
    pick(_kind, p) {
      for (let i = shapes.length - 1; i >= 0; i--) {
        if (!pointInPoly(p, at(shapes[i]))) continue;
        if (shapes[i].role === 'earth') break;
        const l = look({ id: '', levelId: '', sectionId: id, kind: 'item', pts: [], ref: shapes[i].id });
        if (l) return { ref: shapes[i].id, at: labelSpot(l), off: 500 };
      }
      return { error: 'לחצי על פריט שרואים בחתך: קיר, מבנה, עץ או מתקן.' };
    },
    onAdd: add,
  };
}

/** Where the measurements of a project are kept. */
function keep<D extends Measured>(projectId: string, d: D, setData: SetMeasured<D>, where: Pick<Measure, 'levelId' | 'sectionId'>) {
  return {
    put: (m: Measure, first: boolean) => { if (first) useStore.getState().checkpoint(projectId); setData((dd) => putMeasure(dd, m), false); },
    remove: (id: string) => {
      if (d.measures?.find((x) => x.id === id)?.locked) { toast('המדידה נעולה. אפשר לשחרר את הנעילה במאפיינים שלה.'); return; }
      setData((dd) => ({ ...dd, measures: dd.measures?.filter((x) => x.id !== id) }));
      if (useSiteUi.getState().selM === id) useSiteUi.setState({ selM: null });
    },
    add: (m: Parameters<MeasureSheet['onAdd']>[0]) => setData((dd) => addMeasure(dd, { id: uid(), ...where, ...m })),
  };
}
export const keepMeasures = keep;

/** The plan of a site, to be measured. */
export function usePlanMeasures(projectId: string, d: SiteData, model: SiteModel, setData: SetData): MeasureSource {
  return useMemo(() => { const k = keep(projectId, d, setData, { levelId: '' }); return { sheet: planSheet(d, model, k.add), list: siteMeasures(d, model), hide: !!d.measureView?.hide, put: k.put, remove: k.remove }; }, [projectId, d, model, setData]);
}
/** A section or an elevation of a site, to be measured. */
export function useSectionMeasures(projectId: string, d: SiteData, model: SiteModel, res: SectionResult | null, id: string, setData: SetData): MeasureSource | null {
  return useMemo(() => {
    if (!res) return null;
    const k = keep(projectId, d, setData, { levelId: '', sectionId: id });
    return { sheet: sectionSheet(d, model, res, id, k.add), list: siteSectionMeasures(d, model, res, id), hide: !!d.measureView?.hide, put: k.put, remove: k.remove };
  }, [projectId, d, model, res, id, setData]);
}

/** What the measuring panels work on, when the tools and the selection are those of the site module. */
export function useSiteHost<D extends Measured>(projectId: string, d: D, setData: SetMeasured<D>, src: MeasureSource | null): MeasureHost {
  const tool = useSiteUi((s) => s.tool), selM = useSiteUi((s) => s.selM);
  return {
    projectId, units: (d.units ?? 'm') as Units, hide: !!d.measureView?.hide, kind: tool.t === 'measure' ? tool.kind ?? null : null, sel: selM ? [selM] : [], look: src?.sheet.look ?? (() => null),
    setUnits: (u) => setData((dd) => setUnits(dd, u)), setHide: (hide) => setData((dd) => setMeasureView(dd, { hide })),
    setKind: (kind) => useSiteUi.getState().setTool({ t: 'measure', kind }), done: () => useSiteUi.getState().setTool({ t: 'select' }),
    select: (id) => { useSiteUi.getState().setTool({ t: 'select' }); useSiteUi.getState().selectMeasure(id); },
    patch: (id, p, record) => setData((dd) => patchMeasure(dd, id, p), record), remove: (id) => src?.remove(id),
  };
}

/** The panel of the measuring tool, or the properties of the measurement that is chosen; null when neither is in use. */
export function SiteMeasurePanel({ projectId, d, model, setData, src, section }: { projectId: string; d: SiteData; model: SiteModel; setData: SetData; src: MeasureSource | null; /** The section it is drawn on. */ section?: SectionResult | null }) {
  const host = useSiteHost(projectId, d, setData, src), sel = src?.list.find((x) => x.m.id === host.sel[0]);
  if (!src) return null;
  if (host.kind) return <MeasurePanel host={host} kinds={SITE_KINDS.filter((k) => !section || k.inSection)} list={src.list} />;
  if (!sel) return null;
  const end = (k: 0 | 1) => endChange(siteChangeAt(d, model, sel.m, k, section), (next) => setData(() => next));
  return <ChosenMeasure host={host} drawn={sel} ends={[end(0), end(1)]} />;
}

export function ChosenMeasure({ host, drawn, ends }: { host: MeasureHost; drawn: DrawnMeasure; ends: Parameters<typeof MeasureProps>[0]['ends'] }) {
  return (
    <div className="panel-section" data-testid="site-measure">
      <div className="row" style={{ justifyContent: 'space-between' }}><h3>מדידה</h3><button className="btn sm" onClick={() => useSiteUi.getState().selectMeasure(null)}>סיום</button></div>
      <MeasureProps key={drawn.m.id} host={host} drawn={drawn} ends={ends} />
      <button className="btn sm danger" onClick={() => host.remove(drawn.m.id)}>מחיקת המדידה</button>
    </div>
  );
}
