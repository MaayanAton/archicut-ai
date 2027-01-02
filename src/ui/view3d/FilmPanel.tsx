// 6.1: the film tab of the studio. A film of the project is there at once: it plays in the view, its stops can be
// changed, and it is recorded picture by picture into an MP4 file (film/record.ts).

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { FilmData, FilmStop, SavedCamera } from '../../building/types';
import { STAY } from '../../film/data';
import type { Film, Join } from '../../film/plan';
import { FILM_LEVELS, filmBytes, filmTime, type FilmLevel } from '../../film/record';
import { filmOf, type FilmSource, stopName, stopsOf } from '../../film/source';
import { Check, Seg } from '../common';
import { Icons } from '../icons';
import { typing } from '../keys';
import { type FilmJob, FilmWindow } from './FilmWindow';
import type { FilmHost } from './filmHost';
import { FilmPlayer } from './filmPlayer';
import { fmtSpan } from './proStore';

export const clock = (s: number) => { const t = Math.max(0, Math.round(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
export const fmtSize = (b: number) => (b < 1e6 ? `${Math.max(1, Math.round(b / 1e3))} KB` : b < 1e9 ? `${Math.round(b / 1e6)} MB` : `${(b / 1e9).toFixed(1)} GB`);

const JOINS: Record<Join, string> = { walk: 'בהליכה', fly: 'במעוף', melt: 'במעבר רך' };
const SIZES = [{ v: 1280, label: '720p' }, { v: 1920, label: '1080p' }, { v: 3840, label: '4K' }];
type Shape = 'wide' | 'tall' | 'square';
const SHAPES: { v: Shape; label: string; a: number }[] = [{ v: 'wide', label: 'לרוחב 16:9 (מסך, מצגת)', a: 16 / 9 }, { v: 'tall', label: 'לאורך 9:16 (טלפון)', a: 9 / 16 }, { v: 'square', label: 'ריבוע', a: 1 }];
const LEVELS: FilmLevel[] = ['low', 'medium', 'high', 'ultra'];
const SPEEDS = { min: 0.5, max: 2.6, usual: 1.2 };

/** Size of the film's picture, px. */
export function filmSize(long: number, shape: Shape): { w: number; h: number } { const short = Math.round((long * 9) / 16 / 2) * 2; return shape === 'wide' ? { w: long, h: short } : shape === 'tall' ? { w: short, h: long } : { w: short, h: short }; }

/** What was chosen for the file the last time (until the page is closed). */
const last = { size: 1920, shape: 'wide' as Shape, level: 'medium' as FilmLevel, fps: 30 };

/** A moment at stop i of the list (undefined: the film does not get there). */
const momentOf = (f: Film, i: number) => { const s = f.stops.find((x) => x.id === `${i}`); return s && Math.min(f.end, s.from + Math.min(0.9, (s.to - s.from) / 2)); };
/** Where a moment of a film is after its speed or its pauses were changed: as far between the same two stops. */
function sameMoment(old: Film, f: Film, t: number): number {
  if (old.stops.length !== f.stops.length) return t;
  const from = (x: Film, i: number) => (i >= x.stops.length ? x.end : x.stops[i].from), i = Math.max(0, old.stops.findLastIndex((s) => s.from <= t)), a = from(old, i), b = from(old, i + 1), c = from(f, i);
  return c + (b > a ? (t - a) / (b - a) : 0) * (from(f, i + 1) - c);
}

export interface FilmProps {
  host: FilmHost; name: string;
  film: FilmData | undefined; cams: SavedCamera[];
  setFilm: (f: FilmData | undefined, record?: boolean) => void;
  /** Another one: what can be filmed has changed. */
  stamp: unknown;
  eye: number; night: number;
}

/** head: the studio's own title and tabs. */
export function FilmPanel({ host, name, film, cams, setFilm, stamp, eye, night, head }: FilmProps & { head: ReactNode }) {
  const sheet = useRef<HTMLCanvasElement>(null), panel = useRef<HTMLDivElement>(null), bar = useRef<HTMLDivElement>(null), player = useRef<FilmPlayer | null>(null);
  const [src, setSrc] = useState<FilmSource | null>(null);
  const [now, setNow] = useState({ t: 0, playing: false, x: 0, y: 0 });
  const [file, setFile] = useState(last);
  const [job, setJob] = useState<FilmJob | null>(null);
  const size = filmSize(file.size, file.shape), aspect = SHAPES.find((s) => s.v === file.shape)!.a;
  const choose = (p: Partial<typeof last>) => setFile((f) => Object.assign(last, { ...f, ...p }) && { ...f, ...p });

  // The view belongs to the film while this tab is open.
  useEffect(() => {
    const p = (player.current = new FilmPlayer(host, sheet.current!));
    p.beside = { panel: panel.current, bar: bar.current };
    host.begin();
    p.tell = () => { const b = p.box; setNow({ t: p.t, playing: p.playing, x: b.x + b.w / 2, y: b.y + b.h / 2 }); };
    const ro = new ResizeObserver(() => { if (!host.eng.busy) p.seek(p.t); });
    ro.observe(sheet.current!);
    return () => { ro.disconnect(); p.close(); player.current = null; host.end(); };
  }, [host]);
  // (A large house takes a moment: the panel is there first.)
  useEffect(() => { const t = setTimeout(() => setSrc(host.source()), 30); return () => clearTimeout(t); }, [host, stamp]);
  useEffect(() => { host.aspect = aspect; player.current?.seek(player.current.t); }, [host, aspect]);

  const list = useMemo(() => (src ? stopsOf(film, src, cams) : []), [src, film, cams]);
  const made: Film | null = useMemo(() => (src ? filmOf(film, list, src, cams, { eye, night }) : null), [src, film, list, cams, eye, night]);
  const over = useMemo(() => ({ title: film?.title, under: film?.under }), [film?.title, film?.under]);
  /** The stop that was just changed: the film goes on showing it, wherever it is now. */
  const aim = useRef<number | null>(null), shown = useRef<Film | null>(null);
  useEffect(() => {
    const p = player.current, old = shown.current;
    if (!p || !made) return;
    p.over = over;
    const to = aim.current;
    aim.current = null; shown.current = made;
    p.show(made, to !== null ? momentOf(made, to) ?? p.t : old && old !== made ? sameMoment(old, made, p.t) : p.t);
  }, [made, over]);

  const plan = film?.plan === 'own' && !film.stops ? 'short' : film?.plan ?? 'short', at = made?.stops.length ? made.stops[Math.max(0, made.at(now.t).stop)] : undefined, active = at ? Number(at.id) : -1;
  const put = (p: Partial<FilmData>, record = false) => { const f = { ...film, ...p }; for (const k of Object.keys(f) as (keyof FilmData)[]) if (f[k] === undefined) delete f[k]; setFilm(Object.keys(f).length ? f : undefined, record); };
  const edit = (stops: FilmStop[], at: number) => { player.current?.pause(); aim.current = Math.min(stops.length - 1, at); put({ plan: 'own', stops }, true); };
  const change = (i: number, p: Partial<FilmStop>) => edit(list.map((s, j) => { if (j !== i) return s; const n = { ...s, ...p }; if (!n.join) delete n.join; return n; }), i);
  const go = (i: number) => { const t = made && momentOf(made, i); player.current?.pause(); if (typeof t === 'number') player.current?.seek(t); };
  const add = (v: string) => {
    const [k, id] = v.split('|') as [FilmStop['k'], string], stop: FilmStop = { k, ...(id ? { id } : {}), stay: STAY[k] }, i = active < 0 ? list.length : active + 1;
    edit([...list.slice(0, i), stop, ...list.slice(i)], i);
  };

  // Space plays and stops, as in every player.
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.code !== 'Space' || typing(e) || job || (e.target as HTMLElement).closest?.('button, a, summary, select')) return; e.preventDefault(); const p = player.current; if (p) { if (p.playing) p.pause(); else p.play(); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [job]);

  const record = () => {
    if (!made?.end) return;
    player.current?.pause();
    setJob({ film: made, host, over, ...size, fps: file.fps, level: file.level, name: `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'ArchiCut'} - סרטון` });
  };
  const end = made?.end ?? 0, time = filmTime(file.level, size.w * size.h, Math.round(end * file.fps)), toggle = () => { const p = player.current; if (p?.playing) p.pause(); else p?.play(); };
  const many = cams.filter((c) => !/ללא גג/.test(c.name)).length, hours = new Set(list.flatMap((s) => (s.k === 'cam' ? cams.find((c) => c.id === s.id)?.hour ?? [] : [])).map((h) => h.toFixed(1))).size > 1;
  return (
    <>
      <canvas ref={sheet} className="film-sheet" aria-hidden="true" onClick={toggle} />
      {!now.playing && !job && end > 0 && <button className="film-play" style={{ left: now.x, top: now.y }} onClick={toggle} aria-label="הפעלת התצוגה המקדימה" data-testid="film-play">{PLAY}</button>}
      <div className="film-bar" data-testid="film-bar" ref={bar}>
        <button className="btn ghost icon sm" onClick={toggle} disabled={!end} aria-label={now.playing ? 'השהיית הסרטון' : 'הפעלת הסרטון'}>{now.playing ? PAUSE : PLAY}</button>
        <input type="range" min={0} max={Math.max(0.1, end)} step={0.05} value={Math.min(now.t, end)} aria-label="מקום בסרטון" onChange={(e) => { player.current?.pause(); player.current?.seek(Number(e.target.value)); }} />
        <output className="num" data-testid="film-time">{clock(now.t)} / {clock(end)}</output>
      </div>
      <div className="env-panel studio-panel film-panel" role="dialog" ref={panel} aria-label="סטודיו להדמיה">
      {head}
      <p className="small muted">הסרטון נוצר מהפרויקט עצמו. הפעילו אותו, שנו מה שרוצים, ולחצו "יצירת הסרטון".</p>
      <Seg value={plan} options={[{ v: 'short' as const, label: 'קצר' }, { v: 'full' as const, label: 'סיור מלא' }, ...(many > 1 || plan === 'cams' ? [{ v: 'cams' as const, label: 'המבטים שלי' }] : []), ...(film?.stops ? [{ v: 'own' as const, label: 'בבחירתי' }] : [])]} onChange={(v) => { player.current?.pause(); player.current?.seek(0); put({ plan: v === 'short' ? undefined : v }); }} ariaLabel="מסלול הסרטון" />
      {!made && <div className="studio-busy" role="status"><span className="pro-spin" aria-hidden="true" />מכין את המסלול…</div>}
      {made && !made.stops.length && <p className="small muted">אין עדיין מה לצלם. ציירו חדר, או הוסיפו תחנה למסלול.</p>}
      {made && <ol className="film-stops" aria-label="תחנות הסרטון">
        {list.map((s, i) => {
          const f = made.stops.findIndex((x) => x.id === `${i}`), n = stopName(s, src!, cams), on = i === active;
          return (
            <li key={`${i}|${s.k}|${s.id ?? ''}`} className={on ? 'on' : ''}>
              <button className="film-stop" onClick={() => go(i)} aria-current={on}>
                <b>{n || 'כבר לא בפרויקט'}</b><small>{f > 0 ? JOINS[made.joins[f - 1]] : f === 0 ? 'ההתחלה' : n ? 'אין משם מבט' : ''}</small><span className="num">{f >= 0 ? clock(made.stops[f].from) : ''}</span>
              </button>
              {on && <div className="film-acts">
                <button className="btn ghost icon sm" disabled={!i} onClick={() => edit(list.map((x, j) => (j === i - 1 ? list[i] : j === i ? list[i - 1] : x)), i - 1)} aria-label={`הקדמת ${n}`} title="מוקדם יותר">{UP}</button>
                <button className="btn ghost icon sm" disabled={i === list.length - 1} onClick={() => edit(list.map((x, j) => (j === i + 1 ? list[i] : j === i ? list[i + 1] : x)), i + 1)} aria-label={`דחיית ${n}`} title="מאוחר יותר">{DOWN}</button>
                <label className="film-stay" title="כמה זמן נשארים כאן">{s.k === 'round' ? 'משך' : 'שהייה'}<input className="input num" type="number" min={s.k === 'round' ? 8 : 0} max={60} step={0.5} value={s.stay ?? STAY[s.k]} aria-label={`שניות ב${n}`} onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) change(i, { stay: Math.min(60, Math.max(0, v)) }); }} />שנ׳</label>
                {i > 0 && <label className="check film-melt" title="התמונה הקודמת נמסה אל הבאה, בלי הליכה ובלי מעוף"><input type="checkbox" checked={s.join === 'melt'} onChange={(e) => change(i, { join: e.target.checked ? 'melt' : undefined })} /><span>מעבר רך</span></label>}
                <button className="btn ghost icon sm" onClick={() => edit(list.filter((_, j) => j !== i), i)} aria-label={`הסרת ${n} מהסרטון`} title="הסרה">{Icons.trash}</button>
              </div>}
            </li>
          );
        })}
      </ol>}
      {src && <select className="input" value="" onChange={(e) => e.target.value && add(e.target.value)} aria-label="הוספת תחנה לסרטון">
        <option value="">+ הוספת תחנה…</option>
        {src.whole && <optgroup label="מהאוויר"><option value="air">מבט מלמעלה</option><option value="round">הקפה מסביב</option></optgroup>}
        {src.places.map((p) => <optgroup key={p.name} label={p.name}>{p.list.map((g) => <option key={g.id} value={`goal|${g.id}`}>{g.name}</option>)}</optgroup>)}
        {!!cams.length && <optgroup label="מבטים שמורים">{cams.map((c) => <option key={c.id} value={`cam|${c.id}`}>{c.name}</option>)}</optgroup>}
      </select>}

      <div className="env-row"><span>מהירות</span><input type="range" min={SPEEDS.min} max={SPEEDS.max} step={0.1} value={film?.speed ?? SPEEDS.usual} aria-label="מהירות התנועה בסרטון" onChange={(e) => { const v = Number(e.target.value); put({ speed: v === SPEEDS.usual ? undefined : v }); }} /><output>{(film?.speed ?? SPEEDS.usual).toFixed(1)} מ׳/שנ׳</output></div>
      <div className="env-row two"><span>עצירות</span><select className="input" value={film?.pause ?? 'usual'} onChange={(e) => put({ pause: e.target.value === 'usual' ? undefined : (e.target.value as FilmData['pause']) })} aria-label="אורך העצירות בסרטון"><option value="none">בלי עצירות, תנועה רצופה</option><option value="short">קצרות</option><option value="usual">רגילות</option><option value="long">ארוכות</option></select></div>
      <Check checked={film?.names !== false} onChange={(v) => put({ names: v ? undefined : false })}>שמות המקומות בסרטון</Check>
      <Check checked={film?.title !== undefined} onChange={(v) => { put(v ? { title: name } : { title: undefined, under: undefined }); player.current?.seek(v ? 1.5 : 0); }}>כותרת פתיחה</Check>
      {film?.title !== undefined && <>
        <input className="input" value={film.title} maxLength={80} aria-label="כותרת הסרטון" placeholder="שם הפרויקט" onChange={(e) => put({ title: e.target.value })} onFocus={() => player.current?.seek(1.5)} />
        <input className="input" value={film.under ?? ''} maxLength={80} aria-label="שורה שנייה בכותרת" placeholder="שורה שנייה, למשל: שם וקורס (לא חובה)" onChange={(e) => put({ under: e.target.value || undefined })} onFocus={() => player.current?.seek(1.5)} />
      </>}
      {hours && <Check checked={film?.hours !== false} onChange={(v) => put({ hours: v ? undefined : false })}>השעה משתנה לפי המבטים השמורים</Check>}

      <h4 className="studio-h">הקובץ</h4>
      <div className="env-row two"><span>איכות</span><Seg value={file.level} options={LEVELS.map((l) => ({ v: l, label: FILM_LEVELS[l].label }))} onChange={(level) => choose({ level })} ariaLabel="איכות הסרטון" /></div>
      <p className="small muted">{FILM_LEVELS[file.level].hint}</p>
      <div className="env-row two"><span>גודל</span><Seg value={file.size} options={SIZES} onChange={(v) => choose({ size: v })} ariaLabel="גודל הסרטון" /></div>
      <details>
        <summary className="small">צורה ותמונות בשנייה</summary>
        <div className="env-row two"><span>צורה</span><select className="input" value={file.shape} onChange={(e) => choose({ shape: e.target.value as Shape })} aria-label="צורת הסרטון">{SHAPES.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}</select></div>
        <div className="env-row two"><span>תמונות בשנייה</span><Seg value={file.fps} options={[{ v: 24, label: '24' }, { v: 30, label: '30' }, { v: 60, label: '60' }]} onChange={(v) => choose({ fps: v })} ariaLabel="תמונות בשנייה" /></div>
      </details>
      <p className="small" data-testid="film-plan">אורך <b className="num">{clock(end)}</b> · <bdi dir="ltr">{size.w}×{size.h}</bdi> · כ־<bdi dir="ltr">{fmtSize(filmBytes(size.w, size.h, file.fps, end, file.level))}</bdi>. {time ? `במחשב הזה ${fmtSpan(time)}.` : 'הזמן המשוער יוצג אחרי כמה תמונות.'}</p>
      <button className="btn primary" data-testid="film-start" disabled={!end || !!job} onClick={record}>{Icons.film} יצירת הסרטון</button>
      </div>
      {job && <FilmWindow job={job} onClose={() => { setJob(null); player.current?.show(made); }} />}
    </>
  );
}

const glyph = (d: ReactNode, fill = true) => <svg width="20" height="20" viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke={fill ? 'none' : 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const PLAY = glyph(<path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8a.8.8 0 0 0-1.2.7z" />), PAUSE = glyph(<><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></>);
const UP = glyph(<path d="M6 15l6-6 6 6" />, false), DOWN = glyph(<path d="M6 9l6 6 6-6" />, false);
