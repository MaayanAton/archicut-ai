// 6.0: the shared controls of the realistic 3D views (building and site): quality mode, time of day, landscape and
// the light and colour settings. The settings of a project are saved in the project (data.viz), so its renders can
// be made again exactly; the quality mode belongs to the device (it depends on its graphics card).

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { SavedCamera, VizData } from '../../building/types';
import { LANDSCAPES, type LandscapeId } from '../../render6/landscape';
import { QUALITY, QUALITY_ORDER, loadQuality, saveQuality, type QualityMode } from '../../render6/quality';
import { TIME_PRESETS, fmtDay, fmtHour, presetHour, sunAzAlt, sunTimes } from '../../render6/sun';
import { CLOUD_KINDS, type CloudKind } from '../../render6/clouds';
import type { EnvSettings } from '../../render6/engine';
import { Seg } from '../common';
import { Icons } from '../icons';
import { SunDial, windName } from './SunDial';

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
  /** 6.1: which clouds. */
  cloudKind: CloudKind;
  /** 6.1: the sun where it was put by hand (degrees clockwise from north, degrees above the horizon); undefined: by the hour. */
  sunAz?: number;
  sunAlt?: number;
  /** 6.1: the lamps: lit inside, lit outside, how strong, and warmer (−1) or cooler (1). */
  lampsIn: boolean;
  lampsOut: boolean;
  lampPower: number;
  lampTone: number;
}

const LAND_IDS = new Set(LANDSCAPES.map((l) => l.id));
const CLOUD_IDS = new Set<string>(CLOUD_KINDS.map((c) => c.id));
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
    cloudKind: v?.cloudKind && CLOUD_IDS.has(v.cloudKind) ? (v.cloudKind as CloudKind) : 'cumulus',
    ...(typeof v?.sunAz === 'number' && typeof v.sunAlt === 'number' ? { sunAz: num(v.sunAz, 180, 0, 360), sunAlt: num(v.sunAlt, 45, -10, 90) } : {}),
    lampsIn: v?.lampsIn !== false,
    lampsOut: v?.lampsOut !== false,
    lampPower: num(v?.lampPower, 1, 0.1, 3),
    lampTone: num(v?.lampTone, 0, -1, 1),
  };
}

/** What is stored: the settings, without those of 6.1 that are as they always were. */
function toData(s: VizState): VizData {
  const { cloudKind, sunAz, sunAlt, lampsIn, lampsOut, lampPower, lampTone, ...rest } = s;
  return {
    ...rest, ...(cloudKind !== 'cumulus' ? { cloudKind } : {}), ...(sunAz !== undefined && sunAlt !== undefined ? { sunAz, sunAlt } : {}),
    ...(lampsIn ? {} : { lampsIn }), ...(lampsOut ? {} : { lampsOut }), ...(lampPower !== 1 ? { lampPower } : {}), ...(lampTone ? { lampTone } : {}),
  };
}
/** The sun is where it was put by hand, not where the hour has it. */
export const sunByHand = (s: Pick<VizState, 'sunAz' | 'sunAlt'>) => s.sunAz !== undefined && s.sunAlt !== undefined;
export const BY_HOUR = { sunAz: undefined, sunAlt: undefined };

/** The light of a view, kept with a saved camera, and back. */
export const lightOf = (s: VizState, night: boolean): Pick<SavedCamera, 'hour' | 'landscape' | 'night' | 'sunAz' | 'sunAlt'> => ({ hour: s.hour, landscape: s.landscape, ...(night ? { night } : {}), ...(sunByHand(s) ? { sunAz: s.sunAz, sunAlt: s.sunAlt } : {}) });
export function lightFrom(c: SavedCamera, now: VizState): Partial<VizState> {
  // 6.1: the exposure and the colours that the photo tab keeps with an angle.
  const own = Object.fromEntries((['exposure', 'contrast', 'warmth'] as const).flatMap((k) => (c[k] === undefined ? [] : [[k, c[k]]]))) as Partial<VizState>;
  if (c.hour === undefined && !c.landscape && c.sunAz === undefined) return own;
  const v = vizFrom({ hour: c.hour ?? now.hour, landscape: c.landscape ?? now.landscape, sunAz: c.sunAz, sunAlt: c.sunAlt }, now.landscape);
  return { hour: v.hour, landscape: v.landscape, sunAz: v.sunAz, sunAlt: v.sunAlt, ...own };
}

/** Night: two and a half hours after sunset. */
export const nightHour = (s: Pick<VizState, 'day' | 'lat'>) => sunTimes(s.day, s.lat).set + 2.5;

/** Engine settings from the view settings (night mode replaces the hour). */
export function envOf(s: VizState, north: number, night: boolean): Partial<EnvSettings> {
  const hand = !night && sunByHand(s);
  return { landscape: s.landscape, viewDir: s.viewDir, hour: night ? nightHour(s) : s.hour, day: s.day, lat: s.lat, north, sunAz: hand ? s.sunAz : undefined, sunAlt: hand ? s.sunAlt : undefined, clouds: s.clouds, cloudKind: s.cloudKind, exposure: s.exposure, contrast: s.contrast, saturation: s.saturation, warmth: s.warmth, vignette: s.vignette };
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

/** The quality chosen on this device ('auto' follows the device's speed). The last one holds another mode for a while (a film is recorded), without choosing it. */
export function useQualityChoice(): [{ choice: QualityChoice; mode: QualityMode }, (c: QualityChoice) => void, (m: QualityMode) => void, (m: QualityMode | null) => void] {
  const [held, hold] = useState<QualityMode | null>(null);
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
  return [held ? { ...st, mode: held } : st, choose, autoMove, hold];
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
export const Preparing = ({ hood }: { /** The neighbourhood around a house is being built. */ hood?: boolean }) => <div className="view-wait" role="status"><i aria-hidden="true" />{hood ? 'בונה את השכונה…' : 'מכין את התצוגה…'}</div>;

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

/**
 * The time of day over the 3D view: a slider with the hour, the ready hours, night mode and the landscape.
 * Where there is no room for the buttons of the ready hours, they are in the list of the clock (index.css, .hud-area).
 */
export function VizHud({ s, set, night, setNight, compact = false }: { s: VizState; set: (p: Partial<VizState>) => void; night: boolean; setNight: (v: boolean) => void; compact?: boolean }) {
  const t = sunTimes(s.day, s.lat);
  const hour = night ? nightHour(s) : s.hour, hand = !night && sunByHand(s), now = hand ? 'ידני' : fmtHour(hour);
  const hours = TIME_PRESETS.map((p) => { const h = Math.round(presetHour(p.id, s.day, s.lat) * 20) / 20, dark = p.id === 'night'; return { ...p, h, dark, on: dark ? night : !night && !hand && Math.abs(s.hour - h) < 0.08 }; });
  const go = (p: (typeof hours)[number], off: boolean) => { if (p.dark) { setNight(!off); return; } setNight(false); set({ hour: p.h, ...BY_HOUR }); };
  return (
    <div className="hud-area">
      <div className={`viz-hud ${compact ? 'compact' : ''}`} role="group" aria-label="שעה ונוף">
        <span className="hud-ic" aria-hidden="true">{night || hour < t.rise || hour > t.set ? Icons.moon : Icons.sun}</span>
        <input type="range" min={4.5} max={23.5} step={0.05} value={hour} aria-label="שעה ביום" aria-valuetext={fmtHour(hour)}
          onChange={(e) => { if (night) setNight(false); set({ hour: Number(e.target.value), ...BY_HOUR }); }} />
        <output className="hud-time" aria-live="off" title={hand ? 'השמש הוצבה ידנית. הזזת השעון מחזירה אותה למקומה לפי השעה.' : undefined}>{now}</output>
        {!compact && (
          <>
            <div className="hud-chips" role="group" aria-label="שעות מוכנות">
              {hours.map((p) => (
                <button key={p.id} type="button" className={`chip ${p.on ? 'on' : ''}`} aria-pressed={p.on} title={p.dark ? 'לילה עם תאורה מלאכותית. לחיצה נוספת מחזירה את השעה שנבחרה.' : undefined} onClick={() => go(p, night)}>{p.label}</button>
              ))}
            </div>
            <select className="input hud-pick" value="" aria-label="שעות מוכנות" onChange={(e) => { const p = hours.find((x) => x.id === e.target.value); if (p) go(p, false); }}>
              <option value="" hidden>{now}</option>
              {hours.map((p) => <option key={p.id} value={p.id}>{p.label}{p.on ? ' ✓' : ''}</option>)}
            </select>
          </>
        )}
        <LandscapePick value={s.landscape} className="input hud-land" onChange={(v) => {
          const def = LANDSCAPES.find((l) => l.id === v);
          set({ landscape: v, ...(def?.hour ? { hour: Math.round(presetHour('sunset', s.day, s.lat) * 20) / 20, ...BY_HOUR } : {}) });
        }} />
      </div>
    </div>
  );
}

/** The panel of the environment: the sun, the lamps, the landscape with its clouds, and the colours of the picture. */
export function EnvPanel({ s, set, north, night, setNight, onClose, waterView, site = false, first, unlit }: { first?: React.ReactNode; /** Rooms of the house without a lamp, and what gives them one. */ unlit?: { rooms: number; add: () => void }; s: VizState; set: (p: Partial<VizState>) => void; north: number; night: boolean; setNight: (v: boolean) => void; onClose: () => void; waterView: boolean; /** A site: it has no rooms. */ site?: boolean }) {
  const row = (label: string, el: React.ReactNode, val?: string) => (
    <label className="env-row"><span>{label}</span>{el}{val !== undefined && <output>{val}</output>}</label>
  );
  const rng = (k: keyof VizState, min: number, max: number, step: number, aria: string) => (
    <input type="range" min={min} max={max} step={step} value={s[k] as number} aria-label={aria} onChange={(e) => set({ [k]: Number(e.target.value) } as Partial<VizState>)} />
  );
  const tick = (k: 'lampsIn' | 'lampsOut' | 'lampsDay', label: string) => <label className="check"><input type="checkbox" checked={s[k]} onChange={(e) => set({ [k]: e.target.checked })} /><span>{label}</span></label>;
  const t = sunTimes(s.day, s.lat), hand = sunByHand(s);
  const sun = hand ? { az: s.sunAz!, alt: s.sunAlt! } : sunAzAlt({ hour: night ? nightHour(s) : s.hour, day: s.day, lat: s.lat });
  const place = (v: { az: number; alt: number }) => { if (night) setNight(false); set({ sunAz: v.az, sunAlt: v.alt }); };
  return (
    <div className="env-panel" role="dialog" aria-label="סביבה ותאורה">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <strong>סביבה ותאורה</strong>
        <button className="btn ghost icon sm" onClick={onClose} aria-label="סגירת לוח הסביבה">{Icons.close}</button>
      </div>
      {first}
      <section className="env-group" aria-label="השמש">
        <h4>השמש</h4>
        <div className="sun-box">
          <SunDial az={sun.az} alt={sun.alt} day={s.day} lat={s.lat} north={north} onChange={place} />
          <div className="stack">
            <Seg value={hand ? 'hand' : 'hour'} ariaLabel="מיקום השמש" options={[{ v: 'hour', label: 'לפי השעה' }, { v: 'hand', label: 'ידני' }]}
              onChange={(v) => { if (v === 'hour') set(BY_HOUR); else place({ az: Math.round(sun.az), alt: Math.max(4, Math.round(sun.alt)) }); }} />
            <p className="small muted">{hand ? 'גררו את השמש למקום הרצוי. באמצע היא מעל הראש, בשוליים היא באופק.' : 'השעה נבחרת בסרגל שבתחתית התצוגה. גרירה של השמש כאן מציבה אותה ידנית.'}</p>
          </div>
        </div>
        {hand ? (
          <>
            {row('כיוון', <input type="range" min={0} max={360} step={1} value={sun.az} aria-label="כיוון השמש" aria-valuetext={`${windName(sun.az)}, ${Math.round(sun.az)}°`} onChange={(e) => place({ az: Number(e.target.value), alt: sun.alt })} />, windName(sun.az))}
            {row('גובה', <input type="range" min={-8} max={90} step={1} value={sun.alt} aria-label="גובה השמש" aria-valuetext={`${Math.round(sun.alt)}° מעל האופק`} onChange={(e) => place({ az: sun.az, alt: Number(e.target.value) })} />, `${Math.round(sun.alt)}°`)}
          </>
        ) : (
          <>
            {row('תאריך', rng('day', 1, 365, 1, 'יום בשנה'), fmtDay(s.day))}
            {row('קו רוחב', rng('lat', 25, 50, 0.5, 'קו רוחב'), `${s.lat.toFixed(1)}°`)}
            <div className="small muted">זריחה {fmtHour(t.rise)} · שקיעה {fmtHour(t.set)} · צפון התוכנית {Math.round(north)}° (בהגדרות הפרויקט)</div>
          </>
        )}
      </section>
      <section className="env-group" aria-label="תאורה מלאכותית">
        <h4>תאורה מלאכותית</h4>
        <div className="row">{!site && tick('lampsIn', 'תאורת פנים')}{tick('lampsOut', 'תאורת חוץ')}</div>
        {!!unlit?.rooms && (
          <div className="stack" data-testid="unlit">
            <p className="small muted">{unlit.rooms === 1 ? 'בחדר אחד אין מנורה, ולכן הוא חשוך בלילה.' : `ב־${unlit.rooms} חדרים אין מנורה, ולכן הם חשוכים בלילה.`}</p>
            <button type="button" className="btn sm" onClick={unlit.add}>{Icons.plus} {unlit.rooms === 1 ? 'הוספת מנורות לחדר' : 'הוספת מנורות לכל החדרים האלה'}</button>
          </div>
        )}
        {tick('lampsDay', 'גופי התאורה דולקים גם ביום')}
        {row('עוצמה', rng('lampPower', 0.2, 2, 0.05, 'עוצמת התאורה'), `${Math.round(s.lampPower * 100)}%`)}
        {row('גוון', <input type="range" className="tone" min={-1} max={1} step={0.05} value={s.lampTone} aria-label="גוון התאורה" aria-valuetext={toneName(s.lampTone)} onChange={(e) => set({ lampTone: Number(e.target.value) })} />, toneName(s.lampTone))}
        <p className="small muted env-note">משפיע על כל המנורות יחד. לכל מנורה יש גם הגדרות משלה: בחרו אותה בתוכנית או בתלת־ממד.</p>
      </section>
      <section className="env-group" aria-label="נוף ועננים">
        <h4>נוף ועננים</h4>
        {row('נוף', <LandscapePick value={s.landscape} onChange={(v) => set({ landscape: v })} />)}
        {waterView && row('כיוון הנוף', rng('viewDir', -180, 180, 5, 'כיוון הנוף במבט'), `${Math.round(s.viewDir)}°`)}
        {row('עננים', rng('clouds', 0, 1, 0.05, 'כמות עננים'), `${Math.round(s.clouds * 100)}%`)}
        {s.clouds > 0 && row('סוג עננים', <select className="input level-pick" value={s.cloudKind} aria-label="סוג עננים" onChange={(e) => set({ cloudKind: e.target.value as CloudKind })}>{CLOUD_KINDS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>)}
      </section>
      <details className="adv-box">
        <summary>צבע התמונה</summary>
        <div className="env-group">
          {row('חשיפה', rng('exposure', -2, 2, 0.05, 'חשיפה'), s.exposure.toFixed(2))}
          {row('ניגודיות', rng('contrast', -0.4, 0.4, 0.02, 'ניגודיות'), s.contrast.toFixed(2))}
          {row('רוויה', rng('saturation', -0.6, 0.6, 0.02, 'רוויית צבע'), s.saturation.toFixed(2))}
          {row('חום הצבע', rng('warmth', -1, 1, 0.05, 'חום הצבע'), s.warmth.toFixed(2))}
          {row('הכהיית שוליים', rng('vignette', 0, 0.8, 0.02, 'הכהיית שוליים'), s.vignette.toFixed(2))}
        </div>
      </details>
      <button className="btn sm" onClick={() => set({ exposure: 0, contrast: 0.08, saturation: 0.06, warmth: 0, vignette: 0.18, clouds: 0.25, cloudKind: 'cumulus', lampsIn: true, lampsOut: true, lampPower: 1, lampTone: 0, ...BY_HOUR })}>איפוס צבע ותאורה</button>
      <p className="small muted env-note">הדמיה חזותית בלבד: מיקום השמש מחושב לפי שעה סולארית, תאריך וקו רוחב, ללא שעון קיץ ותיקוני זמן. זה אינו ניתוח הצללה אדריכלי מדויק.</p>
    </div>
  );
}

const toneName = (t: number) => (Math.abs(t) < 0.03 ? 'כמו במנורה' : t < 0 ? (t < -0.5 ? 'חם מאוד' : 'חם') : t > 0.5 ? 'קר מאוד' : 'קר');
