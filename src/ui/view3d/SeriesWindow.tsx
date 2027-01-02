// 6.1: the pictures of a series, when all of them are ready: looked at one by one, and saved together or alone.

import { useState } from 'react';
import { fileSafe, zipOf } from '../../photo/zip';
import { confirmDialog, Seg, toast } from '../common';
import { Icons } from '../icons';
import { useAlone } from './alone';
import { fmtSize } from './proStore';
import { dropSeries, jpegOf, type Series } from './series';

type Kind = 'png' | 'jpg';

function hand(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function SeriesWindow({ s }: { s: Series }) {
  const [at, setAt] = useState(0), [kind, setKind] = useState<Kind>('png'), [busy, setBusy] = useState(''), [saved, setSaved] = useState(!s.taken.length);
  const t = s.taken[at], n = s.taken.length;
  const close = async () => {
    if (!saved && !(await confirmDialog('לסגור בלי לשמור?', 'התמונות עדיין לא הורדו למחשב. אחרי הסגירה הן יימחקו.', 'סגירה', true))) return;
    dropSeries();
  };
  useAlone(() => void close());
  const work = async (what: string, fn: () => Promise<void>) => {
    setBusy(what);
    try { await fn(); } catch (e) { console.error(e); toast('לא הצלחנו ליצור את הקובץ. ייתכן שחסר זיכרון: סגרו לשוניות אחרות ונסו שוב.'); } finally { setBusy(''); }
  };
  const one = () => work('one', async () => { hand(kind === 'png' ? t.blob : await jpegOf(t), `${fileSafe(t.file)}.${kind}`); if (n === 1) setSaved(true); });
  const all = () => work('all', async () => {
    const files: { name: string; blob: Blob }[] = [];
    for (const [i, x] of s.taken.entries()) files.push({ name: `${String(i + 1).padStart(2, '0')} ${fileSafe(x.file)}.${kind}`, blob: kind === 'png' ? x.blob : await jpegOf(x) });
    hand(await zipOf(files), `${fileSafe(s.title)}.zip`);
    setSaved(true);
  });
  return (
    <div className="pro-window series-window" role="dialog" aria-modal="true" aria-label="התמונות של הסדרה" data-phase="done">
      <div className="pro-stage">{t ? <img className="film-out" src={t.url} alt={t.name} data-testid="series-out" /> : <div className="pro-wait" role="alert">אף תמונה לא הושלמה.</div>}</div>
      <div className="pro-side">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2>{n === 1 ? 'תמונה אחת מוכנה' : n ? <><span className="val">{n}</span> תמונות מוכנות</> : 'הסדרה נעצרה'}</h2>
          <button className="btn ghost icon sm" onClick={() => void close()} aria-label="סגירת הסדרה">{Icons.close}</button>
        </div>
        {s.lost.length > 0 && <div className="notice warn">{Icons.warn}<span>לא הושלמו: {s.lost.join(', ')}. ייתכן שחסר זיכרון: סגרו לשוניות ותוכנות אחרות, או בחרו גודל קטן יותר.</span></div>}
        {t && <>
          <ul className="shots" aria-label="התמונות של הסדרה">{s.taken.map((x, i) => (
            <li key={x.url}><button className="shot" aria-pressed={i === at} title={x.name} onClick={() => setAt(i)}><img src={x.small} alt="" draggable={false} /><span>{x.name}</span></button></li>
          ))}</ul>
          <div className="small muted"><bdi className="val" dir="ltr">{t.w}×{t.h}</bdi>{t.dpi ? ` · ${t.dpi} DPI` : ''} · <bdi dir="ltr">{fmtSize(t.blob.size)}</bdi></div>
          <div className="pro-save">
            <div className="env-row"><span>קבצים</span><Seg value={kind} options={[{ v: 'png' as const, label: 'PNG' }, { v: 'jpg' as const, label: 'JPEG' }]} onChange={setKind} ariaLabel="סוג הקבצים של הסדרה" /></div>
            {n > 1 && <button className="btn primary" data-testid="series-zip" disabled={!!busy} onClick={() => void all()}>{Icons.download} {busy === 'all' ? 'אורז את התמונות…' : n === 2 ? 'הורדת שתי התמונות (ZIP)' : `הורדת כל ${n} התמונות (ZIP)`}</button>}
            <button className={`btn ${n > 1 ? '' : 'primary'}`} data-testid="series-save" disabled={!!busy} onClick={() => void one()}>{Icons.download} הורדת התמונה הזאת</button>
            {s.toSheet && <button className="btn" data-testid="series-sheet" disabled={!!busy} onClick={() => void work('sheet', () => s.toSheet!(t.url))}>{Icons.sheet} הוספה לגיליון ההגשה</button>}
            <p className="small muted">קובץ ZIP מחזיק את כל התמונות יחד. ב־Windows: קליק ימני עליו ואז "חלץ הכול".</p>
          </div>
        </>}
      </div>
    </div>
  );
}
