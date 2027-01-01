// 6.1: the tab "פיתוח שטח" of a house: paths, lawns, beds, fences, plants and garden furniture, drawn freely with the
// tools of the site module around the plan of the ground floor, with the neighbours pale behind them. A garden that was
// made by itself is shown here too, and the first change turns it into the person's own (building/yard.ts).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Project } from '../../document/types';
import { groundFloor, outsideBox, renderOutsidePlan } from '../../building/render/outside';
import { renderBuildingPlan, renderPlot } from '../../building/render/plan';
import { withAround } from '../../building/around61';
import { firstGarden } from '../../building/outside';
import { hitTest } from '../../building/edit';
import type { BuildingModel } from '../../building/model';
import { type BuildingData, YARD } from '../../building/types';
import { editYard, footprint, PLOT_ID, seenAreas, yardSite } from '../../building/yard';
import { changeAt } from '../../building/measureEdit';
import { inWall } from '../../building/measures';
import { renderPlotDims } from '../../building/render/measures';
import { yardLines, yardLook, yardMeasures, type YardPlan, yardSnap } from '../../building/yardMeasures';
import { SITE_KINDS } from '../../measure/model';
import { siteChangeAt } from '../../site/measureEdit';
import { siteLook } from '../../site/measures';
import { addPt, emptyBox, padBox } from '../../drawing/viewport';
import { elementOutline } from '../../site/outline';
import { LIBRARY, makeElement } from '../../site/library';
import { pointInPoly, polyArea } from '../../site/poly';
import { buildSiteModel } from '../../site/section';
import type { SiteData } from '../../site/types';
import { fmtArea } from '../../site/units';
import { Check, confirmDialog, toast } from '../common';
import { endChange, setMeasureView } from '../measure/host';
import type { MeasureSource } from '../measure/layer';
import { MeasurePanel } from '../measure/MeasurePanel';
import { Icons } from '../icons';
import { useStill } from '../still';
import { ActiveToolPanel, AreasPanel, LibraryPanel, PropertiesPanel } from '../site/SitePanels';
import { PlanEditor, type Stage } from '../site/PlanEditor';
import { PlanToolbar, type QuickKind, SiteShortcuts } from '../site/PlanToolbar';
import { useSiteKeys } from '../site/useSiteKeys';
import { ChosenMeasure, keepMeasures, pickInPlan, useSiteHost } from '../site/measureSite';
import { useSiteUi } from '../site/siteUi';
import { AroundFields } from './Around61';
import { Building3D } from './Building3D';
import { BModeToggle, BPanelAside } from './Panels';
import type { SetB } from './PlanEditor';
import { PlotDialog } from './PlotDialog';
import { useBldUi } from './bldUi';
import { planSheet } from './measureSheets';
import { useOutside } from './useOutside';

type BProject = Extract<Project, { type: 'building' }>;
type SProject = Extract<Project, { type: 'site' }>;

const QUICK: QuickKind[] = [
  { kind: 'path', label: 'שביל', icon: 'line' },
  { kind: 'lawn', label: 'מדשאה', icon: 'polygon' },
  { kind: 'plaza', label: 'רחבה', icon: 'rect' },
  { kind: 'planting', label: 'ערוגה', icon: 'polygon' },
  { kind: 'fence', label: 'גדר', icon: 'wall' },
  { kind: 'hedge', label: 'גדר חיה', icon: 'line' },
  { kind: 'tree-round', label: 'עץ', icon: 'tree' },
  { kind: 'shrub', label: 'שיח', icon: 'circle' },
  { kind: 'bench', label: 'ספסל', icon: 'rect' },
  { kind: 'text', label: 'טקסט', icon: 'text' },
];
/** What has a place in the garden of a house: everything but shaped ground and land uses. */
const IN_GARDEN = LIBRARY.filter((l) => l.category !== 'site' && !l.kind.startsWith('zone-'));
/** The ground around a house is level. */
const KINDS = SITE_KINDS.filter((k) => k.id !== 'slope');
/** What does not change how the house stands in its garden. */
const BESIDE = new Set<keyof BuildingData>(['yard', 'around', 'lot', 'viz', 'cameras', 'sheets', 'sections', 'info', 'north', 'units', 'measures', 'measureView']);

/** The house as it was, as long as nothing of it that the garden shows has changed. */
function useHouse(d: BuildingData): BuildingData {
  const kept = useRef(d), was = kept.current, keys = new Set([...Object.keys(d), ...Object.keys(was)] as (keyof BuildingData)[]);
  if (was !== d && [...keys].some((k) => !BESIDE.has(k) && d[k] !== was[k])) kept.current = d;
  return kept.current;
}

export function YardTab({ project, model, setData, levelId }: { project: BProject; model: BuildingModel; setData: SetB; levelId: string }) {
  const d = project.data, ui = useSiteUi(), adv = useBldUi((s) => s.advanced), split = useBldUi((s) => s.split), still = useStill();
  const [help, setHelp] = useState(false), [plot, setPlot] = useState(false), [fit, setFit] = useState(0);
  /** An element of the house that was clicked here. */
  const [house, setHouse] = useState<string | null>(null);
  useEffect(() => { ui.reset(project.id); useSiteUi.setState({ tab: 'plan', tool: { t: 'select' }, sel: [], measure: null }); }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // One choice between basic and advanced for the whole building.
  useEffect(() => { const was = useSiteUi.getState().advanced; useSiteUi.setState({ advanced: adv }); return () => useSiteUi.setState({ advanced: was }); }, [adv]);

  const o = useOutside(project.id, d, model, true), made = o.garden, auto = !d.yard?.length && !!d.around?.garden;
  const data = useMemo(() => yardSite(d, made), [d.lot, d.yard, d.around?.garden, d.groundLevel, d.north, d.grid, made]); // eslint-disable-line react-hooks/exhaustive-deps
  const site = useMemo(() => ({ ...project, type: 'site', data }) as SProject, [project, data]), sm = useMemo(() => buildSiteModel(data), [data]);
  const madeRef = useRef(made);
  madeRef.current = made;
  const set = useCallback((fn: (s: SiteData) => SiteData, record = true) => {
    setData((dd) => {
      const next = editYard(dd, madeRef.current, fn);
      // A plot that was just drawn is shown whole, and the next click chooses.
      if (next.lot.length > 2 && dd.lot.length < 3) queueMicrotask(() => { setFit((n) => n + 1); useSiteUi.getState().setTool({ t: 'select' }); });
      return next;
    }, record);
  }, [setData]);
  useSiteKeys(data, set, () => 'plan', () => setHelp(true));
  const sel = data.elements.filter((e) => ui.sel.includes(e.id));
  useEffect(() => { if (ui.sel.length || ui.tool.t !== 'select') setHouse(null); }, [ui.sel, ui.tool]);

  // ---------- measuring: the things of the garden, the plot and the walls of the house ----------
  const walls = useMemo(() => (model.levels.find((l) => l.level.id === groundFloor(d)?.id)?.gross ?? []).filter((w) => w.length > 2), [model, d.levels, d.groundLevel]); // eslint-disable-line react-hooks/exhaustive-deps
  const src = useMemo((): MeasureSource & { yard: YardPlan } => {
    const yard: YardPlan = { d, m: model, site: sm, ground: groundFloor(d)?.id ?? null, walls }, k = keepMeasures(project.id, d, setData, { levelId: YARD });
    const beside = (o.around?.model.items ?? []).filter((x) => x.s.house || x.e.kind === 'road').map((x) => elementOutline(x.e)).filter((p) => p.length > 2);
    const own = pickInPlan(sm, siteLook(sm, d.units ?? 'm')), house = yard.ground ? planSheet(d, model, yard.ground, setData).pick : null;
    let snap: ReturnType<typeof yardSnap> | null = null, lines: ReturnType<typeof yardLines> | null = null;
    return {
      yard, list: yardMeasures(yard), hide: !!d.measureView?.hide, put: k.put, remove: k.remove,
      sheet: {
        key: 'yard', vertical: false, units: d.units ?? 'm', grid: d.grid.snap && d.grid.size > 0 ? d.grid.size : null,
        snap: () => (snap ??= yardSnap(yard, beside)), lines: () => (lines ??= yardLines(yard)), solid: inWall(model, yard.ground ?? ''), look: yardLook(yard),
        pick: (kind, p, tol) => { const inside = house && o.covered.some((q) => pointInPoly(p, q)) ? house(kind, p, tol) : null; return inside && !('error' in inside) ? inside : own(kind, p, tol); }, onAdd: k.add,
      },
    };
  }, [project.id, d, model, sm, walls, o.around, o.covered, setData]);
  const host = useSiteHost(project.id, d, setData, src), chosen = src.list.find((x) => x.m.id === host.sel[0]);
  /** What a typed number moves: something of the garden, or a part of the house. */
  const end = (k: 0 | 1) => {
    if (!chosen) return null;
    const own = siteChangeAt(data, sm, chosen.m, k);
    return own ? endChange(own, (next) => set(() => next)) : endChange(changeAt(d, model, { ...chosen.m, levelId: src.yard.ground ?? '' }, k), (next) => setData(() => next));
  };

  // ---------- what stands around the elements ----------
  const ground = groundFloor(d), seen = useHouse(d), bare = useMemo(() => ({ ...seen, lot: [] }), [seen]);
  const snapTo = useMemo(() => [o.lot, ...o.covered].filter((p) => p.length > 2).map((pts, i) => makeElement('plaza', { type: 'area', pts, curved: false }, `~s${i}`)), [o.lot, o.covered]);
  const box = useMemo(() => padBox(d.lot.length > 2 ? d.lot.reduce((b, p) => addPt(b, p), emptyBox()) : outsideBox(o, 0), 1000), [d.lot, o]);
  const stage: Stage = {
    snapTo, box, fitKey: `${project.id}-yard-${fit}`,
    under: (ctx) => still('under', [o.around, o.lot, o.covered], ctx, (c) => renderOutsidePlan(o, c, { garden: false, around: true, pale: { garden: 0, around: 0.5 } })),
    over: (ctx) => (
      <>
        {d.lot.length < 3 && still('plot', [o.lot], ctx, (c) => renderPlot(o.lot, c))}
        {ground && still('house', [bare, model, ground.id, o.covered], ctx, (c) => (
          <g pointerEvents="none" data-testid="yard-house">
            <path d={o.covered.map((p) => `M${p.map((q) => { const t = c.T(q); return `${t.x} ${t.y}`; }).join('L')}Z`).join('')} fill="#fff" />
            {renderBuildingPlan(bare, model, ground.id, c, { furniture: true, sections: [] })}
          </g>
        ))}
        <g pointerEvents="none" data-testid="plot-dims">{renderPlotDims(src.yard, ctx)}</g>
      </>
    ),
    taken: (w) => o.covered.some((p) => pointInPoly(w, p)),
    // The plot and a lawn that fills it are not dragged by accident while choosing what lies on them.
    steady: (e) => e.geom.type === 'area' && (e.kind === 'lot' || polyArea(elementOutline(e)) > 0.3 * polyArea(o.lot)),
    miss: (w, tol) => setHouse(ground ? hitTest(d, model, ground.id, w, tol) : null),
  };

  const renew = async () => {
    if (d.yard?.length && !(await confirmDialog('גינה אוטומטית במקום הגינה שצוירה', 'כל מה שצויר בלשונית הזו יוחלף בגינה אוטומטית. אפשר לחזור אחורה בכפתור הביטול.', 'יצירת גינה אוטומטית', true))) return;
    setData((dd) => { const { yard: _drawn, ...rest } = dd; void _drawn; return withAround(rest, { garden: true, ...firstGarden(dd, model) }); });
    useSiteUi.getState().select([]);
  };
  // The house itself is in the way of plants that are scattered over the lawn around it.
  const withHouse = useMemo(() => ({ ...site, data: { ...data, elements: [...data.elements, ...o.covered.map((pts, i) => makeElement('building', { type: 'area', pts, curved: false }, `~h${i}`))] } }), [site, data, o.covered]);
  const empty = !data.elements.some((e) => e.id !== PLOT_ID), choosing = !sel.length;
  const areas = useMemo(() => (choosing ? seenAreas(data, o.covered) : undefined), [data, o.covered, choosing]);
  const built = useMemo(() => footprint(walls), [walls]);

  const panel = (
    <BPanelAside label="חלונית">
      <BModeToggle />
      {auto && !sel.length && ui.tool.t === 'select' && (
        <div className="notice info" data-testid="yard-auto">{Icons.info}<span>זו גינה שנוצרה אוטומטית והיא מסתדרת לבד סביב הבית. מהשינוי הראשון שלך היא הופכת לגינה שלך, ונשארת כמו שציירת.</span></div>
      )}
      {house && ui.tool.t === 'select' && !sel.length && (
        <div className="notice info" style={{ flexDirection: 'column', alignItems: 'stretch' }} data-testid="yard-house-part">
          <span>החלק הזה שייך לתוכנית של הבית, ולא לגינה.</span>
          <button className="btn sm" onClick={() => useBldUi.setState({ tab: 'plan', levelId: ground!.id, tool: { t: 'select' }, sel: [house] })}>{Icons.pencil} עריכה בלשונית "תוכנית"</button>
        </div>
      )}
      <ActiveToolPanel />
      {host.kind ? (
        <MeasurePanel host={host} kinds={KINDS} list={src.list}>
          {d.lot.length > 2 && walls.length > 0 && (
            <fieldset className="measure-auto" disabled={host.hide}>
              <legend className="small">מידות אוטומטיות</legend>
              <Check checked={!!d.measureView?.plot} onChange={(on) => setData((dd) => setMeasureView(dd, { plot: on }))}>מרחקי הבית מגבולות המגרש</Check>
            </fieldset>
          )}
        </MeasurePanel>
      ) : chosen && <ChosenMeasure host={host} drawn={chosen} ends={[end(0), end(1)]} />}
      {sel.length ? <PropertiesPanel project={withHouse} model={sm} setData={set} garden /> : (
        <>
          {empty && ui.tool.t === 'select' && (
            <div className="notice info" style={{ flexDirection: 'column', alignItems: 'stretch' }} data-testid="yard-start">
              <span>כאן מעצבים את החצר. אפשר להתחיל מגינה מוכנה ולשנות בה כל דבר, או לבחור כלי למעלה ולצייר.</span>
              <button className="btn sm primary" data-testid="yard-make" onClick={() => void renew()}>{Icons.tree} יצירת גינה אוטומטית</button>
            </div>
          )}
          <div className="panel-section" data-testid="yard-plot">
            <h3>{Icons.polygon} המגרש</h3>
            <span className="small">{d.lot.length > 2 ? <>שטח המגרש: <b>{fmtArea(polyArea(d.lot))}</b>{built > 0 && <>. הבית תופס {fmtArea(built)}, שהם <b>{((built / polyArea(d.lot)) * 100).toFixed(1)}%</b> מהמגרש (תכסית).</>}</> : 'עדיין לא צויר גבול, אז המגרש מסומן לבד מסביב לבית.'}</span>
            <div className="row">
              <button className="btn sm" onClick={() => setPlot(true)}>{Icons.rect} מגרש לפי מרחקים מהבית</button>
              {d.lot.length > 2 ? <button className="btn sm ghost" onClick={() => ui.select([PLOT_ID])}>{Icons.edit} עריכת הגבול</button> : <button className="btn sm ghost" onClick={() => ui.setTool({ t: 'place', kind: 'lot' })}>{Icons.polygon} ציור חופשי</button>}
            </div>
          </div>
          <LibraryPanel of={IN_GARDEN} start="plants" />
          {!empty && <AreasPanel project={site} seen={areas} />}
          <div className="panel-section"><AroundFields project={project} model={model} setData={setData} onRenew={empty ? undefined : () => void renew()} /></div>
        </>
      )}
      <button className="btn sm ghost" onClick={() => setHelp(true)}>{Icons.keyboard} קיצורי מקלדת</button>
    </BPanelAside>
  );

  const plan = <PlanEditor project={site} model={sm} contours={null} mode="plan" setData={set} stage={stage} measuring={src} />;
  return (
    <div className="workspace">
      {panel}
      <section className="stage">
        <PlanToolbar quick={QUICK} sections={false} />
        {split ? (
          <div className="split">
            <div>{plan}</div>
            <div className="hidden-mobile"><Building3D project={project} model={model} setData={setData} levelId={levelId} compact /></div>
          </div>
        ) : plan}
      </section>
      {help && <SiteShortcuts walk={false} onClose={() => setHelp(false)} />}
      {plot && <PlotDialog house={walls.length ? walls : o.covered} lot={o.lot} onClose={() => setPlot(false)} onSave={(lot) => { setData((dd) => ({ ...dd, lot })); setFit((n) => n + 1); setPlot(false); toast('גבול המגרש נקבע. גינה אוטומטית ושכונה מסתדרות לפיו.'); }} />}
    </div>
  );
}
