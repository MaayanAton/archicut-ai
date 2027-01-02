// 6.1: the side panel of measurements: what to measure, the next step, the values, the list, what is shown, and units.
// It works for houses, gardens and sites (ui/measure/host.ts).

import { useState, type ReactNode } from 'react';
import { type DrawnMeasure, type KindInfo, measureKind, type Measure, type MeasureKind } from '../../measure/model';
import { MEASURE_COLOR } from '../../measure/render';
import { dist } from '../../site/poly';
import type { Units } from '../../site/units';
import { Check, Seg, toast } from '../common';
import { Icons } from '../icons';
import { MField } from '../site/fields';
import { ColorField } from '../building/Panels';
import { type EndChange, type Measured, type MeasureHost, setUnits, type SetMeasured } from './host';
import { measureTitle, useMeasureLive } from './measuring';

const D = ({ children }: { children: ReactNode }) => <svg viewBox="0 0 54 34" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
const PIC: Record<MeasureKind, ReactNode> = {
  dist: <D><path d="M8 17H46M8 11V23M46 11V23M5 20L11 14M43 20L49 14" /></D>,
  path: <D><path d="M6 17H48M6 12V22M20 12V22M34 12V22M48 12V22M4 19L8 15M18 19L22 15M32 19L36 15M46 19L50 15" /></D>,
  rect: <D><rect x="13" y="5" width="28" height="17" fill="currentColor" fillOpacity=".12" /><path d="M13 28H41M13 25V31M41 25V31M47 5V22M44 5H50M44 22H50" /></D>,
  area: <D><path d="M8 28L12 7L34 5L46 16L38 29Z" fill="currentColor" fillOpacity=".14" strokeDasharray="4 2.5" /></D>,
  angle: <D><path d="M8 28H46M8 28L38 6M24 28A16 16 0 0 0 20.900 18.500" /></D>,
  room: <D><path d="M9 5H45V29H31M23 29H9V5" strokeWidth="2.6" /><path d="M20 17H34" /></D>,
  slope: <D><path d="M6 27H48M6 27L48 9M40 7L48 9L43 16" /><path d="M20 27A14 14 0 0 0 19 21.500" /></D>,
  item: <D><rect x="17" y="10" width="20" height="13" rx="2" /><path d="M17 29H37M17 27V31M37 27V31M43 10V23M41 10H45M41 23H45" /></D>,
};

/** Metres or centimetres: the unit of every length in the project. */
export function UnitsToggle<D extends Measured>({ d, setData }: { d: D; setData: SetMeasured<D> }) {
  return <UnitsSeg units={d.units ?? 'm'} set={(u) => setData((dd) => setUnits(dd, u))} />;
}
const UnitsSeg = ({ units, set }: { units: Units; set: (u: Units) => void }) => <Seg<Units> value={units} options={[{ v: 'm', label: 'מטרים' }, { v: 'cm', label: 'ס״מ' }]} onChange={set} ariaLabel="יחידות מידה" />;

export function Values({ list, testId }: { list: { label: string; text: string }[]; testId?: string }) {
  return <div className="measures" data-testid={testId}>{list.map((v) => <div key={v.label}><span>{v.label}</span><b className="val" dir="auto">{v.text}</b></div>)}</div>;
}

/** The panel of the measuring tool, for a plan or for a section. children: what else is shown in this drawing. */
export function MeasurePanel({ host, kinds, list, children }: { host: MeasureHost; kinds: KindInfo[]; list: DrawnMeasure[]; children?: ReactNode }) {
  const live = useMeasureLive(), { kind } = host;
  const info = kind ? measureKind(kind, kinds) : null, n = live.kind === kind ? live.n : 0;
  return (
    <div className="panel-section active-tool" data-testid="measure-panel">
      <div className="row" style={{ justifyContent: 'space-between' }}><h3 style={{ margin: 0 }}>{Icons.ruler} מדידות</h3><button className="btn sm" onClick={host.done}>סיום</button></div>
      <div className="measure-kinds" role="radiogroup" aria-label="מה מודדים">
        {kinds.map((k) => <button key={k.id} role="radio" aria-checked={kind === k.id} className={`lib-item ${kind === k.id ? 'on' : ''}`} onClick={() => host.setKind(k.id)}>{PIC[k.id]}<span>{k.label}</span></button>)}
      </div>
      {info && <div className="measure-step" role="status">{info.steps.length > 1 && <b>{Math.min(n + 1, info.steps.length)}/{info.steps.length}</b>}<span>{info.steps[Math.min(n, info.steps.length - 1)]}</span></div>}
      {n > 0 && live.values.length > 0 && <Values list={live.values} testId="measure-live" />}
      <MeasureList host={host} list={list} />
      <Check checked={!host.hide} onChange={(on) => host.setHide(!on)}>הצגת המידות (בשרטוט, בגיליונות ובהדפסה)</Check>
      {children}
      <div className="field"><span>יחידות</span><UnitsSeg units={host.units} set={host.setUnits} /></div>
    </div>
  );
}

function MeasureList({ host, list }: { host: MeasureHost; list: DrawnMeasure[] }) {
  if (!list.length) return <span className="small muted">אין עדיין מדידות בשרטוט הזה.</span>;
  return (
    <div className="measure-list" data-testid="measure-list">
      {list.map(({ m, geo }) => {
        const name = measureTitle(m, m.ref ? host.look(m) : null);
        return (
          <div key={m.id} className={`measure-row ${host.sel.includes(m.id) ? 'on' : ''} ${m.hidden ? 'off' : ''}`}>
            <button className="main" onClick={() => host.select(m.id)}><i style={{ background: m.color ?? MEASURE_COLOR }} /><span>{name}</span><b className="val" dir="auto">{geo?.main ?? 'נמחק'}</b></button>
            <button className="btn ghost sm icon" aria-label={`${m.hidden ? 'הצגת' : 'הסתרת'} ${name}`} title={m.hidden ? 'הצגה' : 'הסתרה'} onClick={() => host.patch(m.id, { hidden: m.hidden ? undefined : true })}>{m.hidden ? Icons.eyeOff : Icons.eye}</button>
            <button className="btn ghost sm icon" aria-label={`מחיקת ${name}`} title="מחיקה" onClick={() => host.remove(m.id)}>{Icons.trash}</button>
          </div>
        );
      })}
    </div>
  );
}

/** Properties of one measurement. ends: what an exact number changes at each end of a distance. */
export function MeasureProps({ host, drawn, ends }: { host: MeasureHost; drawn: DrawnMeasure; ends: [EndChange | null, EndChange | null] }) {
  const [end, setEnd] = useState<0 | 1>(1);
  const { m, geo } = drawn, upd = (p: Partial<Measure>, record = true) => host.patch(m.id, p, record);
  const at = ends[end] ? end : ends[end ? 0 : 1] ? ((end ? 0 : 1) as 0 | 1) : null;
  return (
    <div className="measure-props" data-testid="measure-props">
      <label className="field"><span>שם (לא חובה)</span><input className="input" value={m.name ?? ''} placeholder={measureTitle({ ...m, name: '' }, m.ref ? host.look(m) : null)} maxLength={40} onChange={(e) => upd({ name: e.target.value || undefined })} aria-label="שם המדידה" /></label>
      {geo ? <Values list={geo.values} testId="measure-values" /> : <div className="notice warn">{Icons.warn}<span>מה שנמדד כאן כבר לא קיים בשרטוט. אפשר למחוק את המדידה.</span></div>}
      {m.kind === 'dist' && at !== null && (
        <div className="sub-card">
          <MField label="מידה מדויקת" value={Math.round(dist(m.pts[0], m.pts[1]) * 1000) / 1000} min={1} onChange={(mm) => { const bad = ends[at]!.set(mm); if (bad) toast(bad); }} />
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
      <ColorField label="צבע" value={m.color ?? MEASURE_COLOR} projectId={host.projectId} onChange={(c, record) => upd({ color: c }, record)} />
      <div className="row">
        <Check checked={!m.hidden} onChange={(on) => upd({ hidden: on ? undefined : true })}>מוצגת</Check>
        <Check checked={!!m.locked} onChange={(on) => upd({ locked: on || undefined })}>נעולה</Check>
      </div>
      <span className="small muted">{m.on ? 'הנקודות צמודות לשרטוט: כשקיר או פריט זזים, המידה מתעדכנת לבד. ' : ''}אפשר לגרור את הנקודות ואת קו המידה.</span>
    </div>
  );
}
