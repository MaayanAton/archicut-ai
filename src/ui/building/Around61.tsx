// 6.1: what lies around the house, by one tick: neighbours with their streets, and a garden. Everything else (how far it
// reaches, where the street passes) has a usual value and waits behind "more settings".

import type { Project } from '../../document/types';
import { AROUND_LABELS, AROUND_NONE, AROUND_SIZES, GARDEN_LABELS, withAround } from '../../building/around61';
import type { BuildingModel } from '../../building/model';
import { firstGarden } from '../../building/outside';
import type { AroundSettings } from '../../building/types';
import { thumbUrl } from '../../library/thumbs';
import { AROUND_KINDS } from '../../town/around';
import { GARDEN_LOOKS } from '../../town/ownStyles';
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
  /** Shows the garden with the house behind it. */
  onSeeGarden?: () => void;
  /** Opens the tab where the garden is drawn by hand. */
  onDraw?: () => void;
  /** In that tab: makes a new automatic garden instead of what is there. */
  onRenew?: () => void;
}

export function AroundFields({ project, model, setData, onSee, onSeeGarden, onDraw, onRenew }: Props) {
  const d = project.data, a = d.around ?? AROUND_NONE, drawn = !!d.yard?.length;
  const set = (p: Partial<AroundSettings>, record = true) => setData((dd) => withAround(dd, p), record);
  // The first time, the street passes where the entrance is, and the plot gets a garden with a path to it.
  const show = (on: boolean) => {
    const first = on ? firstGarden(d, model) : {};
    set(on && !d.around ? { on, garden: !drawn, ...first } : { on });
    if (on) onSee?.(first.side ?? a.side);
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
      {drawn ? !onRenew && <p className="small muted">הגינה של הבית צוירה ביד.</p> : <Check checked={a.garden} onChange={(garden) => { set({ garden, ...(garden ? firstGarden(d, model) : {}) }); if (garden) onSeeGarden?.(); }}>גינה לבית: שביל, חניה, ערוגות ועצים</Check>}
      {!drawn && a.garden && (
        <>
          <div className="around-cards" role="radiogroup" aria-label="סגנון הגינה">
            {([...GARDEN_LOOKS, 'plain'] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={(a.look ?? 'plain') === k} className={`roof-form ${(a.look ?? 'plain') === k ? 'on' : ''}`} title={GARDEN_LABELS[k].hint} data-testid={`garden-${k}`} onClick={() => set({ look: k === 'plain' ? undefined : k })}>
                <img src={thumbUrl(`garden-${k}`)} alt="" width={120} height={80} loading="lazy" /><span>{GARDEN_LABELS[k].label}</span>
              </button>
            ))}
          </div>
          <p className="small muted">{GARDEN_LABELS[a.look ?? 'plain'].hint}</p>
          <div className="row around-seed">
            <button type="button" className="btn sm" data-testid="garden-next" onClick={() => set({ turn: (a.turn ?? 0) + 1 })} title="אותו סגנון, בסידור אחר">{Icons.tree} גינה אחרת</button>
            <button type="button" className="btn sm ghost" disabled={!a.turn} onClick={() => set({ turn: Math.max(0, (a.turn ?? 0) - 1) })}>חזרה לקודמת</button>
            {onSeeGarden && <button type="button" className="btn sm ghost" data-testid="garden-see" onClick={onSeeGarden}>{Icons.eye} מבט על הגינה</button>}
          </div>
        </>
      )}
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
