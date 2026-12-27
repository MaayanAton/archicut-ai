// 6.1: how a door opens: open or closed (in the plan and in 3D), pocket doors that slide into the wall, and the material
// of the leaf.

import { useStore } from '../../document/store';
import type { Project } from '../../document/types';
import type { Finish, Opening } from '../../building/types';
import type { OpeningDef } from '../../building/openings';
import { canOpen, openAmount, pocketReach } from '../../building/doors61';
import { fmtM } from '../../site/units';
import { mat } from '../../materials/catalog';
import { Check, Seg } from '../common';
import { MaterialPicker, type QuickCat } from '../materials/MaterialPicker';

type BProject = Extract<Project, { type: 'building' }>;
type Change = (p: Partial<Opening>, record?: boolean) => void;

const DOOR_QUICK: QuickCat[] = [
  { id: 'wood', label: 'עץ', test: (m) => m.cat === 'furnwood' },
  { id: 'paint', label: 'צבע', test: (m) => m.cat === 'counter' || (m.cat === 'paint' && m.use.includes('object')) },
  { id: 'metal', label: 'מתכת', test: (m) => m.cat === 'metal' },
  { id: 'glass', label: 'זכוכית', test: (m) => m.cat === 'glass' },
];

/** Open / half open / closed, with a slider for anything between. */
export function OpenState({ o, def, projectId, change }: { o: Opening; def: OpeningDef; projectId: string; change: Change }) {
  if (!canOpen(o, def)) return null;
  const v = openAmount(o, def);
  const at = v < 0.02 ? 0 : v > 0.98 ? 1 : Math.abs(v - 0.5) < 0.02 ? 0.5 : -1;
  const chk = () => useStore.getState().checkpoint(projectId);
  return (
    <div className="field" data-testid="open-state">
      <span>{def.door ? 'מצב הדלת בתוכנית ובתלת־ממד' : 'מצב הכנפות בתוכנית ובתלת־ממד'}</span>
      <Seg value={at} options={[{ v: 0, label: 'סגורה' }, { v: 0.5, label: 'חצי פתוחה' }, { v: 1, label: 'פתוחה' }]} onChange={(x) => change({ open: x })} ariaLabel="מצב הדלת" />
      <input type="range" min={0} max={100} step={5} value={Math.round(v * 100)} aria-label="כמה הדלת פתוחה, באחוזים" onPointerDown={chk} onKeyDown={chk} onChange={(e) => change({ open: Number(e.target.value) / 100 }, false)} />
    </div>
  );
}

/** Pocket door settings and the material of the leaf (doors only). */
export function DoorProps61({ o, def, project, adv, change }: { o: Opening; def: OpeningDef; project: BProject; adv: boolean; change: (p: Partial<Opening>, record?: boolean) => boolean }) {
  if (!def.door || o.variant === 'passage' || o.variant === 'niche') return null;
  const [before, after] = pocketReach(o);
  /** Turns the pocket on: on the side that was chosen, or on the other one when only there the wall has room. */
  const setPocket = (p: 'single' | 'double' | undefined) => {
    if (!p) { change({ pocket: undefined, open: undefined }); return; }
    const base: Partial<Opening> = { pocket: p, shape: undefined, rise: undefined, variant: undefined, open: o.pocket ? o.open : 0.5 };
    if (change(base)) return;
    if (p === 'single') change({ ...base, hinge: o.hinge === 'start' ? 'end' : 'start' });
  };
  const fin: Finish = o.leafFin ?? { material: 'paint-satin', color: o.leaf ?? o.color, v: 4 };
  return (
    <div data-testid="door61">
      <label className="field"><span>דלת כיס (נכנסת לתוך הקיר)</span>
        <Seg value={o.pocket ?? 'none'} options={[{ v: 'none', label: 'ללא' }, { v: 'single', label: 'כנף אחת' }, { v: 'double', label: 'שתי כנפיים' }]} onChange={(v) => setPocket(v === 'none' ? undefined : v)} ariaLabel="דלת כיס" />
      </label>
      {o.pocket === 'single' && (
        <label className="field"><span>לאן הכנף נכנסת</span>
          <Seg value={o.hinge} options={[{ v: 'start', label: 'לצד תחילת הקיר' }, { v: 'end', label: 'לצד סוף הקיר' }]} onChange={(v) => change({ hinge: v })} ariaLabel="לאן הכנף נכנסת" />
        </label>
      )}
      {o.pocket && <span className="small muted">בתוך הקיר נשמר מקום לכיס: {o.pocket === 'double' ? `${fmtM(before)} מכל צד` : fmtM(before || after)}. אי אפשר למקם שם דלת או חלון אחרים.</span>}
      {!def.glass && (
        <>
          <MaterialPicker label="חומר וצבע הכנף" value={fin} use="object" projectId={project.id} adv={adv} quick={DOOR_QUICK} testId="picker-leaf"
            onChange={(f, r) => change({ leafFin: f as Finish, leaf: f.color ?? mat(f.material).color }, r)} />
          <Check checked={!!o.leafGlass} onChange={(v) => change({ leafGlass: v || undefined })}>כנף עם זכוכית במסגרת</Check>
          {o.leafGlass && (
            <div className="grid2">
              <label className="field"><span>חלוקות אנכיות בכנף</span>
                <select className="input" value={o.divV ?? 0} aria-label="חלוקות אנכיות בכנף" onChange={(e) => change({ divV: Number(e.target.value) || undefined })}>{[0, 1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}</select>
              </label>
              <label className="field"><span>חלוקות אופקיות בכנף</span>
                <select className="input" value={o.divH ?? 0} aria-label="חלוקות אופקיות בכנף" onChange={(e) => change({ divH: Number(e.target.value) || undefined })}>{[0, 1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select>
              </label>
            </div>
          )}
        </>
      )}
    </div>
  );
}
