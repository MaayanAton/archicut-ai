// 6.1: who made the works that the app uses, and under which licences.

import { useState } from 'react';
import { Dialog } from '../ui/common';
import { CREDITS } from './credits';

export function CreditsDialog({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <Dialog title="קרדיטים ורישיונות" onClose={onClose}>
      <p className="small muted">ArchiCut AI משתמשת ביצירות ובספריות קוד פתוח של אחרים, לפי הרישיונות שלהן. תודה ליוצרות וליוצרים.</p>
      <ul className="credits" data-testid="credits">
        {CREDITS.map((c) => (
          <li key={c.name}><strong dir="ltr">{c.name}</strong><span>{c.use}</span><span className="small muted" dir="ltr">{c.by} · {c.licenceUrl ? <a href={c.licenceUrl} target="_blank" rel="noreferrer">{c.licence}</a> : c.licence} · <a href={c.url} target="_blank" rel="noreferrer">{c.url.replace(/^https:\/\//, '')}</a></span></li>
        ))}
      </ul>
      {text === null ? <button className="btn sm" onClick={() => void import('./licences.txt?raw').then((m) => setText(m.default))}>נוסחי הרישיונות המלאים</button> : <pre className="licences" dir="ltr" tabIndex={0}>{text}</pre>}
    </Dialog>
  );
}
