// 6.1: how a fence, a railing, a gate or the stones of a stepping path look, and the coping of a garden wall. The size of the element stays the same.

import type { SiteElement } from '../../site/types';
import { Check, Seg } from '../common';

/** The looks that the 3D view and the final render draw (town/yardMesh.ts), by the number kept in `style`. */
const LOOKS: Record<string, string[]> = {
  fence: ['סורג אנכי', 'שלבים אופקיים', 'אטומה'],
  'fence-wood': ['לוחות לרוחב', 'לוחות לגובה', 'כלונסאות'],
  railing: ['סורג אנכי', 'כבלים אופקיים'],
  gate: ['סורג מתכת', 'לוחות עץ'],
  'path-stepping': ['לוחות ישרים', 'אבן טבעית', 'עיגולים'],
};

export function FencePanel({ e, upd }: { e: SiteElement; upd: (fn: (e: SiteElement) => SiteElement, record?: boolean) => void }) {
  const looks = LOOKS[e.kind], wall = e.kind === 'wall' || e.kind === 'retaining-wall';
  const set = (key: 'style' | 'cap', v: number) => upd((x) => { const { [key]: _was, ...rest } = x.params; void _was; return { ...x, params: v ? { ...rest, [key]: v } : rest }; });
  if (looks) return <div className="field"><span>מראה</span><Seg value={Math.round(e.params.style ?? 0)} options={looks.map((label, v) => ({ v, label }))} onChange={(v) => set('style', v)} ariaLabel="מראה" /></div>;
  return wall ? <Check checked={(e.params.cap ?? 0) > 0} onChange={(v) => set('cap', v ? 1 : 0)}>נדבך ראש מאבן</Check> : null;
}
