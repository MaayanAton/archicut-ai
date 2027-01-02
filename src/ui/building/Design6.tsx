// 6.0 smart design panel: design a room or the whole house in one of 14 styles (finishes, colours, furniture
// materials, curtains, light colour), furnish a room automatically for its use, check the layout of a room, and
// keep design alternatives that can be compared (before / after pictures rendered from the project) and restored.
// Every change is one undo step; walls, openings and sizes are never changed.

import { useMemo, useState } from 'react';
import type { Project } from '../../document/types';
import { Check, Dialog, confirmDialog, toast } from '../common';
import { Icons } from '../icons';
import { FinishThumb } from '../materials/MaterialPicker';
import { richFinish } from '../../materials/finish';
import type { BuildingData } from '../../building/types';
import { buildModel, type BuildingModel } from '../../building/model';
import { buildingPicture } from '../../building/three';
import { modelsReady, pictureSolid } from '../../render6/buildingScene';
import { ALL_PARTS, MAX_ALTERNATIVES, STYLES6, alternativeDiff, applyStyle, makeAlternative, restoreAlternative, styleById, type StyleDef, type StyleParts } from '../../building/styles6';
import { ISSUE_LABELS, checkRoomLayout, furnishRoom, type LayoutIssue } from '../../building/furnish6';
import { ROOM_USES, roomUseOf, type RoomUse } from '../../building/roomUse';
import type { SetB } from './PlanEditor';
import { useBldUi } from './bldUi';

type BProject = Extract<Project, { type: 'building' }>;

/** A picture of the design of one level (or the house) seen from above without roofs, rendered from the project. */
export async function designShot(d: BuildingData, levelId: string | null, w = 640, h = 400, q = 0.85): Promise<string | null> {
  await modelsReady(d);
  try {
    const m = buildModel(d, 'proposed');
    const nets = m.levels.filter((l) => !levelId || l.level.id === levelId).flatMap((l) => l.rooms.map((r) => ({ net: r.net, z: l.level.elevation, h: l.level.ceilingHeight }))).filter((r) => r.net);
    const xs = nets.flatMap((r) => r.net!.map((p) => p.x)), ys = nets.flatMap((r) => r.net!.map((p) => p.y));
    const focus = nets.length ? { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys), z0: Math.min(...nets.map((r) => r.z)), z1: Math.max(...nets.map((r) => r.z + r.h)) } : undefined;
    return await buildingPicture(d, m, 'persp', w, h, { levels: levelId ? new Set([levelId]) : null, roofs: false, ceilings: false, furniture: true }, false, { rich: true, jpeg: q, focus, dir: [-0.42, -0.75, 1.25], solid: pictureSolid(d) });
  } catch {
    return null;
  }
}

function StyleCard({ s, on, onPick }: { s: StyleDef; on: boolean; onPick: () => void }) {
  const sw = [richFinish(s.floor.main.mat, s.floor.main.color), richFinish(s.wall.mat, s.wall.color), ...(s.accent ? [richFinish(s.accent.mat, s.accent.color)] : []), richFinish(s.uph.mat, s.uph.color), richFinish(s.wood)];
  return (
    <button type="button" className="style6-card" aria-pressed={on} data-testid={`style-${s.id}`} onClick={onPick} title={s.desc}>
      <span className="style6-sw">{sw.slice(0, 4).map((f, i) => <FinishThumb key={i} f={f} size={22} />)}</span>
      <b>{s.label}</b>
    </button>
  );
}

/** Before / after: the "before" picture over the "after" one, uncovered by a slider. */
export function CompareView({ before, after, labels = ['לפני', 'אחרי'] }: { before: string; after: string; labels?: [string, string] }) {
  const [x, setX] = useState(50);
  return (
    <div className="cmp6" data-testid="compare6">
      <div className="cmp6-stage">
        <img src={after} alt={labels[1]} draggable={false} />
        <img src={before} alt={labels[0]} draggable={false} className="cmp6-top" style={{ clipPath: `inset(0 0 0 ${100 - x}%)` }} />
        <span className="cmp6-tag right">{labels[0]}</span>
        <span className="cmp6-tag left">{labels[1]}</span>
        <span className="cmp6-line" style={{ right: `${x}%` }} />
      </div>
      <input type="range" min={0} max={100} value={x} onChange={(e) => setX(Number(e.target.value))} aria-label="השוואה לפני ואחרי" />
    </div>
  );
}

type Scope = { t: 'room'; id: string } | { t: 'level' } | { t: 'house' };

export function SmartDesignPanel({ project, model, setData, levelId, roomId }: { project: BProject; model: BuildingModel; setData: SetB; levelId: string; roomId?: string }) {
  const d = project.data;
  const rooms = useMemo(() => model.levels.flatMap((l) => l.rooms).filter((r) => r.net), [model]);
  const levelRooms = rooms.filter((r) => r.room.levelId === levelId);
  const [scopeV, setScope] = useState<string>(roomId ? `room:${roomId}` : 'level');
  const scope: Scope = roomId ? { t: 'room', id: roomId } : scopeV.startsWith('room:') ? { t: 'room', id: scopeV.slice(5) } : scopeV === 'house' ? { t: 'house' } : { t: 'level' };
  const ids = scope.t === 'room' ? [scope.id] : scope.t === 'level' ? levelRooms.map((r) => r.room.id) : rooms.map((r) => r.room.id);
  const [styleId, setStyle] = useState('modern');
  const [parts, setParts] = useState<StyleParts>(ALL_PARTS);
  const [furnishEmpty, setFurnishEmpty] = useState(true);
  const [keepBefore, setKeepBefore] = useState(true);
  const [more, setMore] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ before: string; after: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const s = styleById(styleId)!;
  const shotLevel = scope.t === 'house' ? null : scope.t === 'room' ? rooms.find((r) => r.room.id === scope.id)?.room.levelId ?? levelId : levelId;

  /** The project with the style (and, if asked, furniture for empty rooms), without saving it. */
  const styled = (dd: BuildingData) => {
    const m = buildModel(dd);
    let out = dd, furnished = 0, added = 0;
    if (furnishEmpty) for (const rid of ids) {
      const rm = m.levels.flatMap((l) => l.rooms).find((r) => r.room.id === rid);
      if (!rm?.net) continue;
      const has = out.furniture.some((f) => f.levelId === rm.room.levelId && rm.net && pointIn(f.p, rm.net));
      if (has) continue;
      const r = furnishRoom(out, m, rid, roomUseOf(rm.room.name), styleId);
      if (r.added.length) { furnished++; added += r.added.length; }
      out = r.data;
    }
    const st = applyStyle(out, m, ids, styleId, parts);
    return { data: st.data, rooms: st.rooms, surfaces: st.surfaces, items: st.items + added, furnished };
  };

  const apply = async () => {
    if (!ids.length) { toast('אין חדרים סגורים בהיקף שנבחר. סגרי חדר בקירות או שרטטי את גבולו.'); return; }
    const shot = keepBefore ? await designShot(d, shotLevel, 320, 200, 0.75) : null;
    let info = { rooms: 0, surfaces: 0, items: 0, furnished: 0 };
    setData((dd) => {
      const before = keepBefore ? makeAlternative(dd, `לפני ${s.label}`, undefined, shot ?? undefined) : null;
      const r = styled(dd);
      info = r;
      const alts = before ? [...(dd.alternatives ?? []), before].slice(-MAX_ALTERNATIVES) : dd.alternatives;
      return { ...r.data, ...(alts ? { alternatives: alts } : {}) };
    });
    setMsg(`הסגנון "${s.label}" הוחל על ${info.rooms} חדרים: ${info.surfaces} משטחי קיר, ${info.items} פריטים${info.furnished ? ` (${info.furnished} חדרים רוהטו)` : ''}.${keepBefore ? ' העיצוב הקודם נשמר כחלופה.' : ''} ביטול: Ctrl+Z.`);
  };

  const doPreview = () => {
    setBusy(true);
    setTimeout(async () => {
      const before = await designShot(d, shotLevel), after = await designShot(styled(d).data, shotLevel);
      setBusy(false);
      if (!before || !after) { toast('לא ניתן ליצור תמונה מקדימה במכשיר הזה (אין תמיכה בתלת־ממד).'); return; }
      setPreview({ before, after });
    }, 30);
  };

  return (
    <div className="panel-section" data-testid="design6">
      <h3>{Icons.sofa} עיצוב חכם לפי סגנון (6.0)</h3>
      {!roomId && (
        <label className="field"><span>מה לעצב</span>
          <select className="input" value={scopeV} onChange={(e) => setScope(e.target.value)} aria-label="היקף העיצוב">
            {levelRooms.map((r) => <option key={r.room.id} value={`room:${r.room.id}`}>{r.room.name}</option>)}
            <option value="level">כל החדרים בקומה</option>
            {d.levels.length > 1 && <option value="house">כל הבית</option>}
          </select>
        </label>
      )}
      <div className="style6-grid" role="group" aria-label="סגנונות">
        {STYLES6.map((x) => <StyleCard key={x.id} s={x} on={x.id === styleId} onPick={() => setStyle(x.id)} />)}
      </div>
      <span className="small muted">{s.desc}</span>
      <button type="button" className="btn sm ghost" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'פחות אפשרויות' : 'אפשרויות נוספות'}</button>
      {more && (
        <div className="col">
          <Check checked={parts.floors} onChange={(v) => setParts({ ...parts, floors: v })}>ריצוף</Check>
          <Check checked={parts.walls} onChange={(v) => setParts({ ...parts, walls: v })}>קירות, קיר הדגשה ותקרה</Check>
          <Check checked={parts.furniture} onChange={(v) => setParts({ ...parts, furniture: v })}>חומרים וצבעים של הרהיטים</Check>
          <Check checked={parts.curtains} onChange={(v) => setParts({ ...parts, curtains: v })}>וילונות</Check>
          <Check checked={parts.lights} onChange={(v) => setParts({ ...parts, lights: v })}>גוון התאורה</Check>
          <Check checked={furnishEmpty} onChange={setFurnishEmpty}>ריהוט אוטומטי לחדרים ריקים</Check>
          <Check checked={keepBefore} onChange={setKeepBefore}>שמירת העיצוב הנוכחי כחלופה לפני השינוי</Check>
        </div>
      )}
      <div className="row">
        <button type="button" className="btn sm" disabled={busy} onClick={doPreview}>{Icons.eye} {busy ? 'מכין…' : 'תצוגה מקדימה'}</button>
        <button type="button" className="btn sm primary" onClick={apply} data-testid="apply-style">{Icons.check} החלת הסגנון</button>
      </div>
      <span className="small muted">משנה רק גימורים, צבעים וחומרים{furnishEmpty ? ' ומוסיף ריהוט לחדרים ריקים' : ''}. קירות, פתחים ומידות אינם משתנים.</span>
      {msg && <div className="notice info" role="status" data-testid="style-msg">{Icons.info}<span>{msg}</span></div>}
      {preview && (
        <Dialog title={`תצוגה מקדימה: ${s.label}`} onClose={() => setPreview(null)}>
          <CompareView before={preview.before} after={preview.after} labels={['המצב הנוכחי', s.label]} />
          <span className="small muted">התמונות נוצרו מהפרויקט עצמו (מבט על ללא גג).</span>
          <div className="btns"><button className="btn primary" onClick={() => { apply(); setPreview(null); }}>החלת הסגנון</button></div>
        </Dialog>
      )}
      <FurnishSection project={project} model={model} setData={setData} levelRooms={levelRooms.map((r) => r.room)} roomId={scope.t === 'room' ? scope.id : levelRooms[0]?.room.id} styleId={styleId} fixed={!!roomId} />
      <AlternativesSection project={project} setData={setData} levelId={shotLevel} />
    </div>
  );
}

const pointIn = (p: { x: number; y: number }, pts: { x: number; y: number }[]) => {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
};

function FurnishSection({ project, model, setData, levelRooms, roomId, styleId, fixed }: { project: BProject; model: BuildingModel; setData: SetB; levelRooms: BuildingData['rooms']; roomId?: string; styleId: string; fixed: boolean }) {
  const [sel, setSel] = useState<string | undefined>(undefined);
  const rid = fixed ? roomId : sel && levelRooms.some((r) => r.id === sel) ? sel : roomId;
  const room = levelRooms.find((r) => r.id === rid);
  const [uses, setUses] = useState<Record<string, RoomUse>>({});
  const use = room ? uses[room.id] ?? roomUseOf(room.name) : 'other';
  const [replace, setReplace] = useState(true);
  const [res, setRes] = useState<{ added: number; missing: string[] } | null>(null);
  const [issues, setIssues] = useState<LayoutIssue[] | null>(null);
  if (!levelRooms.length) return null;
  const furnish = () => {
    if (!room) return;
    let r: ReturnType<typeof furnishRoom> | null = null;
    setData((dd) => { r = furnishRoom(dd, buildModel(dd), room.id, use, styleId, replace); return r.data; });
    const rr = r as ReturnType<typeof furnishRoom> | null;
    setRes(rr ? { added: rr.added.length, missing: rr.missing } : null);
    setIssues(null);
  };
  const check = () => { if (room) setIssues(checkRoomLayout(project.data, model, room.id)); };
  return (
    <div className="sub6" data-testid="furnish6">
      <h4>ריהוט אוטומטי ובדיקת סידור</h4>
      {!fixed && (
        <label className="field"><span>חדר</span>
          <select className="input" value={rid} onChange={(e) => { setSel(e.target.value); setRes(null); setIssues(null); }} aria-label="חדר לריהוט">
            {levelRooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
      )}
      {room && (
        <>
          <label className="field"><span>ייעוד החדר</span>
            <select className="input" value={use} onChange={(e) => setUses({ ...uses, [room.id]: e.target.value as RoomUse })} aria-label="ייעוד החדר">
              {ROOM_USES.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
            </select>
          </label>
          <Check checked={replace} onChange={setReplace}>להחליף פריטים שנוספו אוטומטית קודם (פריטים שלך נשארים)</Check>
          <div className="row">
            <button type="button" className="btn sm primary" disabled={use === 'other'} onClick={furnish} data-testid="furnish-room">{Icons.sofa} ריהוט החדר</button>
            <button type="button" className="btn sm" onClick={check} data-testid="check-room">{Icons.check} בדיקת הסידור</button>
          </div>
          {res && (
            <div className="notice info" role="status" data-testid="furnish-msg">{Icons.info}<span>נוספו {res.added} פריטים בסגנון שנבחר.{res.missing.length ? ` לא נמצא מקום מתאים ל: ${res.missing.join(', ')}.` : ''} כל פריט ניתן להזזה, לשינוי ולמחיקה. ביטול: Ctrl+Z.</span></div>
          )}
          {issues && (
            <div className="issues6" data-testid="layout-issues">
              {issues.length === 0 ? <span className="small" style={{ color: 'var(--ok, #2f8f4e)' }}>לא נמצאו התנגשויות, חסימות או מעברים צרים.</span> : (
                <ul>
                  {issues.map((i, k) => (
                    <li key={k}><b>{ISSUE_LABELS[i.kind]}:</b> {i.msg} <button type="button" className="btn sm ghost" onClick={() => useBldUi.getState().select(i.ids)}>בחירה</button></li>
                  ))}
                </ul>
              )}
              <span className="small muted">בדיקה בסיסית להמחשה: חפיפות, חריגה מהקירות, דלתות, חלונות ומרחב לפני פריטים. אינה תקן ואינה מחליפה בדיקה מקצועית.</span>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function AlternativesSection({ project, setData, levelId }: { project: BProject; setData: SetB; levelId: string | null }) {
  const d = project.data;
  const alts = d.alternatives ?? [];
  const [name, setName] = useState('');
  const [cmp, setCmp] = useState<{ before: string; after: string; title: string } | null>(null);
  const save = async () => {
    const nm = name.trim() || `חלופה ${alts.length + 1}`;
    if (alts.length >= MAX_ALTERNATIVES) { toast(`אפשר לשמור עד ${MAX_ALTERNATIVES} חלופות. מחקי חלופה ישנה.`); return; }
    const thumb = (await designShot(d, levelId, 320, 200, 0.75)) ?? undefined;
    setData((dd) => ({ ...dd, alternatives: [...(dd.alternatives ?? []), makeAlternative(dd, nm, undefined, thumb)] }));
    setName('');
    toast(`החלופה "${nm}" נשמרה.`);
  };
  const compare = async (i: number) => {
    const a = alts[i];
    const before = await designShot(restoreAlternative(d, a), levelId), after = await designShot(d, levelId);
    if (!before || !after) { toast('לא ניתן ליצור תמונה להשוואה במכשיר הזה.'); return; }
    setCmp({ before, after, title: `${a.name} מול העיצוב הנוכחי` });
  };
  const restore = async (i: number) => {
    const a = alts[i];
    if (!(await confirmDialog('שחזור חלופה', `להחזיר את העיצוב של "${a.name}"? הגימורים והריהוט יוחלפו בשלה; הקירות, הפתחים והמידות נשארים כמו עכשיו. אפשר לבטל ב-Ctrl+Z.`, 'שחזור'))) return;
    setData((dd) => restoreAlternative(dd, a));
    toast(`העיצוב של "${a.name}" שוחזר.`);
  };
  const remove = async (i: number) => {
    const a = alts[i];
    if (!(await confirmDialog('מחיקת חלופה', `למחוק את החלופה "${a.name}"?`, 'מחיקה', true))) return;
    setData((dd) => ({ ...dd, alternatives: (dd.alternatives ?? []).filter((x) => x.id !== a.id) }));
  };
  return (
    <div className="sub6" data-testid="alts6">
      <h4>חלופות עיצוב</h4>
      <div className="row">
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={`חלופה ${alts.length + 1}`} aria-label="שם החלופה" />
        <button type="button" className="btn sm" onClick={save} data-testid="save-alt">{Icons.copy} שמירת העיצוב הנוכחי</button>
      </div>
      {alts.length === 0 ? <span className="small muted">חלופה שומרת את הריצוף, עיצוב הקירות, הריהוט והחומרים. אפשר להשוות ולשחזר בלי לאבד את העיצוב המקורי.</span> : (
        <ul className="alts6">
          {alts.map((a, i) => {
            const diff = alternativeDiff(d, a);
            const same = !diff.rooms && !diff.walls && !diff.furniture;
            return (
              <li key={a.id} data-testid="alt-row">
                {a.thumb && <img src={a.thumb} alt="" className="alt6-thumb" />}
                <div className="col" style={{ flex: 1, gap: 2 }}>
                  <b>{a.name}</b>
                  <span className="small muted">{new Date(a.created).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })} · {same ? 'זהה לעיצוב הנוכחי' : `שונה ב-${diff.rooms} חדרים, ${diff.walls} קירות, ${diff.furniture} פריטים`}</span>
                  <div className="row">
                    <button type="button" className="btn sm ghost" disabled={same} onClick={() => compare(i)}>השוואה</button>
                    <button type="button" className="btn sm ghost" disabled={same} onClick={() => restore(i)}>שחזור</button>
                    <button type="button" className="btn sm ghost danger" onClick={() => remove(i)} aria-label={`מחיקת ${a.name}`}>{Icons.trash}</button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {cmp && (
        <Dialog title={cmp.title} onClose={() => setCmp(null)}>
          <CompareView before={cmp.before} after={cmp.after} labels={['החלופה', 'עכשיו']} />
          <span className="small muted">שתי התמונות נוצרו מהפרויקט (מבט על ללא גג), באותה זווית.</span>
        </Dialog>
      )}
    </div>
  );
}

