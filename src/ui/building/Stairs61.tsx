// 6.1: the panel of a stair: its type, a ready-made look, its sizes (typed, or made comfortable with one click), and in
// closed sections what is needed less often: the railing, how it is built and of what, light under the steps, and the
// levels it joins. The fields of a railing also serve balconies and openings in a floor.

import { useMemo } from 'react';
import { uid } from '../../document/factory';
import type { Project } from '../../document/types';
import { BUILD_LABELS, RAIL_LABELS, type Finish, type LightState, type RailDesign, type RailKind, type Slab, type Stair, type StairBuild, type StairRail } from '../../building/types';
import { riseToNext } from '../../building/factories';
import { RAIL_HEIGHT } from '../../building/migrate';
import { levelOf, type BuildingModel } from '../../building/model';
import { newRail, newStairRail } from '../../building/railings';
import { buildOf, goingOf, radiusOf, stairCheck, stairGeom, sweepOf, treadOf } from '../../building/stairs';
import { comfortable, continued, hasLook, levelAbove, STAIR_LOOKS, STAIR_TYPES, typeOf, withType, type StairType } from '../../building/stairTools';
import { mat } from '../../materials/catalog';
import { richFinish } from '../../materials/finish';
import { fmtM } from '../../site/units';
import { thumbUrl } from '../../library/thumbs';
import { Check, Seg, toast } from '../common';
import { Icons } from '../icons';
import { MaterialPicker, type QuickCat } from '../materials/MaterialPicker';
import { MField } from '../site/fields';
import { LightFields } from './Design4';
import type { SetB } from './PlanEditor';
import { ColorField, Measures } from './Panels';

type BProject = Extract<Project, { type: 'building' }>;

const STEP_QUICK: QuickCat[] = [
  { id: 'wood', label: 'עץ', test: (m) => m.cat === 'furnwood' || m.cat === 'wood' },
  { id: 'stone', label: 'שיש ואבן', test: (m) => m.cat === 'stone' || m.cat === 'slab' },
  { id: 'concrete', label: 'בטון', test: (m) => m.pattern.startsWith('concrete') },
  { id: 'metal', label: 'מתכת', test: (m) => m.cat === 'metal' },
  { id: 'paint', label: 'צבע', test: (m) => m.cat === 'paint' },
];
const BODY_QUICK: QuickCat[] = [
  { id: 'paint', label: 'טיח וצבע', test: (m) => m.cat === 'paint' },
  { id: 'concrete', label: 'בטון', test: (m) => m.pattern.startsWith('concrete') },
  { id: 'metal', label: 'מתכת', test: (m) => m.cat === 'metal' },
  { id: 'wood', label: 'עץ', test: (m) => m.cat === 'furnwood' },
];
const GRIP_QUICK: QuickCat[] = [STEP_QUICK[0], BODY_QUICK[2], { id: 'paint', label: 'צבע', test: (m) => m.cat === 'counter' || m.cat === 'paint' }];

/** The types as one sees them in a plan. */
function TypeIcon({ type }: { type: StairType }) {
  const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.3 };
  const rungs = (n: number, fn: (i: number) => string) => Array.from({ length: n }, (_, i) => fn(i)).join('');
  const turn = (r0: number, r1: number, cx: number, cy: number, from: number, to: number, n: number) => {
    const p = (r: number, a: number) => `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy - r * Math.sin(a)).toFixed(1)}`, big = Math.abs(to - from) > Math.PI ? 1 : 0;
    return `M${p(r1, from)}A${r1} ${r1} 0 ${big} 0 ${p(r1, to)}L${p(r0, to)}${r0 > 1 ? `A${r0} ${r0} 0 ${big} 1 ${p(r0, from)}` : ''}Z${rungs(n - 1, (i) => { const a = from + ((to - from) * (i + 1)) / n; return `M${p(r0, a)}L${p(r1, a)}`; })}`;
  };
  const d = {
    straight: `M4 13H48V27H4Z${rungs(7, (i) => `M${9.5 + i * 5.5} 13V27`)}`,
    L: `M6 22H46V36H6Z M32 22V4H46V22${rungs(4, (i) => `M${11 + i * 5.2} 22V36`)}M32 22V36${rungs(3, (i) => `M32 ${8.5 + i * 4.5}H46`)}`,
    U: `M5 6H47V34H5Z M5 20H35 M35 6V34${rungs(5, (i) => `M${10 + i * 5} 6V34`)}`,
    curved: turn(11, 25, 26, 32, 0.05, Math.PI - 0.05, 9),
    spiral: turn(0.5, 17, 26, 20, -Math.PI / 2, Math.PI * 1.42, 13),
  }[type];
  return <svg viewBox="0 0 52 40" width={52} height={40} aria-hidden="true"><path d={d} {...line} /></svg>;
}

/** What fills a railing, its height, its handrail and its materials. */
export function RailFields({ r, h, none = 'ללא', project, adv, onKind, onHeight, onChange, children }: {
  r: RailDesign | undefined; h: number; none?: string; project: BProject; adv: boolean;
  onKind: (k: RailKind | null) => void; onHeight: (h: number) => void; onChange: (p: Partial<RailDesign>, record?: boolean) => void; children?: React.ReactNode;
}) {
  const metal = richFinish('steel-black');
  return (
    <div data-testid="rail" style={{ display: 'grid', gap: 8 }}>
      <label className="field"><span>סוג המעקה</span>
        <select className="input" value={r?.kind ?? 'none'} aria-label="סוג המעקה" onChange={(e) => onKind(e.target.value === 'none' ? null : (e.target.value as RailKind))}>
          <option value="none">{none}</option>
          {Object.entries(RAIL_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      {r && (
        <>
          <MField label="גובה המעקה" value={h} min={RAIL_HEIGHT[0]} max={RAIL_HEIGHT[1]} onChange={onHeight} />
          {children}
          <label className="field"><span>{r.kind === 'wall' ? 'גימור עליון' : 'מאחז יד'}</span>
            <Seg value={r.grip} options={[{ v: 'round', label: 'עגול' }, { v: 'flat', label: 'שטוח' }, { v: 'none', label: 'ללא' }]} onChange={(v) => onChange({ grip: v })} ariaLabel="מאחז יד" />
          </label>
          {r.grip !== 'none' && <MaterialPicker label={r.kind === 'wall' ? 'חומר הגימור העליון' : 'חומר מאחז היד'} value={r.gripFin ?? metal} use="object" projectId={project.id} adv={adv} quick={GRIP_QUICK} testId="picker-grip" onChange={(f, rec) => onChange({ gripFin: f as Finish }, rec)} />}
          {r.kind === 'wall'
            ? <MaterialPicker label="חומר הקיר הבנוי" value={r.wallFin ?? richFinish('plaster', '#f1eee8')} use={['wall', 'object']} projectId={project.id} adv={adv} quick={BODY_QUICK} testId="picker-rail-wall" onChange={(f, rec) => onChange({ wallFin: f as Finish }, rec)} />
            : <MaterialPicker label={r.kind === 'glass' ? 'חומר התפסים והפרופיל' : 'חומר חלקי המתכת'} value={r.metalFin ?? metal} use="object" projectId={project.id} adv={adv} quick={GRIP_QUICK} testId="picker-rail-metal" onChange={(f, rec) => onChange({ metalFin: f as Finish }, rec)} />}
          {r.kind === 'glass' && <ColorField label="גוון הזכוכית" value={r.tint ?? '#e9f2f4'} projectId={project.id} onChange={(c, rec) => onChange({ tint: c }, rec)} />}
        </>
      )}
    </div>
  );
}

export function StairPanel({ s, project, setData, adv }: { s: Stair; project: BProject; model?: BuildingModel; setData: SetB; adv: boolean }) {
  const d = project.data, type = typeOf(s), build = buildOf(s), chk = stairCheck(s), g = useMemo(() => stairGeom(s), [s]), level = levelOf(d, s.levelId);
  const upd = (p: Partial<Stair>, record = true) => setData((dd) => ({ ...dd, stairs: dd.stairs.map((x) => (x.id === s.id ? { ...x, ...p } : x)) }), record);
  const full = riseToNext(d, level), good = comfortable(s), better = (Object.keys(good) as (keyof Stair)[]).some((k) => good[k] !== undefined && good[k] !== s[k]) && !chk.errors.length;
  const above = levelAbove(d, s), next = continued(d, s, 'next');
  const rail = (p: Partial<StairRail>, record = true) => s.rail && upd({ rail: { ...s.rail, ...p } }, record);
  const led: LightState = s.led ?? { on: true, dim: 1, temp: 'warm' };
  // (A stair of an older version gets the cut line with its new look.)
  const newer = () => (s.build || s.form ? {} : { cutLine: true });
  return (
    <div data-testid="stair-panel" style={{ display: 'grid', gap: 10 }}>
      <div className="roof-forms" role="radiogroup" aria-label="סוג המדרגות">
        {STAIR_TYPES.map((t) => (
          <button key={t.id} type="button" role="radio" aria-checked={t.id === type} className={`roof-form ${t.id === type ? 'on' : ''}`} data-testid={`stair-${t.id}`}
            onClick={() => upd({ ...withType(s, t.id), ...((t.id === 'curved' || t.id === 'spiral') && !s.build ? { ...STAIR_LOOKS[0].look(), cutLine: true } : {}) })}><TypeIcon type={t.id} /><span>{t.label}</span></button>
        ))}
      </div>

      <div>
        <span className="small" style={{ fontWeight: 600 }}>סגנון מוכן</span>
        <div className="roof-forms stair-looks" style={{ marginTop: 4 }}>
          {STAIR_LOOKS.map((l) => (
            <button key={l.id} type="button" className={`roof-form ${hasLook(s, l) ? 'on' : ''}`} aria-pressed={hasLook(s, l)} data-testid={`look-${l.id}`} onClick={() => upd({ ...newer(), ...l.look() })}>
              <img src={thumbUrl(`stair-${l.id}`)} alt="" width={100} height={85} loading="lazy" /><span>{l.label}</span>
            </button>
          ))}
        </div>
        {!build && <span className="small muted">מדרגות מגרסה קודמת. בחירת סגנון מוסיפה להן מדרגות מפורטות, חומרים ומעקה; המידות נשארות.</span>}
      </div>

      <div className="grid2">
        <MField label="רוחב" value={s.width} min={300} onChange={(v) => upd({ width: v })} />
        <MField label="הפרש גובה" value={s.rise} min={100} onChange={(v) => upd({ rise: v })} />
        <MField label="מספר רומים" kind="n" integer value={s.risers} min={2} max={60} onChange={(v) => upd({ risers: v })} />
        {!s.form && <MField label="עומק שלח" value={s.going} min={100} onChange={(v) => upd({ going: v })} />}
        {s.form && <MField label="זווית הסיבוב" kind="n" unit="°" value={sweepOf(s)} min={20} max={1440} onChange={(v) => upd({ sweep: v })} />}
        {s.form && <MField label={s.form === 'spiral' ? 'רדיוס העמוד' : 'רדיוס פנימי'} value={radiusOf(s)} min={20} max={20000} onChange={(v) => upd({ radius: v })} />}
        {!s.form && s.shape === 'U' && <MField label="עומק משטח ביניים" value={s.landing} min={300} onChange={(v) => upd({ landing: v })} />}
        {!s.form && s.shape === 'U' && <MField label="מרווח בין המהלכים" value={s.gap} min={0} onChange={(v) => upd({ gap: v })} />}
        <MField label="כיוון העלייה" kind="deg" value={s.rot} allowNegative onChange={(v) => upd({ rot: v })} />
      </div>
      {type !== 'straight' && <Seg value={s.turn} options={[{ v: 'left', label: 'פנייה שמאלה' }, { v: 'right', label: 'פנייה ימינה' }]} onChange={(v) => upd({ turn: v })} ariaLabel="כיוון הפנייה" />}
      <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
        {better && <button type="button" className="btn sm" data-testid="stair-comfort" onClick={() => upd(good)} title="מספר הרומים והשלח לפי כלל הנוחות 2×רום + שלח">{Icons.check} מידות נוחות להליכה</button>}
        {Math.abs(s.rise - full) > 1 && <button type="button" className="btn sm" data-testid="stair-fit" onClick={() => upd({ rise: full, ...comfortable({ ...s, rise: full }) })}>{Icons.stairs} התאמה לגובה הקומה ({fmtM(full)})</button>}
      </div>
      {!chk.errors.length && <Measures items={[['גובה רום', `${(chk.riser / 10).toFixed(1)} ס״מ`], [s.form ? 'שלח בקו ההליכה' : 'שלח', `${(goingOf(s) / 10).toFixed(1)} ס״מ`], ['2×רום+שלח', `${(chk.blondel / 10).toFixed(1)} ס״מ`], ['אורך מהלך', fmtM(g.run)]]} />}
      {chk.errors.map((e, i) => <div key={i} className="notice warn">{Icons.warn}<span>{e}</span></div>)}
      {chk.notes.map((e, i) => <div key={i} className="notice info">{Icons.info}<span>{e}</span></div>)}

      {build && (
        <>
          <details className="adv-box" data-testid="stair-rail">
            <summary>מעקה{s.rail ? `: ${RAIL_LABELS[s.rail.kind]}` : ': ללא'}</summary>
            <RailFields r={s.rail} h={s.rail?.h ?? 1050} project={project} adv={adv} onHeight={(h) => rail({ h })} onChange={rail}
              onKind={(k) => upd({ rail: k ? { ...newStairRail(k), ...(s.rail ? { h: s.rail.h, sides: s.rail.sides, top: s.rail.top, ...(s.rail.wall ? { wall: true } : {}), ...(s.rail.gripFin ? { gripFin: s.rail.gripFin } : {}), ...(s.rail.metalFin ? { metalFin: s.rail.metalFin } : {}) } : {}) } : undefined })}>
              {s.rail && (
                <>
                  <label className="field"><span>באיזה צד</span>
                    <select className="input" value={s.rail.sides} aria-label="באיזה צד המעקה" onChange={(e) => rail({ sides: e.target.value as StairRail['sides'] })}>
                      <option value="auto">אוטומטי: בכל צד שאין בו קיר</option><option value="both">בשני הצדדים</option><option value="right">רק מימין לעולים</option><option value="left">רק משמאל לעולים</option><option value="none">רק סביב הפתח למעלה</option>
                    </select>
                  </label>
                  <Check checked={s.rail.top} onChange={(v) => rail({ top: v })}>מעקה סביב הפתח בקומה העליונה</Check>
                  {s.rail.sides === 'auto' && <Check checked={!!s.rail.wall} onChange={(v) => rail({ wall: v || undefined })}>מאחז יד גם בצד הקיר</Check>}
                </>
              )}
            </RailFields>
          </details>

          <details className="adv-box" data-testid="stair-build">
            <summary>מבנה וחומרים</summary>
            <div style={{ display: 'grid', gap: 8 }}>
              <label className="field"><span>איך המדרגות בנויות</span>
                <Seg value={build} options={(s.form === 'spiral' ? (['float', 'solid'] as StairBuild[]) : (['solid', 'sides', 'mono', 'float'] as StairBuild[])).map((v) => ({ v, label: s.form === 'spiral' ? (v === 'float' ? 'על עמוד' : 'יצוקות') : BUILD_LABELS[v] }))} onChange={(v) => upd({ build: v })} ariaLabel="איך המדרגות בנויות" />
              </label>
              <MField label={build === 'solid' ? 'עובי חיפוי המדרגה' : 'עובי המדרגה'} value={treadOf(s)} min={10} max={400} onChange={(v) => upd({ tread: v })} />
              <Check checked={!!s.closed} onChange={(v) => upd({ closed: v || undefined })}>{build === 'solid' ? 'חיפוי גם בחזית המדרגה (הרום)' : 'סגירת הרווח בין המדרגות'}</Check>
              <MaterialPicker label="חומר המדרגות" value={s.treadFin ?? { material: s.material, color: s.color }} use={['object', 'floor']} projectId={project.id} adv={adv} quick={STEP_QUICK} testId="picker-steps" onChange={(f, rec) => upd({ treadFin: f as Finish, color: f.color ?? mat(f.material).color }, rec)} />
              <MaterialPicker label={build === 'solid' ? 'חומר גוף המדרגות' : s.form === 'spiral' ? 'חומר העמוד' : build === 'float' ? 'חומר הלוחות והחיבורים' : 'חומר הקורות'} value={s.bodyFin ?? { material: s.material, color: s.color }} use={['object', 'wall']} projectId={project.id} adv={adv} quick={BODY_QUICK} testId="picker-stair-body" onChange={(f, rec) => upd({ bodyFin: f as Finish }, rec)} />
            </div>
          </details>

          <details className="adv-box" data-testid="stair-led">
            <summary>תאורה נסתרת מתחת למדרגות{s.led?.on ? ': דולקת' : ''}</summary>
            <div style={{ display: 'grid', gap: 8 }}>
              <Check checked={!!s.led} onChange={(v) => upd({ led: v ? led : undefined })}>פס לד מתחת לכל מדרגה</Check>
              {s.led && <LightFields l={led} onChange={(p, rec = true) => upd({ led: { ...led, ...p } }, rec)} />}
            </div>
          </details>
        </>
      )}

      <details className="adv-box" data-testid="stair-levels">
        <summary>קומות ותוכנית</summary>
        <div style={{ display: 'grid', gap: 8 }}>
          <span className="small muted">{above ? `המדרגות עולות מ"${level.name}" אל "${above.name}".` : 'אין קומה בגובה שאליו המדרגות מגיעות. אפשר להוסיף קומה ברשימת הקומות, או להתאים את הפרש הגובה.'}</span>
          <Check checked={s.cutUpper} onChange={(v) => upd({ cutUpper: v })}>פתח ברצפת הקומה העליונה</Check>
          <Check checked={!!s.cutLine} onChange={(v) => upd({ cutLine: v || undefined })}>קו חיתוך בתוכנית (מה שמעל 1.20 מ׳ מקווקו)</Check>
          {next && (
            <button type="button" className="btn sm" data-testid="stair-continue" onClick={() => { const n = { ...next, id: uid() }; setData((dd) => ({ ...dd, stairs: [...dd.stairs, n] })); toast(`המדרגות ממשיכות מ"${above!.name}" לקומה הבאה.`); }}>{Icons.stairs} המשך המדרגות לקומה הבאה</button>
          )}
        </div>
      </details>
      {!build && <ColorField label="צבע" value={s.color} projectId={project.id} onChange={(c, rec) => upd({ color: c }, rec)} />}
      <span className="small muted">החישוב גאומטרי בלבד. המדרגות אינן מאושרות מבחינת תקנים או בטיחות, וגם המעקה לא, ללא בדיקה של איש מקצוע מוסמך.</span>
    </div>
  );
}

/** The railing of a balcony (inside its edge), of a drawn floor, or around an opening in the floor. */
export function SlabRail({ s, project, setData, adv }: { s: Slab; project: BProject; setData: SetB; adv: boolean }) {
  const upd = (p: Partial<Slab>, record = true) => setData((dd) => ({ ...dd, slabs: dd.slabs.map((x) => (x.id === s.id ? { ...x, ...p } : x)) }), record);
  if (s.kind === 'ceiling') return null;
  const balcony = s.kind === 'balcony', on = balcony ? s.railing > 0 : !!s.rail, r = on ? s.rail : undefined, h = balcony ? s.railing : s.rail?.h ?? 1050;
  return (
    <details className="adv-box" data-testid="slab-rail" open={balcony || undefined}>
      <summary>{s.kind === 'void' ? 'מעקה סביב הפתח' : 'מעקה'}{r ? `: ${RAIL_LABELS[r.kind]}` : on ? ': לוחות זכוכית פשוטים' : ': ללא'}</summary>
      <RailFields r={r} h={h} none={on && !r ? 'לוחות זכוכית פשוטים (מגרסה קודמת)' : 'ללא'} project={project} adv={adv}
        onHeight={(v) => upd(balcony ? { railing: v, rail: s.rail && { ...s.rail, h: v } } : { rail: s.rail && { ...s.rail, h: v } })} onChange={(p, rec) => s.rail && upd({ rail: { ...s.rail, ...p } }, rec)}
        onKind={(k) => upd(k ? { rail: { ...newRail(k), h: h || 1050, ...(s.rail?.gripFin ? { gripFin: s.rail.gripFin } : {}), ...(s.rail?.metalFin ? { metalFin: s.rail.metalFin } : {}) }, ...(balcony ? { railing: h || 1050 } : {}) } : { rail: undefined, ...(balcony ? { railing: 0 } : {}) })} />
    </details>
  );
}
