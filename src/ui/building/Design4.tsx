// 4.0 design panels of the building editor: wall faces and zones, room floor / ceiling / walls, furniture parts and
// lights, the properties every element shares (lock, hide, layer) and the layers list.

import { useMemo, useState } from 'react';
import { create } from 'zustand';
import type { Project } from '../../document/types';
import { Check, Seg, confirmDialog, toast } from '../common';
import { Icons } from '../icons';
import { MField } from '../site/fields';
import { FinishThumb, MaterialPicker } from '../materials/MaterialPicker';
import type { FinishLike } from '../../materials/finish';
import { richFinish } from '../../materials/finish';
import { mat } from '../../materials/catalog';
import type { Vec2 } from '../../geometry/vec';
import { COVE_LIMITS, coveShape, NEW_COVE } from '../../building/cove61';
import { withCeiling } from '../../building/place';
import type { BuildingData, CeilingCove, CeilingDesign, Finish, FloorFinish, Furniture, Room, Wall, WallZone } from '../../building/types';
import type { BuildingModel } from '../../building/model';
import { levelOf } from '../../building/model';
import { wallLength } from '../../building/openings';
import { furn, itemLights } from '../../building/furniture';
import { ZONE_PRESETS, applyHouseFinish, applyRoomFinish, faceRoomName, faceRooms, houseFaces, pasteWallStyle, roomZones, wallStyle, type HouseScope, type WallStyle } from '../../building/design';
import { FacePreview } from './FacePreview';
import { faceArea, faceGeom, zoneArea } from './faceGeom';
import { findEl } from '../../building/edit';
import type { SetB } from './PlanEditor';
import { useBldUi } from './bldUi';
import { SurfacePanel } from './Surfaces5';
import { FamilyCards, FinishSwatches, FurnOptions, quickFor } from './Furn5';
import { DesignSlots } from './DesignSlots';
import { designOf } from '../../library/designs';

type BProject = Extract<Project, { type: 'building' }>;

/** 5.0: the detailed face designer (zones, bands, moving patterns) opens on request and stays open for the session. */
const useAdvFaces = create<{ open: boolean }>(() => ({ open: false }));

/** The copied wall design (in memory for this session). */
const useWallClip = create<{ style: WallStyle | null; len: number; inner: 'L' | 'R' | null }>(() => ({ style: null, len: 0, inner: null }));

/** The face of a wall that looks into a room, when exactly one does (an outer wall). */
const innerSide = (m: BuildingModel, w: Wall): 'L' | 'R' | null => {
  const l = !!faceRoomName(m, w, 'L'), r = !!faceRoomName(m, w, 'R');
  return l === r ? null : l ? 'L' : 'R';
};
const swapFaces = (s: WallStyle): WallStyle => ({ left: s.right, right: s.left, zones: s.zones.map((z) => ({ ...z, side: z.side === 'L' ? 'R' : 'L' })) });

let zc = 0;
const zid = () => `z${Date.now().toString(36)}${(zc++).toString(36)}`;

const addImage = (setData: SetB) => (img: { id: string; name: string; dataUrl: string; w: number; h: number }) => setData((dd) => ({ ...dd, images: [...(dd.images ?? []), img] }));

// ---------------------------------------------------------------- walls

export function WallDesign({ w, project, model, setData, adv }: { w: Wall; project: BProject; model: BuildingModel; setData: SetB; adv: boolean }) {
  const d = project.data;
  const level = levelOf(d, w.levelId);
  const H = w.height ?? level.ceilingHeight;
  const L = wallLength(w);
  const clip = useWallClip();
  const [faceOpen, setFaceOpen] = useState<'L' | 'R' | null>(null);
  /** A material shown on the face preview before it is applied. */
  const [pv, setPv] = useState<{ wid: string; side: 'L' | 'R'; zoneId: string | null; f: FinishLike } | null>(null);
  const fgs = useMemo(() => ({ L: faceGeom(d, model, w, 'L'), R: faceGeom(d, model, w, 'R') }), [d, model, w]);
  const updW = (fn: (x: Wall) => Wall, record = true) => setData((dd) => ({ ...dd, walls: dd.walls.map((x) => (x.id === w.id ? fn(x) : x)) }), record);
  const setFace = (side: 'L' | 'R', f: FinishLike, record = true) => updW((x) => ({ ...x, [side === 'L' ? 'left' : 'right']: f as Finish }), record);
  const zones = w.zones ?? [];
  const wmZones = model.levels.flatMap((l) => l.walls).find((x) => x.w.id === w.id)?.zones;
  // Editing a room zone's extents by hand makes it an ordinary zone (it no longer follows the room).
  const setZones = (zs: WallZone[], record = true) => updW((x) => ({ ...x, zones: zs.length ? zs.map((z) => { const old = zones.find((o) => o.id === z.id); if (z.seg && old && (old.s0 !== z.s0 || old.s1 !== z.s1)) { const { seg: _s, room: _r, ...rest } = z; return rest; } return z; }) : undefined }), record);
  const addZone = (side: 'L' | 'R', pid: string) => {
    const p = ZONE_PRESETS.find((z) => z.id === pid)!;
    const base = pid === 'dado' || pid === 'wet' ? richFinish('tile-metro') : pid === 'band' ? richFinish('wood-slats') : pid === 'upper' ? richFinish('wp-stripes-v') : richFinish('brick-exposed');
    setZones([...zones, { id: zid(), side, s0: p.along === 'half' ? 0 : null, s1: p.along === 'half' ? Math.round(L / 2) : null, z0: p.z0, z1: p.z1, finish: base, name: p.label }]);
  };
  const face = (side: 'L' | 'R') => {
    const fin = side === 'L' ? w.left : w.right;
    const room = faceRoomName(model, w, side);
    const zs = zones.filter((z) => z.side === side);
    const zsShown = (wmZones ?? zones).filter((z) => z.side === side);
    const fg = fgs[side];
    const other = side === 'L' ? 'R' : 'L';
    const rooms = faceRooms(model, w, side);
    const shown = pv && pv.wid === w.id && pv.side === side ? { zoneId: pv.zoneId, f: pv.f } : null;
    const preview = (zoneId: string | null) => (f: FinishLike | null) => setPv(f ? { wid: w.id, side, zoneId, f } : null);
    return (
      <div className="face-box" key={side} data-testid={`face-${side}`}>
        <h4>{side === 'L' ? 'פן שמאל' : 'פן ימין'} · {room ? `פונה אל: ${room}` : 'פונה החוצה / ללא חדר'}</h4>
        <FacePreview fg={fg} base={fin} zones={zsShown} images={d.images} preview={shown} testId={`wall-face-preview-${side}`} />
        <MaterialPicker label="גימור כל הפן" value={fin} use="wall" projectId={project.id} adv={adv} open={faceOpen === side} onChange={(f, r) => setFace(side, f, r)} onImage={addImage(setData)} testId={`picker-face-${side}`} onPreview={preview(null)} area={faceArea(fg)} />
        <button type="button" className="btn sm ghost" onClick={() => { setFace(other, structuredClone(fin)); toast(`אותו גימור הוחל גם על ${other === 'L' ? 'פן שמאל' : 'פן ימין'}. אפשר לבטל עם "בטל".`); }}>החלה גם על {other === 'L' ? 'פן שמאל' : 'פן ימין'}</button>
        {rooms.length > 1 && (
          <div className="room-chips" data-testid={`room-chips-${side}`}>
            <span className="small muted">הפן פונה לכמה חדרים. עיצוב נפרד לחדר:</span>
            {rooms.map((r) => (
              <button key={r.room.id} type="button" className="chip" onClick={() => { setZones([...zones, ...roomZones(side, r.parts, structuredClone(fin), r.room.name)]); toast(`נוסף אזור לחלק של הפן ב"${r.room.name}". בחרי לו חומר ברשימה שמתחת.`); }}>{r.room.name}</button>
            ))}
          </div>
        )}
        {zs.map((z) => (
          <div className="zone-row" key={z.id} data-testid="zone-row">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <b className="small">{z.name || 'אזור בקיר'}</b>
              <button type="button" className="btn sm ghost danger" aria-label="מחיקת האזור" onClick={() => setZones(zones.filter((x) => x.id !== z.id))}>{Icons.trash}</button>
            </div>
            <div className="grid2">
              <MField label="מגובה" value={z.z0} min={0} max={H} onChange={(v) => setZones(zones.map((x) => (x.id === z.id ? { ...x, z0: v } : x)))} />
              <MField label="עד גובה (ריק = עד למעלה)" value={z.z1} min={1} max={H} placeholder="עד למעלה" onChange={(v) => setZones(zones.map((x) => (x.id === z.id ? { ...x, z1: v } : x)))} />
              <MField label="ממרחק מתחילת הקיר (ריק = מההתחלה)" value={z.s0} min={0} max={L} placeholder="מההתחלה" onChange={(v) => setZones(zones.map((x) => (x.id === z.id ? { ...x, s0: v } : x)))} />
              <MField label="עד מרחק (ריק = עד הסוף)" value={z.s1} min={1} max={L} placeholder="עד הסוף" onChange={(v) => setZones(zones.map((x) => (x.id === z.id ? { ...x, s1: v } : x)))} />
            </div>
            {(z.s0 !== null || z.s1 !== null) && <button type="button" className="btn sm ghost" onClick={() => setZones(zones.map((x) => (x.id === z.id ? { ...x, s0: null, s1: null } : x)))}>לכל אורך הפן</button>}
            <MaterialPicker label="חומר האזור" value={z.finish} use="wall" projectId={project.id} adv={adv} onChange={(f, r) => setZones(zones.map((x) => (x.id === z.id ? { ...x, finish: f as Finish } : x)), r)} onImage={addImage(setData)} onPreview={preview(z.id)} area={zoneArea(fg, z)} />
          </div>
        ))}
        <label className="field"><span>הוספת עיצוב חלקי לפן</span>
          <select className="input" value="" aria-label={`הוספת אזור – ${side === 'L' ? 'פן שמאל' : 'פן ימין'}`} onChange={(e) => { if (e.target.value) addZone(side, e.target.value); }}>
            <option value="">בחרי…</option>
            {ZONE_PRESETS.map((z) => <option key={z.id} value={z.id}>{z.label}</option>)}
          </select>
        </label>
      </div>
    );
  };
  const advOpen = useAdvFaces((s) => s.open);
  return (
    <div className="panel-section" style={{ padding: 0, border: 0 }}>
      <SurfacePanel w={w} project={project} model={model} setData={setData} adv={adv} />
      <details className="adv-box" open={advOpen} data-testid="adv-faces" onToggle={(e) => useAdvFaces.setState({ open: (e.target as HTMLDetailsElement).open })}>
        <summary>עיצוב מתקדם של הפנים: אזורים, פסים, חיפוי חלקי והזזת דוגמה</summary>
        {advOpen && (
          <>
            <span className="small muted">לכל פן חומר משלו. חומרים אינם משנים את מידות הקיר, השטחים או הפתחים; טפט וחיפוי אינם נכנסים לתוך פתחים.</span>
            <div className="row" style={{ gap: 4 }}>
              <button type="button" className="btn sm ghost" onClick={() => setFaceOpen(faceOpen === 'L' ? null : 'L')}>חומר לפן שמאל</button>
              <button type="button" className="btn sm ghost" onClick={() => setFaceOpen(faceOpen === 'R' ? null : 'R')}>חומר לפן ימין</button>
            </div>
            {face('L')}
            {face('R')}
          </>
        )}
      </details>
      <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
        <button type="button" className="btn sm" onClick={() => { useWallClip.setState({ style: wallStyle(w), len: L, inner: innerSide(model, w) }); toast('עיצוב הקיר הועתק. בחרי קיר אחר ולחצי "הדבקת עיצוב".'); }}>העתקת עיצוב הקיר</button>
        <button type="button" className="btn sm" disabled={!clip.style} onClick={() => {
          if (!clip.style) return;
          // Outer walls drawn in opposite directions: the room side of the copy goes to the room side here.
          const here = innerSide(model, w);
          const st = clip.inner && here && clip.inner !== here ? swapFaces(clip.style) : clip.style;
          updW((x) => pasteWallStyle(x, st, clip.len));
        }}>הדבקת עיצוב</button>
        <button type="button" className="btn sm ghost" onClick={() => updW((x) => ({ ...x, left: x.right, right: x.left, zones: x.zones?.map((z) => ({ ...z, side: z.side === 'L' ? 'R' : 'L' })) }))}>החלפת עיצוב בין הפנים</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- the whole house

/** The choices of the whole-house panel, kept for the session (the panel hides while something is selected). */
const useHouseDesign = create<{ f: FinishLike; walls: HouseScope['walls']; where: 'house' | 'level' }>(() => ({ f: richFinish('paint-satin', '#efe9dd'), walls: 'all', where: 'house' }));

/** One finish for the walls of the whole house (or one level), applied only after the user confirms. */
export function HouseWallsPanel({ project, model, levelId, setData, adv }: { project: BProject; model: BuildingModel; levelId: string; setData: SetB; adv: boolean }) {
  const d = project.data;
  const { f, walls, where } = useHouseDesign();
  const setF = (x: FinishLike) => useHouseDesign.setState({ f: x });
  const setWalls = (x: HouseScope['walls']) => useHouseDesign.setState({ walls: x });
  const setWhere = (x: 'house' | 'level') => useHouseDesign.setState({ where: x });
  if (!d.rooms.length) return null;
  const multi = d.levels.length > 1;
  const scope: HouseScope = { walls, levelId: multi && where === 'level' ? levelId : null };
  const run = async () => {
    const plan = houseFaces(d, model, scope);
    if (!plan.faces.length) { toast(plan.locked ? 'כל הקירות המתאימים נעולים, ולכן לא שונה דבר.' : 'לא נמצאו קירות שפונים לחדרים.'); return; }
    const text = `${plan.faces.length} פנים של קירות שפונים אל ${plan.rooms} חדרים${scope.levelId ? ' בקומה הנוכחית' : ''} יקבלו את החומר "${mat(f.material).label}". `
      + 'רק הצד שפונה לחדרים משתנה: הצד החיצוני של קירות החוץ נשאר כמו שהוא, וחיפויים ואזורים שכבר יש בקירות נשארים מעליו. '
      + (plan.locked === 1 ? 'קיר נעול אחד לא ישתנה. ' : plan.locked ? `${plan.locked} קירות נעולים לא ישתנו. ` : '') + 'אפשר לבטל עם "בטל".';
    if (!(await confirmDialog('עיצוב קירות בכל הבית', text, 'החלה על כל הקירות'))) return;
    let res = { faces: 0, walls: 0 };
    setData((dd) => { const r = applyHouseFinish(dd, model, f as Finish, scope); res = r; return r.data; });
    toast(`העיצוב הוחל על ${res.faces} פנים ב-${res.walls} קירות.`);
  };
  return (
    <div className="panel-section" data-testid="house-walls">
      <h3>{Icons.wall} עיצוב קירות בכל הבית (4.0)</h3>
      <span className="small muted">חומר אחד לכל הקירות מבפנים, למשל צבע לכל הבית. "רק קירות פנימיים": קירות שיש חדר משני צדיהם, ומחיצות. לפני השינוי מופיע אישור עם מספר הקירות.</span>
      <MaterialPicker label="חומר לקירות הבית" value={f} use="wall" projectId={project.id} adv={adv} onChange={(x) => setF(x)} testId="picker-house" />
      <div className="field"><span>אילו קירות</span>
        <Seg value={walls} options={[{ v: 'all', label: 'כל הקירות מבפנים' }, { v: 'interior', label: 'רק קירות פנימיים' }]} onChange={setWalls} ariaLabel="אילו קירות" />
      </div>
      {multi && (
        <div className="field"><span>היכן</span>
          <Seg value={where} options={[{ v: 'house', label: 'כל הקומות' }, { v: 'level', label: 'הקומה הנוכחית' }]} onChange={setWhere} ariaLabel="היכן" />
        </div>
      )}
      <button type="button" className="btn sm" onClick={() => void run()}>החלה על קירות הבית…</button>
    </div>
  );
}

// ---------------------------------------------------------------- rooms

const DEFAULT_CEILING: CeilingDesign = { finish: richFinish('paint', '#f7f6f2'), drop: 0, beams: 0, beamW: 150, beamH: 200, beamDir: 0, beamColor: '#7a5238' };

/** 5.0: the flooring of a room, first in the room's properties (open, so a click on a floor shows the materials). */
export function RoomFloor({ r, project, setData, adv }: { r: Room; project: BProject; setData: SetB; adv: boolean }) {
  const upd = (patch: Partial<Room>, record = true) => setData((dd) => ({ ...dd, rooms: dd.rooms.map((x) => (x.id === r.id ? { ...x, ...patch } : x)) }), record);
  return (
    <div className="room-floor" data-testid="room-floor">
      <h3 style={{ marginTop: 6 }}>{Icons.grid} ריצוף החדר</h3>
      <MaterialPicker key={r.id} label="חומר הרצפה" kind="floor" value={r.floor} use="floor" projectId={project.id} adv={adv} open onChange={(f, rec) => upd({ floor: f as FloorFinish }, rec)} testId="picker-floor" />
      <span className="small muted">לכל חדר ריצוף משלו: חומר, צבע, גודל אריח או לוח, כיוון הנחה ופריסה. החומר אינו משנה את שטח החדר. לאזור אחר בתוך החדר: כלי "אזור רצפה".</span>
    </div>
  );
}

/** 5.0: the flooring of every room of the level, with a preview; a click selects the room to change its floor. */
export function FloorsPanel({ project, model, levelId }: { project: BProject; model: BuildingModel; levelId: string }) {
  const lm = model.levels.find((l) => l.level.id === levelId);
  const zones = (project.data.floorZones ?? []).filter((z) => z.levelId === levelId);
  if (!lm || (!lm.rooms.length && !zones.length)) return null;
  return (
    <div className="panel-section" data-testid="floors-panel">
      <h3>{Icons.grid} ריצוף החדרים</h3>
      <span className="small muted">לחיצה על חדר (או ישירות על רצפת החדר בתוכנית או בתלת־ממד) פותחת את בחירת הריצוף שלו.</span>
      <div className="floor-list">
        {lm.rooms.map((rm) => (
          <button key={rm.room.id} type="button" className="floor-row" data-testid="floor-row" onClick={() => selectInPlan([rm.room.id])} aria-label={`ריצוף ${rm.room.name}`}>
            <FinishThumb f={rm.room.floor} size={30} />
            <span className="floor-row-text"><b>{rm.room.name}</b><span className="small muted">{mat(rm.room.floor.material).label}{rm.net ? '' : ' · החדר אינו סגור'}</span></span>
          </button>
        ))}
        {zones.map((z) => (
          <button key={z.id} type="button" className="floor-row" data-testid="floor-row" onClick={() => selectInPlan([z.id])} aria-label={`ריצוף ${z.name}`}>
            <FinishThumb f={z.floor} size={30} />
            <span className="floor-row-text"><b>{z.name}</b><span className="small muted">אזור רצפה · {mat(z.floor.material).label}</span></span>
          </button>
        ))}
      </div>
    </div>
  );
}

const selectInPlan = (ids: string[]) => useBldUi.getState().select(ids);

export function RoomDesign({ r, project, model, setData, adv }: { r: Room; project: BProject; model: BuildingModel; setData: SetB; adv: boolean }) {
  const upd = (patch: Partial<Room>, record = true) => setData((dd) => ({ ...dd, rooms: dd.rooms.map((x) => (x.id === r.id ? { ...x, ...patch } : x)) }), record);
  const [wallF, setWallF] = useState<FinishLike>(richFinish('paint-satin', '#e9e3d6'));
  const [band, setBand] = useState<'face' | 'dado' | 'wet'>('face');
  const c = r.ceiling;
  /** 6.1: the lamps that hang from the ceiling go with it. */
  const setCeiling = (v: CeilingDesign | undefined, record = true) => setData((dd) => withCeiling(dd, model, r.id, v), record);
  const apply = async () => {
    const what = band === 'face' ? 'כל הפנים של קירות החדר' : band === 'dado' ? 'חיפוי עד 1.20 מ׳ בכל קירות החדר' : 'חיפוי עד 2.20 מ׳ בכל קירות החדר';
    if (!(await confirmDialog('החלה על קירות החדר', `${what} יקבלו את החומר "${mat(wallF.material).label}". רק החלק של כל קיר שפונה אל "${r.name}" ישתנה. אפשר לבטל עם "בטל".`, 'החלה'))) return;
    let n = 0;
    setData((dd) => { const res = applyRoomFinish(dd, model, r, wallF as Finish, band === 'face' ? { kind: 'face' } : { kind: 'band', z0: 0, z1: band === 'dado' ? 1200 : 2200 }); n = res.faces; return res.data; });
    toast(n ? `העיצוב הוחל על ${n} פנים של קירות.` : 'לא נמצאו קירות סביב החדר.');
  };
  return (
    <>
      <h3 style={{ marginTop: 6 }}>תקרה (להמחשה)</h3>
      <Check checked={!!c} onChange={(v) => setCeiling(v ? DEFAULT_CEILING : undefined)}>עיצוב תקרה לחדר</Check>
      <CoveProps r={r} net={model.levels.flatMap((l) => l.rooms).find((x) => x.room.id === r.id)?.net ?? null} onChange={setCeiling} />
      {c && (
        <>
          <MaterialPicker label="גימור התקרה" value={c.finish} use="ceiling" projectId={project.id} adv={adv} onChange={(f, rec) => upd({ ceiling: { ...c, finish: f as Finish } }, rec)} />
          <div className="grid2">
            <MField label="תקרה מונמכת – הנמכה" value={c.drop} min={0} max={1500} onChange={(v) => setCeiling({ ...c, drop: v })} />
            <MField label="קורות דקורטיביות (מספר)" kind="n" integer value={c.beams} min={0} max={40} onChange={(v) => upd({ ceiling: { ...c, beams: v } })} />
            {c.beams > 0 && <MField label="רוחב קורה" value={c.beamW} min={20} onChange={(v) => upd({ ceiling: { ...c, beamW: v } })} />}
            {c.beams > 0 && <MField label="גובה קורה" value={c.beamH} min={20} onChange={(v) => upd({ ceiling: { ...c, beamH: v } })} />}
            {c.beams > 0 && <MField label="כיוון הקורות" kind="deg" value={c.beamDir} allowNegative onChange={(v) => upd({ ceiling: { ...c, beamDir: v } })} />}
          </div>
          {c.beams > 0 && <label className="field"><span>צבע הקורות</span><input className="input color-input" type="color" value={c.beamColor} onChange={(e) => upd({ ceiling: { ...c, beamColor: e.target.value } }, false)} aria-label="צבע הקורות" /></label>}
          <span className="small muted">התקרה, ההנמכה והקורות הן להמחשה עיצובית בלבד ואינן תכנון הנדסי. אפשר להסתיר תקרות בתלת־ממד.</span>
        </>
      )}
      <h3 style={{ marginTop: 6 }}>עיצוב כל קירות החדר</h3>
      <MaterialPicker label="חומר לקירות החדר" value={wallF} use="wall" projectId={project.id} adv={adv} onChange={(f) => setWallF(f)} />
      <Seg value={band} options={[{ v: 'face', label: 'כל הפן' }, { v: 'dado', label: 'עד 1.20 מ׳' }, { v: 'wet', label: 'עד 2.20 מ׳' }]} onChange={setBand} ariaLabel="היקף ההחלה" />
      <button type="button" className="btn sm" onClick={() => void apply()}>החלה על קירות החדר…</button>
    </>
  );
}

// ---------------------------------------------------------------- furniture

/** Where a new item of this kind goes. */
const mountNote = (mount?: string) => mount && mount !== 'floor' && <span className="small muted">{mount === 'wall' ? 'פריט קיר: בהצבה הוא נצמד לקיר הקרוב, גבו אל הקיר.' : mount === 'surface' ? 'פריט משטח: בהצבה הוא מונח על השולחן או המדף שמתחתיו. אפשר לשנות גובה ידנית.' : 'פריט תקרה: בהצבה הוא נתלה מתחת לתקרה.'}</span>;

export function FurnDesign({ f, project, setData, adv }: { f: Furniture; project: BProject; setData: SetB; adv: boolean }) {
  const it = furn(f.kind);
  const upd = (patch: Partial<Furniture>, record = true) => setData((dd) => ({ ...dd, furniture: dd.furniture.map((x) => (x.id === f.id ? { ...x, ...patch } : x)) }), record);
  const slots = it.slots ?? ['ראשי', 'משני'];
  const colors = [f.color, f.color2, f.color3 ?? f.color2];
  const setColor = (i: number, c: string, rec: boolean) => upd(i === 0 ? { color: c } : i === 1 ? { color2: c } : { color3: c }, rec);
  const mats = f.mats ?? [];
  const [open, setOpen] = useState<number | null>(null);
  const own = designOf(f);
  // 6.1: a detailed design has parts of its own.
  if (own) return (
    <>
      {it.note && <div className="note-demo">{it.note}</div>}
      <FurnOptions f={f} project={project} setData={setData} />
      <DesignSlots key={`${f.id}|${own.id}`} f={f} x={own} project={project} setData={setData} adv={adv} />
      {it.light && <LightProps f={f} setData={setData} />}
      {mountNote(it.mount)}
    </>
  );
  return (
    <>
      {it.note && <div className="note-demo">{it.note}</div>}
      <FamilyCards f={f} setData={setData} />
      <FinishSwatches f={f} setData={setData} />
      <FurnOptions f={f} project={project} setData={setData} />
      <h3 style={{ marginTop: 6 }}>חלקי הפריט</h3>
      {slots.map((name, i) => {
        // 6.1: water has only a colour.
        if (it.water === i + 1) return <WaterColour key={i} name={name} value={colors[i]} onChange={(c, rec) => setColor(i, c, rec)} />;
        const m = mats[i] ?? null;
        // 5.0: the slot's full finish (gloss, size, direction) when it was edited for this material.
        const fi = f.fins?.[i];
        const fin: FinishLike = m ? (fi && fi.material === m ? { ...fi, color: colors[i], v: 4 } : { ...richFinish(m, colors[i]) }) : { material: 'paint', color: colors[i] };
        return (
          <div key={i} className="zone-row">
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="row" style={{ gap: 6, alignItems: 'center' }}><FinishThumb f={fin} size={28} /><b className="small">{name}</b><span className="small muted">{m ? mat(m).label : 'צבע בלבד'}</span></span>
              <button type="button" className="btn sm ghost" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>{open === i ? 'סגירה' : 'עריכה'}</button>
            </div>
            {open === i && (
              <>
                <MaterialPicker label={`חומר: ${name}`} value={fin} use="object" projectId={project.id} adv={adv} quick={quickFor(it, i, name)} testId={`picker-slot-${i}`} onChange={(nf, rec) => {
                  const nm = [...(f.mats ?? slots.map(() => null))];
                  while (nm.length < slots.length) nm.push(null);
                  nm[i] = nf.material === 'paint' && !m ? null : nf.material;
                  const nfins = [...(f.fins ?? slots.map(() => null))];
                  while (nfins.length < slots.length) nfins.push(null);
                  nfins[i] = nm[i] ? ({ ...nf } as Finish) : null;
                  // A new fabric shows its own see-through (the transparency option starts again from it).
                  const opt = it.sheerSlot === i + 1 && nf.material !== m && f.opt && 'clear' in f.opt ? (({ clear: _c, ...rest }) => rest)(f.opt) : f.opt;
                  upd({ mats: nm, fins: nfins, opt, ...(i === 0 ? { color: nf.color } : i === 1 ? { color2: nf.color } : { color3: nf.color }) }, rec);
                }} />
                <div className="row" style={{ gap: 4 }}>
                  <input className="input color-input" style={{ width: 54 }} type="color" value={colors[i]} onChange={(e) => setColor(i, e.target.value, false)} aria-label={`צבע: ${name}`} />
                  {m && <button type="button" className="btn sm ghost" onClick={() => { const nm = [...mats]; nm[i] = null; upd({ mats: nm }); }}>ללא טקסטורה (צבע בלבד)</button>}
                </div>
              </>
            )}
          </div>
        );
      })}
      {it.light && <LightProps f={f} setData={setData} />}
      {mountNote(it.mount)}
    </>
  );
}

const WATER_COLOURS: [string, string][] = [['#58b7cf', 'טורקיז'], ['#8fd6de', 'בהיר'], ['#3f8fc9', 'כחול'], ['#2f7f8f', 'כחול־ירוק עמוק'], ['#6fb08f', 'ירקרק']];
function WaterColour({ name, value, onChange }: { name: string; value: string; onChange: (c: string, record: boolean) => void }) {
  return (
    <div className="zone-row" data-testid="water-colour">
      <div className="row" style={{ gap: 6, alignItems: 'center' }}>
        <b className="small">{name}</b>
        {WATER_COLOURS.map(([c, label]) => <button key={c} type="button" className="swatch" aria-label={label} title={label} aria-pressed={value.toLowerCase() === c} style={{ background: c }} onClick={() => onChange(c, true)} />)}
        <input className="input color-input" style={{ width: 54 }} type="color" value={value} onChange={(e) => onChange(e.target.value, false)} aria-label={`צבע: ${name}`} />
      </div>
    </div>
  );
}

interface Light { on: boolean; dim: number; temp: string }
/** Lit or not, strength and tone of a light. */
export function LightFields({ l, onChange }: { l: Light; onChange: (patch: Partial<Light>, record?: boolean) => void }) {
  const custom = l.temp !== 'warm' && l.temp !== 'neutral' && l.temp !== 'cold';
  return (
    <>
      <Check checked={l.on} onChange={(v) => onChange({ on: v })}>התאורה דולקת</Check>
      <label className="field"><span>עוצמה</span><input type="range" min={0.1} max={1} step={0.05} value={l.dim} onChange={(e) => onChange({ dim: Number(e.target.value) }, false)} aria-label="עוצמת התאורה" /></label>
      <Seg value={custom ? 'custom' : l.temp} options={[{ v: 'warm', label: 'חמה' }, { v: 'neutral', label: 'ניטרלית' }, { v: 'cold', label: 'קרה' }, { v: 'custom', label: 'צבע' }]} onChange={(v) => onChange({ temp: v === 'custom' ? '#ffb46b' : v })} ariaLabel="גוון האור" />
      {custom && <input className="input color-input" type="color" value={l.temp} onChange={(e) => onChange({ temp: e.target.value }, false)} aria-label="צבע האור" />}
    </>
  );
}

/** 6.1: light hidden in the ceiling: the ceiling comes down along the walls, or a panel hangs in the middle, by itself as the room's shape asks for. */
function CoveProps({ r, net, onChange }: { r: Room; net: Vec2[] | null; onChange: (c: CeilingDesign | undefined, record?: boolean) => void }) {
  const c = r.ceiling, v = c?.cove, now = v && net ? coveShape(net, v) : null;
  const set = (patch: Partial<CeilingCove>, record = true) => onChange({ ...c!, cove: { ...v!, ...patch } }, record);
  const pick = (k: 'none' | CeilingCove['kind']) => {
    if (k !== 'none') { onChange({ ...(c ?? DEFAULT_CEILING), cove: v ? { ...v, kind: k } : NEW_COVE[k] }); return; }
    if (!c) return;
    const { cove: _gone, ...rest } = c;
    // (A ceiling design that was only there for the light goes with it.)
    onChange(JSON.stringify(rest) === JSON.stringify(DEFAULT_CEILING) ? undefined : rest);
  };
  return (
    <div data-testid="cove" style={{ display: 'grid', gap: 8 }}>
      <b className="small">תאורה נסתרת בתקרה</b>
      <Seg value={v?.kind ?? 'none'} options={[{ v: 'none', label: 'ללא' }, { v: 'border', label: 'הנמכה היקפית' }, { v: 'island', label: 'תקרה צפה' }]} onChange={pick} ariaLabel="תאורה נסתרת בתקרה" />
      {v && (
        <>
          <div className="grid2">
            <MField label={v.kind === 'border' ? 'רוחב ההנמכה' : 'מרחק מהקירות'} value={v.band} min={COVE_LIMITS.band[0]} max={COVE_LIMITS.band[1]} onChange={(x) => set({ band: x })} />
            <MField label="גובה ההנמכה" value={v.depth} min={COVE_LIMITS.depth[0]} max={COVE_LIMITS.depth[1]} onChange={(x) => set({ depth: x })} />
          </div>
          <LightFields l={v} onChange={set} />
          <span className="small muted">{!net ? 'החדר אינו סגור בקירות, ולכן התקרה לא מוצגת.' : !now ? 'החדר קטן מדי לתקרה עם תאורה נסתרת.' : `פס לד מוסתר מאיר את התקרה לאורך צורת החדר${now.band < v.band - 1 ? ` (בחדר הזה הרוחב הוא ${Math.round(now.band / 10)} ס״מ)` : ''}. רואים אותו היטב במצב לילה.`}</span>
        </>
      )}
    </div>
  );
}

function LightProps({ f, setData }: { f: Furniture; setData: SetB }) {
  const it = furn(f.kind);
  const l = f.light ?? { on: true, dim: 1, temp: it.light?.temp ?? 'warm' };
  // (Furniture that could hold light strips, but has none now.)
  if (it.light?.hidden && !itemLights(f).length) return null;
  return (
    <>
      <h3 style={{ marginTop: 6 }}>תאורה</h3>
      <LightFields l={l} onChange={(patch, record = true) => setData((dd) => ({ ...dd, furniture: dd.furniture.map((x) => (x.id === f.id ? { ...x, light: { ...l, ...patch } } : x)) }), record)} />
      <span className="small muted">{it.light?.decorative ? 'גוף תאורה דקורטיבי: נראה דולק, אך אינו מאיר את הסצנה.' : 'במצב לילה בתלת־ממד גוף התאורה מאיר את סביבתו. להמחשה בלבד – לא חישוב תאורה הנדסי.'}</span>
    </>
  );
}

// ---------------------------------------------------------------- shared properties and layers

export function ElCommon({ ids, project, setData }: { ids: string[]; project: BProject; setData: SetB }) {
  const d = project.data;
  const els = ids.map((id) => findEl(d, id)?.el as { id: string; locked?: boolean; hidden?: boolean; layer?: string } | undefined).filter((x): x is NonNullable<typeof x> => !!x);
  if (!els.length) return null;
  const lockedAll = els.every((e) => e.locked), hiddenAny = els.some((e) => e.hidden);
  const layer = els.every((e) => e.layer === els[0].layer) ? els[0].layer ?? '' : '*';
  const patchAll = (patch: Record<string, unknown>) => setData((dd) => patchEls(dd, ids, patch));
  return (
    <div className="el-common">
      <button type="button" className="btn sm ghost" aria-pressed={lockedAll} onClick={() => patchAll({ locked: lockedAll ? undefined : true })}>{lockedAll ? Icons.lock : Icons.unlock} {lockedAll ? 'נעול' : 'נעילה'}</button>
      <button type="button" className="btn sm ghost" onClick={() => { patchAll({ hidden: hiddenAny ? undefined : true }); if (!hiddenAny) toast('האלמנט הוסתר. להצגה: "הצגת אלמנטים מוסתרים" בחלונית השכבות (מצב מתקדם) או Ctrl+Z.'); }}>{Icons.eyeOff} {hiddenAny ? 'הצגה' : 'הסתרה'}</button>
      {(d.layers?.length ?? 0) > 0 && (
        <select className="input" style={{ width: 'auto' }} value={layer} onChange={(e) => patchAll({ layer: e.target.value || undefined })} aria-label="שכבה">
          {layer === '*' && <option value="*">שכבות שונות</option>}
          <option value="">ללא שכבה</option>
          {d.layers!.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      )}
    </div>
  );
}

/** Sets fields on elements of any type (undefined removes the field). */
export function patchEls(d: BuildingData, ids: string[], patch: Record<string, unknown>): BuildingData {
  const set = new Set(ids);
  const fix = <T extends { id: string }>(list: T[] | undefined): T[] | undefined => list?.map((x) => {
    if (!set.has(x.id)) return x;
    const o: Record<string, unknown> = { ...x, ...patch };
    for (const k of Object.keys(patch)) if (patch[k] === undefined) delete o[k];
    return o as T;
  });
  return {
    ...d,
    walls: fix(d.walls)!, openings: fix(d.openings)!, rooms: fix(d.rooms)!, furniture: fix(d.furniture)!, stairs: fix(d.stairs)!, columns: fix(d.columns)!,
    beams: fix(d.beams)!, slabs: fix(d.slabs)!, roofs: fix(d.roofs)!, annotations: fix(d.annotations)!, ...(d.floorZones ? { floorZones: fix(d.floorZones) } : {}), ...(d.measures ? { measures: fix(d.measures) } : {}),
  };
}

export function LayersPanel({ project, setData }: { project: BProject; setData: SetB }) {
  const d = project.data;
  const layers = d.layers ?? [];
  const hidden = (['walls', 'openings', 'rooms', 'furniture', 'stairs', 'columns', 'beams', 'slabs', 'roofs', 'annotations', 'floorZones'] as const).flatMap((k) => ((d[k] ?? []) as { id: string; hidden?: boolean }[]).filter((x) => x.hidden).map((x) => x.id));
  const setLayers = (ls: NonNullable<BuildingData['layers']>) => setData((dd) => ({ ...dd, layers: ls.length ? ls : undefined }));
  return (
    <div className="panel-section">
      <h3>{Icons.layers} שכבות</h3>
      <span className="small muted">שכבה מאפשרת להסתיר או לנעול קבוצת אלמנטים (למשל "ריהוט", "תאורה", "חיפויים"). לשיוך: בחרי אלמנט ובחרי לו שכבה במאפיינים.</span>
      {layers.map((l) => (
        <div key={l.id} className="row" style={{ gap: 4, alignItems: 'center' }}>
          <input className="input" value={l.name} onChange={(e) => setLayers(layers.map((x) => (x.id === l.id ? { ...x, name: e.target.value } : x)))} aria-label="שם השכבה" />
          <button type="button" className="btn sm ghost" aria-pressed={l.visible} title={l.visible ? 'הסתרת השכבה' : 'הצגת השכבה'} onClick={() => setLayers(layers.map((x) => (x.id === l.id ? { ...x, visible: !x.visible } : x)))}>{l.visible ? Icons.eye : Icons.eyeOff}</button>
          <button type="button" className="btn sm ghost" aria-pressed={l.locked} title={l.locked ? 'שחרור הנעילה' : 'נעילת השכבה'} onClick={() => setLayers(layers.map((x) => (x.id === l.id ? { ...x, locked: !x.locked } : x)))}>{l.locked ? Icons.lock : Icons.unlock}</button>
          <button type="button" className="btn sm ghost danger" aria-label="מחיקת השכבה" onClick={() => setData((dd) => ({ ...patchEls(dd, idsOnLayer(dd, l.id), { layer: undefined }), layers: (dd.layers ?? []).filter((x) => x.id !== l.id).length ? (dd.layers ?? []).filter((x) => x.id !== l.id) : undefined }))}>{Icons.trash}</button>
        </div>
      ))}
      <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
        <button type="button" className="btn sm" onClick={() => setLayers([...layers, { id: `ly${Date.now().toString(36)}`, name: `שכבה ${layers.length + 1}`, visible: true, locked: false }])}>{Icons.plus} שכבה חדשה</button>
        {hidden.length > 0 && <button type="button" className="btn sm ghost" onClick={() => setData((dd) => patchEls(dd, hidden, { hidden: undefined }))}>{Icons.eye} הצגת אלמנטים מוסתרים ({hidden.length})</button>}
      </div>
    </div>
  );
}

function idsOnLayer(d: BuildingData, layer: string): string[] {
  return (['walls', 'openings', 'rooms', 'furniture', 'stairs', 'columns', 'beams', 'slabs', 'roofs', 'annotations', 'floorZones'] as const).flatMap((k) => ((d[k] ?? []) as { id: string; layer?: string }[]).filter((x) => x.layer === layer).map((x) => x.id));
}
