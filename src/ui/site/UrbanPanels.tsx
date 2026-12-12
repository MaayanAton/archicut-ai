// 6.0: urban concept panels: the land-use and floor-area table, and the generators shown for a selected street or
// area (trees and lamps along a street, parking spaces, a small neighbourhood). Each generator adds ordinary
// elements in one step (one undo) and says plainly that it is concept planning only.

import { useEffect, useMemo, useState } from 'react';
import { uid } from '../../document/factory';
import type { Project } from '../../document/types';
import type { SiteData, SiteElement } from '../../site/types';
import { LIBRARY, lib } from '../../site/library';
import { pointSize } from '../../site/outline';
import { fmtArea } from '../../site/units';
import { DEFAULT_NEIGHBOURHOOD, URBAN_DISCLAIMER, fillParking, furnishStreet, neighbourhood, zoningTable, type NeighbourhoodOpts } from '../../site/urban';
import { isZoning } from '../../site/urbanLib';
import { Check, Seg, toast } from '../common';
import { MField } from './fields';
import { useSiteUi } from './siteUi';

type SetData = (fn: (d: SiteData) => SiteData, record?: boolean) => void;
type SProject = Extract<Project, { type: 'site' }>;

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

/** Shows planned points on the plan while a generator panel is open. */
function usePreview(open: boolean, els: SiteElement[]) {
  useEffect(() => {
    useSiteUi.setState({ scatterPreview: open ? els.filter((e) => e.geom.type === 'point').map((e) => ({ p: e.geom.type === 'point' ? e.geom.p : { x: 0, y: 0 }, r: Math.max(400, pointSize(e).w / 2) })) : null });
  }, [open, els]);
  useEffect(() => () => useSiteUi.setState({ scatterPreview: null }), []);
}

function addAll(setData: SetData, els: SiteElement[], what: string) {
  if (!els.length) { toast('לא נמצא מקום מתאים בהגדרות האלה.'); return; }
  setData((dd) => ({ ...dd, elements: [...dd.elements, ...els] }));
  toast(`נוספו ${els.length} ${what}. אפשר לבטל ב־Ctrl+Z או לערוך כל אחד בנפרד.`);
}

// ------------------------------------------------------------------ street: trees and lamps

function StreetFurnish({ d, road, setData }: { d: SiteData; road: SiteElement; setData: SetData }) {
  const [open, setOpen] = useState(false);
  const [tree, setTree] = useState('tree-round');
  const [treeSpacing, setTreeSpacing] = useState(8000);
  const [lampSpacing, setLampSpacing] = useState(25000);
  const [sides, setSides] = useState<'both' | 'left' | 'right'>('both');
  const trees = useMemo(() => LIBRARY.filter((l) => l.category === 'plants' && l.sub === 'עצים' && l.geom === 'point'), []);
  const els = useMemo(() => (open ? furnishStreet(d, road, { tree, treeSpacing, lampSpacing, sides }, () => 'p') : []), [open, d, road, tree, treeSpacing, lampSpacing, sides]);
  usePreview(open, els);
  const nT = els.filter((e) => e.kind !== 'lamp').length, nL = els.length - nT;
  return (
    <div className="scatter6" data-testid="street-furnish">
      <button type="button" className="btn sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}>🌳 עצים ותאורה לאורך הרחוב (6.0)</button>
      {open && (
        <div className="scatter-body">
          {prmSidewalk(road) < 800 ? <span className="small">כדי לשתול עצים צריך מדרכה ברוחב 0.8 מ׳ לפחות.</span> : (
            <>
              <label className="field"><span>עץ רחוב</span>
                <select className="input" aria-label="עץ רחוב" value={tree} onChange={(e) => setTree(e.target.value)}>
                  {trees.map((l) => <option key={l.kind} value={l.kind}>{l.label}</option>)}
                </select>
              </label>
              <div className="grid2">
                <MField label="מרווח בין עצים (0 = בלי)" value={treeSpacing} min={0} max={50000} onChange={setTreeSpacing} />
                <MField label="מרווח בין עמודי תאורה (0 = בלי)" value={lampSpacing} min={0} max={100000} onChange={setLampSpacing} />
              </div>
              <Seg value={sides} options={[{ v: 'both', label: 'שני הצדדים' }, { v: 'left', label: 'צד אחד' }, { v: 'right', label: 'הצד השני' }]} onChange={setSides} ariaLabel="צדי הרחוב" />
              <span className="small" data-testid="street-count">יתווספו <b className="num">{nT}</b> עצים ו־<b className="num">{nL}</b> עמודי תאורה (מסומנים בתוכנית).</span>
              <button type="button" className="btn sm primary" disabled={!els.length} onClick={() => addAll(setData, furnishStreet(d, road, { tree, treeSpacing, lampSpacing, sides }, uid), 'עצים ועמודי תאורה')}>הוספה לאורך הרחוב</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
const prmSidewalk = (e: SiteElement) => e.params.sidewalk ?? lib(e.kind).params.sidewalk ?? 0;

// ------------------------------------------------------------------ parking spaces

const PARKING_IN = new Set(['parking', 'plaza', 'zone', 'lot', 'zone-com', 'zone-mixed', 'zone-public', 'zone-res', 'gravel']);

function ParkingFill({ area, setData }: { area: SiteElement; setData: SetData }) {
  const [open, setOpen] = useState(false);
  const [stallW, setW] = useState(2500);
  const [stallD, setD] = useState(5000);
  const [aisle, setA] = useState(6000);
  const [margin, setM] = useState(500);
  const o = { stallW, stallD, aisle, margin };
  const els = useMemo(() => (open ? fillParking(area, o, () => 'p') : []), [open, area, stallW, stallD, aisle, margin]); // eslint-disable-line react-hooks/exhaustive-deps
  usePreview(open, els);
  return (
    <div className="scatter6" data-testid="parking-fill">
      <button type="button" className="btn sm" aria-expanded={open} onClick={() => setOpen((v) => !v)}>🅿️ מילוי מקומות חניה (6.0)</button>
      {open && (
        <div className="scatter-body">
          <div className="grid2">
            <MField label="רוחב מקום" value={stallW} min={2000} max={4000} onChange={setW} />
            <MField label="אורך מקום" value={stallD} min={3500} max={7000} onChange={setD} />
            <MField label="רוחב מעבר נסיעה" value={aisle} min={3000} max={10000} onChange={setA} />
            <MField label="מרחק מהשוליים" value={margin} min={0} max={5000} onChange={setM} />
          </div>
          <span className="small" data-testid="parking-count">ייכנסו <b className="num">{els.length}</b> מקומות חניה בניצב, בשורות לאורך הצלע הארוכה.</span>
          <button type="button" className="btn sm primary" disabled={!els.length} onClick={() => addAll(setData, fillParking(area, o, uid), 'מקומות חניה')}>הוספת מקומות החניה</button>
          <span className="small muted">המידות ניתנות לשינוי. אין כאן בדיקה של תקן חניה, רדיוסי סיבוב או נגישות.</span>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ a small neighbourhood

const HOOD_IN = new Set(['lot', 'zone', 'zone-res', 'zone-mixed']);

function NeighbourhoodGen({ area, setData }: { area: SiteElement; setData: SetData }) {
  const [open, setOpen] = useState(false);
  const [o, setO] = useState<NeighbourhoodOpts>(DEFAULT_NEIGHBOURHOOD);
  const set = (p: Partial<NeighbourhoodOpts>) => setO((x) => ({ ...x, ...p }));
  const els = useMemo(() => (open ? neighbourhood(area, o, () => 'p') : []), [open, area, o]);
  const count = (k: string) => els.filter((e) => e.kind === k).length;
  const gfa = els.filter((e) => e.kind === 'massing').reduce((a, e) => {
    if (e.geom.type !== 'area') return a;
    const p = e.geom.pts; let s = 0;
    for (let i = 0; i < p.length; i++) { const j = (i + 1) % p.length; s += p[i].x * p[j].y - p[j].x * p[i].y; }
    return a + Math.abs(s / 2) * (e.params.floors ?? 1);
  }, 0);
  return (
    <div className="scatter6" data-testid="neighbourhood-gen">
      <button type="button" className="btn sm" aria-expanded={open} onClick={() => setOpen((v) => !v)}>🏘️ מחולל שכונה (6.0)</button>
      {open && (
        <div className="scatter-body">
          <span className="small">רשת רחובות לאורך הצלע הארוכה של האזור, מגרשי מגורים עם שני בניינים בכל מגרש, וגינה ציבורית מדי כמה מגרשים.</span>
          <div className="grid2">
            <MField label="אורך בלוק (בין צירי רחובות)" value={o.blockW} min={30000} max={300000} onChange={(v) => set({ blockW: v })} />
            <MField label="עומק בלוק" value={o.blockD} min={25000} max={300000} onChange={(v) => set({ blockD: v })} />
            <MField label="רוחב מיסעה" value={o.carriage} min={3000} max={30000} onChange={(v) => set({ carriage: v })} />
            <MField label="רוחב מדרכה" value={o.sidewalk} min={0} max={10000} onChange={(v) => set({ sidewalk: v })} />
            <MField label="מספר קומות" kind="n" integer value={o.floors} min={1} max={60} onChange={(v) => set({ floors: v })} />
            <MField label="עומק בניין" value={o.bDepth} min={6000} max={40000} onChange={(v) => set({ bDepth: v })} />
            <MField label="נסיגה מגבול המגרש" value={o.setback} min={0} max={20000} onChange={(v) => set({ setback: v })} />
            <MField label="גינה בכל מגרש n (0 = בלי)" kind="n" integer value={o.parkEvery} min={0} max={20} onChange={(v) => set({ parkEvery: v })} />
          </div>
          <Check checked={o.trees} onChange={(v) => set({ trees: v })}>עצים בגינות</Check>
          <span className="small" data-testid="hood-count">ייווצרו <b className="num">{count('road')}</b> קטעי רחוב, <b className="num">{count('zone-res')}</b> מגרשי מגורים, <b className="num">{count('zone-open')}</b> גינות ו־<b className="num">{count('massing')}</b> בניינים (כ־<span className="num">{fmtArea(gfa)}</span> בנוי).</span>
          <button type="button" className="btn sm primary" disabled={!count('road')} onClick={() => addAll(setData, neighbourhood(area, o, uid), 'אלמנטים של השכונה')}>יצירת השכונה</button>
          <div className="note-demo">{URBAN_DISCLAIMER}</div>
        </div>
      )}
    </div>
  );
}

/** Generators offered for the selected element. */
export function UrbanGenerators({ d, e, setData }: { d: SiteData; e: SiteElement; setData: SetData }) {
  if (e.kind === 'road' && e.geom.type === 'line') return <StreetFurnish d={d} road={e} setData={setData} />;
  if (e.geom.type !== 'area') return null;
  return (
    <>
      {HOOD_IN.has(e.kind) && <NeighbourhoodGen area={e} setData={setData} />}
      {PARKING_IN.has(e.kind) && <ParkingFill area={e} setData={setData} />}
    </>
  );
}

// ------------------------------------------------------------------ land-use table

export function ZoningPanel({ project }: { project: SProject }) {
  const d = project.data;
  const has = d.elements.some((e) => isZoning(e.kind) || e.kind === 'massing');
  const t = useMemo(() => (has ? zoningTable(d) : null), [d, has]);
  if (!t) return null;
  return (
    <div className="panel-section" data-testid="zoning-table">
      <h3>ייעודי קרקע ובינוי (6.0)</h3>
      {t.rows.length > 0 && (
        <table className="area-table zoning">
          <thead><tr><th>ייעוד</th><th>שטח</th><th>%</th><th>בנוי</th><th>רח״ק</th><th>יח״ד</th></tr></thead>
          <tbody>
            {t.rows.map((r) => (
              <tr key={r.kind}>
                <td><span className="swatch" style={{ background: r.color }} />{r.label}</td>
                <td className="num">{fmtArea(r.area)}</td>
                <td className="num">{pct(r.share)}</td>
                <td className="num">{r.gfa ? fmtArea(r.gfa) : '–'}</td>
                <td className="num">{r.gfa ? `${(r.far * 100).toFixed(0)}%` : '–'}</td>
                <td className="num">{r.units || '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <span className="small">סה״כ בנוי: <span className="num">{fmtArea(t.massGfa)}</span>{t.massUnits ? <>, כ־<span className="num">{t.massUnits}</span> יחידות דיור (לפי השטח הממוצע שהוגדר לכל בניין)</> : null}. האחוזים מתוך {t.base > 0 && t.base !== t.total ? 'שטח המגרש' : 'סך שטחי הייעודים'}.</span>
      {t.outside > 0 && <span className="small muted">{t.outside} בניינים מחוץ לכל ייעוד (נספרים רק בסה״כ).</span>}
      <span className="small muted">רח״ק כאן = שטח בנוי חלקי שטח הייעוד. הבנוי מחושב משטח הבניין כפול מספר הקומות.</span>
      <div className="note-demo">{URBAN_DISCLAIMER}</div>
    </div>
  );
}
