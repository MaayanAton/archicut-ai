// 6.0: "scatter plants" for a selected area. Shows where the plants would go on the plan, then adds them as
// ordinary plant elements in one step (one undo).

import { useEffect, useMemo, useState } from 'react';
import { uid } from '../../document/factory';
import type { SiteData, SiteElement } from '../../site/types';
import { pointSize } from '../../site/outline';
import { MAX_SCATTER, SCATTER_MIXES, defaultSpacing, scatterElements, scatterPlants } from '../../site/scatter';
import { fmtArea } from '../../site/units';
import { measures } from '../../site/edit';
import { Check, toast } from '../common';
import { MField } from './fields';
import { useSiteUi } from './siteUi';

type SetData = (fn: (d: SiteData) => SiteData, record?: boolean) => void;

export function ScatterPanel({ d, area, setData }: { d: SiteData; area: SiteElement; setData: SetData }) {
  const [open, setOpen] = useState(false);
  const [plant, setPlant] = useState('mix-shrubs');
  const [spacing, setSpacing] = useState(() => defaultSpacing('mix-shrubs'));
  const [margin, setMargin] = useState(400);
  const [vary, setVary] = useState(15);
  const [avoid, setAvoid] = useState(true);
  const [seed, setSeed] = useState(1);
  const [added, setAdded] = useState<string[] | null>(null);

  const opts = { plant, spacing, margin, vary: vary / 100, seed, avoid };
  // Ids are made only when the plants are really added; the preview uses throwaway ones.
  const preview = useMemo(() => (open ? scatterElements(d, area, opts, () => 'p') : []), [open, d, area, plant, spacing, margin, vary, seed, avoid]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    useSiteUi.setState({ scatterPreview: open ? preview.map((e) => ({ p: e.geom.type === 'point' ? e.geom.p : { x: 0, y: 0 }, r: pointSize(e).w / 2 })) : null });
  }, [open, preview]);
  useEffect(() => () => useSiteUi.setState({ scatterPreview: null }), []);
  useEffect(() => { setAdded(null); }, [area.id]);

  const choose = (v: string) => { setPlant(v); setSpacing(defaultSpacing(v)); setMargin(Math.min(1500, Math.round(defaultSpacing(v) * 0.4 / 100) * 100)); };
  const add = () => {
    const els = scatterElements(d, area, opts, uid);
    if (!els.length) { toast('אין מקום פנוי באזור במרווח שנבחר. נסי מרווח קטן יותר או מרחק קטן יותר מהשוליים.'); return; }
    setData((dd) => ({ ...dd, elements: [...dd.elements, ...els] }));
    setAdded(els.map((e) => e.id));
    setSeed((s) => s + 1);
    toast(`נוספו ${els.length} צמחים. אפשר לבטל ב־Ctrl+Z או לערוך כל צמח בנפרד.`);
  };
  const area_m2 = (measures(area).area ?? 0) / 1e6;

  return (
    <div className="scatter6" data-testid="scatter6">
      <button type="button" className="btn sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}>🌿 פיזור צמחייה באזור (6.0)</button>
      {open && (
        <div className="scatter-body">
          <label className="field"><span>מה לפזר</span>
            <select className="input" aria-label="צמח לפיזור" value={plant} onChange={(e) => choose(e.target.value)}>
              <optgroup label="תערובות">
                {SCATTER_MIXES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </optgroup>
              <optgroup label="צמח אחד">
                {scatterPlants().map((l) => <option key={l.kind} value={l.kind}>{l.label}</option>)}
              </optgroup>
            </select>
          </label>
          <div className="grid2">
            <MField label="מרווח בין צמחים" value={spacing} min={300} max={30000} onChange={setSpacing} />
            <MField label="מרחק מהשוליים" value={margin} min={0} max={10000} onChange={setMargin} />
          </div>
          <label className="field"><span>שונות בגודל: <span className="num">±{vary}%</span></span>
            <input type="range" min={0} max={40} step={5} value={vary} aria-label="שונות בגודל" onChange={(e) => setVary(Number(e.target.value))} />
          </label>
          <Check checked={avoid} onChange={setAvoid}>לא על שבילים, רחבות, מבנים, מים ופריטים קיימים</Check>
          <div className="small" data-testid="scatter-count">
            {preview.length ? <>יתווספו <b className="num">{preview.length}</b> צמחים{area_m2 > 0 && <> (כ־<span className="num">{(preview.length / area_m2 * 100).toFixed(1)}</span> ל־100 מ״ר מתוך <span className="num">{fmtArea(area_m2 * 1e6)}</span>)</>}. המיקומים מסומנים בתוכנית בעיגולים ירוקים.</> : 'אין מקום פנוי במרווח הזה.'}
            {preview.length >= MAX_SCATTER && <> עד {MAX_SCATTER} צמחים בכל פיזור.</>}
          </div>
          <div className="row">
            <button type="button" className="btn sm primary" onClick={add} disabled={!preview.length}>פיזור באזור</button>
            <button type="button" className="btn sm" onClick={() => setSeed((s) => s + 1)}>ערבוב מחדש</button>
          </div>
          {added && (
            <div className="row small">
              <span>נוספו {added.length} צמחים.</span>
              <button type="button" className="btn sm ghost" onClick={() => useSiteUi.getState().select(added.filter((id) => d.elements.some((e) => e.id === id)))}>בחירת הצמחים שנוספו</button>
            </div>
          )}
          <span className="small muted">כל צמח הוא אלמנט רגיל: אפשר להזיז, לשנות גודל או למחוק אותו. הצמחים נוספים לשכבת הצמחייה.</span>
        </div>
      )}
    </div>
  );
}
