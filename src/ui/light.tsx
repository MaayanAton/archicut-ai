// The settings of a light: used for lamps, strips of LED and light in ceilings and stairs, and for the lamps of gardens.

import type { LightState } from '../building/types';
import { Check, Seg } from './common';

type Light = Pick<LightState, 'on' | 'dim' | 'temp'>;
/** Lit or not, strength and tone of a light. */
export function LightFields({ l, onChange }: { l: Light; onChange: (patch: Partial<Light>, record?: boolean) => void }) {
  const custom = l.temp !== 'warm' && l.temp !== 'neutral' && l.temp !== 'cold';
  return (
    <>
      <Check checked={l.on} onChange={(v) => onChange({ on: v })}>התאורה דולקת</Check>
      <label className="field"><span>עוצמה</span><input type="range" min={0.1} max={1} step={0.05} value={l.dim} onChange={(e) => onChange({ dim: Number(e.target.value) }, false)} aria-label="עוצמת התאורה" /></label>
      <Seg value={custom ? 'custom' : l.temp} options={[{ v: 'warm', label: 'חמה' }, { v: 'neutral', label: 'ניטרלית' }, { v: 'cold', label: 'קרה' }, { v: 'custom', label: 'צבע' }]} onChange={(v) => onChange({ temp: v === 'custom' ? '#ffb46b' : v })} ariaLabel="גוון האור" />
      {custom && <input className="input color-input" type="color" value={l.temp} onChange={(e) => onChange({ temp: e.target.value }, false)} aria-label="צבע האור" />}
    </>
  );
}
