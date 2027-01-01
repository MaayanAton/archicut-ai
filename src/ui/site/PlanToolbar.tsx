// The tools of a site plan: selection, a few kinds to draw at once, measuring and a section line.

import { Dialog } from '../common';
import { Icons } from '../icons';
import { useSiteUi } from './siteUi';

export interface QuickKind { kind: string; label: string; icon: keyof typeof Icons }

export const SITE_QUICK: QuickKind[] = [
  { kind: 'path', label: 'שביל', icon: 'line' },
  { kind: 'lawn', label: 'מדשאה', icon: 'polygon' },
  { kind: 'plaza', label: 'רחבה', icon: 'rect' },
  { kind: 'tree-round', label: 'עץ', icon: 'tree' },
  { kind: 'bench', label: 'ספסל', icon: 'rect' },
  { kind: 'wall', label: 'קיר', icon: 'line' },
  { kind: 'zone', label: 'אזור', icon: 'polygon' },
  { kind: 'text', label: 'טקסט', icon: 'text' },
];

export function PlanToolbar({ quick = SITE_QUICK, sections = true }: { quick?: QuickKind[]; /** Can section lines be drawn here? */ sections?: boolean }) {
  const tool = useSiteUi((s) => s.tool);
  const set = useSiteUi((s) => s.setTool);
  return (
    <div className="toolbar" role="toolbar" aria-label="כלי תוכנית">
      <button className={`tool ${tool.t === 'select' ? 'on' : ''}`} aria-pressed={tool.t === 'select'} onClick={() => set({ t: 'select' })}>{Icons.select}בחירה</button>
      <span className="tool-sep" />
      {quick.map((q) => (
        <button key={q.kind} className={`tool ${tool.t === 'place' && tool.kind === q.kind ? 'on' : ''}`} aria-pressed={tool.t === 'place' && tool.kind === q.kind} onClick={() => set({ t: 'place', kind: q.kind })}>{Icons[q.icon]}{q.label}</button>
      ))}
      <span className="tool-sep" />
      <button className={`tool ${tool.t === 'measure' ? 'on' : ''}`} aria-pressed={tool.t === 'measure'} title="מרחקים, שטחים, זוויות, שיפועים ומידות של פריטים (M)" onClick={() => set({ t: 'measure', kind: tool.t === 'measure' && tool.kind ? tool.kind : 'dist' })}>{Icons.ruler}מדידות</button>
      {sections && <button className={`tool ${tool.t === 'section' ? 'on' : ''}`} aria-pressed={tool.t === 'section'} onClick={() => set({ t: 'section' })}>{Icons.section}קו חתך</button>}
    </div>
  );
}

/** walk: can the keys also move a walker in the 3D view here? */
export function SiteShortcuts({ onClose, walk = true }: { onClose: () => void; walk?: boolean }) {
  const rows: [string, string][] = [
    ['V', 'כלי בחירה'], ['M', 'מדידות'], ['Esc', 'ביטול השרטוט / סיום הכלי / ביטול הבחירה'], ['Enter', 'סיום שביל, קיר או שטח'],
    ['Backspace', 'מחיקת הנקודה האחרונה בזמן שרטוט'], ['Delete', 'מחיקת הבחירה'], ['Ctrl+D', 'שכפול'], ['Ctrl+A', 'בחירת הכול'],
    ['R / Shift+R', 'סיבוב 15° / ‎-15°'], ['חיצים', 'הזזה במשבצת (עם Shift: פי 10)'], ['Shift+לחיצה', 'הוספה לבחירה'], ['Alt בזמן גרירה', 'בלי הצמדה'],
    ['Ctrl+Z / Ctrl+Y', 'ביטול / שחזור'], ...(walk ? [['W A S D, חיצים', 'הליכה במצב סיור'] as [string, string]] : []),
  ];
  return (
    <Dialog title="קיצורי מקלדת" onClose={onClose}>
      <table className="area-table"><tbody>{rows.map(([k, v]) => <tr key={k}><td className="num"><kbd>{k}</kbd></td><td>{v}</td></tr>)}</tbody></table>
    </Dialog>
  );
}
