// 6.1: what lies around the house, by one tick: neighbours with their streets, and a garden. Everything else (how far it
// reaches, where the street passes) has a usual value and waits behind "more settings".

import type { Project } from '../../document/types';
import { AROUND_NONE, GARDEN_LABELS, withAround } from '../../building/around61';
import type { BuildingModel } from '../../building/model';
import { firstGarden } from '../../building/outside';
import type { AroundSettings } from '../../building/types';
import { thumbUrl } from '../../library/thumbs';
import { GARDEN_LOOKS } from '../../town/ownStyles';
import { TownCards, TownNote, TownSide, TownSize } from '../around';
import { Check } from '../common';
import { Icons } from '../icons';
import type { SetB } from './PlanEditor';

type BProject = Extract<Project, { type: 'building' }>;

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
      {a.on && <TownCards a={a} set={set} onSee={onSee} />}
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
            {a.on && <TownSize a={a} set={set} />}
            <TownSide a={a} set={set} />
            {a.on && <Check checked={a.hide !== false} onChange={(v) => set({ hide: v ? undefined : false })}>בתלת־ממד: להסתיר שכנים שעומדים לפני הבית</Check>}
          </div>
        </details>
      )}
      {a.on && <TownNote />}
    </div>
  );
}
