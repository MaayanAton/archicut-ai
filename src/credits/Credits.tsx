// 6.1: who made the works that the app uses, and under which licences.

import { useState } from 'react';
import { Dialog } from '../ui/common';
import { CREDITS } from './credits';

/** What happens to the work of whoever uses the app. Facts only: a change of what the app keeps or sends must change them too. */
export function PrivacyDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="פרטיות" onClose={onClose}>
      <ul className="credits" data-testid="privacy">
        <li><strong>הכול נשאר במכשיר</strong><span>הפרויקטים, התמונות, הסרטונים וההגדרות נשמרים רק בדפדפן של המכשיר הזה, ולא נשלחים לשום מקום.</span></li>
        <li><strong>אין חשבון ואין מעקב</strong><span>אין הרשמה, אין עוגיות, אין סטטיסטיקות שימוש ואין פרסומות.</span></li>
        <li><strong>קבצים שפותחים כאן</strong><span>תמונות, קובצי PDF וקובצי פרויקט נקראים ומעובדים רק בתוך הדפדפן.</span></li>
        <li><strong>האתר עצמו</strong><span>האתר מתארח ב־GitHub Pages, ו־GitHub שומרת את כתובת ה־IP של מי שנכנס אליו, לצורכי אבטחה (<a href="https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection" target="_blank" rel="noreferrer">הסבר באתר של GitHub</a>). בקובץ לעבודה בלי אינטרנט אין שום פנייה לרשת.</span></li>
        <li><strong>מחיקה וגיבוי</strong><span>מחיקת פרויקט מוחקת אותו מהמכשיר. ניקוי נתוני הדפדפן מוחק את כל הפרויקטים, ולכן כדאי ללחוץ מדי פעם על גיבוי כל הפרויקטים.</span></li>
      </ul>
    </Dialog>
  );
}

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
