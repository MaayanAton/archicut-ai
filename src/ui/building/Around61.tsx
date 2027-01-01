// 6.1: what lies around the house, by one tick: neighbours with their streets, and a garden. Everything else (how far it
// reaches, where the street passes) has a usual value and waits behind "more settings".

import type { Project } from '../../document/types';
import { AROUND_LABELS, AROUND_NONE, AROUND_SIZES, withAround } from '../../building/around61';
import type { BuildingModel } from '../../building/model';
import { usualSide } from '../../building/outside';
import type { AroundSettings } from '../../building/types';
import { thumbUrl } from '../../library/thumbs';
import { AROUND_KINDS } from '../../town/around';
import { Check, Seg } from '../common';
import { Icons } from '../icons';
import type { SetB } from './PlanEditor';

type BProject = Extract<Project, { type: 'building' }>;

/** Sides of the plan. */
const SIDES: { v: number; label: string }[] = [{ v: -90, label: 'למטה' }, { v: 90, label: 'למעלה' }, { v: 0, label: 'מימין' }, { v: 180, label: 'משמאל' }];
const nearest = (side: number) => SIDES.reduce((a, b) => (Math.cos(((side - b.v) * Math.PI) / 180) > Math.cos(((side - a.v) * Math.PI) / 180) ? b : a)).v;

interface Props {
  project: BProject; model: BuildingModel; setData: SetB;
  /** Shows the house with its street (on this side of the plan). */
  onSee?: (side: number) => void;
  /** Opens the tab where the garden is drawn by hand. */
  onDraw?: () => void;
  /** In that tab: makes a new automatic garden instead of what is there. */
  onRenew?: () => void;
}

export function AroundFields({ project, model, setData, onSee, onDraw, onRenew }: Props) {
  const d = project.data, a = d.around ?? AROUND_NONE, drawn = !!d.yard?.length;
  const set = (p: Partial<AroundSettings>, record = true) => setData((dd) => withAround(dd, p), record);
  // The first time, the street passes where the entrance is, and the plot gets a garden with a path to it.
  const show = (on: boolean) => {
    const first = on && !d.around, side = first ? usualSide(d, model) : a.side;
    set(first ? { on, garden: !drawn, side } : { on });
    if (on) onSee?.(side);
  };
  return (
    <div data-testid="around-fields" className="env-group around-box" role="group" aria-label="סביב הבית">
      <h4>סביב הבית</h4>
      <Check checked={a.on} onChange={show}>שכונה עם רחוב ובתים שכנים</Check>
      {a.on && (
        <>
          <div className="around-cards" role="radiogroup" aria-label="סוג השכונה">
            {AROUND_KINDS.map((k) => (
              <button key={k} type="button" role="radio" aria-checked={a.kind === k} className={`roof-form ${a.kind === k ? 'on' : ''}`} title={AROUND_LABELS[k].hint} data-testid={`around-${k}`} onClick={() => set({ kind: k })}>
                <img src={thumbUrl(`around-${k}`)} alt="" width={120} height={80} loading="lazy" /><span>{AROUND_LABELS[k].label}</span>
              </button>
            ))}
          </div>
          <div className="row around-seed">
            <button type="button" className="btn sm" data-testid="around-next" onClick={() => set({ seed: a.seed + 1 })} title="אותו סוג שכונה, עם בתים אחרים">{Icons.house} בתים אחרים</button>
            <button type="button" className="btn sm ghost" disabled={a.seed <= 1} onClick={() => set({ seed: Math.max(1, a.seed - 1) })}>חזרה לקודמים</button>
            {onSee && <button type="button" className="btn sm ghost" data-testid="around-see" onClick={() => onSee(a.side)}>{Icons.eye} מבט על השכונה</button>}
          </div>
        </>
      )}
      {drawn ? !onRenew && <p className="small muted">הגינה של הבית צוירה ביד.</p> : <Check checked={a.garden} onChange={(garden) => set({ garden })}>גינה לבית: שביל, חניה, ערוגות ועצים</Check>}
      {drawn && onRenew && <button type="button" className="btn sm" data-testid="around-renew" onClick={onRenew}>{Icons.tree} גינה אוטומטית חדשה</button>}
      {onDraw && (drawn || a.garden) && <button type="button" className="btn sm ghost" data-testid="around-draw" onClick={onDraw}>{Icons.pencil} עיצוב הגינה בציור חופשי</button>}
      {(a.on || a.garden) && (
        <details className="adv-box" data-testid="around-more">
          <summary>עוד הגדרות לסביבה</summary>
          <div className="env-group">
            {a.on && <div><span className="small">כמה רחוק</span><Seg value={a.size} ariaLabel="גודל השכונה" options={AROUND_SIZES.map((s) => ({ v: s.v, label: s.label }))} onChange={(size) => set({ size })} />
              <p className="small muted">{AROUND_SIZES.find((s) => s.v === a.size)!.hint}</p></div>}
            <div><span className="small">הרחוב עובר, לפי התוכנית</span><Seg value={nearest(a.side)} ariaLabel="צד הרחוב" options={SIDES} onChange={(side) => set({ side })} /></div>
            {a.on && <Check checked={a.hide !== false} onChange={(v) => set({ hide: v ? undefined : false })}>בתלת־ממד: להסתיר שכנים שעומדים לפני הבית</Check>}
          </div>
        </details>
      )}
      {a.on && <p className="small muted">זו המחשה של סביבה אפשרית, לא תוכנית של מקום אמיתי.</p>}
    </div>
  );
}
