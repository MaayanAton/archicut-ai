// 6.0 plan import: automatic DRAFT of walls, openings and rooms from the calibrated background of a level. The
// draft is shown dashed over the plan; nothing enters the project until "הוספה לתוכנית" (one undo step). Then every
// wall, opening and room is an ordinary element to check and correct against the plan.

import type { ReactNode } from 'react';
import { useState } from 'react';
import { create } from 'zustand';
import type { BackgroundImage } from '../../document/types';
import type { BuildingData, Level } from '../../building/types';
import { detectPlan, type PlanDraft } from '../../building/detect6';
import { newOpening, newRoom, newWall } from '../../building/factories';
import { uid } from '../../document/factory';
import { type Vec2, v2 } from '../../geometry/vec';
import type { ViewCtx } from '../../drawing/viewport';
import { Check, toast } from '../common';
import { Icons } from '../icons';
import type { SetB } from './PlanEditor';
import { useBldUi } from './bldUi';

/** The draft of the current level (interface state, never saved). */
export const useDraft6 = create<{ levelId: string | null; draft: PlanDraft | null }>(() => ({ levelId: null, draft: null }));

const MAX_SIDE = 2400;

/** Grey pixels of the background image, at most MAX_SIDE pixels on its long side, and their size in mm. */
async function grayOf(bg: BackgroundImage): Promise<{ g: { w: number; h: number; px: Uint8Array }; mmPerPx: number }> {
  const img = new Image();
  img.src = bg.dataUrl;
  await img.decode();
  const k = Math.min(1, MAX_SIDE / Math.max(bg.pxW, bg.pxH));
  const w = Math.max(1, Math.round(bg.pxW * k)), h = Math.max(1, Math.round(bg.pxH * k));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const px = new Uint8Array(w * h);
  for (let i = 0; i < px.length; i++) px[i] = Math.round(0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]);
  // the image is the same picture at a smaller size: one of its pixels covers bg.pxW / w original pixels
  return { g: { w, h, px }, mmPerPx: (bg.mmPerPx ?? 1) * (bg.pxW / w) };
}

/** Adds the draft to the level as ordinary walls, openings and rooms. Returns the data and the new ids. */
export function addDraft(d: BuildingData, levelId: string, draft: PlanDraft, newId: () => string = uid): { data: BuildingData; ids: string[] } {
  const phase = d.renovation ? (d.drawPhase === 'new' ? 'new' : 'existing') : 'new';
  const walls = draft.walls.map((w) => newWall(newId(), levelId, w.a, w.b, { thickness: w.t, kind: w.kind, phase }));
  const openings = draft.openings.filter((o) => walls[o.wall]).map((o) => newOpening(newId(), walls[o.wall].id, o.kind, o.pos, { width: o.width, phase }));
  const n0 = d.rooms.filter((r) => r.levelId === levelId).length;
  const rooms = draft.rooms.map((r, i) => newRoom(newId(), levelId, `חדר ${n0 + i + 1}`, r.seed));
  return {
    data: { ...d, walls: [...d.walls, ...walls], openings: [...d.openings, ...openings], rooms: [...d.rooms, ...rooms] },
    ids: [...walls.map((w) => w.id), ...openings.map((o) => o.id), ...rooms.map((r) => r.id)],
  };
}

/** The dashed draft over the plan. */
export function renderDraft(draft: PlanDraft, ctx: ViewCtx): ReactNode[] {
  const out: ReactNode[] = [];
  const C = '#e8710a';
  draft.walls.forEach((w, i) => {
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
    const u = v2((w.b.x - w.a.x) / L, (w.b.y - w.a.y) / L), n = v2(-u.y * w.t / 2, u.x * w.t / 2);
    const P = (p: Vec2) => ctx.T(p);
    const pts = [P(v2(w.a.x + n.x, w.a.y + n.y)), P(v2(w.b.x + n.x, w.b.y + n.y)), P(v2(w.b.x - n.x, w.b.y - n.y)), P(v2(w.a.x - n.x, w.a.y - n.y))];
    out.push(<polygon key={`dw${i}`} data-testid="draft-wall" points={pts.map((p) => `${p.x},${p.y}`).join(' ')} fill={C} fillOpacity={0.22} stroke={C} strokeWidth={1.5} strokeDasharray="6 4" />);
  });
  draft.openings.forEach((o, i) => {
    const w = draft.walls[o.wall];
    if (!w) return;
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
    const u = v2((w.b.x - w.a.x) / L, (w.b.y - w.a.y) / L);
    const a = ctx.T(v2(w.a.x + u.x * (o.pos - o.width / 2), w.a.y + u.y * (o.pos - o.width / 2))), b = ctx.T(v2(w.a.x + u.x * (o.pos + o.width / 2), w.a.y + u.y * (o.pos + o.width / 2)));
    out.push(<line key={`do${i}`} data-testid="draft-opening" x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={o.kind === 'door' ? '#1f7a3a' : '#1a6fd1'} strokeWidth={Math.max(4, w.t * ctx.k)} strokeOpacity={0.55} />);
  });
  draft.rooms.forEach((r, i) => {
    const p = ctx.T(r.seed);
    out.push(<g key={`dr${i}`} data-testid="draft-room"><circle cx={p.x} cy={p.y} r={7} fill="#fff" stroke={C} strokeWidth={2} /><text x={p.x} y={p.y - 11} textAnchor="middle" fontSize={12} fill={C} fontWeight={700}>{(r.area / 1e6).toFixed(1)} מ״ר?</text></g>);
  });
  return out;
}

export function DetectSection({ level, setData }: { level: Level; setData: SetB }) {
  const bg = level.background!;
  const { draft, levelId } = useDraft6();
  const [outlined, setOutlined] = useState(false);
  const [busy, setBusy] = useState(false);
  const mine = levelId === level.id ? draft : null;
  const run = async () => {
    setBusy(true);
    try {
      const { g, mmPerPx } = await grayOf(bg);
      await new Promise((r) => setTimeout(r, 20));
      const dr = detectPlan(g, mmPerPx, level.bgOrigin, { outlined });
      useDraft6.setState({ levelId: level.id, draft: dr });
      if (!dr.walls.length) toast('לא נמצאו קירות בתמונה.');
    } catch (e) {
      console.error(e);
      toast('לא ניתן לקרוא את התמונה לזיהוי.');
    } finally { setBusy(false); }
  };
  const accept = () => {
    if (!mine) return;
    let ids: string[] = [];
    setData((dd) => { const r = addDraft(dd, level.id, mine); ids = r.ids; return r.data; });
    useDraft6.setState({ levelId: null, draft: null });
    useBldUi.getState().select(ids.slice(0, mine.walls.length));
    toast(`נוספו ${mine.walls.length} קירות, ${mine.openings.length} פתחים ו־${mine.rooms.length} חדרים. יש לבדוק כל אחד מול התוכנית ולתקן. ביטול: Ctrl+Z.`);
  };
  return (
    <div className="sub6" data-testid="detect6">
      <b className="small">זיהוי אוטומטי של קירות, פתחים וחדרים (טיוטה)</b>
      {!bg.mmPerPx ? (
        <span className="small muted">הזיהוי עובד רק אחרי כיול קנה המידה, כי כל מידה נקראת מהתמונה לפי הכיול. אין המצאה של מידות חסרות.</span>
      ) : (
        <>
          <Check checked={outlined} onChange={setOutlined}>הקירות מסומנים בשני קווים, בלי מילוי</Check>
          <button className="btn sm" disabled={busy || !bg.mmPerPx} onClick={run} data-testid="detect-run">{Icons.select} {busy ? 'מזהה…' : mine ? 'זיהוי מחדש' : 'זיהוי טיוטה מהתוכנית'}</button>
          {mine && (
            <>
              <div className="notice warn" role="status" data-testid="detect-msg">{Icons.warn}<span>
                טיוטה משוערת: {mine.walls.length} קירות, {mine.openings.length} פתחים ({mine.openings.filter((o) => o.kind === 'door').length} דלתות, {mine.openings.filter((o) => o.kind === 'window').length} חלונות), {mine.rooms.length} חדרים. מוצגת בקו מקווקו כתום מעל התוכנית.
                {mine.notes.length ? ` ${mine.notes.join(' ')}` : ''}
              </span></div>
              <div className="row">
                <button className="btn sm primary" disabled={!mine.walls.length} onClick={accept} data-testid="detect-accept">{Icons.check} הוספה לתוכנית</button>
                <button className="btn sm ghost" onClick={() => useDraft6.setState({ levelId: null, draft: null })} data-testid="detect-discard">ביטול הטיוטה</button>
              </div>
            </>
          )}
          <span className="small muted">הזיהוי נעשה במכשיר, בלי שירות חיצוני. הוא מוצא קירות ישרים אופקיים ואנכיים בלבד, ועלול לטעות או לפספס: קירות אלכסוניים או מעוגלים, חלונות שמסומנים כמו קיר, רהיטים כהים וטקסט מודגש. המידות נקראות מהתמונה המכוילת ומעוגלות ל־10 מ״מ, כך שהדיוק תלוי באיכות הסריקה ובכיול. הטיוטה אינה מדויקת לחלוטין: לפני השימוש יש לבדוק כל קיר, פתח וחדר מול התוכנית ולתקן.</span>
        </>
      )}
    </div>
  );
}
