// 6.1: the parts of the roof panel that came from using the app: how much a round roof curves and its profile, windows
// and skylights, a glass roof (all of it or a part), and the finish of the side seen from the room. Each part is a
// closed section, so the panel stays short until it is needed.

import { uid } from '../../document/factory';
import { useStore } from '../../document/store';
import type { Project } from '../../document/types';
import { GLASS_KIND_LABELS, type Finish, type GlassKind, type Roof, type RoofForm, type RoofGlass, type RoofProfile, type RoofWindow } from '../../building/types';
import { ROOF_GLASS, ROOF_WINDOWS, windowSpot } from '../../building/roofGlass';
import { roofFrame, roofGeom } from '../../building/roofs';
import { mat } from '../../materials/catalog';
import { richFinish } from '../../materials/finish';
import { roofKind } from '../../materials/roofTile';
import { fmtM } from '../../site/units';
import { Check, Seg, toast } from '../common';
import { Icons } from '../icons';
import { asSold, MaterialPicker, MatPicture, type QuickCat } from '../materials/MaterialPicker';
import { MField } from '../site/fields';
import { ColorField } from './Panels';
import { useBldUi } from './bldUi';

type BProject = Extract<Project, { type: 'building' }>;
type Upd = (p: Partial<Roof>, record?: boolean) => void;

export const CURVED = new Set<RoofForm>(['vault', 'dome', 'cone']);

const PROFILES: Partial<Record<RoofForm, { v: RoofProfile; label: string }[]>> = {
  vault: [{ v: 'round', label: 'קשת עגולה' }, { v: 'pointed', label: 'מחודדת' }, { v: 'parabola', label: 'פרבולה' }],
  dome: [{ v: 'round', label: 'עגולה' }, { v: 'pointed', label: 'מחודדת' }, { v: 'parabola', label: 'פרבולה' }],
  cone: [{ v: 'round', label: 'ישר' }, { v: 'parabola', label: 'קמור' }, { v: 'bell', label: 'פעמון' }],
};

/** Slider and percent that change one value; one undo step for a whole drag. */
function Range({ label, value, min, max, step = 1, unit = '%', projectId, onChange, testId }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; projectId: string; onChange: (v: number, record: boolean) => void; testId?: string }) {
  const chk = () => useStore.getState().checkpoint(projectId);
  return (
    <label className="field"><span>{label}</span>
      <div className="row" style={{ gap: 8 }}>
        <input type="range" data-testid={testId} min={min} max={max} step={step} value={Math.max(min, Math.min(max, value))} aria-label={label} style={{ flex: 1 }} onPointerDown={chk} onKeyDown={chk} onChange={(e) => onChange(Number(e.target.value), false)} />
        <output style={{ minWidth: '3.4em' }}>{Math.round(value)}{unit}</output>
      </div>
    </label>
  );
}

/** How round roofs curve: the profile, how high the curve is for its width, and flat sides. */
export function RoofCurve({ r, form, project, upd }: { r: Roof; form: RoofForm; project: BProject; upd: Upd }) {
  if (!CURVED.has(form) || r.pts.length < 3) return null;
  const f = roofFrame(r.pts), hu = (f.u1 - f.u0) / 2, hv = (f.v1 - f.v0) / 2;
  const short = Math.min(hu, hv);
  const half = form === 'vault' ? hv : form === 'dome' ? Math.min(r.radius || short * 0.9, short) : r.radius || short * Math.SQRT2;
  const auto = form === 'cone' ? short * Math.SQRT2 * Math.tan((Math.min(Math.max(r.slope, 0), 80) * Math.PI) / 180) : form === 'vault' && r.radius && r.radius >= hv ? r.radius - Math.sqrt(r.radius * r.radius - hv * hv) : half;
  const now = Math.round(((r.rise ?? auto) / half) * 100);
  return (
    <div data-testid="roof-curve" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <label className="field"><span>צורת הקימור</span>
        <Seg value={r.profile ?? 'round'} options={PROFILES[form]!} onChange={(v) => upd({ profile: v === 'round' ? undefined : v })} ariaLabel="צורת הקימור" />
      </label>
      <Range label="עוצמת הקימור (גובה יחסית לחצי הרוחב)" testId="roof-rise" value={now} min={10} max={200} step={5} projectId={project.id} onChange={(v, rec) => upd({ rise: Math.round((half * v) / 100), radius: form === 'vault' ? null : r.radius }, rec)} />
      {form !== 'vault' && (
        <label className="field"><span>היקף</span>
          <Seg value={r.sides ?? 0} options={[{ v: 0, label: 'עגול' }, { v: 6, label: '6 צלעות' }, { v: 8, label: '8 צלעות' }, { v: 12, label: '12' }]} onChange={(v) => upd({ sides: v || undefined })} ariaLabel="היקף הגג העגול" />
        </label>
      )}
      {form === 'dome' && <Check checked={!!r.openBelow} onChange={(v) => upd({ openBelow: v || undefined })}>הכיפה פתוחה לחלל שמתחתיה (רואים אותה מבפנים)</Check>}
    </div>
  );
}

const TYPE_LABEL = (w: RoofWindow) => (w.kind === 'window' ? 'חלון גג' : w.kind === 'bubble' ? 'כיפת אור' : w.round ? 'סקיילייט עגול' : 'סקיילייט');

function WindowIcon({ id }: { id: string }) {
  const g = '#bfe0ee', s = '#33414d';
  return (
    <svg viewBox="0 0 56 40" width={56} height={40} aria-hidden="true">
      <path d="M3 36L18 8H53L38 36Z" fill="#c9a98a" stroke="#7a5f47" strokeWidth={1} />
      {id === 'window' && <><path d="M19 28L26 15H38L31 28Z" fill="#6b4f38" stroke={s} strokeWidth={1.4} /><path d="M26 15H38L36 23L22 23Z" fill={g} stroke={s} strokeWidth={1.4} transform="translate(2 -7)" /></>}
      {id === 'fixed' && <path d="M19 28L26 15H38L31 28Z" fill={g} stroke={s} strokeWidth={1.6} />}
      {id === 'round' && <ellipse cx={28} cy={22} rx={9} ry={6} fill={g} stroke={s} strokeWidth={1.6} />}
      {id === 'bubble' && <><path d="M19 28L26 15H38L31 28Z" fill={g} stroke={s} strokeWidth={1.4} /><path d="M20 27C20 8 37 6 37 16" fill={g} fillOpacity={0.7} stroke={s} strokeWidth={1} /></>}
      {id === 'long' && <path d="M11 27L15 19H46L42 27Z" fill={g} stroke={s} strokeWidth={1.6} />}
    </svg>
  );
}

const glassOptions = (Object.keys(GLASS_KIND_LABELS) as GlassKind[]).map((k) => <option key={k} value={k}>{GLASS_KIND_LABELS[k]}</option>);

export function RoofWindows({ r, project, elevation, upd }: { r: Roof; project: BProject; elevation: number; upd: Upd }) {
  const cur = useBldUi((s) => s.roofWin);
  const list = r.windows ?? [];
  const set = (id: string, p: Partial<RoofWindow>, record = true) => upd({ windows: list.map((w) => (w.id === id ? { ...w, ...p } : w)) }, record);
  const add = (w: Omit<RoofWindow, 'id' | 'x' | 'y'>) => {
    const id = uid(), spot = windowSpot(r, (x) => roofGeom(x, elevation), { ...w, id });
    upd({ windows: [...list, { ...w, id, ...spot }] });
    useBldUi.setState({ roofWin: id });
    toast('החלון נוסף לגג. אפשר לגרור אותו בתוכנית או לשנות את מיקומו כאן.');
  };
  const f = r.pts.length >= 3 ? roofFrame(r.pts) : null;
  return (
    <details className="adv-box" data-testid="roof-windows" open={list.some((w) => w.id === cur) || undefined}>
      <summary>חלונות גג וסקיילייטים{list.length ? ` (${list.length})` : ''}</summary>
      <div className="roof-forms">
        {ROOF_WINDOWS.map((x) => (
          <button key={x.id} type="button" className="roof-form" data-testid={`add-roof-${x.id}`} onClick={() => add(x.w)}><WindowIcon id={x.id} /><span>{x.label}</span></button>
        ))}
      </div>
      {!list.length && <span className="small muted">לחיצה מוסיפה חלון לגג. הפתח נחתך בגג באמת: רואים אותו בתוכנית, בחתכים, בחזיתות ובתלת־ממד, והאור נכנס דרכו.</span>}
      {list.map((w, i) => (
        <div key={w.id} className={`sub-card ${w.id === cur ? 'on' : ''}`} data-testid="roof-window">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <button type="button" className="btn sm ghost" aria-expanded={w.id === cur} onClick={() => useBldUi.setState({ roofWin: w.id === cur ? null : w.id })}><b>{TYPE_LABEL(w)} {i + 1}</b>&nbsp;<span className="muted">{fmtM(w.w)} × {fmtM(w.h)}</span></button>
            <span className="row" style={{ gap: 2 }}>
              <button type="button" className="btn sm ghost" aria-label={`שכפול ${TYPE_LABEL(w)} ${i + 1}`} onClick={() => { const { id: _id, x: _x, y: _y, ...rest } = w; add(rest); }}>{Icons.copy}</button>
              <button type="button" className="btn sm ghost" aria-label={`מחיקת ${TYPE_LABEL(w)} ${i + 1}`} onClick={() => { const next = list.filter((x) => x.id !== w.id); upd({ windows: next.length ? next : undefined }); }}>{Icons.trash}</button>
            </span>
          </div>
          {w.id === cur && (
            <>
              <div className="grid2">
                <MField label="רוחב החלון" value={w.w} min={200} max={12000} onChange={(v) => set(w.id, { w: v })} />
                <MField label={w.round ? 'אורך החלון' : 'גובה החלון (לאורך השיפוע)'} value={w.h} min={200} max={12000} onChange={(v) => set(w.id, { h: v })} />
              </div>
              <Range label="מיקום לאורך הגג" value={w.x * 100} min={0} max={100} projectId={project.id} onChange={(v, rec) => set(w.id, { x: v / 100 }, rec)} />
              <Range label="מיקום לרוחב הגג" value={w.y * 100} min={0} max={100} projectId={project.id} onChange={(v, rec) => set(w.id, { y: v / 100 }, rec)} />
              {f && <span className="small muted">מרכז החלון: {fmtM(w.x * (f.u1 - f.u0))} מתחילת הגג, {fmtM(w.y * (f.v1 - f.v0))} מהצלע הראשונה.</span>}
              {w.kind === 'window' && !w.round && <Range label="כמה החלון פתוח" value={(w.open ?? 0) * 100} min={0} max={100} step={5} projectId={project.id} onChange={(v, rec) => set(w.id, { open: v / 100 }, rec)} />}
              <label className="field"><span>סוג הזכוכית</span>
                <select className="input" value={w.glassType ?? 'clear'} aria-label="סוג הזכוכית של חלון הגג" onChange={(e) => set(w.id, { glassType: e.target.value === 'clear' ? undefined : e.target.value })}>{glassOptions}</select>
              </label>
              <ColorField label="צבע המסגרת" value={w.color} projectId={project.id} onChange={(c, rec) => set(w.id, { color: c }, rec)} />
              {(w.glassType === 'colored' || w.tint) && <ColorField label="גוון הזכוכית" value={w.tint ?? '#a9cde0'} projectId={project.id} onChange={(c, rec) => set(w.id, { tint: c }, rec)} />}
            </>
          )}
        </div>
      ))}
    </details>
  );
}

const PARTS: { v: RoofGlass['part'] | 'none'; label: string }[] = [
  { v: 'none', label: 'ללא זכוכית' }, { v: 'all', label: 'כל הגג' }, { v: 'middle', label: 'החלק האמצעי' },
  { v: 'side1', label: 'צד אחד' }, { v: 'side2', label: 'הצד השני' }, { v: 'end1', label: 'קצה אחד' }, { v: 'end2', label: 'הקצה השני' },
];

function GlassIcon({ part, form }: { part: string; form: RoofForm }) {
  const round = form === 'dome' || form === 'cone', centred = !(form === 'gable' || form === 'multi' || form === 'butterfly' || form === 'vault');
  const g = part === 'all' ? <rect x={6} y={5} width={44} height={30} /> : part === 'side1' ? <rect x={6} y={20} width={44} height={15} /> : part === 'side2' ? <rect x={6} y={5} width={44} height={15} />
    : part === 'end1' ? <rect x={6} y={5} width={20} height={30} /> : part === 'end2' ? <rect x={30} y={5} width={20} height={30} />
    : part === 'middle' ? (round ? <circle cx={28} cy={20} r={8} /> : centred ? <rect x={17} y={12} width={22} height={16} /> : <rect x={6} y={13} width={44} height={14} />) : null;
  const id = `ri${part}${form}`;
  return (
    <svg viewBox="0 0 56 40" width={56} height={40} aria-hidden="true">
      <defs><clipPath id={id}>{round ? <circle cx={28} cy={20} r={16} /> : <rect x={6} y={5} width={44} height={30} />}</clipPath></defs>
      {round ? <circle cx={28} cy={20} r={16} fill="#c9a98a" stroke="#7a5f47" /> : <rect x={6} y={5} width={44} height={30} fill="#c9a98a" stroke="#7a5f47" />}
      <g clipPath={`url(#${id})`} fill="#a8d8ec" stroke="#33414d" strokeWidth={1}>{g}</g>
    </svg>
  );
}

export function RoofGlassPanel({ r, form, project, adv, upd }: { r: Roof; form: RoofForm; project: BProject; adv: boolean; upd: Upd }) {
  const g = r.glass;
  const set = (p: Partial<RoofGlass>, record = true) => upd({ glass: { ...ROOF_GLASS, ...g, ...p } }, record);
  return (
    <details className="adv-box" data-testid="roof-glass" open={!!g || undefined}>
      <summary>גג זכוכית (מלא או חלקי){g ? ` · ${PARTS.find((x) => x.v === g.part)!.label}` : ''}</summary>
      <div className="roof-forms" role="radiogroup" aria-label="איזה חלק מהגג מזכוכית">
        {PARTS.map((x) => (
          <button key={x.v} type="button" role="radio" aria-checked={(g?.part ?? 'none') === x.v} className={`roof-form ${(g?.part ?? 'none') === x.v ? 'on' : ''}`}
            onClick={() => (x.v === 'none' ? upd({ glass: undefined }) : upd({ glass: { ...ROOF_GLASS, ...g, part: x.v }, ...(form === 'dome' && r.openBelow === undefined ? { openBelow: true } : {}) }))}>
            <GlassIcon part={x.v} form={form} /><span>{x.label}</span>
          </button>
        ))}
      </div>
      {g && (
        <>
          {g.part !== 'all' && <Range label="כמה מהגג מזכוכית" testId="glass-share" value={g.share * 100} min={10} max={100} step={5} projectId={project.id} onChange={(v, rec) => set({ share: v / 100 }, rec)} />}
          <label className="field"><span>סוג הזכוכית</span>
            <select className="input" value={g.type ?? 'clear'} aria-label="סוג הזכוכית של הגג" onChange={(e) => set({ type: e.target.value })}>{glassOptions}</select>
          </label>
          {(g.type === 'colored' || g.tint) && <ColorField label="גוון הזכוכית" value={g.tint ?? '#a9cde0'} projectId={project.id} onChange={(c, rec) => set({ tint: c }, rec)} />}
          <ColorField label="צבע הפרופילים" value={g.bar} projectId={project.id} onChange={(c, rec) => set({ bar: c }, rec)} />
          <div className="grid2">
            <MField label="מרחק בין הפרופילים" value={g.stepA} min={300} max={6000} onChange={(v) => set({ stepA: v })} />
            <MField label="מרחק בין החלוקות לרוחב" value={g.stepB} min={300} max={6000} onChange={(v) => set({ stepB: v })} />
            {adv && <MField label="רוחב הפרופיל" value={g.barW} min={20} max={300} onChange={(v) => set({ barW: v })} />}
          </div>
        </>
      )}
    </details>
  );
}

/** What covers a roof, with the colours it is commonly made in. */
const COVERS: { id: string; label: string; colors: string[] }[] = [
  { id: 'roof-marseille', label: 'רעפי חרס', colors: ['#a5614a', '#b8755a', '#8c4f3d', '#6f4a3c', '#4a4644'] },
  { id: 'roof-pantile', label: 'רעפי גל', colors: ['#ad6f50', '#c08a63', '#8f5540', '#6b4b3d', '#55585c'] },
  { id: 'roof-mission', label: 'רעפים עגולים', colors: ['#b58767', '#c9a27e', '#a56d4e', '#8a5a44', '#d3bd9c'] },
  { id: 'roof-flat', label: 'רעף שטוח', colors: ['#55585c', '#3f4246', '#7b7f83', '#8a5a44', '#5f4a40'] },
  { id: 'roof-slate', label: 'צפחה', colors: ['#4d5560', '#3b424b', '#6a7078', '#58605a', '#665a5c'] },
  { id: 'roof-shingle', label: 'שינגלס', colors: ['#665a50', '#4a4a4b', '#7d6c5a', '#5d3f38', '#4b5a4f'] },
  { id: 'roof-seam', label: 'פח', colors: ['#5d646b', '#2f3438', '#8c9296', '#b9bcbd', '#7d4f36', '#5f7a6c'] },
  { id: 'roof-felt', label: 'יריעות איטום', colors: ['#dcdad4', '#b6b5b0', '#7f7f7d', '#4d4e50'] },
];

/** The covering of a roof, chosen by its picture; other materials are under the advanced settings. */
export function RoofCover({ r, form, project, upd }: { r: Roof; form: RoofForm; project: BProject; upd: Upd }) {
  const now = COVERS.find((c) => c.id === r.finish?.material), other = r.finish && !now ? mat(r.finish.material).label : null, color = r.finish?.color ?? r.color;
  const paint = (c: string, record = true) => upd(r.finish ? { finish: { ...r.finish, color: c } } : { color: c }, record);
  return (
    <details className="adv-box" data-testid="roof-cover" open>
      <summary>כיסוי הגג · {now?.label ?? other ?? 'צבע אחיד'}</summary>
      <div className="roof-forms" role="radiogroup" aria-label="כיסוי הגג">
        <button type="button" role="radio" aria-checked={!r.finish} className={`roof-form ${r.finish ? '' : 'on'}`} onClick={() => upd({ finish: undefined })}>
          <span className="mat-thumb" style={{ width: 46, height: 46, borderRadius: 6, background: r.color }} /><span>צבע אחיד</span>
        </button>
        {COVERS.map((c) => (
          <button key={c.id} type="button" role="radio" aria-checked={now === c} title={mat(c.id).label} className={`roof-form ${now === c ? 'on' : ''}`} data-testid={`cover-${c.id}`} onClick={() => { if (now !== c) upd({ finish: richFinish(c.id) }); }}>
            <MatPicture f={asSold(mat(c.id))} size={46} /><span>{c.label}</span>
          </button>
        ))}
      </div>
      {(now || other) && (
        <div className="field">
          <span>צבע הכיסוי</span>
          <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
            <input className="input color-input" style={{ width: 54 }} type="color" value={color} aria-label="צבע הכיסוי" onFocus={() => useStore.getState().checkpoint(project.id)} onChange={(e) => paint(e.target.value, false)} />
            {now?.colors.map((c) => <button key={c} type="button" className="swatch" title={c} aria-label={`צבע ${c}`} style={{ background: c, outline: c === color ? '2px solid var(--accent)' : undefined }} onClick={() => paint(c)} />)}
          </div>
        </div>
      )}
      {roofKind(r.finish?.material) && form === 'flat' && <div className="notice info">{Icons.info}<span>רעפים מונחים על גג משופע. לגג שטוח מתאימות יריעות איטום, או בחירה בצורת גג אחרת.</span></div>}
    </details>
  );
}

const UNDER_QUICK: QuickCat[] = [
  { id: 'wood', label: 'עץ', test: (m) => m.cat === 'furnwood' || m.cat === 'wood' },
  { id: 'paint', label: 'טיח וצבע', test: (m) => m.cat === 'paint' },
  { id: 'ceiling', label: 'תקרות', test: (m) => m.cat === 'ceiling' },
];

/** The side of the roof that is seen from the room. */
export function RoofUnder({ r, project, adv, upd }: { r: Roof; project: BProject; adv: boolean; upd: Upd }) {
  return (
    <>
      <MaterialPicker label="חומר הצד הפנימי של הגג (התקרה)" value={r.under ?? r.finish ?? richFinish(r.material || 'concrete', r.color)} use={['ceiling', 'wall', 'object']} projectId={project.id} adv={adv} quick={UNDER_QUICK}
        onChange={(fin, rec) => upd({ under: fin as Finish }, rec)} testId="picker-roof-under" />
      {r.under && <button type="button" className="btn sm ghost" onClick={() => upd({ under: undefined })}>הצד הפנימי כמו החוץ</button>}
    </>
  );
}
