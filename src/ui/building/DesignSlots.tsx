// 6.1: the parts of an item that has a design: a new colour keeps the photographed grain, seams and folds; a material of
// the catalogue replaces the picture; and every part can go back to the way the design was made.

import { useState } from 'react';
import type { Project } from '../../document/types';
import type { DesignSlot, Design, SlotFamily } from '../../library/designs';
import type { Finish, Furniture } from '../../building/types';
import { furn } from '../../building/furniture';
import { mat } from '../../materials/catalog';
import { richFinish, type FinishLike } from '../../materials/finish';
import { FinishThumb, MaterialPicker } from '../materials/MaterialPicker';
import { quickFor } from './Furn5';
import type { SetB } from './PlanEditor';

type BProject = Extract<Project, { type: 'building' }>;

const FABRIC: [string, string][] = [['#e8e1d5', 'שמנת'], ['#c9bda8', 'בז׳'], ['#9a9a98', 'אפור'], ['#4a4f55', 'פחם'], ['#2f3e5c', 'כחול כהה'], ['#7f98a8', 'כחול מעושן'], ['#6f7f62', 'ירוק זית'], ['#2f5145', 'ירוק בקבוק'], ['#b5654a', 'טרקוטה'], ['#c9943f', 'חרדל'], ['#c99a9a', 'ורוד עתיק'], ['#6d4a3a', 'חום']];
const PLAIN: [string, string][] = [['#f4f2ec', 'לבן'], ['#2b2b2d', 'שחור'], ['#b9b4aa', 'אפור חם'], ['#d8c6a5', 'חול'], ['#b5654a', 'טרקוטה'], ['#5f7a6a', 'ירוק'], ['#3f5f86', 'כחול']];
/** Colours offered for each kind of part. */
const PALETTE: Partial<Record<SlotFamily, [string, string][]>> = {
  fabric: FABRIC,
  leather: [['#a8683c', 'קוניאק'], ['#6b3f27', 'חום'], ['#2b2624', 'שחור'], ['#d9cbb5', 'שמנת'], ['#8b8680', 'אפור'], ['#5a2a24', 'בורדו'], ['#3e4a3c', 'ירוק כהה']],
  bedding: [['#f7f5f0', 'לבן'], ['#e8e1d5', 'שמנת'], ['#c9d3d8', 'תכלת אפרפר'], ['#c9bda8', 'בז׳'], ['#8d9a86', 'מרווה'], ['#4a5a70', 'כחול'], ['#d8b4a8', 'אפרסק'], ['#55585c', 'פחם']],
  wood: [['#d9be92', 'אלון בהיר'], ['#c49a68', 'אלון'], ['#8a5f3c', 'אלון כהה'], ['#5d3d29', 'אגוז'], ['#a9643f', 'דובדבן'], ['#2a2522', 'שחור'], ['#efe9df', 'לבן'], ['#9a938a', 'אפור']],
  metal: [['#26272a', 'שחור'], ['#c9ced2', 'כרום'], ['#8e959c', 'פלדה'], ['#c2a05a', 'פליז'], ['#b87351', 'נחושת'], ['#efefec', 'לבן']],
  rattan: [['#c9a878', 'טבעי'], ['#8a6a48', 'כהה'], ['#e9e0cf', 'בהיר'], ['#2f2b28', 'שחור']],
  glass: [['#e9f2f4', 'שקוף'], ['#8a9a9e', 'מעושן'], ['#b98a5a', 'ענבר'], ['#7fa58f', 'ירקרק'], ['#7f9fc0', 'כחלחל']],
  leaf: [['#4f7d3a', 'ירוק'], ['#7f9a55', 'ירוק בהיר'], ['#35573a', 'ירוק כהה'], ['#8a8f6a', 'זית']],
  ceramic: PLAIN, plastic: PLAIN, concrete: PLAIN, stone: PLAIN,
};
/** Parts that take only a colour: the shape needs its own picture (leaves), or it is see-through. */
const COLOUR_ONLY = new Set<SlotFamily>(['glass', 'leaf']);
/** Parts that nothing is chosen for: a mirror is a mirror, a lit shade follows the light, a picture is the picture. */
const FIXED = new Set<SlotFamily>(['mirror', 'glow', 'art']);

const KEYS = ['color', 'color2', 'color3'] as const;

export function DesignSlots({ f, x, project, setData, adv }: { f: Furniture; x: Design; project: BProject; setData: SetB; adv: boolean }) {
  const [open, setOpen] = useState<number | null>(null);
  const it = furn(f.kind), upd = (patch: Partial<Furniture>, record = true) => setData((dd) => ({ ...dd, furniture: dd.furniture.map((q) => (q.id === f.id ? { ...q, ...patch } : q)) }), record);
  const colorOf = (i: number) => (i === 0 ? f.color : i === 1 ? f.color2 : f.color3 ?? f.color2);
  const at = <T,>(list: (T | null)[] | undefined, i: number, v: T | null) => { const l = [...(list ?? [])]; while (l.length < x.slots.length) l.push(null); l[i] = v; return l; };
  const parts = x.slots.map((s, i) => ({ s, i })).filter(({ s }) => !FIXED.has(s.family));
  if (!parts.length) return null;
  const changed = parts.some(({ s, i }) => f.mats?.[i] || colorOf(i).toLowerCase() !== s.color.toLowerCase());
  return (
    <div data-testid="design-slots">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ marginTop: 6 }}>צבעים וחומרים</h3>
        {changed && <button type="button" className="btn sm ghost" onClick={() => upd({ color: x.slots[0].color, color2: x.slots[1]?.color ?? x.slots[0].color, color3: x.slots[2]?.color ?? x.slots[1]?.color ?? x.slots[0].color, mats: undefined, fins: undefined })}>חזרה למראה הדגם</button>}
      </div>
      {parts.map(({ s, i }) => {
        const m = f.mats?.[i] ?? null, c = colorOf(i), same = c.toLowerCase() === s.color.toLowerCase(), fi = f.fins?.[i];
        const fin: FinishLike = m ? (fi && fi.material === m ? { ...fi, color: c, v: 4 } : { ...richFinish(m, c) }) : { material: 'paint', color: c };
        const say = m ? mat(m).label : same ? 'כמו בדגם' : PALETTE[s.family]?.find(([p]) => p === c.toLowerCase())?.[1] ?? 'צבע אישי';
        return (
          <div key={i} className="zone-row">
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="row" style={{ gap: 6, alignItems: 'center' }}><FinishThumb f={fin} size={28} /><b className="small">{s.label}</b><span className="small muted">{say}</span></span>
              <button type="button" className="btn sm ghost" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>{open === i ? 'סגירה' : 'שינוי'}</button>
            </div>
            {open === i && <Slot s={s} c={c} m={m} fin={fin} adv={adv} project={project} name={s.label} quick={quickFor(it, i, s.family === 'stone' ? 'משטח' : s.label)} index={i}
              onColour={(v, rec) => upd({ [KEYS[i]]: v }, rec)}
              onOwn={() => upd({ [KEYS[i]]: s.color, mats: f.mats ? at(f.mats, i, null) : undefined, fins: f.fins ? at(f.fins, i, null) : undefined })}
              onMaterial={(nf, rec) => { const id = nf.material === 'paint' && !m ? null : nf.material; upd({ [KEYS[i]]: nf.color, mats: at(f.mats, i, id), fins: at<Finish>(f.fins, i, id ? ({ ...nf } as Finish) : null) }, rec); }} />}
          </div>
        );
      })}
    </div>
  );
}

function Slot({ s, c, m, fin, adv, project, name, quick, index, onColour, onOwn, onMaterial }: { s: DesignSlot; c: string; m: string | null; fin: FinishLike; adv: boolean; project: BProject; name: string; quick: ReturnType<typeof quickFor>; index: number; onColour: (v: string, record: boolean) => void; onOwn: () => void; onMaterial: (f: FinishLike, record?: boolean) => void }) {
  /** The catalogue is opened (a plain colour needs none of it). */
  const [more, setMore] = useState(false);
  return (
    <>
      <div className="row swatches" role="group" aria-label={`צבעים: ${name}`}>
        <button type="button" className={`btn sm ghost ${!m && c.toLowerCase() === s.color.toLowerCase() ? 'on' : ''}`} onClick={onOwn}><span className="swatch-dot" style={{ background: s.color }} /> המקורי</button>
        {(PALETTE[s.family] ?? PLAIN).map(([v, label]) => <button key={v} type="button" className="swatch" aria-label={label} title={label} aria-pressed={c.toLowerCase() === v} style={{ background: v }} onClick={() => onColour(v, true)} />)}
        <input className="input color-input" style={{ width: 54 }} type="color" value={c} onChange={(e) => onColour(e.target.value, false)} aria-label={`צבע: ${name}`} />
      </div>
      {!COLOUR_ONLY.has(s.family) && (m || more
        ? <MaterialPicker label={`חומר אחר: ${name}`} value={fin} use="object" projectId={project.id} adv={adv} quick={quick} testId={`picker-slot-${index}`} open={more} bare={!m} onChange={onMaterial} />
        : <button type="button" className="btn sm" onClick={() => setMore(true)}>חומר אחר מהספרייה</button>)}
    </>
  );
}
