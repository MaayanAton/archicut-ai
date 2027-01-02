// 6.1: the window of the professional render: the picture as it takes shape, progress with the time left, pause, finish
// now or stop, and (from the first moment) the look of the photo: exposure, balance between room and window, colours.
// It can be put aside: the render goes on while the project is edited, with a small tag that shows how far it is.

import { useEffect, useRef, useState } from 'react';
import { confirmDialog, Seg, toast } from '../common';
import { Icons } from '../icons';
import { useAlone } from './alone';
import { FINAL, developOf, dropPro, fmtSpan, setAdjust, usePro, working, type Adjust, type Info, type ProShot } from './proStore';
import { endSeries, type Series, seriesLeft, useSeries } from './series';
import { SeriesWindow } from './SeriesWindow';

const PHASE: Record<string, string> = { scene: 'מכין את הסצנה', look: 'תמונה ראשונה', render: 'מחשב את האור', clean: 'מנקה גרעיניות', done: 'התמונה מוכנה', stopped: 'הרינדור בוטל', failed: 'הרינדור לא הושלם' };
const clock = (ms: number) => { const s = Math.round(ms / 1000), m = Math.floor(s / 60), h = Math.floor(m / 60); return h ? `${h}:${String(m % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`; };

const SLIDERS: { k: keyof Adjust; label: string; min: number; max: number; step: number; hint?: string; show: (v: number) => string }[] = [
  { k: 'exposure', label: 'חשיפה', min: -2, max: 2, step: 0.05, show: (v) => (v > 0 ? '+' : '') + v.toFixed(2) },
  { k: 'balance', label: 'איזון חדר וחלון', min: 0, max: 1, step: 0.05, hint: 'מכהה נוף בהיר מדי ומבהיר פינות חשוכות, כמו בצילום אדריכלי.', show: (v) => `${Math.round(v * 100)}%` },
  { k: 'contrast', label: 'ניגודיות', min: -0.4, max: 0.4, step: 0.02, show: (v) => v.toFixed(2) },
  { k: 'saturation', label: 'רוויה', min: -0.6, max: 0.6, step: 0.02, show: (v) => v.toFixed(2) },
  { k: 'warmth', label: 'חום הצבע', min: -1, max: 1, step: 0.05, show: (v) => v.toFixed(2) },
  { k: 'white', label: 'איזון לבן', min: 0, max: 1, step: 0.05, hint: 'כמה מהגוון של האור עצמו (שמש נמוכה, מנורות חמות) מנוטרל, כמו במצלמה. 0% משאיר את כל הגוון.', show: (v) => `${Math.round(v * 100)}%` },
  { k: 'glow', label: 'זוהר אורות', min: 0, max: 1, step: 0.05, show: (v) => `${Math.round(v * 100)}%` },
  { k: 'vignette', label: 'הכהיית שוליים', min: 0, max: 0.8, step: 0.02, show: (v) => v.toFixed(2) },
];

export function ProLayer() {
  const { shot, info, open, preparing } = usePro(), series = useSeries((s) => s.now);
  const busy = preparing || working(info) || !!series;
  // Closing the browser tab would lose a render that may have taken long.
  useEffect(() => {
    if (!busy) return;
    const ask = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [busy]);
  const was = useRef('');
  useEffect(() => {
    if (was.current && was.current !== 'done' && info?.phase === 'done' && !usePro.getState().open) toast('הרינדור המקצועי מוכן.');
    was.current = info?.phase ?? '';
  }, [info?.phase]);
  if (series?.done) return <SeriesWindow s={series} />;
  if (series) return <ProWindow shot={shot} info={info} preparing={preparing} series={series} />;
  if (!shot && !preparing && !info) return null;
  return open ? <ProWindow shot={shot} info={info} preparing={preparing} /> : <ProTag info={info} preparing={preparing} />;
}

/** The small tag of a render that goes on in the background. */
function ProTag({ info, preparing }: { info: Info | null; preparing: boolean }) {
  const pct = Math.round((info?.progress ?? 0) * 100), run = preparing || working(info);
  return (
    <button className="pro-tag" data-testid="pro-tag" onClick={() => usePro.setState({ open: true })} aria-label={run ? `רינדור מקצועי, ${pct} אחוז. פתיחה` : `${PHASE[info?.phase ?? 'scene']}. פתיחה`}>
      <span className="pro-ring" style={{ background: `conic-gradient(#e08a1e ${pct * 3.6}deg, rgba(255,255,255,.18) 0)` }} aria-hidden="true"><i>{info?.phase === 'done' ? Icons.check : Icons.photo}</i></span>
      <span>{run ? <>רינדור מקצועי <b className="val">{pct}%</b>{info?.paused ? ' · בהשהיה' : info && info.left > 0 ? ` · נותרו ${fmtSpan(info.left).replace(/^כ־/, '')}` : ''}</> : PHASE[info?.phase ?? 'scene']}</span>
    </button>
  );
}

function ProWindow({ shot, info, preparing, series }: { shot: ProShot | null; info: Info | null; preparing: boolean; series?: Series }) {
  const [full, setFull] = useState(false);
  const [type, setType] = useState<'image/png' | 'image/jpeg'>('image/png');
  const [saving, setSaving] = useState<number | null>(null);
  const [more, setMore] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const phase = preparing || !info ? 'scene' : info.phase, run = preparing || working(info), done = phase === 'done';
  const canvas = shot?.view.canvas;
  useEffect(() => {
    const el = host.current;
    if (!el || !canvas) return;
    el.appendChild(canvas);
    return () => { if (canvas.parentNode === el) el.removeChild(canvas); };
  }, [canvas]);

  const aside = () => usePro.setState({ open: false });
  const close = async () => {
    if (series) { if (await confirmDialog('לעצור את הסדרה?', series.taken.length ? 'התמונה הנוכחית תיעצר. התמונות שכבר מוכנות יישארו, ואפשר יהיה לשמור אותן.' : 'התמונה הנוכחית תיעצר, ושאר התמונות לא ייווצרו.', 'עצירת הסדרה', true)) endSeries(true); return; }
    if (run && shot && info && info.worked > 5000 && !(await confirmDialog('לבטל את הרינדור?', 'מה שחושב עד עכשיו יימחק. אפשר גם ללחוץ "סיום עכשיו" ולקבל את התמונה כמו שהיא.', 'ביטול הרינדור', true))) return;
    if (done && !(await confirmDialog('לסגור את התמונה?', 'אם התמונה לא הורדה ולא נוספה לגיליון, היא תימחק.', 'סגירה'))) return;
    dropPro();
  };
  useAlone(series ? undefined : aside);

  const make = async (t: 'image/png' | 'image/jpeg') => {
    const { pictureFile } = await import('../../tracer/export');
    return pictureFile(shot!.job.pic, developOf(shot!.job, shot!.adjust), shot!.view.finalAids, t, shot!.dpi, setSaving);
  };
  const save = async () => {
    setSaving(0);
    try {
      const url = URL.createObjectURL(await make(type)), a = document.createElement('a');
      a.href = url; a.download = `${shot!.file}.${type === 'image/png' ? 'png' : 'jpg'}`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) { console.error(e); toast('לא הצלחנו ליצור את הקובץ. ייתכן שחסר זיכרון: סגרו לשוניות אחרות ונסו שוב.'); } finally { setSaving(null); }
  };
  const sheet = async () => {
    setSaving(0);
    let url = '';
    try { url = URL.createObjectURL(await make('image/jpeg')); await shot!.toSheet!(url); } catch (e) { console.error(e); toast('לא הצלחנו להוסיף את התמונה לגיליון.'); } finally { if (url) URL.revokeObjectURL(url); setSaving(null); }
  };

  const pct = Math.round((info?.progress ?? 0) * 100);
  return (
    <div className="pro-window" role="dialog" aria-modal="true" aria-label="רינדור מקצועי" data-phase={phase}>
      <div className={`pro-stage ${full ? 'full' : ''}`} onClick={() => shot && setFull((v) => !v)} title={shot ? (full ? 'לחיצה: התמונה כולה' : 'לחיצה: גודל מלא') : undefined}>
        <div ref={host} className="pro-canvas" />
        {(phase === 'scene' || phase === 'look') && <div className="pro-wait" role="status"><span className="pro-spin" aria-hidden="true" />{phase === 'scene' ? 'קורא את הפרויקט: צורות, חומרים, תאורה ונוף…' : 'מחשב תמונה ראשונה…'}</div>}
        {phase === 'failed' && <div className="pro-wait" role="alert">{info?.error.includes('memory') ? 'לא היה מספיק זיכרון פנוי לתמונה הזאת. סגרו לשוניות ותוכנות אחרות, או בחרו גודל קטן יותר, ונסו שוב.' : 'משהו השתבש בזמן הרינדור. אפשר לסגור ולנסות שוב.'}</div>}
      </div>
      <div className="pro-side">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2>{series ? <>תמונה <span className="val">{series.at + 1}</span> מתוך <span className="val">{series.names.length}</span></> : 'רינדור מקצועי'}</h2>
          <span className="row" style={{ gap: 4 }}>
            {phase !== 'failed' && !series && <button className="btn ghost sm" onClick={aside} title="הרינדור ממשיך ברקע בזמן העבודה על הפרויקט">{run ? 'המשך עבודה' : 'חזרה לפרויקט'}</button>}
            <button className="btn ghost icon sm" onClick={close} aria-label={series ? 'עצירת הסדרה' : 'סגירת הרינדור'}>{Icons.close}</button>
          </span>
        </div>
        {series && <b data-testid="series-name">{series.names[series.at]}</b>}
        {shot && <div className="small muted"><bdi className="val" dir="ltr">{shot.w}×{shot.h}</bdi> · איכות {FINAL[shot.level].label}{shot.dpi ? ` · ${shot.dpi} DPI` : ''}</div>}
        {phase !== 'failed' && <div className="pro-status">
          <div className="row" style={{ justifyContent: 'space-between' }}><b>{info?.paused ? 'בהשהיה' : PHASE[phase]}</b><span className="val">{pct}%</span></div>
          <progress max={100} value={pct} aria-label="התקדמות הרינדור" />
          <div className="small muted">
            {done ? <>הושלם ב־<span className="val">{clock(info!.worked)}</span></> : info && info.left > 0 ? <>נותרו {fmtSpan(info.left)}</> : 'מודד את מהירות המחשב…'}
            {info && info.spp > 0 && <> · <span className="val">{info.spp.toFixed(0)}</span> דגימות אור לפיקסל</>}
          </div>
          {run && shot && <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <button className="btn sm" onClick={() => (info?.paused ? shot.job.resume() : shot.job.pause())}>{info?.paused ? 'המשך' : 'השהיה'}</button>
            <button className="btn sm" disabled={phase !== 'render'} onClick={() => shot.job.finish()} title="מנקה את מה שכבר חושב ומסיים">סיום עכשיו</button>
            {!series && <button className="btn sm danger" onClick={close}>ביטול</button>}
          </div>}
        </div>}
        {series && <SeriesState s={series} info={info} close={close} />}
        {shot && !series && phase !== 'scene' && phase !== 'look' && phase !== 'failed' && <>
          <div className="pro-adjust">
            <div className="row" style={{ justifyContent: 'space-between' }}><b>כוונון התמונה</b><button className="btn ghost sm" onClick={() => setAdjust(shot.base)}>איפוס</button></div>
            {SLIDERS.slice(0, more ? undefined : 4).map((s) => (
              <label key={s.k} className="env-row" title={s.hint}><span>{s.label}</span>
                <input type="range" min={s.min} max={s.max} step={s.step} value={shot.adjust[s.k]} aria-label={`${s.label} בתמונה`} onChange={(e) => setAdjust({ [s.k]: Number(e.target.value) })} />
                <output>{s.show(shot.adjust[s.k])}</output>
              </label>
            ))}
            <button className="btn ghost sm" aria-expanded={more} onClick={() => setMore((v) => !v)}>{more ? 'פחות' : 'עוד כוונונים'}</button>
            <p className="small muted">הכוונון מיידי, בלי לחשב את התמונה מחדש.</p>
          </div>
          {done && <div className="pro-save">
            <div className="env-row"><span>קובץ</span><Seg value={type} options={[{ v: 'image/png' as const, label: 'PNG' }, { v: 'image/jpeg' as const, label: 'JPEG' }]} onChange={setType} ariaLabel="סוג הקובץ של הרינדור" /></div>
            <button className="btn primary" data-testid="pro-save" disabled={saving !== null} onClick={save}>{Icons.download} {saving !== null ? `יוצר קובץ… ${Math.round(saving * 100)}%` : 'הורדת התמונה'}</button>
            {shot.toSheet && <button className="btn" data-testid="pro-sheet" disabled={saving !== null} onClick={sheet}>{Icons.sheet} הוספה לגיליון ההגשה</button>}
          </div>}
        </>}
      </div>
    </div>
  );
}

/** How far a series is, and the pictures that are ready. */
function SeriesState({ s, info, close }: { s: Series; info: Info | null; close: () => void }) {
  const left = seriesLeft(s, info), more = s.names.length - s.at - 1;
  return (
    <>
      <div className="small muted" data-testid="series-left">{s.last ? 'הסדרה תיעצר אחרי התמונה הזאת.' : more ? <>{more === 1 ? 'אחריה עוד תמונה אחת' : <>אחריה עוד <span className="val">{more}</span> תמונות</>}{left !== null && left > 0 ? `, ${fmtSpan(left)} לכולן.` : '.'}</> : 'זו התמונה האחרונה.'}</div>
      {s.taken.length > 0 && <ul className="shots">{s.taken.map((t) => <li key={t.url}><div className="shot"><img src={t.small} alt="" /><span>{t.name}</span></div></li>)}</ul>}
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        {(more > 0 || s.last) && <button className="btn sm" aria-pressed={s.last} onClick={() => endSeries(false)}>{s.last ? 'להמשיך את הסדרה' : 'לעצור אחרי התמונה הזאת'}</button>}
        <button className="btn sm danger" onClick={close}>עצירת הסדרה</button>
      </div>
      <p className="small muted">אפשר לעבור לתוכנות אחרות ואפילו לעזוב את המחשב, אבל לא לסגור את הלשונית הזאת. כל תמונה שמוכנה נשמרת בצד עד הסוף.</p>
    </>
  );
}
