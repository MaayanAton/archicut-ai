// 6.1: the settings of a street and of a roundabout: parking along it, the paving of its sidewalks, painted kerb stones
// and what grows in the middle of a roundabout.

import type { SiteElement } from '../../site/types';
import { prm } from '../../site/library';
import { ISLANDS, SIDEWALKS } from '../../site/streetLib';
import { Check, Seg } from '../common';

type Upd = (fn: (e: SiteElement) => SiteElement, record?: boolean) => void;
const PARK = [{ v: '0', label: 'בלי' }, { v: '1', label: 'צד אחד' }, { v: '2', label: 'הצד השני' }, { v: '3', label: 'שני הצדדים' }] as const;
/** The least width of a carriageway that leaves room to drive beside parked cars on one side, and on both sides (mm). */
const ROOM = [0, 5200, 5200, 7400];

/** Streets whose geometry comes from the network of streets: their level always follows the ground. */
export const isStreetKind = (kind: string) => kind === 'road' || kind === 'roundabout' || kind === 'street-shared' || kind === 'curb-ramp' || kind === 'crosswalk';

export function StreetPanel({ e, upd }: { e: SiteElement; upd: Upd }) {
  if (e.kind !== 'road' && e.kind !== 'roundabout') return null;
  const set = (key: string, v: number) => upd((x) => ({ ...x, params: { ...x.params, [key]: v } })), walk = prm(e, 'sidewalk') > 0, park = Math.round(prm(e, 'park')), curb = prm(e, 'curbH');
  const choice = (label: string, key: string, list: { label: string }[]) => (
    <label className="field"><span>{label}</span>
      <select className="input" aria-label={label} value={Math.round(prm(e, key))} onChange={(ev) => set(key, Number(ev.target.value))}>
        {list.map((q, i) => <option key={q.label} value={i}>{q.label}</option>)}
      </select>
    </label>
  );
  return (
    <div className="field" data-testid="street-panel">
      {e.kind === 'road' && (
        <>
          <span>חניה לאורך הרחוב</span>
          <Seg value={String(park) as (typeof PARK)[number]['v']} options={[...PARK]} onChange={(v) => set('park', Number(v))} ariaLabel="חניה לאורך הרחוב" />
          {park > 0 && prm(e, 'width') < ROOM[park] && <span className="small">המיסעה צרה לחניה ולנסיעה יחד. כדאי להרחיב אותה ל־<span className="num">{(ROOM[park] / 1000).toFixed(1)}</span> מ׳ לפחות.</span>}
        </>
      )}
      {walk && choice('ריצוף המדרכה', 'paving', SIDEWALKS)}
      {e.kind === 'roundabout' && prm(e, 'island') > 0 && choice('אמצע הכיכר', 'cover', ISLANDS)}
      {walk && curb > 0 && <Check checked={prm(e, 'kerb') > 0.5} onChange={(v) => set('kerb', v ? 1 : 0)}>אבני שפה צבועות (אדום־לבן ליד צמתים, כחול־לבן בשאר)</Check>}
    </div>
  );
}
