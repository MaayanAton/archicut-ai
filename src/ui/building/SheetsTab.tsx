// Submission sheets of a building project: an automatic first layout, items moved by dragging, each drawing at its
// own scale, and export to PDF / SVG / PNG / print at the exact paper size. Drawings are never shrunk to fit.

import { STUDIO_KEY } from '../view3d/studioSheet';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../document/store';
import { uid } from '../../document/factory';
import type { Project } from '../../document/types';
import { planTiles } from '../../drawing/tiles6';
import { exportPdf, exportSvg, exportTiledPdf, printSheet, sheetToCanvas } from '../../drawing/exporters';
import { downloadBlob, safeFileName } from '../../storage/storage';
import { scaleLabel } from '../../drawing/page';
import { Check, Seg, toast, confirmDialog } from '../common';
import { Icons } from '../icons';
import { MField } from '../site/fields';
import { PLAN_KIND_LABELS, type BSheet, type BSheetItem, type BuildingData, type PlanKind, type PlanOutside, type SheetPaper } from '../../building/types';
import { buildModel, sortedLevels } from '../../building/model';
import { aroundBSheet, autoBSheet, behindUsual, bFitItem, bItemLabel, bItemSizeFor, bSheetArea, bSheetPaper, buildBSheet, B_SHEET_SCALES, PLAN_REACH, REACH_ALL } from '../../building/render/sheet';
import { groundFloor } from '../../building/render/outside';
import { outsideOf } from '../../building/outside';
import { hasOutside } from '../../building/around61';
import { buildingPicture } from '../../building/three';
import { designsIn } from '../../site/homeItems';
import { modelsReady, pictureSolid } from '../../render6/buildingScene';
import { surroundedPicture } from '../../render6/sheetPicture';
import { BModeToggle, BPanelAside } from './Panels';
import { bSectionTitle } from './SectionsTab';
import { setMeasureView } from '../measure/host';
import type { SetB } from './PlanEditor';
import { keepMiddle } from '../sheetPlace';

type BProject = Extract<Project, { type: 'building' }>;

const PNG_DPI: Record<SheetPaper, number> = { A4: 300, A3: 300, A2: 200, A1: 150 };

/** Cheap fingerprint of the model, to tell when a 3D picture on a sheet is out of date. */
export function bModelKey(d: BuildingData) {
  const s = JSON.stringify([d.levels.map((l) => [l.id, l.elevation, l.ceilingHeight, l.slabThickness, l.autoFloor, l.autoCeiling]), d.walls, d.openings, d.rooms, d.slabs, d.stairs, d.roofs, d.furniture, d.columns, d.beams, d.groundLevel]);
  return fingerprint(s);
}
/** 6.1: of a picture with the surroundings. */
const aroundKey = (d: BuildingData) => `${bModelKey(d)}|${fingerprint(JSON.stringify([d.around, d.yard, d.lot, d.groundLevel]))}`;
function fingerprint(s: string) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `${s.length}-${h >>> 0}`;
}

/** The 3D picture of a sheet; waits for the detailed furniture of the project. */
export async function bSnapshotFor(d: BuildingData, it: Extract<BSheetItem, { type: 'view3d' }>): Promise<string | null> {
  const px = (mm: number) => Math.round((mm / 25.4) * 200);
  const model = buildModel(d, 'proposed'), out = it.rich && it.around ? outsideOf(d, model) : null;
  await modelsReady(d, undefined, designsIn(out?.own));
  if (out) return surroundedPicture(d, model, out, it.view, Math.min(px(it.w), 3000), Math.min(px(it.h), 3000));
  return buildingPicture(d, model, it.view, Math.min(px(it.w), 3000), Math.min(px(it.h), 3000), { levels: null, roofs: true, ceilings: false, furniture: true }, it.view !== 'persp', { rich: !!it.rich, solid: pictureSolid(d) });
}

export function SheetsTab({ project, setData }: { project: BProject; setData: SetB }) {
  const d = project.data;
  const [cur, setCur] = useState<string | null>(d.sheets[0]?.id ?? null);
  const [selItem, setSelItem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const sheet = d.sheets.find((s) => s.id === cur) ?? d.sheets[0] ?? null;
  const key = useMemo(() => bModelKey(d), [d]), keyOut = useMemo(() => aroundKey(d), [d]), keyOf = (it: { rich?: boolean; around?: boolean }) => (it.rich && it.around ? keyOut : key);
  const build = useMemo(() => (sheet ? buildBSheet(d, sheet, { screen: true, selected: selItem, demo: project.demo }) : null), [d, sheet, selItem, project.demo]);
  const setSheet = (patch: Partial<BSheet>, record = true) => sheet && setData((dd) => ({ ...dd, sheets: dd.sheets.map((s) => (s.id === sheet.id ? { ...s, ...patch } : s)) }), record);
  const setItem = (id: string, patch: Partial<BSheetItem>, record = true) => sheet && setData((dd) => ({ ...dd, sheets: dd.sheets.map((s) => (s.id === sheet.id ? { ...s, items: s.items.map((it) => (it.id === id ? ({ ...it, ...patch } as BSheetItem) : it)) } : s)) }), record);

  // A 3D picture that was never taken (for example on a demo sheet) is taken once, the first time the sheet is shown.
  useEffect(() => {
    if (!sheet) return;
    const pending = sheet.items.filter((it) => it.type === 'view3d' && !it.image && !it.imageKey);
    if (!pending.length) return;
    let gone = false;
    const t = window.setTimeout(async () => {
      for (const it of pending) if (it.type === 'view3d') {
        const img = await bSnapshotFor(d, it);
        if (gone) return;
        setItem(it.id, { image: img, imageKey: img ? keyOf(it) : 'no-webgl' }, false);
      }
    }, 60);
    return () => { gone = true; window.clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet?.id]);

  const newSheet = async (auto: boolean | 'around') => {
    const base = { id: uid(), name: auto === 'around' ? 'גיליון סביבה' : `גיליון ${d.sheets.length + 1}`, paper: 'A2' as const, orientation: 'landscape' as const, blackWhite: false, frame: true, ruler: true };
    let s: BSheet = { ...base, items: [] };
    // 6.1: the sheet of the surroundings needs an elevation from the street.
    const made = auto === 'around' ? aroundBSheet(d, base, uid, '') : null;
    if (made) s = made.sheet;
    else if (auto) s = autoBSheet(d, base, uid, '');
    const v = s.items.find((x) => x.type === 'view3d');
    if (v && v.type === 'view3d') {
      setBusy('picture');
      try { v.image = await bSnapshotFor(d, v); v.imageKey = keyOf(v); } finally { setBusy(null); }
    }
    setData((dd) => ({ ...dd, sheets: [...dd.sheets, s], ...(made?.section ? { sections: [...dd.sections, made.section] } : {}) }));
    setCur(s.id);
    setSelItem(null);
  };

  const levelId = (sortedLevels(d).find((l) => l.elevation >= -1) ?? sortedLevels(d)[0]).id;
  const addItem = async (type: BSheetItem['type'], extra: Record<string, unknown> = {}) => {
    if (!sheet) return;
    const area = bSheetArea(sheet);
    const base = { id: uid(), x: area.x + 6, y: area.y + 6 };
    let it: BSheetItem;
    if (type === 'plan') {
      const probe: Extract<BSheetItem, { type: 'plan' }> = { ...base, type: 'plan', scale: 1, levelId: String(extra.levelId ?? levelId), plan: (extra.plan as PlanKind) ?? 'plan', dims: true, title: '', ...(extra.outside ? { outside: extra.outside as PlanOutside } : {}) };
      it = { ...probe, scale: bFitItem(d, probe, area.w - 12, area.h - 12) ?? 200 };
    } else if (type === 'section') {
      const probe: Extract<BSheetItem, { type: 'section' }> = { ...base, type: 'section', scale: 1, sectionId: String(extra.sectionId), title: '', ...(behindUsual(d) ? { behind: true } : {}) };
      it = { ...probe, scale: bFitItem(d, probe, area.w - 12, area.h - 12) ?? 200 };
    } else if (type === 'view3d') {
      it = { ...base, type: 'view3d', w: 120, h: 80, view: 'iso', image: null, imageKey: '', title: 'מבט תלת־ממדי' };
      it.image = await bSnapshotFor(d, it);
      it.imageKey = key;
      if (!it.image) toast('המכשיר לא תומך בתלת־ממד (WebGL), ולכן אין צילום של המודל.');
    } else if (type === 'legend') it = { ...base, type: 'legend', title: 'מקרא' };
    else if (type === 'north') it = { ...base, type: 'north', size: 16 };
    else if (type === 'text') it = { ...base, type: 'text', text: 'כותרת', size: 6, bold: true };
    else if (type === 'areas') it = { ...base, type: 'areas', title: 'טבלת שטחים' };
    else if (type === 'openings') it = { ...base, type: 'openings', title: '' };
    else it = { ...base, type: 'info' };
    setSheet({ items: [...sheet.items, it] });
    setSelItem(it.id);
  };

  // ---------- preview, with drag to move items ----------
  const wrap = useRef<HTMLDivElement>(null);
  const [avail, setAvail] = useState({ w: 800, h: 600 });
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAvail({ w: el.clientWidth - 32, h: el.clientHeight - 32 }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [sheet?.id]);
  const paper = sheet ? bSheetPaper(sheet) : { w: 594, h: 420 };
  const pk = Math.max(0.1, Math.min(avail.w / paper.w, avail.h / paper.h));
  const dragRef = useRef<{ id: string; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);
  const toPaper = (e: React.PointerEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); return { x: (e.clientX - r.left) / pk, y: (e.clientY - r.top) / pk }; };
  const onDown = (e: React.PointerEvent) => {
    if (!build || !sheet) return;
    const p = toPaper(e);
    const hit = [...sheet.items].reverse().find((it) => { const b = build.boxes.get(it.id)!; return p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h; });
    setSelItem(hit?.id ?? null);
    if (hit) { dragRef.current = { id: hit.id, sx: p.x, sy: p.y, ox: hit.x, oy: hit.y, moved: false }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }
  };
  const onMove = (e: React.PointerEvent) => {
    const dr = dragRef.current;
    if (!dr) return;
    const p = toPaper(e);
    const dx = p.x - dr.sx, dy = p.y - dr.sy;
    if (!dr.moved && Math.hypot(dx, dy) * pk < 3) return;
    if (!dr.moved) { dr.moved = true; useStore.getState().checkpoint(project.id); }
    setItem(dr.id, { x: Math.round((dr.ox + dx) * 2) / 2, y: Math.round((dr.oy + dy) * 2) / 2 }, false);
  };
  const onUp = () => { dragRef.current = null; };

  const baseName = `${project.name} - ${sheet?.name ?? 'גיליון'}`;
  const doExport = async (kind: 'pdf' | 'svg' | 'png' | 'print' | 'tiles') => {
    if (!sheet) return;
    const clean = buildBSheet(d, sheet, { demo: project.demo });
    if (clean.problems.length && !(await confirmDialog('יש בעיות בגיליון', `${clean.problems.length} פריטים חורגים מהגיליון או חופפים. השרטוטים לא יוקטנו. להמשיך בכל זאת?`, 'המשך'))) return;
    setBusy(kind);
    try {
      if (kind === 'pdf') await exportPdf(clean.svg, clean.paper, baseName);
      else if (kind === 'tiles') { const n = await exportTiledPdf(clean.svg, clean.paper, baseName); toast(`נוצר PDF של ${n} דפי A4 ועוד דף הרכבה. מדפיסים בגודל אמיתי (100%).`); }
      else if (kind === 'svg') exportSvg(clean.svg, baseName);
      else if (kind === 'print') printSheet(clean.svg, clean.paper);
      else {
        const c = await sheetToCanvas(clean.svg, clean.paper, PNG_DPI[sheet.paper]);
        const blob: Blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('PNG'))), 'image/png'));
        downloadBlob(blob, `${safeFileName(baseName)}.png`);
      }
    } catch (e) {
      console.error(e);
      toast('הייצוא נכשל. נסי שוב, או נסי פורמט אחר.');
    } finally { setBusy(null); }
  };

  const item = sheet?.items.find((x) => x.id === selItem) ?? null;
  const itemProblems = build?.problems.filter((p) => p.id === selItem) ?? [];
  /** 6.1: the scale at which a drawing that is too large for the sheet fits, and a place for it. */
  const smaller = useMemo(() => {
    const b = item && build?.boxes.get(item.id);
    if (!sheet || !b || (item.type !== 'plan' && item.type !== 'section')) return null;
    const a = bSheetArea(sheet);
    if (b.w <= a.w && b.h <= a.h) return null;
    const scale = bFitItem(d, item, a.w - 4, a.h - 4);
    return scale && scale > item.scale ? { scale, x: a.x + 2, y: a.y + 2 } : null;
  }, [build, item, sheet, d]);
  const levels = sortedLevels(d).reverse(), ground = groundFloor(d);
  const planKinds: PlanKind[] = d.renovation ? ['plan', 'furniture', 'existing', 'demolition', 'proposed'] : ['plan', 'furniture'];

  return (
    <div className="workspace">
      <BPanelAside label="גיליונות הגשה">
        <BModeToggle />
        <div className="panel-section">
          <h3>{Icons.sheet} גיליונות הגשה</h3>
          <div className="row">
            <button className="btn sm primary" onClick={() => newSheet(true)}>{Icons.plus} גיליון אוטומטי</button>
            <button className="btn sm" onClick={() => newSheet(false)}>{Icons.plus} גיליון ריק</button>
            {hasOutside(d) && <button className="btn sm" disabled={!!busy} title="תוכנית סביבה, חזית מהרחוב ומבט תלת־ממדי על הבית בתוך הגינה והשכונה" onClick={() => newSheet('around')}>{Icons.plus} {busy === 'picture' ? 'מצלם את המודל…' : 'גיליון סביבה'}</button>}
          </div>
          {d.sheets.length > 0 && (
            <select className="input" value={sheet?.id ?? ''} onChange={(e) => { setCur(e.target.value); setSelItem(null); }} aria-label="בחירת גיליון">
              {d.sheets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
        </div>
        {sheet && (
          <>
            <div className="panel-section">
              <label className="field"><span>שם הגיליון</span><input className="input" value={sheet.name} onChange={(e) => setSheet({ name: e.target.value })} aria-label="שם הגיליון" /></label>
              <div className="field"><span>גודל דף</span><Seg value={sheet.paper} options={(['A4', 'A3', 'A2', 'A1'] as const).map((p) => ({ v: p, label: p }))} onChange={(v) => setSheet({ paper: v })} ariaLabel="גודל דף" /></div>
              <Seg value={sheet.orientation} options={[{ v: 'landscape', label: 'לרוחב' }, { v: 'portrait', label: 'לאורך' }]} onChange={(v) => setSheet({ orientation: v })} ariaLabel="כיוון הדף" />
              <div className="row">
                <Check checked={sheet.blackWhite} onChange={(v) => setSheet({ blackWhite: v })}>שחור־לבן</Check>
                <Check checked={sheet.frame} onChange={(v) => setSheet({ frame: v })}>מסגרת</Check>
                <Check checked={sheet.ruler} onChange={(v) => setSheet({ ruler: v })}>סרגל 100 מ״מ</Check>
              </div>
              <button className="btn sm danger" onClick={async () => { if (await confirmDialog('מחיקת גיליון', `למחוק את "${sheet.name}"?`, 'מחיקה', true)) { setData((dd) => ({ ...dd, sheets: dd.sheets.filter((s) => s.id !== sheet.id) })); setCur(null); } }}>{Icons.trash} מחיקת הגיליון</button>
            </div>
            <div className="panel-section">
              <h3>הוספה לגיליון</h3>
              <div className="field">
                <span>תוכניות</span>
                {levels.map((l) => (
                  <div key={l.id} className="row" style={{ flexWrap: 'wrap' }}>
                    <span className="small" style={{ minWidth: 70 }}>{l.name}:</span>
                    {planKinds.map((k) => <button key={k} className="btn sm" onClick={() => addItem('plan', { levelId: l.id, plan: k })}>{PLAN_KIND_LABELS[k].replace('תוכנית ', '')}</button>)}
                  </div>
                ))}
                {hasOutside(d) && (
                  <div className="row" style={{ flexWrap: 'wrap' }}>
                    <span className="small" style={{ minWidth: 70 }}>סביבה:</span>
                    {ground && (d.around?.garden || !!d.yard?.length) && <button className="btn sm" onClick={() => addItem('plan', { levelId: ground.id, plan: 'furniture', outside: 'garden' })}>{ground.name} עם הגינה</button>}
                    <button className="btn sm" onClick={() => addItem('plan', { levelId: ground?.id ?? levelId, plan: 'furniture', outside: 'top' })}>תוכנית סביבה</button>
                  </div>
                )}
              </div>
              {d.sections.length ? (
                <div className="field"><span>חתכים וחזיתות</span>
                  <div className="row" style={{ flexWrap: 'wrap' }}>{d.sections.map((s) => <button key={s.id} className="btn sm" onClick={() => addItem('section', { sectionId: s.id })}>{bSectionTitle(s)}</button>)}</div>
                </div>
              ) : <span className="small muted">אין עדיין חתכים או חזיתות. יוצרים אותם בלשונית "חתכים וחזיתות".</span>}
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <button className="btn sm" onClick={() => addItem('view3d')}>מבט תלת־ממדי</button>
                <button className="btn sm" onClick={() => addItem('areas')}>טבלת שטחים</button>
                <button className="btn sm" onClick={() => addItem('openings')}>רשימת דלתות וחלונות</button>
                <button className="btn sm" onClick={() => addItem('legend')}>מקרא</button>
                <button className="btn sm" onClick={() => addItem('north')}>חץ צפון</button>
                <button className="btn sm" onClick={() => addItem('text')}>טקסט / כותרת</button>
                <button className="btn sm" onClick={() => addItem('info')}>פרטי הגשה</button>
              </div>
            </div>
            {item && (
              <div className="panel-section" data-testid="bsheet-item">
                <div className="row" style={{ justifyContent: 'space-between' }}><h3>{bItemLabel(d, item)}</h3><button className="btn ghost sm icon" aria-label="סגירה" onClick={() => setSelItem(null)}>{Icons.close}</button></div>
                {itemProblems.map((p, i) => <div key={i} className="notice danger">{Icons.warn}<span>{p.msg}</span></div>)}
                {smaller && <button className="btn sm" onClick={() => setItem(item.id, smaller)}>התאמה לגיליון: {scaleLabel(smaller.scale)}</button>}
                <div className="grid2">
                  <MField label="מיקום X בדף" kind="n" unit="מ״מ" value={item.x} onChange={(v) => setItem(item.id, { x: v })} />
                  <MField label="מיקום Y בדף" kind="n" unit="מ״מ" value={item.y} onChange={(v) => setItem(item.id, { y: v })} />
                </div>
                {(item.type === 'plan' || item.type === 'section') && (
                  <label className="field"><span>קנה מידה</span>
                    <select className="input" value={item.scale} onChange={(e) => setItem(item.id, { scale: Number(e.target.value) })} aria-label="קנה מידה">
                      {(B_SHEET_SCALES.includes(item.scale) ? B_SHEET_SCALES : [...B_SHEET_SCALES, item.scale].sort((a, b) => a - b)).map((sc) => <option key={sc} value={sc}>{scaleLabel(sc)}</option>)}
                    </select>
                  </label>
                )}
                {(item.type === 'plan' || item.type === 'section') && (d.measures?.length || d.measureView) && (
                  d.measureView?.hide
                    ? <div className="notice info">{Icons.info}<span>המידות מוסתרות כרגע בכל הפרויקט. <button className="btn sm" onClick={() => setData((dd) => setMeasureView(dd, { hide: false }))}>הצגת המידות</button></span></div>
                    : <Check checked={item.measures !== false} onChange={(v) => setItem(item.id, { measures: v ? undefined : false })}>המדידות והמידות האוטומטיות</Check>
                )}
                {item.type === 'plan' && (
                  <>
                    {item.outside !== 'top' && (
                      <>
                    <label className="field"><span>קומה</span><select className="input" value={item.levelId} onChange={(e) => setItem(item.id, { levelId: e.target.value })} aria-label="קומה">{levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
                    <label className="field"><span>סוג התוכנית</span><select className="input" value={item.plan} onChange={(e) => setItem(item.id, { plan: e.target.value as PlanKind })} aria-label="סוג התוכנית">{planKinds.map((k) => <option key={k} value={k}>{PLAN_KIND_LABELS[k]}</option>)}</select></label>
                    <Check checked={item.dims} onChange={(v) => setItem(item.id, { dims: v })}>מידות כלליות של המבנה</Check>
                      </>
                    )}
                    {(hasOutside(d) || item.outside) && <PlanAround d={d} item={item} set={(p) => setItem(item.id, { ...p, ...keepMiddle(item, bItemSizeFor(d, item), bItemSizeFor(d, { ...item, ...p }), bSheetArea(sheet!)) })} />}
                  </>
                )}
                {item.type === 'section' && (hasOutside(d) || item.behind) && (
                  <>
                    <Check checked={!!item.behind} onChange={(v) => setItem(item.id, { behind: v || undefined, ...(v ? {} : { reach: undefined }) })}>השכונה והגינה ברקע</Check>
                    {item.behind && (
                      <label className="field"><span>רוחב השרטוט</span>
                        <select className="input" value={item.reach ?? 0} onChange={(e) => setItem(item.id, { reach: Number(e.target.value) || undefined })} aria-label="רוחב השרטוט">
                          <option value={0}>כרוחב הבית</option>
                          {[5, 10, 25, 50].map((m) => <option key={m} value={m * 1000}>{`הבית ועוד ${m} מ׳ מכל צד`}</option>)}
                        </select>
                      </label>
                    )}
                  </>
                )}
                {(item.type === 'plan' || item.type === 'section' || item.type === 'view3d' || item.type === 'legend' || item.type === 'areas' || item.type === 'openings') && (
                  <label className="field"><span>כותרת</span><input className="input" value={item.title} placeholder={bItemLabel(d, { ...item, title: '' } as BSheetItem)} onChange={(e) => setItem(item.id, { title: e.target.value })} aria-label="כותרת" /></label>
                )}
                {item.type === 'view3d' && (
                  <>
                    <div className="grid2">
                      <MField label="רוחב" kind="n" unit="מ״מ" value={item.w} min={20} onChange={(v) => setItem(item.id, { w: v })} />
                      <MField label="גובה" kind="n" unit="מ״מ" value={item.h} min={20} onChange={(v) => setItem(item.id, { h: v })} />
                    </div>
                    {item.imageKey === STUDIO_KEY ? (
                      <div className="notice info" data-testid="studio-image-note">{Icons.photo}<span>תמונת הדמיה מהסטודיו, מתוך הפרויקט. כדי לעדכן אותה אחרי שינוי, יוצרים תמונה חדשה בסטודיו (לשונית תלת־ממד) ומוסיפים אותה לגיליון.</span></div>
                    ) : (
                      <>
                        <Seg value={item.view} options={[{ v: 'iso', label: 'איזומטרי' }, { v: 'persp', label: 'פרספקטיבה' }]} onChange={(v) => setItem(item.id, { view: v })} ariaLabel="סוג המבט" />
                        <Check checked={!!item.rich} onChange={async (v) => { const next = { ...item, rich: v || undefined, around: v ? item.around : undefined }; setItem(item.id, { rich: next.rich, around: next.around, image: await bSnapshotFor(d, next), imageKey: keyOf(next) }); }}>מראה ריאליסטי (חומרים, אור וצל)</Check>
                        {(hasOutside(d) || item.around) && <Check checked={!!item.around} onChange={async (v) => { const next = { ...item, around: v || undefined, rich: v || item.rich }; setItem(item.id, { around: next.around, rich: next.rich, image: await bSnapshotFor(d, next), imageKey: keyOf(next) }); }}>בתוך הגינה והשכונה</Check>}
                        {item.imageKey !== keyOf(item) && <div className="notice warn">{Icons.warn}<span>המודל השתנה מאז הצילום.</span></div>}
                        <button className="btn sm" onClick={async () => { const img = await bSnapshotFor(d, item); if (!img) toast('אין תמיכה בתלת־ממד במכשיר הזה.'); setItem(item.id, { image: img, imageKey: keyOf(item) }); }}>{Icons.camera} צילום מחדש מהמודל</button>
                        <span className="small muted">לתמונה ריאליסטית מלאה עם נוף, שמיים ותאורת שעה: סטודיו להדמיה בלשונית תלת־ממד, ואז "הוספה לגיליון ההגשה".</span>
                      </>
                    )}
                  </>
                )}
                {item.type === 'text' && (
                  <>
                    <label className="field"><span>טקסט</span><input className="input" value={item.text} onChange={(e) => setItem(item.id, { text: e.target.value })} aria-label="טקסט" /></label>
                    <div className="grid2">
                      <MField label="גובה אותיות" kind="n" unit="מ״מ" value={item.size} min={1} max={60} onChange={(v) => setItem(item.id, { size: v })} />
                      <Check checked={item.bold} onChange={(v) => setItem(item.id, { bold: v })}>מודגש</Check>
                    </div>
                  </>
                )}
                {item.type === 'north' && <MField label="קוטר" kind="n" unit="מ״מ" value={item.size} min={6} max={80} onChange={(v) => setItem(item.id, { size: v })} />}
                {item.type === 'info' && <InfoFields d={d} setData={setData} />}
                <button className="btn sm danger" onClick={() => { setSheet({ items: sheet.items.filter((x) => x.id !== item.id) }); setSelItem(null); }}>{Icons.trash} הסרה מהגיליון</button>
              </div>
            )}
            {!item && (
              <div className="panel-section">
                <h3>פרטי ההגשה</h3>
                <InfoFields d={d} setData={setData} />
              </div>
            )}
            <div className="panel-section">
              <h3>ייצוא והדפסה</h3>
              {build && build.problems.length > 0 ? (
                <div className="notice danger" role="alert">{Icons.warn}<span>{build.problems.length} בעיות: {[...new Set(build.problems.map((p) => `${bItemLabel(d, sheet.items.find((x) => x.id === p.id)!)}: ${p.msg}`))].join(' · ')}</span></div>
              ) : <div className="notice ok">{Icons.check}<span>כל השרטוטים נכנסים לגיליון בקנה המידה שנבחר.</span></div>}
              <button className="btn primary" disabled={!!busy} onClick={() => doExport('pdf')}>{busy === 'pdf' ? 'מכין PDF…' : 'PDF'}</button>
              <div className="grid3">
                <button className="btn" disabled={!!busy} onClick={() => doExport('svg')}>SVG</button>
                <button className="btn" disabled={!!busy} onClick={() => doExport('png')}>{busy === 'png' ? '…' : 'PNG'}</button>
                <button className="btn" disabled={!!busy} onClick={() => doExport('print')} aria-label="הדפסה">{Icons.print}</button>
              </div>
              {sheet.paper !== 'A4' && <button className="btn" disabled={!!busy} onClick={() => doExport('tiles')} data-testid="export-tiles">{Icons.print} {busy === 'tiles' ? 'מכין דפים…' : `הדפסה על דפי A4 להדבקה (${planTiles(paper).tiles.length} דפים)`}</button>}
              <span className="small muted">הגיליון יוצא בגודל {sheet.paper} מדויק. בהדפסה בחרי "גודל בפועל / 100%". PNG נשמר ב-{PNG_DPI[sheet.paper]} DPI.{sheet.paper !== 'A4' ? ' בלי מדפסת גדולה: דפי A4 בגודל אמיתי עם רצועות הדבקה, קווי חיתוך, צלבי התאמה ודף הרכבה.' : ''}</span>
            </div>
          </>
        )}
      </BPanelAside>
      <section className="stage">
        {sheet && build ? (
          <div className="preview-wrap" ref={wrap} tabIndex={0} role="region" aria-label="תצוגה מקדימה של הדף">
            <div className="preview-page sheet-page" style={{ width: paper.w * pk, height: paper.h * pk }} data-testid="bsheet-preview"
              onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>{build.svg}</div>
          </div>
        ) : (
          <div className="empty-stage"><div className="notice info">{Icons.info}<span>אין עדיין גיליונות. "גיליון אוטומטי" יוצר גיליון עם התוכניות, החתכים והחזיתות, מבט תלת־ממדי, מקרא, חץ צפון, טבלת שטחים, רשימת פתחים ופרטי הגשה. אפשר להזיז ולשנות כל פריט.</span></div></div>
        )}
      </section>
    </div>
  );
}

/** 6.1: what a plan shows around the house. */
function PlanAround({ d, item, set }: { d: BuildingData; item: Extract<BSheetItem, { type: 'plan' }>; set: (p: Partial<Extract<BSheetItem, { type: 'plan' }>>) => void }) {
  const around = !!d.around?.on, garden = !!d.around?.garden || !!d.yard?.length, wide = item.outside === 'around' || item.outside === 'top';
  return (
    <>
      <label className="field"><span>מסביב לבית</span>
        <select className="input" value={item.outside ?? ''} onChange={(e) => set({ outside: (e.target.value || undefined) as PlanOutside | undefined, reach: undefined })} aria-label="מסביב לבית">
          <option value="">בלי סביבה</option>
          {(garden || item.outside === 'garden') && <option value="garden">עם הגינה</option>}
          {(around || item.outside === 'around') && <option value="around">עם הגינה והשכונה</option>}
          <option value="top">תוכנית סביבה: הבית מלמעלה</option>
        </select>
      </label>
      {wide && around && (
        <label className="field"><span>כמה מהשכונה מראים</span>
          <select className="input" value={item.reach ?? PLAN_REACH[item.outside!]} onChange={(e) => set({ reach: Number(e.target.value) })} aria-label="כמה מהשכונה מראים">
            {[5, 10, 25, 50].map((m) => <option key={m} value={m * 1000}>{`${m} מ׳ מסביב למגרש`}</option>)}
            <option value={REACH_ALL}>את כולה</option>
          </select>
        </label>
      )}
    </>
  );
}

function InfoFields({ d, setData }: { d: BuildingData; setData: SetB }) {
  const f: { key: keyof BuildingData['info']; label: string }[] = [
    { key: 'projectTitle', label: 'שם הפרויקט' }, { key: 'student', label: 'שם הסטודנטית' }, { key: 'course', label: 'קורס' },
    { key: 'lecturer', label: 'מרצה' }, { key: 'institution', label: 'מוסד' }, { key: 'date', label: 'תאריך' }, { key: 'sheetNo', label: 'גיליון מס׳' },
  ];
  return (
    <div className="grid2">
      {f.map((x) => (
        <label key={x.key} className="field" style={x.key === 'projectTitle' ? { gridColumn: '1 / -1' } : undefined}><span>{x.label}</span>
          <input className="input" value={d.info[x.key]} onChange={(e) => setData((dd) => ({ ...dd, info: { ...dd.info, [x.key]: e.target.value } }))} aria-label={x.label} />
        </label>
      ))}
      <span className="small muted" style={{ gridColumn: '1 / -1' }}>הפרטים נשמרים רק במכשיר ובקובץ הפרויקט. שדה ריק נשאר ריק בגיליון.</span>
    </div>
  );
}
