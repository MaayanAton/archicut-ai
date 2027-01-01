// 6.1: a rectangular plot by what is usually known: how far its edges are from the house on each side.

import { useState } from 'react';
import { type Vec2, v2 } from '../../geometry/vec';
import { fmtArea, fmtM } from '../../site/units';
import { Dialog } from '../common';
import { MField } from '../site/fields';

const span = (pts: Vec2[]) => ({ x0: Math.min(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), x1: Math.max(...pts.map((p) => p.x)), y1: Math.max(...pts.map((p) => p.y)) });
type Side = 'down' | 'up' | 'right' | 'left';
const SIDES: { k: Side; label: string }[] = [{ k: 'up', label: 'למעלה' }, { k: 'down', label: 'למטה' }, { k: 'right', label: 'מימין' }, { k: 'left', label: 'משמאל' }];

/** house: its outlines on the ground; lot: the plot as it is now. */
export function PlotDialog({ house, lot, onClose, onSave }: { house: Vec2[][]; lot: Vec2[]; onClose: () => void; onSave: (lot: Vec2[]) => void }) {
  const h = span(house.flat().length ? house.flat() : [v2(0, 0)]);
  const [far, setFar] = useState<Record<Side, number | null>>(() => {
    const p = span(lot.length ? lot : house.flat()), m = (v: number) => Math.max(0, Math.round(v / 100) * 100);
    return { up: m(p.y1 - h.y1), down: m(h.y0 - p.y0), right: m(p.x1 - h.x1), left: m(h.x0 - p.x0) };
  });
  const ok = SIDES.every(({ k }) => far[k] !== null), w = h.x1 - h.x0 + (far.left ?? 0) + (far.right ?? 0), dp = h.y1 - h.y0 + (far.up ?? 0) + (far.down ?? 0);
  return (
    <Dialog title="מגרש לפי מרחקים מהבית" onClose={onClose}>
      <p style={{ margin: 0 }} className="small">מה המרחק מהבית עד גבול המגרש בכל צד? הצדדים הם כמו בתוכנית.</p>
      <div className="grid2">
        {SIDES.map(({ k, label }) => <MField key={k} label={label} value={far[k]} min={0} onChange={(v) => setFar((f) => ({ ...f, [k]: v }))} />)}
      </div>
      {ok && <div className="small">המגרש: {fmtM(w)} על {fmtM(dp)}, שטח {fmtArea(w * dp)}</div>}
      <div className="btns">
        <button className="btn primary" disabled={!ok || w < 1000 || dp < 1000} onClick={() => onSave([v2(h.x0 - far.left!, h.y0 - far.down!), v2(h.x1 + far.right!, h.y0 - far.down!), v2(h.x1 + far.right!, h.y1 + far.up!), v2(h.x0 - far.left!, h.y1 + far.up!)])}>קביעת המגרש</button>
        <button className="btn" onClick={onClose}>ביטול</button>
      </div>
    </Dialog>
  );
}
