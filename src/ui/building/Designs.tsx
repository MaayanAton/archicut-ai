// 6.1: choosing among the detailed designs of an item: the shelf in the library (photos, styles), and the picker in the
// properties of a placed item (another design, the simple shape, mirroring, the design's own sizes).

import { useMemo, useState } from 'react';
import { DESIGN_STYLES, designOf, designSize, designsFor, type Design } from '../../library/designs';
import { thumbUrl } from '../../library/thumbs';
import { changeDesign, upgradable, upgradeItems } from '../../building/designItem';
import { furn, type FurnItem } from '../../building/furniture';
import type { BuildingData, Furniture } from '../../building/types';
import { toast } from '../common';
import { Icons } from '../icons';
import { FurnPreview } from './Panels';
import type { SetB } from './PlanEditor';

/** The photo of a design; its plan symbol when the photo cannot come. */
export function DesignPhoto({ x, kind }: { x: Design; kind?: string }) {
  const [bad, setBad] = useState(false);
  if (bad) return <FurnPreview item={furn(kind ?? x.kinds[0])} />;
  return <img className="design-photo" src={thumbUrl(x.id)} alt="" loading="lazy" decoding="async" width={200} height={170} draggable={false} onError={() => setBad(true)} />;
}

const cm = (v: number) => Math.round(v / 10);
/** "220×90×85 ס״מ" (width, depth, height, read from left to right also inside Hebrew); a rug has no height worth saying. */
export const sizeText = (s: { w: number; d: number; h: number }) => `\u2066${cm(s.w)}×${cm(s.d)}${s.h >= 60 ? `×${cm(s.h)}` : ''}\u2069 ס״מ`;

export function DesignCard({ x, kind, on, onPick, star, small }: { x: Design; kind: string; on: boolean; onPick: () => void; star?: { on: boolean; toggle: () => void }; small?: boolean }) {
  const size = sizeText(designSize(x));
  return (
    <div className="design-cell">
      <button type="button" className={`design-card ${on ? 'on' : ''} ${small ? 'small-card' : ''}`} data-design={x.id} aria-pressed={on} title={`${x.label}, ${size}`} onClick={onPick}>
        <DesignPhoto x={x} kind={kind} />
        <span>{x.label}</span>
        {!small && <span className="small muted">{size}</span>}
      </button>
      {star && <button type="button" className="lib-star" aria-pressed={star.on} aria-label={star.on ? `הסרה מהמועדפים: ${x.label}` : `הוספה למועדפים: ${x.label}`} onClick={star.toggle}>{star.on ? '★' : '☆'}</button>}
    </div>
  );
}

function BasicCard({ it, on, onPick, small }: { it: FurnItem; on: boolean; onPick: () => void; small?: boolean }) {
  return (
    <div className="design-cell">
      <button type="button" className={`design-card basic ${on ? 'on' : ''} ${small ? 'small-card' : ''}`} data-design="basic" aria-pressed={on} title="צורה פשוטה וקלה, בלי פרטים" onClick={onPick}>
        <FurnPreview item={it} /><span>צורה בסיסית</span>{!small && <span className="small muted">{sizeText(it)}</span>}
      </button>
    </div>
  );
}

/** Chips for the styles that these designs have. */
function StyleChips({ list, value, onChange }: { list: Design[]; value: string; onChange: (v: string) => void }) {
  const styles = DESIGN_STYLES.filter((s) => list.some((x) => x.styles.includes(s.id)));
  if (list.length < 6 || styles.length < 2) return null;
  return (
    <div className="lib-filters" role="group" aria-label="סינון לפי סגנון">
      {[{ id: '', label: 'הכול' }, ...styles].map((s) => <button key={s.id} type="button" className={`chip ${value === s.id ? 'on' : ''}`} aria-pressed={value === s.id} onClick={() => onChange(s.id)}>{s.label}</button>)}
    </div>
  );
}

/** The library's page of one item: all its designs. */
export function DesignShelf({ it, cur, onBack, onPick, fav, onFav }: { it: FurnItem; /** Chosen now: a design, 'basic', or nothing. */ cur: string | null; onBack: () => void; onPick: (x: Design | null) => void; fav: string[]; onFav: (key: string) => void }) {
  const all = designsFor(it.kind);
  const [style, setStyle] = useState('');
  const list = style ? all.filter((x) => x.styles.includes(style)) : all;
  return (
    <div className="design-shelf" data-testid="design-shelf">
      <button type="button" className="btn sm ghost back" onClick={onBack}>{Icons.back} חזרה לספרייה</button>
      <h3>{it.label}</h3>
      <span className="small muted">{all.length === 1 ? 'דגם אחד' : `${all.length} דגמים`}. בחרי דגם ולחצי בתוכנית במקום הרצוי. אחרי ההצבה אפשר לשנות מידות, צבעים וחומרים.</span>
      <StyleChips list={all} value={style} onChange={setStyle} />
      <div className="design-grid">
        {list.map((x) => { const key = `${it.kind}/${x.id}`; return <DesignCard key={x.id} x={x} kind={it.kind} on={cur === x.id} onPick={() => onPick(x)} star={{ on: fav.includes(key), toggle: () => onFav(key) }} />; })}
        <BasicCard it={it} on={cur === 'basic'} onPick={() => onPick(null)} />
      </div>
    </div>
  );
}

/** In the properties of a placed item: its design now, and the others to choose from. */
export function DesignPicker({ f, setData }: { f: Furniture; setData: SetB }) {
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState('');
  const all = designsFor(f.kind), now = designOf(f), it = furn(f.kind);
  if (!all.length) return null;
  const set = (fn: (x: Furniture) => Furniture) => setData((dd) => ({ ...dd, furniture: dd.furniture.map((x) => (x.id === f.id ? fn(x) : x)) }));
  const list = style ? all.filter((x) => x.styles.includes(style)) : all;
  const s = now && designSize(now), own = !s || (f.w === s.w && f.d === s.d && f.h === s.h);
  return (
    <div className="design-box" data-testid="design-picker">
      <h3 style={{ marginTop: 6 }}>דגם</h3>
      <div className="design-now">
        {now ? <DesignPhoto key={now.id} x={now} kind={f.kind} /> : <span className="design-photo plain"><FurnPreview item={it} /></span>}
        <div className="design-info">
          <b className="small">{now ? now.label : 'צורה בסיסית'}</b>
          <button type="button" className="btn sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'סגירת הדגמים' : now ? 'החלפת דגם' : `בחירת דגם מפורט (${all.length})`}</button>
        </div>
      </div>
      {now && (now.side || !own) && (
        <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
          {now.side && <button type="button" className="btn sm ghost" aria-pressed={!!f.flip} onClick={() => set((x) => { const { flip, ...rest } = x; return flip ? rest : { ...rest, flip: true }; })}>{Icons.flip} היפוך ימין ושמאל</button>}
          {!own && <button type="button" className="btn sm ghost" onClick={() => set((x) => ({ ...x, w: s.w, d: s.d, h: s.h, ...(it.mount === 'ceiling' ? { elev: Math.max(0, x.elev + x.h - s.h) } : {}) }))}>מידות הדגם: {sizeText(s)}</button>}
        </div>
      )}
      {open && (
        <>
          <StyleChips list={all} value={style} onChange={setStyle} />
          <div className="design-grid three">
            {list.map((x) => <DesignCard key={x.id} small x={x} kind={f.kind} on={now?.id === x.id} onPick={() => { if (now?.id !== x.id) set((q) => changeDesign(q, x)); }} />)}
            <BasicCard small it={it} on={!now} onPick={() => { if (now) set((q) => changeDesign(q, null)); }} />
          </div>
        </>
      )}
    </div>
  );
}

const LATER = 'archicut-61-designs-later';
const later = (): string[] => { try { const v = JSON.parse(localStorage.getItem(LATER) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

/** Offers detailed designs for the simple furniture of a project (all of it, or the chosen items): one step, which can be undone. */
export function UpgradeOffer({ d, setData, projectId, only }: { d: BuildingData; setData: SetB; projectId: string; only?: string[] }) {
  const list = useMemo(() => upgradable(d, only ? new Set(only) : undefined), [d, only]);
  const [hidden, setHidden] = useState(() => !only && later().includes(projectId));
  if (!list.length || hidden) return null;
  const go = () => {
    setData((dd) => upgradeItems(dd, upgradable(dd, only ? new Set(only) : undefined)));
    toast(`${list.length === 1 ? 'רהיט אחד קיבל' : `${list.length} רהיטים קיבלו`} דגם מפורט. אפשר לבטל בחץ "ביטול".`);
  };
  const notNow = () => { try { localStorage.setItem(LATER, JSON.stringify([projectId, ...later()].slice(0, 100))); } catch { /* private mode */ } setHidden(true); };
  return (
    <div className="notice info upgrade-offer" data-testid="upgrade-offer">
      {Icons.sofa}
      <div>
        <span>{list.length === 1 ? 'לרהיט אחד' : `ל־${list.length} רהיטים`} {only ? 'שנבחרו' : 'בפרויקט'} יש דגם מפורט ומציאותי יותר. המקום, הכיוון והמידות נשארים.</span>
        <div className="row"><button type="button" className="btn sm primary" onClick={go}>החלפה לדגמים מפורטים</button>{!only && <button type="button" className="btn sm ghost" onClick={notNow}>לא עכשיו</button>}</div>
      </div>
    </div>
  );
}
