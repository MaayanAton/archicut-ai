// 5.0: roof properties: a visual choice of the roof form, the main sizes (height of the ridge, width, length,
// slope, overhang), fitting the roof to the building, and the advanced settings in a section that opens on request.

import type { Project } from '../../document/types';
import { Check, toast } from '../common';
import { ColorField } from './Panels';
import { Icons } from '../icons';
import { MField } from '../site/fields';
import { MaterialPicker } from '../materials/MaterialPicker';
import type { Finish, Roof, RoofForm } from '../../building/types';
import type { BuildingModel } from '../../building/model';
import { ROOF_FORMS, roofForm, roofFrame, roofGeom } from '../../building/roofs';
import { levelOf } from '../../building/model';
import { richFinish } from '../../materials/finish';
import { fmtM } from '../../site/units';
import { v2, type Vec2 } from '../../geometry/vec';
import type { SetB } from './PlanEditor';
import { RoofCover, RoofCurve, RoofGlassPanel, RoofUnder, RoofWindows } from './Roofs61';

type BProject = Extract<Project, { type: 'building' }>;

/** Sensible starting values when a form is chosen (the user changes them freely afterwards). */
const FORM_DEFAULTS: Partial<Record<RoofForm, Partial<Roof>>> = {
  shed: { slope: 15, rise: null }, gable: { slope: 30, rise: null }, hip: { slope: 30, rise: null }, pyramid: { slope: 35, rise: null },
  spire: { rise: null }, cone: { slope: 40, rise: null, radius: null, profile: undefined }, dome: { rise: null, radius: null, profile: undefined }, vault: { rise: null, radius: null, profile: undefined },
  multi: { slope: 30, rise: null, peaks: 3 }, butterfly: { slope: 12, rise: null }, free: { corners: [0, 0, 1500, 1500] },
};

const SLOPED = new Set<RoofForm>(['shed', 'gable', 'hip', 'pyramid', 'cone', 'multi', 'butterfly']);

/** A small elevation of each form. */
export function RoofIcon({ form }: { form: RoofForm }) {
  const p = (d: string) => <path d={d} fill="#b9a68f" stroke="#4a3f33" strokeWidth={1.2} strokeLinejoin="round" />;
  const body = <rect x={10} y={26} width={36} height={14} fill="#e9e4da" stroke="#7a736a" strokeWidth={0.8} />;
  const shapes: Record<RoofForm, React.ReactNode> = {
    flat: p('M7 22H49V26H7Z'),
    shed: p('M7 27L49 13V17L7 31Z'),
    gable: p('M5 28L28 9L51 28H45L28 15L11 28Z'),
    hip: p('M5 28L19 12H37L51 28Z'),
    pyramid: p('M5 28L28 8L51 28Z'),
    spire: p('M9 28L28 1L47 28Z'),
    cone: <>{p('M4 28L28 7L52 28Z')}<ellipse cx={28} cy={28} rx={24} ry={2.5} fill="#a8957e" stroke="#4a3f33" strokeWidth={1} /></>,
    dome: <>{p('M7 22H49V26H7Z')}{p('M14 22A14 13 0 0 1 42 22Z')}</>,
    vault: p('M7 27C7 9 49 9 49 27H44C44 15 12 15 12 27Z'),
    multi: p('M5 27L14 14L23 27L32 14L41 27L50 14L51 27Z'),
    butterfly: p('M5 13L28 22L51 13V18L28 27L5 18Z'),
    free: p('M6 24L22 12L50 18L50 22L22 16L6 28Z'),
  };
  return <svg viewBox="0 0 56 42" width={56} height={42} aria-hidden="true">{body}{shapes[form]}</svg>;
}

export function RoofProps5({ r, project, model, setData, adv }: { r: Roof; project: BProject; model: BuildingModel; setData: SetB; adv: boolean }) {
  const d = project.data;
  const form = roofForm(r);
  const upd = (p: Partial<Roof>, record = true) => setData((dd) => ({ ...dd, roofs: dd.roofs.map((x) => (x.id === r.id ? { ...x, ...p } : x)) }), record);
  const f = r.pts.length >= 3 ? roofFrame(r.pts) : null;
  const level = levelOf(d, r.levelId);
  const g = roofGeom(r, level.elevation);
  const length = f ? f.u1 - f.u0 : 0, width = f ? f.v1 - f.v0 : 0;
  const peak = Math.round(g.top - level.elevation - r.base - r.thickness);
  const setForm = (k: RoofForm) => upd({ form: k, shape: ROOF_FORMS.find((x) => x.id === k)!.shape, ...(FORM_DEFAULTS[k] ?? {}), ...(k === 'dome' && r.glass && r.openBelow === undefined ? { openBelow: true } : {}) });
  /** The roof as a rectangle of the given size, on the same corner and direction. */
  const setSize = (L: number, W: number) => {
    if (!f) return;
    const P = (a: number, b: number): Vec2 => v2(f.p0.x + f.u.x * a + f.v.x * b, f.p0.y + f.u.y * a + f.v.y * b);
    upd({ pts: [P(f.u0, f.v0), P(f.u0 + L, f.v0), P(f.u0 + L, f.v0 + W), P(f.u0, f.v0 + W)] });
  };
  /** The roof over the outer outline of the walls of its level (in the roof's own direction). */
  const fit = () => {
    const lm = model.levels.find((l) => l.level.id === r.levelId);
    const pts = [...(lm?.gross ?? []).flat(), ...(lm?.walls ?? []).flatMap((w) => w.outline)];
    if (!f || !pts.length) { toast('אין קירות בקומה הזו להתאמה.'); return; }
    const us = pts.map((p) => (p.x - f.p0.x) * f.u.x + (p.y - f.p0.y) * f.u.y), vs = pts.map((p) => (p.x - f.p0.x) * f.v.x + (p.y - f.p0.y) * f.v.y);
    const a0 = Math.min(...us), a1 = Math.max(...us), b0 = Math.min(...vs), b1 = Math.max(...vs);
    const P = (a: number, b: number): Vec2 => v2(Math.round(f.p0.x + f.u.x * a + f.v.x * b), Math.round(f.p0.y + f.u.y * a + f.v.y * b));
    upd({ pts: [P(a0, b0), P(a1, b0), P(a1, b1), P(a0, b1)] });
    toast(`הגג הותאם לקירות: ${fmtM(a1 - a0)} × ${fmtM(b1 - b0)}.`);
  };
  const corners = r.corners && r.corners.length === 4 ? r.corners : [0, 0, 1500, 1500];
  return (
    <>
      <div className="roof-forms" role="radiogroup" aria-label="צורת הגג" data-testid="roof-forms">
        {ROOF_FORMS.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={form === x.id} className={`roof-form ${form === x.id ? 'on' : ''}`} onClick={() => setForm(x.id)} title={x.label}>
            <RoofIcon form={x.id} /><span>{x.label}</span>
          </button>
        ))}
      </div>
      <div className="grid2">
        <MField label="גובה תחתית הגג מהרצפה" value={r.base} allowNegative onChange={(v) => upd({ base: v })} />
        {form !== 'flat' && form !== 'free' && (
          <MField label={form === 'dome' ? 'גובה הכיפה' : form === 'vault' ? 'גובה הקשת' : 'גובה השיא (ריק = לפי השיפוע)'} value={r.rise ?? null} min={0} max={30000} placeholder={fmtM(Math.max(0, peak))}
            onChange={(v) => upd({ rise: v, ...(r.form ? {} : { form }) })} />
        )}
        {f && <MField label="אורך (לאורך הצלע הראשונה)" value={Math.round(length)} min={500} onChange={(v) => setSize(v, width)} />}
        {f && <MField label="רוחב" value={Math.round(width)} min={500} onChange={(v) => setSize(length, v)} />}
        {SLOPED.has(form) && <MField label="זווית שיפוע" kind="deg" value={r.slope} min={0} max={80} onChange={(v) => upd({ slope: v, rise: null, ...(r.form ? {} : { form }) })} />}
        <MField label="בליטה (כרכוב)" value={r.overhang} min={0} onChange={(v) => upd({ overhang: v })} />
      </div>
      <RoofCurve r={r} form={form} project={project} upd={upd} />
      <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
        <button type="button" className="btn sm" onClick={fit} data-testid="roof-fit">{Icons.grid} התאמה למידות המבנה</button>
        {form !== 'flat' && <button type="button" className="btn sm ghost" onClick={() => upd({ pts: [...r.pts.slice(1), r.pts[0]] })}>{Icons.rotate} סיבוב כיוון הרכס / השיפוע</button>}
      </div>
      {g.notes.map((n, i) => <div key={i} className="notice info">{Icons.info}<span>{n}</span></div>)}
      <RoofCover r={r} form={form} project={project} upd={upd} />
      <RoofWindows r={r} project={project} elevation={level.elevation} upd={upd} />
      <RoofGlassPanel r={r} form={form} project={project} adv={adv} upd={upd} />
      <details className="adv-box" data-testid="roof-advanced">
        <summary>הגדרות מתקדמות</summary>
        <div className="grid2">
          <MField label="עובי" value={r.thickness} min={20} onChange={(v) => upd({ thickness: v })} />
          {form === 'flat' && <MField label="גובה מעקה גג" value={r.parapet} min={0} onChange={(v) => upd({ parapet: v })} />}
          {(form === 'vault' || form === 'dome' || form === 'cone') && <MField label={form === 'vault' ? 'רדיוס הקשת (ריק = חצי עיגול)' : form === 'cone' ? 'רדיוס הגג (ריק = מכסה את כל הפינות)' : 'רדיוס הכיפה (ריק = הגדולה ביותר)'} value={r.radius ?? null} min={500} max={50000} placeholder="אוטומטי" onChange={(v) => upd({ radius: v })} />}
          {form === 'multi' && <MField label="מספר שיאים" kind="n" value={r.peaks ?? 3} min={2} max={8} onChange={(v) => upd({ peaks: Math.round(v) })} />}
        </div>
        {form === 'free' && (
          <div className="grid2" data-testid="roof-corners">
            {['פינה 1 (תחילת הצלע הראשונה)', 'פינה 2', 'פינה 3', 'פינה 4'].map((lab, i) => (
              <MField key={i} label={`גובה ${lab}`} value={corners[i]} min={0} max={20000} onChange={(v) => upd({ corners: corners.map((c, j) => (j === i ? v : c)) })} />
            ))}
          </div>
        )}
        {form !== 'flat' && <Check checked={!!r.walls} onChange={(v) => upd({ walls: v })}>הקירות מגיעים עד הגג, גם בין החדרים</Check>}
        {form !== 'flat' && form !== 'hip' && form !== 'pyramid' && form !== 'spire' && form !== 'cone' && form !== 'dome' && <Check checked={r.gableWalls} onChange={(v) => upd({ gableWalls: v })}>מילוי גמלונים (הקירות עולים עד הגג בקצוות)</Check>}
        <MaterialPicker label="חומר אחר לכיסוי הגג" value={r.finish ?? richFinish(r.material || 'concrete', r.color)} use={['roof', 'outdoor', 'wall']} projectId={project.id} adv={adv}
          onChange={(fin, rec) => upd({ finish: fin as Finish }, rec)} testId="picker-roof" />
        {r.finish && <button type="button" className="btn sm ghost" onClick={() => upd({ finish: undefined })}>חזרה לצבע אחיד</button>}
        <ColorField label="צבע" value={r.color} projectId={project.id} onChange={(c) => upd({ color: c })} />
        <RoofUnder r={r} project={project} adv={adv} upd={upd} />
      </details>
      {form !== 'flat' && !r.walls && (
        <div className="notice info" data-testid="roof-walls">{Icons.info}<span>הקירות נגמרים בגובה תחתית הגג, ומעליהם נשאר רווח בין החדרים.</span>
          <button type="button" className="btn sm" onClick={() => upd({ walls: true })}>להעלות אותם עד הגג</button></div>
      )}
      {f && !f.isRect && form !== 'flat' && <div className="notice info">{Icons.info}<span>קו המתאר אינו מלבן; הגג נבנה על המלבן החוסם.</span></div>}
    </>
  );
}
