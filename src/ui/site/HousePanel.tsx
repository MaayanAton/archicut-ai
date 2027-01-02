// 6.1: the settings of a neighbour's house: another look of the same kind, its other hand, shops, colours and roof tiles.

import { useStore } from '../../document/store';
import type { SiteElement } from '../../site/types';
import { lib, prm } from '../../site/library';
import { dressed, dressesOf, dressStyle, inDress, turnedFront } from '../../town/dress';
import type { HouseStyle } from '../../town/form';
import { COVERS, houseKind, houseStyle, ROOFED, usualColors } from '../../town/house';
import { Check } from '../common';

type Upd = (fn: (e: SiteElement) => SiteElement, record?: boolean) => void;
/** How many looks of a kind are offered before the first one comes back. */
const LOOKS = 24;

/** The style of a house, or of the detailed building that a simple one is shown as. */
const styleOf = (e: SiteElement): HouseStyle | null => houseStyle(e.kind) ?? dressStyle(e);
/** A number of a house; a simple building has it only once it was chosen. */
const num = (e: SiteElement, key: string) => e.params[key] ?? (houseStyle(e.kind) ? prm(e, key) : 0);

/** An element with the look number n; colours that were not changed by hand follow the look. */
export function withLook(e: SiteElement, n: number): SiteElement {
  const s = styleOf(e);
  if (!s) return e;
  const now = usualColors(s, num(e, 'look')), next = usualColors(s, n), roof = ROOFED.has(s), second = (c: typeof now) => (roof ? c.roof : c.wall2);
  return { ...e, params: { ...e.params, look: n }, color: e.color === now.wall ? next.wall : e.color, ...(e.color2 === second(now) ? { color2: second(next) } : {}) };
}

export function HousePanel({ e, upd, projectId }: { e: SiteElement; upd: Upd; projectId: string }) {
  const s = styleOf(e);
  if (!s) return null;
  const look = Math.round(num(e, 'look')), usual = usualColors(s, look), roof = ROOFED.has(s), start = () => useStore.getState().checkpoint(projectId);
  const step = (k: number) => upd((x) => withLook(x, (Math.round(num(x, 'look')) + k + LOOKS) % LOOKS));
  const flag = (key: string, on: boolean) => upd((x) => ({ ...x, params: { ...x.params, [key]: on ? 1 : 0 } }));
  return (
    <div className="field" data-testid="house-panel">
      <span>עיצוב הבית</span>
      <div className="row" style={{ alignItems: 'center' }}>
        <button type="button" className="btn sm" onClick={() => step(-1)} aria-label="העיצוב הקודם">›</button>
        <span className="num" aria-live="polite">{look + 1} / {LOOKS}</span>
        <button type="button" className="btn sm" onClick={() => step(1)} aria-label="העיצוב הבא">‹</button>
        <button type="button" className="btn sm" onClick={() => step(1 + Math.floor(Math.random() * (LOOKS - 2)))}>עיצוב אחר</button>
      </div>
      <Check checked={num(e, 'mirror') > 0.5} onChange={(v) => flag('mirror', v)}>תמונת ראי (הכניסה בצד השני)</Check>
      {(s === 'flats' || s === 'tower') && <Check checked={num(e, 'shops') > 0.5} onChange={(v) => flag('shops', v)}>חנויות בקומת הקרקע</Check>}
      <div className="grid2">
        <label className="field"><span>צבע הקירות</span>
          <input className="input color-input" type="color" value={dressed(e)?.color ?? e.color} aria-label="צבע הקירות" onFocus={start} onChange={(ev) => upd((x) => ({ ...x, color: ev.target.value }), false)} />
        </label>
        <label className="field"><span>{roof ? 'צבע הגג' : 'צבע שני'}</span>
          <input className="input color-input" type="color" value={e.color2 ?? (roof ? usual.roof : usual.wall2)} aria-label={roof ? 'צבע הגג' : 'צבע שני'} onFocus={start} onChange={(ev) => upd((x) => ({ ...x, color2: ev.target.value }), false)} />
        </label>
      </div>
      {(roof || s === 'row') && (
        <label className="field"><span>כיסוי הגג{s === 'row' ? ' (בבתים עם גג משופע)' : ''}</span>
          <select className="input" value={Math.round(num(e, 'cover'))} onChange={(ev) => upd((x) => ({ ...x, params: { ...x.params, cover: Number(ev.target.value) } }))}>
            {COVERS.map((c, i) => <option key={c.roof} value={i}>{c.label}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}

/** A simple building or a mass of floors can be shown as a detailed one of the same size. */
export function DressPanel({ e, upd, projectId }: { e: SiteElement; upd: Upd; projectId: string }) {
  const fit = dressesOf(e), now = dressStyle(e), on = dressed(e), name = (s: HouseStyle) => lib(houseKind(s)).label;
  return (
    <div className="field" data-testid="dress-panel">
      <label className="field"><span>מראה הבניין (בתלת־ממד, בחתכים ובחזיתות)</span>
        <select className="input" value={now ?? ''} disabled={!fit.length && !now} onChange={(ev) => upd((x) => inDress(x, (ev.target.value || null) as HouseStyle | null))}>
          <option value="">נפח פשוט</option>
          {now && !fit.includes(now) && <option value={now}>{name(now)}</option>}
          {fit.map((s) => <option key={s} value={s}>{name(s)}</option>)}
        </select>
      </label>
      {!fit.length && <span className="small muted">בניין מפורט, עם חלונות, מרפסות וגג, אפשר להראות כשהמבנה מלבני ובגודל של בית: לפחות 10×8.5 מ׳.</span>}
      {now && !on && fit.length > 0 && <span className="small muted">במידות ובקומות האלה אי אפשר להראות "{name(now)}", ולכן מוצג נפח פשוט.</span>}
      {on && (
        <>
          <div className="row"><button type="button" className="btn sm" onClick={() => upd(turnedFront)}>החזית לצד הבא</button></div>
          <HousePanel e={e} upd={upd} projectId={projectId} />
          <span className="small muted">המידות, הקומות והשטחים נשארים אלה של המבנה.</span>
        </>
      )}
    </div>
  );
}
