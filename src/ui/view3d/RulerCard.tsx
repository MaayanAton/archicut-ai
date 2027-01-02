// 6.1: measuring in the 3D view of a house or a site: the tool, the card with its numbers, and the lines over the picture.

import { type RefObject, useEffect, useRef, useState } from 'react';
import type * as THREE from 'three';
import { fmtLenU, type Units } from '../../site/units';
import { Icons } from '../icons';
import type { Measured, SetMeasured } from '../measure/host';
import { UnitsToggle, Values } from '../measure/MeasurePanel';
import { Ruler3D, spanSizes } from './ruler3d';

/** on: the tool is in use. what: what is measured; when it changes the numbers are no longer true, and measuring starts again. */
export function useRuler(camera: () => THREE.Camera, on: boolean, units: Units, what: unknown): { ruler: Ruler3D; svg: RefObject<SVGSVGElement | null> } {
  const svg = useRef<SVGSVGElement>(null), cam = useRef(camera), [, changed] = useState(0);
  cam.current = camera;
  const [ruler] = useState(() => new Ruler3D(() => svg.current, () => cam.current(), () => changed((x) => x + 1)));
  useEffect(() => { ruler.on = on; ruler.units = units; if (on) ruler.draw(); else ruler.clear(); }, [on, units, ruler]);
  useEffect(() => { ruler.clear(); }, [what, ruler]);
  return { ruler, svg };
}

export function RulerCard<D extends Measured>({ ruler, d, setData, kept, onClose }: { ruler: Ruler3D; d: D; setData: SetMeasured<D>; /** Where measurements that are kept are made. */ kept: string; onClose: () => void }) {
  const span = ruler.current, sizes = span && spanSizes(span), units = d.units ?? 'm';
  return (
    <div className="env-panel ruler-card" role="dialog" aria-label="מדידה בתלת־ממד" data-testid="ruler-card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <strong>מדידה בתלת־ממד</strong>
        <button className="btn ghost icon sm" onClick={onClose} aria-label="סיום המדידה">{Icons.close}</button>
      </div>
      <div className="measure-step" role="status"><b>{ruler.start ? 2 : 1}/2</b><span>{ruler.start ? 'לחצי על הנקודה השנייה. עם Shift: ישר למעלה או למטה.' : 'לחצי על נקודה במודל. הסמן נצמד לפינות ולקצוות.'}</span></div>
      {sizes && <Values testId="ruler-values" list={[{ label: 'מרחק', text: fmtLenU(sizes.length, units) }, { label: 'מרחק אופקי', text: fmtLenU(sizes.flat, units) }, { label: 'הפרש גובה', text: fmtLenU(sizes.rise, units) }]} />}
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <UnitsToggle d={d} setData={setData} />
        <button className="btn sm" disabled={!ruler.spans.length && !ruler.start} onClick={() => ruler.clear()}>ניקוי</button>
      </div>
      <span className="small muted">המדידות כאן הן לבדיקה ואינן נשמרות. מידות שנשמרות ומודפסות: {kept}</span>
    </div>
  );
}
