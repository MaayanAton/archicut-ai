// 6.1: the card of a walk: where one is, a small map with an arrow, rooms to go to, the guided tour, and (closed) how
// one walks. The same card serves the building and the site.

import { type MouseEvent, type ReactNode, type RefObject, useEffect, useState } from 'react';
import { type Vec2 } from '../../geometry/vec';
import type { Goal } from '../../building/tour';
import type { BuildingModel } from '../../building/model';
import type { SiteModel } from '../../site/section';
import { Check, Seg } from '../common';
import { Icons } from '../icons';
import { boxOf, type MapBox, siteShapes } from './siteShapes';
import type { WalkTask } from './walkControl';

/** Walking speeds, m/s. */
export const SPEEDS = [{ v: 0.8, label: 'איטי' }, { v: 1.4, label: 'רגיל' }, { v: 3, label: 'מהיר' }];

export interface WalkSettings { speed: number; eye: number; fly: boolean; things: boolean }

/** What the card says where a house and a site differ. */
export interface WalkWords { go: string; tour: string; things: string; speeds: { v: number; label: string }[] }
const HOUSE: WalkWords = { go: 'מעבר אל חדר', tour: 'סיור מודרך: מחזית הבית דרך כל החדרים והקומות', things: 'עצירה ליד רהיטים', speeds: SPEEDS };

interface Props {
  words?: WalkWords;
  place: { title: string; sub: string };
  goals: { levelId: string | null; name: string; list: Goal[] }[];
  task: WalkTask | null;
  map: ReactNode;
  settings: WalkSettings;
  set: (s: Partial<WalkSettings>) => void;
  onGo: (g: Goal) => void;
  onTour: () => void;
  onPause: () => void;
  onSkip: (by: number) => void;
  onStop: () => void;
  onClose: () => void;
}

const Glyph = ({ d }: { d: string }) => <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={d} /></svg>;
const PLAY = 'M7 4.5v15l12-7.5z', PAUSE = 'M6 5h4v14H6zM14 5h4v14h-4z', STOP = 'M6 6h12v12H6z', NEXT = 'M18 5v14h-2.4v-6L6 19V5l9.6 6V5z', PREV = 'M6 5v14h2.4v-6L18 19V5l-9.6 6V5z';

/** A button that is clicked with the mouse does not take the keys: the arrows and the space bar still belong to the walk. */
export const keepKeys = (e: MouseEvent) => { if ((e.target as Element).closest('button')) e.preventDefault(); };

export function WalkCard({ words = HOUSE, place, goals, task, map, settings: s, set, onGo, onTour, onPause, onSkip, onStop, onClose }: Props) {
  // On a phone the card starts as one line, so that the picture stays free.
  const [open, setOpen] = useState(() => window.innerWidth > 720);
  const all = goals.flatMap((g) => g.list), many = all.length > 1;
  return (
    <section className={`walk-card ${open ? '' : 'shut'}`} aria-label="הסיור" data-testid="walk-card" onMouseDown={keepKeys}>
      <header>
        <button className="btn ghost icon sm fold" aria-expanded={open} aria-label={open ? 'כיווץ חלון הסיור' : 'הרחבת חלון הסיור'} onClick={() => setOpen(!open)}><Glyph d={open ? 'M5 15l7-7 7 7-1.6 1.6L12 11.2l-5.4 5.4z' : 'M5 9l7 7 7-7-1.6-1.6L12 12.8 6.6 7.4z'} /></button>
        <div className="walk-place" aria-live="polite" data-testid="walk-place"><b>{place.title}</b>{place.sub && <span>{place.sub}</span>}</div>
        <button className="btn ghost icon sm" aria-label="סיום הסיור" title="סיום הסיור (Esc)" onClick={onClose}>{Icons.close}</button>
      </header>
      {task && (
        <div className="walk-task" role="status" data-testid="walk-task">
          <span>{task.kind === 'tour' ? <><b dir="ltr">{task.n}/{task.of}</b> {task.name}</> : <>בדרך אל {task.name}</>}</span>
          <div className="walk-keys">
            {task.kind === 'tour' ? <>
              <button className="btn icon sm" aria-label="לעצירה הקודמת" title="לעצירה הקודמת" onClick={() => onSkip(-1)}><Glyph d={PREV} /></button>
              <button className="btn icon sm" aria-label={task.paused ? 'המשך הסיור' : 'השהיית הסיור'} title={task.paused ? 'המשך (רווח)' : 'השהיה (רווח)'} onClick={onPause}><Glyph d={task.paused ? PLAY : PAUSE} /></button>
              <button className="btn icon sm" aria-label="לעצירה הבאה" title="לעצירה הבאה" onClick={() => onSkip(1)}><Glyph d={NEXT} /></button>
            </> : <button className="btn sm" onClick={() => onSkip(1)} title="מעבר מיידי ליעד">דילוג</button>}
            <button className="btn icon sm" aria-label="עצירה כאן" title="עצירה כאן" onClick={onStop}><Glyph d={STOP} /></button>
          </div>
        </div>
      )}
      {open && <>
        {map}
        <div className="walk-go">
          {many && (
            <select className="input" value="" aria-label={words.go} onChange={(e) => { const g = all.find((x) => x.id === e.target.value); e.target.blur(); if (g) onGo(g); }}>
              <option value="">מעבר אל…</option>
              {goals.map((l) => <optgroup key={l.levelId ?? 'out'} label={l.name}>{l.list.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</optgroup>)}
            </select>
          )}
          {task?.kind !== 'tour' && <button className="btn sm primary" onClick={onTour} title={words.tour}>{Icons.film} סיור אוטומטי</button>}
        </div>
        <details className="walk-more">
          <summary>הגדרות הליכה</summary>
          <div className="walk-opts" role="group" aria-label="הגדרות הסיור">
            <Seg value={s.speed} options={words.speeds} onChange={(v) => set({ speed: v })} ariaLabel="מהירות הליכה" />
            <label className="env-row tight"><span>גובה העיניים</span>
              <input type="range" min={900} max={2000} step={10} value={s.eye} aria-label="גובה העיניים" onChange={(e) => set({ eye: Number(e.target.value) })} />
              <output>{(s.eye / 1000).toFixed(2)} מ׳</output>
            </label>
            <Check checked={s.things} onChange={(v) => set({ things: v })}>{words.things}</Check>
            <Check checked={s.fly} onChange={(v) => set({ fly: v })}>מצב מעוף (גם דרך קירות)</Check>
          </div>
        </details>
      </>}
    </section>
  );
}

/**
 * Moves the arrow of the map to where the walker is and looks. Outside the map it stays at its edge; a map that follows
 * (data-follow) moves along with who leaves it.
 */
export function moveArrow(g: SVGGElement | null, x: number, y: number, yaw: number) {
  const svg = g?.ownerSVGElement, b = svg?.viewBox.baseVal;
  if (!g || !svg || !b) return;
  if (svg.dataset.follow) {
    const [x0, y0, w, h] = svg.dataset.box!.split(' ').map(Number), to = (v: number, from: number, size: number) => { const e = size * 0.16, k = size / 24; return from + Math.round((Math.max(0, v - (from + size - e)) + Math.min(0, v - (from + e))) / k) * k; };
    const nx = to(x, x0, w), ny = to(-y, y0, h);
    if (Math.abs(nx - b.x) > 1 || Math.abs(ny - b.y) > 1) { b.x = nx; b.y = ny; }
  }
  const e = b.width * 0.03, to = (v: number, from: number, size: number) => Math.round(Math.max(from + e, Math.min(from + size - e, v)));
  g.setAttribute('transform', `translate(${to(x, b.x, b.width)} ${to(-y, b.y, b.height)}) rotate(${((((90 - (yaw * 180) / Math.PI) % 360) + 360) % 360).toFixed(1)})`);
}

/** The arrow: where one stands and looks. k: millimetres in a pixel of the map. */
const Me = ({ arrow, k, pale }: { arrow: RefObject<SVGGElement | null>; k: number; pale?: boolean }) => <g ref={arrow} className="m-me" style={{ opacity: pale ? 0.25 : 1 }}><path d="M0 0L-15 -31A34 34 0 0 1 15 -31Z" transform={`scale(${k})`} className="m-view" /><circle r={5 * k} /></g>;
/** A frame around a part of the plan, and its size in the card. */
const frameOf = ([x0, y0, x1, y1]: MapBox) => { const w = x1 - x0, h = y1 - y0, k = Math.max(w / 248, h / 168); return { k, style: { width: w / k, height: h / k }, box: `${x0} ${-y1} ${w} ${h}` }; };
/** Where in the plan a click on the map was. */
const spotOf = (e: MouseEvent<SVGSVGElement>): Vec2 | null => { const m = e.currentTarget.getScreenCTM(); if (!m) return null; const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()); return { x: p.x, y: -p.y }; };
const Ground = ({ models }: { models: SiteModel[] }) => <>{models.flatMap((m, j) => siteShapes(m).map((s) => <path key={`${j}${s.cls}`} d={s.d} className={`s-${s.cls}`} />))}</>;

/** The map of a site: its ground, a dot for every place one can go to, and where one is. */
export function SiteMap({ model, near, lots, box, arrow, spots, here, onGo, onPlace }: { model: SiteModel; /** The neighbours around it. */ near?: SiteModel; lots: Vec2[][]; box: MapBox; arrow: RefObject<SVGGElement | null>; spots: (Goal & { c: Vec2 })[]; here: string | null; onGo: (g: Goal) => void; onPlace: (p: Vec2) => void }) {
  const f = frameOf(box);
  return (
    <div className="walk-map" data-testid="walk-map">
      <svg viewBox={f.box} style={f.style} aria-hidden="true" data-box={f.box} data-follow="1" className="out" onClick={(e) => { if ((e.target as Element).closest('.s-spot')) return; const p = spotOf(e); if (p) onPlace(p); }}>
        {lots.map((l, i) => <path key={i} d={path(l)} className="s-lot" />)}
        <Ground models={near ? [near, model] : [model]} />
        {spots.map((s) => <circle key={s.id} cx={Math.round(s.c.x)} cy={Math.round(-s.c.y)} r={4 * f.k} className={`s-spot ${s.id === here ? 'on' : ''}`} data-spot={s.id} onClick={() => onGo(s)}><title>{s.name}</title></circle>)}
        <Me arrow={arrow} k={f.k} />
      </svg>
    </div>
  );
}

const path = (p: Vec2[]) => `M${p.map((q) => `${Math.round(q.x)} ${Math.round(-q.y)}`).join('L')}Z`;

/** What lies around a house, for its map: the plot, and the sites of its garden and its neighbourhood. */
export interface MapAround { lot: Vec2[]; models: SiteModel[]; /** How far the map reaches beyond the plot, mm. */ by: number }

/**
 * The plan of one floor in small: rooms to click on, walls, stairs, and an arrow where the walker is (`arrow` is moved by
 * the view). Outside the house the map shows its garden and the street as well.
 */
export function WalkMap({ m, here, arrow, onGo, around, onPlace }: { m: BuildingModel; here: { levelId: string | null; roomId: string | null }; arrow: RefObject<SVGGElement | null>; onGo: (g: Goal) => void; around?: MapAround | null; onPlace?: (p: Vec2) => void }) {
  const levels = [...m.levels].filter((l) => l.gross.length || l.rooms.length).sort((a, b) => a.level.elevation - b.level.elevation);
  const own = here.levelId ?? levels[0]?.level.id ?? null;
  const [shown, setShown] = useState(own);
  // The map turns to the floor one comes to.
  useEffect(() => { setShown(own); }, [own]);
  const lm = levels.find((l) => l.level.id === shown) ?? levels[0];
  if (!lm) return null;
  const [hx0, hy0, hx1, hy1] = boxOf(levels.flatMap((l) => l.gross)), out = !here.levelId && around ? around : null, [lx0, ly0, lx1, ly1] = out && out.lot.length ? boxOf([out.lot]) : [hx0, hy0, hx1, hy1];
  const box: MapBox = out ? [Math.min(hx0, lx0) - out.by, Math.min(hy0, ly0) - out.by, Math.max(hx1, lx1) + out.by, Math.max(hy1, ly1) + out.by] : [hx0 - 700, hy0 - 700, hx1 + 700, hy1 + 700];
  // Millimetres of the building in one pixel of the map.
  const f = frameOf(box), { k } = f, type = 10 * k;
  return (
    <div className="walk-map" data-testid="walk-map">
      <svg viewBox={f.box} style={f.style} aria-hidden="true" data-box={f.box} data-follow={out ? '1' : undefined} className={out ? 'out' : undefined} onClick={out && onPlace ? (e) => { const p = (e.target as Element).closest('.m-room') ? null : spotOf(e); if (p) onPlace(p); } : undefined}>
        {out && <>{out.lot.length > 2 && <path d={path(out.lot)} className="s-lot" />}<Ground models={out.models} /></>}
        {lm.gross.map((g, i) => <path key={i} d={path(g)} className="m-floor" />)}
        {lm.rooms.map((r) => r.net && (
          <path key={r.room.id} d={path(r.net)} className={`m-room ${r.room.id === here.roomId ? 'on' : ''}`} data-room={r.room.id} onClick={() => onGo({ id: r.room.id, kind: 'room', name: r.room.name || 'חדר', levelId: lm.level.id })}><title>{r.room.name}</title></path>
        ))}
        {lm.stairs.map(({ id, g }) => g.treads.map((t, i) => <path key={`${id}${i}`} d={path(t.poly)} className="m-stair" strokeWidth={0.7 * k} />))}
        {lm.walls.flatMap((x) => x.pieces.map((p, i) => <path key={`${x.w.id}${i}`} d={path(p)} className="m-wall" />))}
        {!out && lm.rooms.map((r) => {
          if (!r.net || !r.room.name) return null;
          const rx = r.net.map((p) => p.x), wide = (Math.max(...rx) - Math.min(...rx)) / type, name = r.room.name.replace(/ \(.*\)$/, '');
          return name.length * 0.56 < wide ? <text key={r.room.id} x={r.center.x} y={-r.center.y} fontSize={type} className="m-name">{name}</text> : null;
        })}
        <Me arrow={arrow} k={k} pale={!(here.levelId === lm.level.id || (!here.levelId && lm === levels[0]))} />
      </svg>
      {levels.length > 1 && <Seg value={lm.level.id} options={levels.map((l) => ({ v: l.level.id, label: l.level.name }))} onChange={setShown} ariaLabel="הקומה במפה" />}
    </div>
  );
}
