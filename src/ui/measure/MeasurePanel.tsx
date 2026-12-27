// 6.1: the side panel of measurements: what to measure, the next step, the values, the list, what is shown, and units.

import { useState, type ReactNode } from 'react';
import type { BuildingData, MeasureView } from '../../building/types';
import type { BuildingModel } from '../../building/model';
import type { DrawnMeasure } from '../../building/measures';
import { changeAt, type MeasurePlace } from '../../building/measureEdit';
import { deleteUnlocked } from '../../building/edit';
import { MEASURE_KINDS, measureKind, type Looked, type Measure, type MeasureKind } from '../../measure/model';
import { MEASURE_COLOR } from '../../measure/render';
import { dist } from '../../site/poly';
import type { Units } from '../../site/units';
import { Check, Seg, toast } from '../common';
import { Icons } from '../icons';
import { MField } from '../site/fields';
import { ColorField } from '../building/Panels';
import type { SetB } from '../building/PlanEditor';
import { useBldUi } from '../building/bldUi';
import { measureTitle, useMeasureLive } from './measuring';

const D = ({ children }: { children: ReactNode }) => <svg viewBox="0 0 54 34" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
const PIC: Record<MeasureKind, ReactNode> = {
  dist: <D><path d="M8 17H46M8 11V23M46 11V23M5 20L11 14M43 20L49 14" /></D>,
  path: <D><path d="M6 17H48M6 12V22M20 12V22M34 12V22M48 12V22M4 19L8 15M18 19L22 15M32 19L36 15M46 19L50 15" /></D>,
  rect: <D><rect x="13" y="5" width="28" height="17" fill="currentColor" fillOpacity=".12" /><path d="M13 28H41M13 25V31M41 25V31M47 5V22M44 5H50M44 22H50" /></D>,
  area: <D><path d="M8 28L12 7L34 5L46 16L38 29Z" fill="currentColor" fillOpacity=".14" strokeDasharray="4 2.5" /></D>,
  angle: <D><path d="M8 28H46M8 28L38 6M24 28A16 16 0 0 0 20.900 18.500" /></D>,
  room: <D><path d="M9 5H45V29H31M23 29H9V5" strokeWidth="2.6" /><path d="M20 17H34" /></D>,
  item: <D><rect x="17" y="10" width="20" height="13" rx="2" /><path d="M17 29H37M17 27V31M37 27V31M43 10V23M41 10H45M41 23H45" /></D>,
};

/** Metres or centimetres: the unit of every length in the project. */
export function UnitsToggle({ d, setData }: { d: BuildingData; setData: SetB }) {
  return <Seg<Units> value={d.units ?? 'm'} options={[{ v: 'm', label: 'מטרים' }, { v: 'cm', label: 'ס״מ' }]} onChange={(v) => setData((dd) => { const { units: _old, ...rest } = dd; return v === 'cm' ? { ...rest, units: v } : rest; })} ariaLabel="יחידות מידה" />;
}

export const setMeasureView = (d: BuildingData, patch: MeasureView): BuildingData => {
  const v = Object.fromEntries(Object.entries({ ...d.measureView, ...patch }).filter(([, on]) => on));
  const { measureView: _old, ...rest } = d;
  return Object.keys(v).length ? { ...rest, measureView: v } : rest;
};

const patchMeasure = (d: BuildingData, id: string, patch: Partial<Measure>): BuildingData => ({
  ...d, measures: d.measures?.map((x) => (x.id !== id ? x : (Object.fromEntries(Object.entries({ ...x, ...patch }).filter(([, v]) => v !== undefined)) as unknown as Measure))),
});

export function Values({ list, testId }: { list: { label: string; text: string }[]; testId?: string }) {
  return <div className="measures" data-testid={testId}>{list.map((v) => <div key={v.label}><span>{v.label}</span><b className="val" dir="auto">{v.text}</b></div>)}</div>;
}

/** The panel of the measuring tool, for a plan or for a section. */
export function MeasurePanel({ d, setData, list, look, inSection }: { d: BuildingData; setData: SetB; list: DrawnMeasure[]; look: (m: Measure) => Looked | null; inSection: boolean }) {
  const tool = useBldUi((s) => s.tool), sel = useBldUi((s) => s.sel);
  const live = useMeasureLive();
  const kind = tool.t === 'measure' ? tool.kind : null, v = d.measureView ?? {};
  const kinds = MEASURE_KINDS.filter((k) => !inSection || k.inSection);
  const info = kind ? measureKind(kind) : null, n = live.kind === kind ? live.n : 0;
  const view = (patch: MeasureView) => setData((dd) => setMeasureView(dd, patch));
  return (
    <div className="panel-section active-tool" data-testid="measure-panel">
      <div className="row" style={{ justifyContent: 'space-between' }}><h3 style={{ margin: 0 }}>{Icons.ruler} מדידות</h3><button className="btn sm" onClick={() => useBldUi.getState().setTool({ t: 'select' })}>סיום</button></div>
      <div className="measure-kinds" role="radiogroup" aria-label="מה מודדים">
        {kinds.map((k) => <button key={k.id} role="radio" aria-checked={kind === k.id} className={`lib-item ${kind === k.id ? 'on' : ''}`} onClick={() => useBldUi.getState().setTool({ t: 'measure', kind: k.id })}>{PIC[k.id]}<span>{k.label}</span></button>)}
      </div>
      {info && <div className="measure-step" role="status">{info.steps.length > 1 && <b>{Math.min(n + 1, info.steps.length)}/{info.steps.length}</b>}<span>{info.steps[Math.min(n, info.steps.length - 1)]}</span></div>}
      {n > 0 && live.values.length > 0 && <Values list={live.values} testId="measure-live" />}
      <MeasureList d={d} setData={setData} list={list} look={look} sel={sel} />
      <Check checked={!v.hide} onChange={(on) => view({ hide: !on })}>הצגת המידות (בשרטוט, בגיליונות ובהדפסה)</Check>
      {!inSection && (
        <fieldset className="measure-auto" disabled={!!v.hide}>
          <legend className="small">מידות אוטומטיות</legend>
          <Check checked={!!v.chain} onChange={(on) => view({ chain: on })}>שרשראות מידה מחוץ לבית (פינות ופתחים)</Check>
          <Check checked={!!v.outer} onChange={(on) => view({ outer: on })}>אורך ורוחב כלליים</Check>
          <Check checked={!!v.rooms} onChange={(on) => view({ rooms: on })}>מידות פנים של כל חדר</Check>
        </fieldset>
      )}
      <div className="field"><span>יחידות</span><UnitsToggle d={d} setData={setData} /></div>
    </div>
  );
}

function MeasureList({ d, setData, list, look, sel }: { d: BuildingData; setData: SetB; list: DrawnMeasure[]; look: (m: Measure) => Looked | null; sel: string[] }) {
  if (!list.length) return <span className="small muted">אין עדיין מדידות בשרטוט הזה.</span>;
  const pick = (id: string) => useBldUi.setState({ tool: { t: 'select' }, sel: [id], surf: [] });
  return (
    <div className="measure-list" data-testid="measure-list">
      {list.map(({ m, geo }) => {
        const name = measureTitle(m, m.ref ? look(m) : null);
        return (
          <div key={m.id} className={`measure-row ${sel.includes(m.id) ? 'on' : ''} ${m.hidden ? 'off' : ''}`}>
            <button className="main" onClick={() => pick(m.id)}><i style={{ background: m.color ?? MEASURE_COLOR }} /><span>{name}</span><b className="val" dir="auto">{geo?.main ?? 'נמחק'}</b></button>
            <button className="btn ghost sm icon" aria-label={`${m.hidden ? 'הצגת' : 'הסתרת'} ${name}`} title={m.hidden ? 'הצגה' : 'הסתרה'} onClick={() => setData((dd) => patchMeasure(dd, m.id, { hidden: m.hidden ? undefined : true }))}>{m.hidden ? Icons.eyeOff : Icons.eye}</button>
            <button className="btn ghost sm icon" aria-label={`מחיקת ${name}`} title="מחיקה" onClick={() => { const r = deleteUnlocked(d, [m.id]); setData(() => r.data); if (r.note) toast(r.note); }}>{Icons.trash}</button>
          </div>
        );
      })}
    </div>
  );
}

/** Properties of one measurement. */
export function MeasureProps({ d, model, setData, drawn, look, projectId, place }: { d: BuildingData; model: BuildingModel; setData: SetB; drawn: DrawnMeasure; look: (m: Measure) => Looked | null; projectId: string; place?: MeasurePlace }) {
  const [end, setEnd] = useState<0 | 1>(1);
  const { m, geo } = drawn, upd = (p: Partial<Measure>, record = true) => setData((dd) => patchMeasure(dd, m.id, p), record);
  const ends = [changeAt(d, model, m, 0, place), changeAt(d, model, m, 1, place)], at = ends[end] ? end : ends[end ? 0 : 1] ? ((end ? 0 : 1) as 0 | 1) : null;
  const setLen = (mm: number) => {
    const r = at === null ? null : ends[at]!.apply(mm);
    if (typeof r === 'string') toast(r); else if (r) setData(() => r);
  };
  return (
    <div className="measure-props" data-testid="measure-props">
      <label className="field"><span>שם (לא חובה)</span><input className="input" value={m.name ?? ''} placeholder={measureTitle({ ...m, name: '' }, m.ref ? look(m) : null)} maxLength={40} onChange={(e) => upd({ name: e.target.value || undefined })} aria-label="שם המדידה" /></label>
      {geo ? <Values list={geo.values} testId="measure-values" /> : <div className="notice warn">{Icons.warn}<span>מה שנמדד כאן כבר לא קיים בשרטוט. אפשר למחוק את המדידה.</span></div>}
      {m.kind === 'dist' && at !== null && (
        <div className="sub-card">
          <MField label="מידה מדויקת" value={Math.round(dist(m.pts[0], m.pts[1]) * 1000) / 1000} min={1} onChange={setLen} />
          <span className="small muted" data-testid="measure-change">שינוי המספר משנה את השרטוט: {ends[at]!.note}</span>
          {ends[0] && ends[1] && ends[0].id !== ends[1].id && <Seg value={at} options={[{ v: 0 as 0 | 1, label: `צד ראשון: ${ends[0].label}` }, { v: 1 as 0 | 1, label: `צד שני: ${ends[1].label}` }]} onChange={setEnd} ariaLabel="מה משתנה" />}
        </div>
      )}
      {m.kind === 'dist' && (
        <div className="row" style={{ alignItems: 'end' }}>
          <div style={{ flex: 1 }}><MField label="מרחק קו המידה מהנקודות" value={Math.abs(m.off ?? 0)} min={0} onChange={(v) => upd({ off: (v * ((m.off ?? 0) < 0 ? -1 : 1)) || undefined })} /></div>
          <button className="btn sm" onClick={() => upd({ off: -(m.off || 450) })}>{Icons.rotate} לצד השני</button>
        </div>
      )}
      {(m.kind === 'rect' || m.kind === 'item') && <MField label="מרחק קווי המידה מהצורה" value={m.off ?? 0} min={0} onChange={(v) => upd({ off: v || undefined })} />}
      {m.kind === 'angle' && <Check checked={!!m.outer} onChange={(on) => upd({ outer: on || undefined })}>הזווית החיצונית</Check>}
      <ColorField label="צבע" value={m.color ?? MEASURE_COLOR} projectId={projectId} onChange={(c, record) => upd({ color: c }, record)} />
      <div className="row">
        <Check checked={!m.hidden} onChange={(on) => upd({ hidden: on ? undefined : true })}>מוצגת</Check>
        <Check checked={!!m.locked} onChange={(on) => upd({ locked: on || undefined })}>נעולה</Check>
      </div>
      <span className="small muted">{m.on ? 'הנקודות צמודות לשרטוט: כשקיר או פריט זזים, המידה מתעדכנת לבד. ' : ''}אפשר לגרור את הנקודות ואת קו המידה.</span>
    </div>
  );
}
