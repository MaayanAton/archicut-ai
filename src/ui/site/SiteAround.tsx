// 6.1: a neighbourhood around a park, a garden or a compound, by one tick. In the panel "סביבה ותאורה" of the 3D view, and
// among the properties of the plot.

import { AROUND_NONE } from '../../building/around61';
import type { AroundSettings } from '../../building/types';
import { uid } from '../../document/factory';
import { keepNeighbours, siteOutside } from '../../site/around';
import type { SiteModel } from '../../site/section';
import type { SiteData } from '../../site/types';
import { TownCards, TownNote, TownSide, TownSize } from '../around';
import { Check, confirmDialog, toast } from '../common';
import { Icons } from '../icons';

interface Props { d: SiteData; model: SiteModel; setData: (fn: (d: SiteData) => SiteData, record?: boolean) => void; onSee?: (side: number) => void }

export function SiteAround({ d, model, setData, onSee }: Props) {
  const a = d.around ?? AROUND_NONE, set = (p: Partial<AroundSettings>) => setData((x) => ({ ...x, around: { ...AROUND_NONE, ...x.around, ...p } }));
  const show = (on: boolean) => { set({ on }); if (on) onSee?.(a.side); };
  const keep = async () => {
    const o = siteOutside(d, model), n = o?.around.made.elements.length ?? 0;
    if (!o || !(await confirmDialog('השכונה תהפוך לחלק מהפרויקט', `הבתים, הרחובות, העצים וכל מה שמסביב (${n} אלמנטים) יתווספו לתוכנית, ואפשר יהיה לשנות, להזיז ולמחוק כל אחד מהם. פרויקט עם הרבה אלמנטים עובד לאט יותר.`, 'להוסיף לפרויקט'))) return;
    setData((x) => keepNeighbours(x, o, uid));
    toast(`${n} אלמנטים של השכונה נוספו לפרויקט`);
  };
  return (
    <div data-testid="around-fields" className="env-group around-box" role="group" aria-label="מסביב לשטח">
      <h4>מסביב לשטח</h4>
      <Check checked={a.on} onChange={show}>שכונה עם רחובות ובתים שכנים</Check>
      {a.on && (
        <>
          <TownCards a={a} set={set} onSee={onSee} />
          <details className="adv-box" data-testid="around-more">
            <summary>עוד הגדרות לסביבה</summary>
            <div className="env-group">
              <TownSize a={a} set={set} />
              <TownSide a={a} set={set} />
              <Check checked={a.plan !== false} onChange={(v) => set({ plan: v ? undefined : false })}>להציג את השכונה גם בתוכנית</Check>
              <Check checked={a.hide !== false} onChange={(v) => set({ hide: v ? undefined : false })}>בתלת־ממד: להסתיר שכנים שעומדים לפני השטח</Check>
              <button type="button" className="btn sm" data-testid="around-keep" onClick={() => void keep()}>{Icons.pencil} להפוך את השכונה לאלמנטים שאפשר לערוך</button>
            </div>
          </details>
          <TownNote />
        </>
      )}
    </div>
  );
}
