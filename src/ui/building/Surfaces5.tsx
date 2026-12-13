// 5.0: designing wall surfaces. A click on a wall (in 3D, or in the plan on the side wanted) chooses the surface
// that was clicked: one side of the wall, or the part of that side inside one room. The panel shows that surface,
// simple material categories and the list of the wall's surfaces. Shift + click adds surfaces (on any wall) to
// design them together; by default only the chosen surface changes.

import { useState } from 'react';
import type { Project } from '../../document/types';
import { Seg, toast } from '../common';
import { Icons } from '../icons';
import { MField } from '../site/fields';
import { FinishThumb, MaterialPicker, type QuickCat } from '../materials/MaterialPicker';
import type { FinishLike } from '../../materials/finish';
import type { BuildingData, Wall } from '../../building/types';
import type { BuildingModel } from '../../building/model';
import { applySurfaceFinish, clearSurfaceFinish, findSurface, sameSurf, surfaceLabel, toggleSurf, wallSurfaces, type SurfBand, type SurfRef, type WallSurface } from '../../building/surfaces';
import { fmtM } from '../../site/units';
import type { SetB } from './PlanEditor';
import { useBldUi } from './bldUi';

type BProject = Extract<Project, { type: 'building' }>;

const WOOD = ['plank', 'slats'];
/** Simple categories of wall finishes (the full catalogue stays under "הכול"). */
export const WALL_QUICK: QuickCat[] = [
  { id: 'paint', label: 'צבע', test: (m) => m.cat === 'paint' && m.id !== 'plaster' && m.pattern !== 'plaster-deco' && !/טיח/.test(m.label) },
  { id: 'wallpaper', label: 'טפט', test: (m) => m.cat === 'wallpaper' },
  { id: 'plaster', label: 'טיח', test: (m) => m.cat !== 'wallpaper' && (m.pattern === 'plaster-deco' || /טיח|שליכט|מיקרו/.test(m.label)) },
  { id: 'marble', label: 'שיש', test: (m) => m.cat !== 'wallpaper' && m.cat !== 'tile' && (m.pattern === 'marble' || m.pattern.startsWith('slab-marble')) },
  { id: 'stone', label: 'אבן טבעית', test: (m) => m.cat !== 'wallpaper' && m.cat !== 'tile' && ['stone', 'flagstone', 'travertine', 'granite', 'slab-granite'].includes(m.pattern) },
  { id: 'ceramic', label: 'קרמיקה', test: (m) => m.cat === 'tile' || m.id === 'tile-wall' || m.id === 'mosaic-cladding' },
  { id: 'concrete', label: 'בטון', test: (m) => m.cat !== 'wallpaper' && m.cat !== 'tile' && m.pattern.startsWith('concrete') },
  { id: 'wood', label: 'חיפוי עץ', test: (m) => (m.cat === 'cladding' && WOOD.includes(m.pattern)) || m.cat === 'wood' || m.cat === 'furnwood' },
  { id: 'deco', label: 'חיפוי דקורטיבי', test: (m) => (m.cat === 'cladding' && !WOOD.includes(m.pattern) && !['stone', 'marble', 'tile', 'mosaic', 'concrete-deco', 'plaster-deco'].includes(m.pattern)) || (m.cat === 'glass' && m.use.includes('wall')) || (m.cat === 'metal' && m.use.includes('wall')) },
];

const keyOf = (r: SurfRef) => `${r.wallId}|${r.side}|${r.room ?? '-'}`;

/** Which wall surfaces the panel works on: the chosen ones that still exist. */
function liveRefs(d: BuildingData, m: BuildingModel, surf: SurfRef[]): { ref: SurfRef; w: Wall; s: WallSurface }[] {
  return surf.flatMap((ref) => {
    const w = d.walls.find((x) => x.id === ref.wallId);
    const s = w ? findSurface(m, w, ref) : null;
    return w && s ? [{ ref, w, s }] : [];
  });
}

export function SurfacePanel({ w, project, model, setData, adv }: { w: Wall; project: BProject; model: BuildingModel; setData: SetB; adv: boolean }) {
  const d = project.data;
  const surf = useBldUi((s) => s.surf);
  const live = liveRefs(d, model, surf);
  const cur = live.find((x) => x.ref.wallId === w.id) ?? live[0] ?? null;
  const list = wallSurfaces(model, w);
  const refs = live.map((x) => x.ref);
  const choose = (sf: WallSurface, add: boolean) => {
    const r: SurfRef = { wallId: sf.wallId, side: sf.side, room: sf.room };
    const ui = useBldUi.getState();
    if (!add) { ui.select([r.wallId], [r]); return; }
    const next = toggleSurf(ui.surf, r);
    ui.select([...new Set([...next.map((x) => x.wallId), w.id])], next);
  };
  // 6.0: the design can cover only part of the height (a dado, a band, the part above a height).
  const [hMode, setHMode] = useState<'full' | 'below' | 'above' | 'band'>('full');
  const [h1, setH1] = useState(1200), [h2, setH2] = useState(2100);
  const band: SurfBand | null = hMode === 'full' ? null : hMode === 'below' ? { z0: 0, z1: h1 } : hMode === 'above' ? { z0: h1, z1: null } : { z0: Math.min(h1, h2), z1: Math.max(h1, h2) };
  const apply = (f: FinishLike, record = true) => setData((dd) => applySurfaceFinish(dd, model, refs, f, band), record);
  const bands = cur ? (cur.w.zones ?? []).filter((z) => z.side === cur.ref.side && !(z.z0 <= 0 && z.z1 === null) && (z.seg ? z.room === cur.ref.room : cur.s.whole && z.s0 === null && z.s1 === null)) : [];
  const dropBand = (id: string) => setData((dd) => ({ ...dd, walls: dd.walls.map((x) => (x.id === cur?.w.id ? { ...x, zones: (x.zones ?? []).filter((z) => z.id !== id) } : x)) }));
  const applyTo = (targets: SurfRef[], what: string) => {
    if (!cur || !targets.length) return;
    setData((dd) => applySurfaceFinish(dd, model, targets, cur.s.finish));
    toast(`העיצוב הוחל גם על ${what}. אפשר לבטל עם "בטל".`);
  };
  const otherSide = cur ? wallSurfaces(model, cur.w).filter((x) => x.side !== cur.ref.side).map((x) => ({ wallId: x.wallId, side: x.side, room: x.room })) : [];
  const roomAll = cur?.s.room ? d.walls.filter((x) => x.levelId === cur.w.levelId).flatMap((x) => wallSurfaces(model, x)).filter((x) => x.room === cur.s.room && !(x.wallId === cur.ref.wallId && x.side === cur.ref.side)).map((x) => ({ wallId: x.wallId, side: x.side, room: x.room })) : [];
  return (
    <div className="surf-panel" data-testid="surface-panel">
      <h3 style={{ marginTop: 4 }}>עיצוב משטח בקיר</h3>
      {cur ? (
        <div className="surf-head" data-testid="surface-head">
          <FinishThumb f={cur.s.finish} size={36} title={surfaceLabel(cur.s)} />
          <div className="mat-current-text">
            <b>{live.length > 1 ? `${live.length} משטחים נבחרו – עיצוב משותף` : surfaceLabel(cur.s)}</b>
            <span className="small muted">{live.length > 1 ? 'החומר שייבחר יוחל על כל המשטחים שסומנו' : `אורך ${fmtM(cur.s.len)} · רק המשטח הזה ישתנה`}</span>
          </div>
        </div>
      ) : (
        <span className="small muted">בחרי משטח: לחיצה על הקיר בתלת־ממד או בתוכנית (בצד הרצוי של הקיר), או מהרשימה שמתחת.</span>
      )}
      {cur && (
        <div className="field" data-testid="surface-height">
          <span>גובה העיצוב</span>
          <Seg value={hMode} onChange={setHMode} ariaLabel="גובה העיצוב" options={[{ v: 'full', label: 'כל הגובה' }, { v: 'below', label: 'עד גובה' }, { v: 'above', label: 'מגובה ומעלה' }, { v: 'band', label: 'רצועה' }]} />
          {hMode !== 'full' && (
            <div className="grid2">
              <MField label={hMode === 'band' ? 'מגובה' : hMode === 'below' ? 'עד גובה' : 'מגובה'} value={h1} min={0} onChange={(v) => setH1(v)} />
              {hMode === 'band' && <MField label="עד גובה" value={h2} min={0} onChange={(v) => setH2(v)} />}
            </div>
          )}
          {hMode !== 'full' && <span className="small muted">החומר שייבחר יוחל רק בגובה הזה, ורק על המשטח שנבחר. שאר הקיר נשאר כמו שהוא.</span>}
        </div>
      )}
      {bands.length > 0 && (
        <div className="surf-list" data-testid="surface-bands">
          <span className="small muted">עיצוב בגובה חלקי במשטח הזה:</span>
          {bands.map((z) => (
            <div key={z.id} className="surf-row" data-testid="surface-band">
              <FinishThumb f={z.finish} size={22} />
              <span>{z.name ?? `${z.z0}–${z.z1 ?? 'למעלה'}`}</span>
              <button type="button" className="btn sm ghost icon danger" aria-label={`הסרת ${z.name ?? 'הרצועה'}`} onClick={() => dropBand(z.id)}>{Icons.trash}</button>
            </div>
          ))}
        </div>
      )}
      {cur && (
        <MaterialPicker key={live.map((x) => keyOf(x.ref)).join(',')} label={live.length > 1 ? 'חומר לכל המשטחים שנבחרו' : 'חומר המשטח'} value={cur.s.finish} use="wall" projectId={project.id} adv={adv} open quick={WALL_QUICK}
          onChange={apply} onImage={(img) => setData((dd) => ({ ...dd, images: [...(dd.images ?? []), img] }))} testId="picker-surface" />
      )}
      {cur && live.length === 1 && (
        <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
          {otherSide.length > 0 && <button type="button" className="btn sm ghost" onClick={() => applyTo(otherSide, 'הצד השני של הקיר')}>אותו עיצוב גם לצד השני</button>}
          {roomAll.length > 0 && <button type="button" className="btn sm ghost" onClick={() => applyTo(roomAll, `כל הקירות של ${cur.s.roomName}`)}>אותו עיצוב לכל קירות {cur.s.roomName}</button>}
          {cur.s.zoneId && <button type="button" className="btn sm ghost" onClick={() => setData((dd) => clearSurfaceFinish(dd, cur.ref))}>ביטול העיצוב הנפרד של החלק הזה</button>}
        </div>
      )}
      <div className="surf-list" data-testid="surface-list">
        <span className="small muted">משטחי הקיר ({list.length}):</span>
        {list.map((sf) => {
          const on = refs.some((r) => sameSurf(r, sf));
          return (
            <button key={keyOf(sf)} type="button" className={`surf-row ${on ? 'on' : ''}`} aria-pressed={on} data-testid="surface-row" onClick={(e) => choose(sf, e.shiftKey)}>
              <FinishThumb f={sf.finish} size={26} title={sf.finish.material} />
              <span>{surfaceLabel(sf)}</span>
              <span className="small muted">{fmtM(sf.len)}</span>
            </button>
          );
        })}
      </div>
      <span className="small muted">Shift + לחיצה מוסיפה משטחים לבחירה (גם בקירות אחרים) לעיצוב משותף. כל צד וכל חדר נשמרים בנפרד.</span>
    </div>
  );
}
