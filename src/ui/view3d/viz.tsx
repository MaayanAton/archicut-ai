// 6.0: the shared controls of the realistic 3D views (building and site): quality mode, time of day, landscape and
// the light and colour settings. The settings of a project are saved in the project (data.viz), so its renders can
// be made again exactly; the quality mode belongs to the device (it depends on its graphics card).

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { VizData } from '../../building/types';
import { LANDSCAPES, type LandscapeId } from '../../render6/landscape';
import { QUALITY, QUALITY_ORDER, loadQuality, saveQuality, type QualityMode } from '../../render6/quality';
import { TIME_PRESETS, fmtDay, fmtHour, presetHour, sunTimes } from '../../render6/sun';
import type { EnvSettings } from '../../render6/engine';
import { Icons } from '../icons';

export interface VizState {
  landscape: LandscapeId;
  viewDir: number;
  hour: number;
  day: number;
  lat: number;
  clouds: number;
  exposure: number;
  contrast: number;
  saturation: number;
  warmth: number;
  vignette: number;
  lampsDay: boolean;
}

const LAND_IDS = new Set(LANDSCAPES.map((l) => l.id));
const num = (x: unknown, d: number, lo: number, hi: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d);

/** The view settings of a project (defaults for a project that has none: a sunny afternoon over hills). */
export function vizFrom(v: VizData | undefined, fallbackLand: LandscapeId = 'hills'): VizState {
  return {
    landscape: v?.landscape && LAND_IDS.has(v.landscape as LandscapeId) ? (v.landscape as LandscapeId) : fallbackLand,
    viewDir: num(v?.viewDir, -90, -360, 360),
    hour: num(v?.hour, 15.5, 0, 24),
    day: num(v?.day, 230, 1, 365),
    lat: num(v?.lat, 32, -66, 66),
    clouds: num(v?.clouds, 0.25, 0, 1),
    exposure: num(v?.exposure, 0, -2, 2),
    contrast: num(v?.contrast, 0.08, -0.5, 0.5),
    saturation: num(v?.saturation, 0.06, -1, 1),
    warmth: num(v?.warmth, 0, -1, 1),
    vignette: num(v?.vignette, 0.18, 0, 1),
    lampsDay: !!v?.lampsDay,
  };
}

const toData = (s: VizState): VizData => ({ ...s });

/** Night: two and a half hours after sunset. */
export const nightHour = (s: Pick<VizState, 'day' | 'lat'>) => sunTimes(s.day, s.lat).set + 2.5;

/** Engine settings from the view settings (night mode replaces the hour). */
export function envOf(s: VizState, north: number, night: boolean): Partial<EnvSettings> {
  return { landscape: s.landscape, viewDir: s.viewDir, hour: night ? nightHour(s) : s.hour, day: s.day, lat: s.lat, north, clouds: s.clouds, exposure: s.exposure, contrast: s.contrast, saturation: s.saturation, warmth: s.warmth, vignette: s.vignette };
}

/**
 * Live view settings: changes show at once; they are saved in the project a moment after the last change (dragging a
 * slider does not rebuild the project on every step). Undo / another device's change resets them.
 */
export function useVizState(v: VizData | undefined, commit: (v: VizData) => void, fallbackLand?: LandscapeId): [VizState, (p: Partial<VizState>) => void] {
  const [s, setS] = useState(() => vizFrom(v, fallbackLand));
  const cur = useRef(s);
  const last = useRef(v);
  const timer = useRef(0);
  const commitRef = useRef(commit);
  commitRef.current = commit;
  useEffect(() => {
    if (v === last.current) return;
    last.current = v;
    const n = vizFrom(v, fallbackLand);
    cur.current = n;
    setS(n);
  }, [v, fallbackLand]);
  useEffect(() => () => {
    // Leaving the view: save what is pending.
    if (timer.current) { clearTimeout(timer.current); const out = toData(cur.current); last.current = out; commitRef.current(out); }
  }, []);
  const set = (p: Partial<VizState>) => {
    const n = { ...cur.current, ...p };
    cur.current = n;
    setS(n);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { timer.current = 0; const out = toData(cur.current); last.current = out; commitRef.current(out); }, 700);
  };
  return [s, set];
}

// ---------------------------------------------------------------- quality

export type QualityChoice = QualityMode | 'auto';

/** The quality chosen on this device ('auto' follows the device's speed). */
export function useQualityChoice(): [{ choice: QualityChoice; mode: QualityMode }, (c: QualityChoice) => void, (m: QualityMode) => void] {
  const [st, setSt] = useState(() => { const q = loadQuality(); return { choice: (q.auto ? 'auto' : q.mode) as QualityChoice, mode: q.mode }; });
  const choose = (c: QualityChoice) => {
    setSt((o) => {
      const mode = c === 'auto' ? (o.mode === 'pro' ? 'high' : o.mode) : c;
      saveQuality(mode, c === 'auto');
      return { choice: c, mode };
    });
  };
  /** The automatic mode moved to another level. */
  const autoMove = (m: QualityMode) => setSt((o) => { if (o.choice !== 'auto') return o; saveQuality(m, true); return { ...o, mode: m }; });
  return [st, choose, autoMove];
}

/** 6.1: the quality of the working view (the final render has its own, in the studio). */
export function QualityPick({ choice, mode, onChange }: { choice: QualityChoice; mode: QualityMode; onChange: (c: QualityChoice) => void }) {
  return (
    <>
      <label className="env-row two"><span>איכות התצוגה</span>
        <select className="input" value={choice} onChange={(e) => onChange(e.target.value as QualityChoice)} aria-label="איכות תלת־ממד">
          <option value="auto">{choice === 'auto' ? `אוטומטית (כרגע ${QUALITY[mode].label})` : 'אוטומטית, לפי המחשב'}</option>
          {QUALITY_ORDER.map((m) => <option key={m} value={m}>{QUALITY[m].label}</option>)}
        </select>
      </label>
      <p className="small muted env-note">{choice === 'auto' ? 'האיכות משתנה לבד לפי מהירות המחשב. ' : `${QUALITY[mode].hint} `}איכות התמונה הסופית נבחרת בנפרד, בסטודיו להדמיה.</p>
    </>
  );
}

/** 6.1: what the view shows and how, in one card under one button. It stays open while it is used. */
export function ViewMenu({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null), card = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const c = card.current, bar = box.current?.closest('.toolbar');
    if (!open || !c || !bar) return;
    // The card stays inside the view when its button is near the edge.
    const shift = bar.getBoundingClientRect().left + 8 - c.getBoundingClientRect().left;
    if (shift > 0) c.style.transform = `translateX(${shift}px)`;
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.code !== 'Escape') return; e.stopPropagation(); setOpen(false); box.current?.querySelector('button')?.focus(); };
    document.addEventListener('pointerdown', out, true);
    document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', out, true); document.removeEventListener('keydown', esc, true); };
  }, [open]);
  return (
    <div className="view-menu" ref={box}>
      <button type="button" className={`btn sm ${open ? 'active' : ''}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>{Icons.eye} תצוגה</button>
      {open && <div className="view-card" ref={card} role="dialog" aria-label="מה מוצג בתצוגה">{children}</div>}
    </div>
  );
}

/** 6.1: the graphics card still prepares the picture (the first time, or when the lamps are lit). */
export const Preparing = () => <div className="view-wait" role="status"><i aria-hidden="true" />מכין את התצוגה…</div>;

// ---------------------------------------------------------------- time and landscape HUD

const GROUPS = [...new Set(LANDSCAPES.map((l) => l.group))];

export function LandscapePick({ value, onChange, className = 'input level-pick' }: { value: LandscapeId; onChange: (v: LandscapeId) => void; className?: string }) {
  return (
    <select className={className} value={value} onChange={(e) => onChange(e.target.value as LandscapeId)} aria-label="נוף" title={LANDSCAPES.find((l) => l.id === value)?.hint}>
      {GROUPS.map((g) => (
        <optgroup key={g} label={g}>
          {LANDSCAPES.filter((l) => l.group === g).map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

/** The time of day over the 3D view: a slider with the hour, quick presets, night mode and the landscape. */
export function VizHud({ s, set, night, setNight, compact = false }: { s: VizState; set: (p: Partial<VizState>) => void; night: boolean; setNight: (v: boolean) => void; compact?: boolean }) {
  const t = sunTimes(s.day, s.lat);
  const hour = night ? nightHour(s) : s.hour;
  return (
    <div className={`viz-hud ${compact ? 'compact' : ''}`} role="group" aria-label="שעה ונוף">
      <span className="hud-ic" aria-hidden="true">{night || hour < t.rise || hour > t.set ? Icons.moon : Icons.sun}</span>
      <input type="range" min={4.5} max={23.5} step={0.05} value={hour} aria-label="שעה ביום" aria-valuetext={fmtHour(hour)}
        onChange={(e) => { if (night) setNight(false); set({ hour: Number(e.target.value) }); }} />
      <output className="hud-time" aria-live="off">{fmtHour(hour)}</output>
      {!compact && (
        <div className="hud-chips" role="group" aria-label="שעות מוכנות">
          {TIME_PRESETS.map((p) => {
            const h = presetHour(p.id, s.day, s.lat), dark = p.id === 'night';
            const on = dark ? night : !night && Math.abs(s.hour - h) < 0.08;
            return <button key={p.id} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} title={dark ? 'לילה עם תאורה מלאכותית. לחיצה נוספת מחזירה את השעה שנבחרה.' : undefined} onClick={() => { if (dark) { setNight(!night); return; } setNight(false); set({ hour: Math.round(h * 20) / 20 }); }}>{p.label}</button>;
          })}
        </div>
      )}
      <LandscapePick value={s.landscape} className="input hud-land" onChange={(v) => {
        const def = LANDSCAPES.find((l) => l.id === v);
        set({ landscape: v, ...(def?.hour ? { hour: Math.round(presetHour('sunset', s.day, s.lat) * 20) / 20 } : {}) });
      }} />
    </div>
  );
}

/** Advanced light and colour settings (a floating card over the view). */
export function EnvPanel({ s, set, north, onClose, waterView }: { s: VizState; set: (p: Partial<VizState>) => void; north: number; onClose: () => void; waterView: boolean }) {
  const row = (label: string, el: React.ReactNode, val?: string) => (
    <label className="env-row"><span>{label}</span>{el}{val !== undefined && <output>{val}</output>}</label>
  );
  const rng = (k: keyof VizState, min: number, max: number, step: number, aria: string) => (
    <input type="range" min={min} max={max} step={step} value={s[k] as number} aria-label={aria} onChange={(e) => set({ [k]: Number(e.target.value) } as Partial<VizState>)} />
  );
  const t = sunTimes(s.day, s.lat);
  return (
    <div className="env-panel" role="dialog" aria-label="סביבה ותאורה">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <strong>סביבה ותאורה</strong>
        <button className="btn ghost icon sm" onClick={onClose} aria-label="סגירת לוח הסביבה">{Icons.close}</button>
      </div>
      {row('נוף', <LandscapePick value={s.landscape} onChange={(v) => set({ landscape: v })} />)}
      {waterView && row('כיוון הנוף', rng('viewDir', -180, 180, 5, 'כיוון הנוף במבט'), `${Math.round(s.viewDir)}°`)}
      {row('תאריך', rng('day', 1, 365, 1, 'יום בשנה'), fmtDay(s.day))}
      {row('קו רוחב', rng('lat', 25, 50, 0.5, 'קו רוחב'), `${s.lat.toFixed(1)}°`)}
      <div className="small muted">זריחה {fmtHour(t.rise)} · שקיעה {fmtHour(t.set)} · צפון התוכנית {Math.round(north)}° (בהגדרות הפרויקט)</div>
      {row('עננים', rng('clouds', 0, 1, 0.05, 'כמות עננים'), `${Math.round(s.clouds * 100)}%`)}
      {row('חשיפה', rng('exposure', -2, 2, 0.05, 'חשיפה'), s.exposure.toFixed(2))}
      {row('ניגודיות', rng('contrast', -0.4, 0.4, 0.02, 'ניגודיות'), s.contrast.toFixed(2))}
      {row('רוויה', rng('saturation', -0.6, 0.6, 0.02, 'רוויית צבע'), s.saturation.toFixed(2))}
      {row('חום הצבע', rng('warmth', -1, 1, 0.05, 'חום הצבע'), s.warmth.toFixed(2))}
      {row('הכהיית שוליים', rng('vignette', 0, 0.8, 0.02, 'הכהיית שוליים'), s.vignette.toFixed(2))}
      <label className="check"><input type="checkbox" checked={s.lampsDay} onChange={(e) => set({ lampsDay: e.target.checked })} /><span>גופי התאורה דולקים גם ביום</span></label>
      <p className="small muted env-note">הדמיה חזותית בלבד: מיקום השמש מחושב לפי שעה סולארית, תאריך וקו רוחב, ללא שעון קיץ ותיקוני זמן. זה אינו ניתוח הצללה אדריכלי מדויק.</p>
      <button className="btn sm" onClick={() => set({ exposure: 0, contrast: 0.08, saturation: 0.06, warmth: 0, vignette: 0.18, clouds: 0.25 })}>איפוס צבע ותאורה</button>
    </div>
  );
}
