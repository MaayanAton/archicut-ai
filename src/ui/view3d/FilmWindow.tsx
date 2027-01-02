// 6.1: the window of a film that is being recorded: the pictures as they are made, how long it still takes, and at the
// end the film itself, to watch and to keep. The rest of the app waits: it is the view that draws the film.

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Over } from '../../film/paint';
import type { Film } from '../../film/plan';
import { FILM_LEVELS, type FilmFile, type FilmLevel, type Progress, record } from '../../film/record';
import { confirmDialog } from '../common';
import { Icons } from '../icons';
import { useAlone } from './alone';
import { stayAwake } from './awake';
import { clock } from './FilmPanel';
import type { FilmHost } from './filmHost';
import { fmtSize, fmtSpan } from './proStore';

export interface FilmJob { film: Film; host: FilmHost; over: Over; w: number; h: number; fps: number; level: FilmLevel; /** Of the file, without its ending. */ name: string }

type Phase = 'ready' | 'film' | 'done' | 'failed';

export function FilmWindow({ job, onClose }: { job: FilmJob; onClose: () => void }) {
  const [phase, setPhase] = useState<Phase>('ready');
  const [p, setP] = useState<Progress>({ done: 0, of: 1, left: 0 });
  const [out, setOut] = useState<(FilmFile & { url: string }) | null>(null);
  const [error, setError] = useState('');
  const pane = useRef<HTMLDivElement>(null), wish = useRef<'go' | 'cancel' | 'finish'>('go'), saved = useRef(false), shut = useRef(onClose);
  shut.current = onClose;
  const running = phase === 'ready' || phase === 'film';

  useEffect(() => {
    const canvas = document.createElement('canvas'), box = pane.current!;
    let off = false, url = '', awake: (() => void) | null = null, told = 0;
    wish.current = 'go';
    box.appendChild(canvas);
    void (async () => {
      const { film, host, over, w, h, fps, level } = job;
      try {
        awake = await stayAwake();
        await host.finest(FILM_LEVELS[level].mode);
        if (off) return;
        const file = await record({
          film, stage: host, over, w, h, fps, level, canvas, wish: () => (off ? 'cancel' : wish.current),
          tell: (x) => { if (x.done < 3 || x.done === x.of || performance.now() - told > 250) { told = performance.now(); setPhase('film'); setP(x); } },
        });
        if (off) return;
        if (!file) { shut.current(); return; }
        url = URL.createObjectURL(file.blob);
        setOut({ ...file, url }); setPhase('done');
      } catch (e) {
        if (!off) { console.error(e); setError(String(e)); setPhase('failed'); }
      } finally {
        awake?.();
        void host.finest(null);
        host.hour(null);
        host.draw();
      }
    })();
    return () => { off = true; canvas.remove(); if (url) setTimeout(() => URL.revokeObjectURL(url), 1000); };
  }, [job]);

  useAlone();
  // Closing the browser's tab would lose the film.
  useEffect(() => {
    if (!running) return;
    const ask = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [running]);

  const close = async () => {
    if (phase === 'film' && p.done > 60 && !(await confirmDialog('לעצור את יצירת הסרטון?', 'מה שצולם עד עכשיו יימחק. אפשר גם ללחוץ "סיום עכשיו" ולקבל סרטון עד לנקודה הזאת.', 'עצירה', true))) return;
    if (phase === 'done' && !saved.current && !(await confirmDialog('לסגור בלי לשמור?', 'הסרטון עדיין לא הורד למחשב. אחרי הסגירה הוא יימחק.', 'סגירה', true))) return;
    if (running) wish.current = 'cancel';
    if (!running || phase === 'ready') onClose();
  };
  const pct = phase === 'done' ? 100 : Math.floor((p.done / p.of) * 100), heads = { ready: 'מכין את הצילום: חומרים, צללים ואור…', film: 'מצלם את הסרטון', done: 'הסרטון מוכן', failed: 'הסרטון לא נוצר' };
  return createPortal(
    <div className="pro-window film-window" role="dialog" aria-modal="true" aria-label="יצירת סרטון" data-phase={phase}>
      <div className="pro-stage">
        <div ref={pane} className="pro-canvas" style={{ display: phase === 'done' || phase === 'ready' ? 'none' : undefined }} />
        {out && <video className="film-out" src={out.url} controls autoPlay muted loop playsInline data-testid="film-out" />}
        {phase === 'ready' && <div className="pro-wait" role="status"><span className="pro-spin" aria-hidden="true" />{heads.ready}</div>}
        {phase === 'failed' && <div className="pro-wait" role="alert">{/memory|context|allocation/i.test(error) ? 'הכרטיס הגרפי נעצר באמצע, כנראה מחוסר זיכרון. סגרו לשוניות ותוכנות אחרות, או בחרו גודל או איכות נמוכים יותר, ונסו שוב.' : 'לא הצלחנו ליצור את הסרטון בדפדפן הזה. נסו גודל קטן יותר, או Google Chrome מעודכן.'}</div>}
      </div>
      <div className="pro-side">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2>יצירת סרטון</h2>
          <button className="btn ghost icon sm" onClick={() => void close()} aria-label="סגירת הסרטון">{Icons.close}</button>
        </div>
        <div className="small muted"><bdi className="val" dir="ltr">{job.w}×{job.h}</bdi> · איכות {FILM_LEVELS[job.level].label} · {job.fps} תמונות בשנייה</div>
        {phase !== 'failed' && <div className="pro-status">
          <div className="row" style={{ justifyContent: 'space-between' }}><b>{heads[phase]}</b><span className="val">{pct}%</span></div>
          <progress max={100} value={pct} aria-label="התקדמות הסרטון" />
          <div className="small muted">
            {out ? <>אורך <span className="val">{clock(out.seconds)}</span> · <bdi dir="ltr">{fmtSize(out.blob.size)}</bdi> · נוצר ב־<span className="val">{clock(out.ms / 1000)}</span></>
              : phase === 'film' ? <>תמונה <span className="val" data-testid="film-done">{p.done}</span> מתוך <span className="val">{p.of}</span>{p.left > 0 && <> · נותרו {fmtSpan(p.left).replace(/^כ־/, '')}</>}</> : 'זה לוקח כמה שניות.'}
          </div>
          {phase === 'film' && <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <button className="btn sm" disabled={p.done < 30} onClick={() => { wish.current = 'finish'; }} title="סרטון ממה שכבר צולם">סיום עכשיו</button>
            <button className="btn sm danger" onClick={() => void close()}>ביטול</button>
          </div>}
        </div>}
        {running && <p className="small muted">כל תמונה מחושבת בנפרד, ולכן הסרטון יהיה חלק גם אם המחשב איטי. אפשר לעבור לחלון אחר בינתיים, אבל לא לסגור את הלשונית הזאת.</p>}
        {out && <div className="pro-save">
          <a className="btn primary" href={out.url} download={`${job.name}.${out.ext}`} data-testid="film-save" onClick={() => { saved.current = true; }}>{Icons.download} הורדת הסרטון ({out.ext.toUpperCase()})</a>
          <p className="small muted">הקובץ נשמר בתיקיית ההורדות. הוא נפתח בכל נגן, במצגת ובטלפון.</p>
        </div>}
      </div>
    </div>, document.body);
}
