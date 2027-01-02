import { useCallback, useEffect, useMemo, useState } from 'react';
import { useStore } from '../../document/store';
import { uid } from '../../document/factory';
import type { Project } from '../../document/types';
import { v2 } from '../../geometry/vec';
import { Seg } from '../common';
import { Icons } from '../icons';
import type { SiteData } from '../../site/types';
import { buildSiteModel } from '../../site/section';
import { contours as computeContours } from '../../site/terrain';
import { PlanEditor } from './PlanEditor';
import { PlanToolbar, SiteShortcuts } from './PlanToolbar';
import { useSiteKeys } from './useSiteKeys';
import { ZoningPanel } from './UrbanPanels';
import { ActiveToolPanel, AreasPanel, LayersPanel, LibraryPanel, ModeToggle, PropertiesPanel, SettingsPanel, SitePanelAside } from './SitePanels';
import { TerrainPanel } from './TerrainPanel';
import { Site3D } from './Site3D';
import { SectionsTab } from './SectionsTab';
import { SheetsTab } from './SheetsTab';
import { useSiteUi, type SiteTab } from './siteUi';
import { NewSiteDialog } from './NewSiteDialog';
import { useProjectUnits } from '../units';
import { SiteMeasurePanel, usePlanMeasures } from './measureSite';

type SProject = Extract<Project, { type: 'site' }>;

const TABS: { v: SiteTab; label: string; icon: keyof typeof import('../icons').Icons }[] = [
  { v: 'plan', label: 'תוכנית', icon: 'pencil' },
  { v: '3d', label: 'תלת־ממד', icon: 'view3d' },
  { v: 'topo', label: 'טופוגרפיה', icon: 'mountain' },
  { v: 'sections', label: 'חתכים', icon: 'section' },
  { v: 'sheets', label: 'גיליונות הגשה', icon: 'sheet' },
];

export function SiteView({ project }: { project: SProject }) {
  const d = project.data;
  const ui = useSiteUi();
  const [help, setHelp] = useState(false);
  const [lotDialog, setLotDialog] = useState(false);
  useEffect(() => { ui.reset(project.id); }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const update = useStore((s) => s.update);
  const setData = useCallback((fn: (dd: SiteData) => SiteData, record = true) => update(project.id, (p) => (p.type === 'site' ? { ...p, data: fn(p.data) } : p), record), [update, project.id]);

  // (Measurements, sheets and views do not change what stands on the site.)
  const model = useMemo(() => buildSiteModel(d), [d.elements, d.terrain, d.layers]); // eslint-disable-line react-hooks/exhaustive-deps
  const cont = useMemo(() => (d.terrain.showContours || ui.tab === 'topo' ? computeContours(model.terrain, d.terrain.contourStep) : null), [model.terrain, d.terrain.contourStep, d.terrain.showContours, ui.tab]);

  useSiteKeys(d, setData, () => { const t = useSiteUi.getState().tab; return t === 'plan' || t === '3d' ? t : false; }, () => setHelp(true));

  useProjectUnits(d.units);
  const measured = usePlanMeasures(project.id, d, model, setData);

  const hasLot = d.elements.some((e) => e.kind === 'lot');
  const tab = ui.tab;
  const setTab = (v: SiteTab) => useSiteUi.setState({ tab: v, tool: { t: 'select' }, measure: null, selM: null });

  const panel = (
    <SitePanelAside label="חלונית">
      <ModeToggle />
      {project.demo && <div className="notice warn">{Icons.info}<span>פרויקט הדגמה בנתונים לדוגמה בלבד. זה אינו פרויקט מהקורס. אפשר לשנות כל דבר.</span></div>}
      {tab === 'plan' && (
        <>
          {!hasLot && (
            <div className="notice info" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
              <span>מתחילים בגבול המגרש: מלבן במידות מדויקות, או מצולע חופשי.</span>
              <div className="row">
                <button className="btn sm primary" onClick={() => setLotDialog(true)}>{Icons.rect} מגרש מלבני במידות</button>
                <button className="btn sm" onClick={() => useSiteUi.getState().setTool({ t: 'place', kind: 'lot' })}>{Icons.polygon} מצולע חופשי</button>
              </div>
            </div>
          )}
          <ActiveToolPanel />
          <SiteMeasurePanel projectId={project.id} d={d} model={model} setData={setData} src={measured} />
          {ui.sel.length ? <PropertiesPanel project={project} model={model} setData={setData} /> : (
            <>
              <LibraryPanel />
              <AreasPanel project={project} />
              <ZoningPanel project={project} />
              {ui.advanced && <LayersPanel project={project} setData={setData} />}
              <SettingsPanel project={project} model={model} setData={setData} />
              {hasLot && <button className="btn sm ghost" onClick={() => setLotDialog(true)}>{Icons.plus} מגרש מלבני נוסף במידות</button>}
            </>
          )}
          {!ui.advanced && !ui.sel.length && <span className="small muted">שכבות, נעילה, קואורדינטות והזנת קודקודים זמינות במצב מתקדם.</span>}
        </>
      )}
      {tab === '3d' && (
        <>
          {ui.sel.length ? <PropertiesPanel project={project} model={model} setData={setData} /> : <div className="notice info">{Icons.info}<span>המודל נבנה אוטומטית מהתוכנית ומהקרקע. לחצי על אלמנט כדי לבחור ולערוך אותו; גרירת אלמנט נבחר מזיזה אותו גם בתוכנית.</span></div>}
          <LayersPanel project={project} setData={setData} />
        </>
      )}
      {tab === 'topo' && <TerrainPanel project={project} model={model} setData={setData} />}
      <button className="btn sm ghost" onClick={() => setHelp(true)}>{Icons.keyboard} קיצורי מקלדת</button>
    </SitePanelAside>
  );

  return (
    <div className="site-root">
      <div className="site-tabs">
        <div role="tablist" aria-label="אזורי עבודה">
          {TABS.map((t) => (
            <button key={t.v} role="tab" aria-selected={tab === t.v} className={`site-tab ${tab === t.v ? 'on' : ''}`} onClick={() => setTab(t.v)}>{Icons[t.icon]}<span>{t.label}</span></button>
          ))}
        </div>
        {tab === 'plan' && <label className="check split-toggle hide-mobile"><input type="checkbox" checked={ui.split} onChange={(e) => useSiteUi.setState({ split: e.target.checked })} /><span>תוכנית ותלת־ממד זה לצד זה</span></label>}
      </div>
      {(tab === 'plan' || tab === '3d' || tab === 'topo') && (
        <div className="workspace">
          {panel}
          <section className="stage">
            {tab === 'plan' && <PlanToolbar />}
            {tab === 'topo' && <TopoToolbar />}
            {tab === '3d' ? <Site3D project={project} model={model} setData={setData} /> : (
              ui.split && tab === 'plan' ? (
                <div className="split">
                  <div><PlanEditor project={project} model={model} contours={cont} mode="plan" setData={setData} measuring={measured} /></div>
                  <div className="hidden-mobile"><Site3D project={project} model={model} setData={setData} compact /></div>
                </div>
              ) : <PlanEditor project={project} model={model} contours={tab === 'topo' || d.terrain.showContours ? cont : null} mode={tab === 'topo' ? 'topo' : 'plan'} setData={setData} measuring={measured} />
            )}
          </section>
        </div>
      )}
      {tab === 'sections' && <SectionsTab project={project} model={model} contours={cont} setData={setData} />}
      {tab === 'sheets' && <SheetsTab project={project} model={model} setData={setData} />}
      {help && <SiteShortcuts onClose={() => setHelp(false)} />}
      {lotDialog && <NewSiteDialog title="מגרש מלבני במידות" onClose={() => setLotDialog(false)} onSave={(w, h, x, y) => {
        const pts = [v2(x, y), v2(x + w, y), v2(x + w, y + h), v2(x, y + h)];
        setData((dd) => ({ ...dd, elements: [...dd.elements, { id: uid(), kind: 'lot', layer: 'site', name: '', geom: { type: 'area', pts, curved: false }, params: {}, elevMode: 'ground', elev: 0, color: '#ffffff', material: 'none' }] }));
        setLotDialog(false);
      }} />}
    </div>
  );
}

function TopoToolbar() {
  const tool = useSiteUi((s) => s.tool);
  const set = useSiteUi((s) => s.setTool);
  const b = (t: 'select' | 'hpoint' | 'mound' | 'measure', label: string, icon: keyof typeof Icons) => (
    <button className={`tool ${tool.t === t ? 'on' : ''}`} aria-pressed={tool.t === t} onClick={() => set({ t } as never)}>{Icons[icon]}{label}</button>
  );
  return (
    <div className="toolbar" role="toolbar" aria-label="כלי טופוגרפיה">
      {b('select', 'בחירה', 'select')}
      <span className="tool-sep" />
      {b('hpoint', 'נקודת גובה', 'point')}
      {b('mound', 'גבעה / שקע', 'mountain')}
      <button className={`tool ${tool.t === 'place' && tool.kind === 'terrace' ? 'on' : ''}`} onClick={() => set({ t: 'place', kind: 'terrace' })}>{Icons.layers}משטח במפלס</button>
      {b('measure', 'שיפוע', 'ruler')}
    </div>
  );
}

export { Seg };
