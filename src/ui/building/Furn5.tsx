// 5.0: furniture properties added in 5.0: switching an item within its family (tap styles, curtain styles) with
// preview pictures, finish swatches (tap finishes) and the item's options (curtain folds, opening, sheerness...).
// Every change goes through setData, so undo / redo and saving work as for any other edit.

import type { Project } from '../../document/types';
import { useStore } from '../../document/store';
import { LIBRARY, furn, optOf, type FurnItem, type FurnOpt } from '../../building/furniture';
import type { Furniture } from '../../building/types';
import { mat, type MatDef } from '../../materials/catalog';
import { richFinish } from '../../materials/finish';
import { FinishThumb, type QuickCat } from '../materials/MaterialPicker';
import type { SetB } from './PlanEditor';
import { IsoPicture } from './Iso5';
import { designOf } from '../../library/designs';

type BProject = Extract<Project, { type: 'building' }>;

const updF = (setData: SetB, id: string, fn: (f: Furniture) => Furniture, record = true) => setData((dd) => ({ ...dd, furniture: dd.furniture.map((x) => (x.id === id ? fn(x) : x)) }), record);

/** Switching to another item of the same family keeps the place, rotation and (for taps) the finish. */
export function switchKind(f: Furniture, to: FurnItem): Furniture {
  const from = furn(f.kind);
  const sameMount = (from.mount ?? 'floor') === (to.mount ?? 'floor');
  const size = to.keepSize ? { w: f.w, d: f.d, h: f.h } : { w: to.w, d: to.d, h: to.h };
  const sameSlots = (from.slots?.length ?? 2) === (to.slots?.length ?? 2) && !!f.mats;
  return {
    ...f, kind: to.kind, ...size,
    elev: sameMount ? f.elev : to.elev,
    ...(sameSlots ? {} : { mats: to.mats?.slice(), color: to.color, color2: to.color2, ...(to.color3 ? { color3: to.color3 } : {}), fins: undefined }),
  };
}

const FAMILY_TITLES: Record<string, string> = { tap: 'סגנון הברז', curtain: 'סוג הווילון', spa: 'צורת הג׳קוזי' };

export function FamilyCards({ f, setData }: { f: Furniture; setData: SetB }) {
  const it = furn(f.kind);
  if (!it.family) return null;
  const list = LIBRARY.filter((x) => x.family === it.family);
  return (
    <div className="fam-box" data-testid="family-cards">
      <h3 style={{ marginTop: 6 }}>{FAMILY_TITLES[it.family] ?? 'סגנון'}</h3>
      <div className="fam-grid" role="radiogroup" aria-label={FAMILY_TITLES[it.family] ?? 'סגנון'}>
        {list.map((x) => {
          const on = x.kind === f.kind;
          const o = x.keepSize ? { w: f.w, d: Math.max(f.d, x.d), h: f.h } : { w: x.w, d: x.d, h: x.h };
          return (
            <button key={x.kind} type="button" role="radio" aria-checked={on} className={`fam-card ${on ? 'on' : ''}`} data-kind={x.kind} title={x.label}
              onClick={() => { if (!on) updF(setData, f.id, (ff) => switchKind(ff, x)); }}>
              <IsoPicture item={x} o={{ ...o, color: f.color, color2: f.color2, color3: f.color3, mats: f.mats ?? x.mats, opt: f.opt, size: 64, height: 56 }} />
              <span>{x.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function FinishSwatches({ f, setData }: { f: Furniture; setData: SetB }) {
  const it = furn(f.kind);
  if (!it.finishes?.length) return null;
  const cur = f.mats?.[0] ?? it.mats?.[0] ?? null;
  return (
    <div className="fam-box" data-testid="finish-swatches">
      <h3 style={{ marginTop: 6 }}>גימור</h3>
      <div className="fin-row" role="radiogroup" aria-label="גימור">
        {it.finishes.map((id) => {
          const d = mat(id);
          const on = cur === id;
          return (
            <button key={id} type="button" role="radio" aria-checked={on} className={`fin-sw ${on ? 'on' : ''}`} data-mat={id} title={d.label}
              onClick={() => updF(setData, f.id, (ff) => { const mats = [...(ff.mats ?? it.mats ?? [null])]; mats[0] = id; const fins = ff.fins ? [...ff.fins] : undefined; if (fins) fins[0] = null; return { ...ff, mats, color: d.color, ...(fins ? { fins } : {}) }; })}>
              <FinishThumb f={richFinish(id)} size={30} title={d.label} />
              <span>{d.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Transparency shown for a fabric slot before it is set: the material's own see-through. */
const clearOf = (f: Furniture, slot: number) => { const m = f.mats?.[slot - 1] ?? furn(f.kind).mats?.[slot - 1]; return m ? Math.round((1 - mat(m).opacity) * 100) : 0; };

export function FurnOptions({ f, project, setData }: { f: Furniture; project: BProject; setData: SetB }) {
  const it = furn(f.kind);
  // 6.1: a design has its own shape, so only some options reach it (the linen of a bed).
  const opts = designOf(f) ? (it.opts ?? []).filter((o) => o.design) : it.opts ?? [];
  if (!opts.length) return null;
  const vals = optOf(f);
  const chk = () => useStore.getState().checkpoint(project.id);
  const set = (o: FurnOpt, v: number | string, record: boolean) => updF(setData, f.id, (ff) => {
    const size = o.onSet?.(v, { w: ff.w, d: ff.d, h: ff.h }) ?? {};
    const ch = o.choices?.find((c) => c.v === v)?.size;
    return { ...ff, ...size, ...(ch ? { w: ch[0], d: ch[1], h: ch[2] } : {}), opt: { ...(ff.opt ?? {}), [o.key]: v } };
  }, record);
  const field = (o: FurnOpt) => {
    if (o.kind === 'choice') {
      return (
        <label key={o.key} className="field"><span>{o.label}</span>
          <select className="input" value={String(vals[o.key])} onChange={(e) => set(o, e.target.value, true)} aria-label={o.label}>
            {o.choices?.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
          </select>
        </label>
      );
    }
    const v = o.key === 'clear' && typeof f.opt?.clear !== 'number' ? clearOf(f, it.sheerSlot ?? 1) : (vals[o.key] as number);
    return (
      <label key={o.key} className="field opt-range"><span>{o.label}: <b>{Number.isInteger(v) ? v : v.toFixed(1)} {o.unit ?? ''}</b></span>
        <input type="range" min={o.min} max={o.max} step={o.step ?? 1} value={v} data-opt={o.key} aria-label={o.label}
          onPointerDown={chk} onKeyDown={chk} onChange={(e) => set(o, Number(e.target.value), false)} />
      </label>
    );
  };
  // 6.1: the few options that matter most are always there; the rest wait behind one line.
  const shown = opts.filter((o) => !o.when || o.when(vals)), more = shown.filter((o) => o.more);
  return (
    <div className="fam-box" data-testid="furn-options">
      <h3 style={{ marginTop: 6 }}>{it.family === 'curtain' ? 'הבד והקפלים' : 'אפשרויות'}</h3>
      {shown.filter((o) => !o.more).map(field)}
      {more.length > 0 && <details className="adv-box" data-testid="furn-more"><summary>עוד אפשרויות</summary>{more.map(field)}</details>}
      {it.family === 'curtain' && <span className="small muted">הקפלים מעמיקים כשהווילון נפתח (אותו בד ברוחב קטן יותר). השקיפות נראית בתלת־ממד; רוחב ואורך הווילון נקבעים בשדות המידות למעלה.</span>}
    </div>
  );
}

// ---------------------------------------------------------------- material categories for furniture parts

const isCurtainFabric = (m: MatDef) => m.cat === 'curtain' || m.cat === 'fabric';
/** Simple categories for a worktop (the full catalogue stays under "הכול"). */
export const WORKTOP_QUICK: QuickCat[] = [
  { id: 'marble', label: 'שיש', test: (m) => m.cat === 'slab' && m.pattern.startsWith('slab-marble') && !/קוורץ|פורצלן/.test(m.label) },
  { id: 'quartz', label: 'קוורץ', test: (m) => m.cat === 'slab' && /קוורץ/.test(m.label) },
  { id: 'granite', label: 'גרניט', test: (m) => m.cat === 'slab' && m.pattern === 'slab-granite' },
  { id: 'dekton', label: 'דקטון', test: (m) => m.cat === 'slab' && /דקטון/.test(m.label) },
  { id: 'porcelain', label: 'פורצלן', test: (m) => m.cat === 'slab' && /פורצלן/.test(m.label) },
  { id: 'concrete', label: 'בטון מוחלק', test: (m) => m.cat === 'slab' && m.pattern === 'slab-concrete' && !/פורצלן/.test(m.label) },
  { id: 'wood', label: 'עץ', test: (m) => m.cat === 'furnwood' },
  { id: 'other', label: 'נירוסטה ומשטחים נוספים', test: (m) => m.cat === 'counter' || (m.cat === 'metal' && m.use.includes('object') && m.pattern === 'metal') },
];
export const CURTAIN_QUICK: QuickCat[] = [
  { id: 'sheer', label: 'שקוף (שיפון ווואל)', test: (m) => m.cat === 'curtain' && m.opacity < 0.7 },
  { id: 'linen', label: 'פשתן וכותנה', test: (m) => m.cat === 'curtain' && m.opacity >= 0.7 && /פשתן|כותנה/.test(m.label) },
  { id: 'velvet', label: 'קטיפה', test: (m) => isCurtainFabric(m) && /קטיפה/.test(m.label) },
  { id: 'blackout', label: 'האפלה', test: (m) => m.cat === 'curtain' && /האפלה/.test(m.label) },
  { id: 'fabric', label: 'כל הבדים', test: isCurtainFabric },
];
export const FURN_QUICK: QuickCat[] = [
  { id: 'furnwood', label: 'עץ לריהוט', test: (m) => m.cat === 'furnwood' },
  { id: 'fronts', label: 'צבע וחזיתות', test: (m) => m.cat === 'counter' || (m.cat === 'paint' && m.use.includes('object')) },
  { id: 'slab', label: 'שיש ומשטחים', test: (m) => m.cat === 'slab' },
  { id: 'metal', label: 'מתכת', test: (m) => m.cat === 'metal' },
  { id: 'fabric', label: 'בדים ועור', test: (m) => m.cat === 'fabric' || m.cat === 'curtain' },
  { id: 'glass', label: 'זכוכית', test: (m) => m.cat === 'glass' },
  { id: 'floorwood', label: 'פרקט ועץ', test: (m) => m.cat === 'wood' },
];

/** The categories shown for a slot of an item: worktops, curtain fabrics or furniture. */
export function quickFor(it: FurnItem, slot: number, name: string): QuickCat[] {
  if (it.family === 'curtain') return slot === (it.slots?.length ?? 2) - 1 && !/בד|שיפון/.test(name) ? FURN_QUICK : CURTAIN_QUICK;
  if (/משטח/.test(name)) return WORKTOP_QUICK;
  return FURN_QUICK;
}
