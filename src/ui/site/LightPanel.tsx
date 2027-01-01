// 6.1: the light of lamps, of strips of LED and of hidden strips in a site or a garden: lit or not, strength, tone, and
// for lights that are aimed: how wide they shine and where. One click turns such a light towards the nearest tree.

import { LightFields } from '../light';
import { AIMED, aimed, givesLight, HIDES, isLamp, LEAN, lightOf } from '../../site/lights';
import { lib, prm } from '../../site/library';
import type { SiteModel } from '../../site/section';
import type { SiteElement } from '../../site/types';
import { Check, Seg, toast } from '../common';
import { Icons } from '../icons';

const BEAMS = [{ v: 15, label: 'צרה' }, { v: 30, label: 'בינונית' }, { v: 50, label: 'רחבה' }];

/** els: the chosen elements (the settings of the first are shown, and a change is for all of them that give light). change: for these ids. onStart: a slider is about to move. */
export function LightPanel({ els, all, model, change, onStart }: { els: SiteElement[]; all: SiteElement[]; model: SiteModel; change: (ids: Set<string>, fn: (e: SiteElement) => SiteElement, record?: boolean) => void; onStart: () => void }) {
  const one = els.length === 1 ? els[0] : null, lit = els.filter(givesLight), e = lit[0] ?? one;
  if (!e || (!lit.length && !(e.kind in HIDES))) return null;
  const l = lightOf(e), ids = new Set(lit.map((x) => x.id)), same = one && lit.length ? all.filter((x) => x.kind === one.kind && x.id !== one.id) : [];
  const param = (key: string, v: number, record?: boolean) => change(new Set([e.id]), (x) => ({ ...x, params: { ...x.params, [key]: v } }), record);
  const differ = same.some((x) => !givesLight(x) || JSON.stringify(lightOf(x)) !== JSON.stringify(l) || (AIMED.has(e.kind) && prm(x, 'cone') !== prm(e, 'cone')));
  return (
    <div className="field" data-testid="site-light" onPointerDownCapture={(ev) => { if ((ev.target as HTMLElement).matches('input[type=range], input[type=color]')) onStart(); }}>
      <b className="small">{one ? 'תאורה' : `תאורה (${lit.length})`}</b>
      {one && one.kind in HIDES && !isLamp(one.kind) && <Check checked={(one.params.led ?? 0) > 0} onChange={(v) => change(new Set([one.id]), (x) => { const { led: _was, ...rest } = x.params; void _was; return { ...x, params: v ? { ...rest, led: 1 } : rest }; })}>{HIDES[one.kind]}</Check>}
      {lit.length > 0 && <LightFields l={l} onChange={(patch, record = true) => change(ids, (x) => ({ ...x, light: { ...lightOf(x), ...patch } }), record)} />}
      {one && AIMED.has(one.kind) && (
        <>
          <div className="field"><span>אלומת האור</span><Seg value={BEAMS.reduce((a, b) => (Math.abs(b.v - prm(one, 'cone')) < Math.abs(a.v - prm(one, 'cone')) ? b : a)).v} options={BEAMS} onChange={(v) => param('cone', v)} ariaLabel="אלומת האור" /></div>
          <label className="field"><span>{one.kind === 'light-ground' ? 'הטיה מהאנך' : 'זווית כלפי מעלה'}: <span className="num">{Math.round(prm(one, 'tilt'))}°</span></span>
            <input type="range" min={0} max={one.kind === 'light-ground' ? LEAN : 90} step={1} value={prm(one, 'tilt')} onChange={(ev) => param('tilt', Number(ev.target.value), false)} aria-label="הטיית האור" /></label>
          <button className="btn sm" onClick={() => { const a = aimed(one, model); if (a) { change(new Set([one.id]), () => a.e); toast(`האור מכוון אל: ${a.name}`); } else toast('אין עץ או שיח גבוה במרחק של עד 15 מטרים'); }}>{Icons.sun} לכוון אל העץ הקרוב</button>
        </>
      )}
      {differ && <button className="btn sm" onClick={() => { const cone = prm(e, 'cone'); change(new Set(same.map((x) => x.id)), (x) => ({ ...x, light: { ...l }, params: { ...x.params, ...(AIMED.has(e.kind) ? { cone } : {}), ...(e.kind in HIDES ? { led: 1 } : {}) } })); toast(`התאורה הוחלה על ${same.length} נוספים`); }}>{Icons.copy} להחיל על כל {same.length + 1} הפריטים מסוג: {lib(e.kind).label}</button>}
      {lit.length > 0 && <span className="small muted">האור נראה בתלת־ממד משעת הדמדומים ואילך. את העוצמה של כל הפנסים יחד משנים ב"סביבה ותאורה".</span>}
    </div>
  );
}
