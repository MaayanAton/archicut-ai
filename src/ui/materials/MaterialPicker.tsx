// 4.0: the shared material picker (floors, walls, ceilings, furniture parts, outdoor surfaces). Basic mode: material,
// colour, size and direction. Advanced mode adds HEX, the second colour, joints, gloss, metalness and transparency.
// Favourites and recently used materials are kept in this browser (a convenience, not project data).

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { CATALOG, LAYOUT_LABELS, MAT_CATS, PALETTES, WP_STYLES, isHex, mat, searchMats, type MatDef, type MatUse, type WpStyle } from '../../materials/catalog';
import { GLOSS, layoutsFor, resolveFinish, richFinish, type FinishLike } from '../../materials/finish';
import { repeatMM, thumbUrl } from '../../materials/texture';
import { centredShift } from '../../materials/preview';
import { sampleOf, type Sample } from '../../surface/card';
import { cardUrl, onCards } from '../../surface/store';
import { MField } from '../site/fields';
import { Check, Seg, toast } from '../common';
import { useStore } from '../../document/store';

// ---------------------------------------------------------------- favourites, recents, copied style

const FAV_KEY = 'archicut-fav-materials', REC_KEY = 'archicut-recent-materials', TWO_KEY = 'archicut-mat-two-step';
const readList = (k: string): string[] => { try { const v = JSON.parse(localStorage.getItem(k) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; } };
const writeList = (k: string, v: string[]) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

const readFlag = (k: string) => { try { return localStorage.getItem(k) === '1'; } catch { return false; } };

interface MatPrefs {
  fav: string[]; recent: string[]; copied: FinishLike | null;
  /** Choose first, apply with a button (off by default: a click applies at once, as before). */
  twoStep: boolean;
  toggleFav(id: string): void; used(id: string): void; copy(f: FinishLike): void; setTwoStep(v: boolean): void;
}
export const useMatPrefs = create<MatPrefs>((set, get) => ({
  fav: readList(FAV_KEY),
  recent: readList(REC_KEY),
  copied: null,
  twoStep: readFlag(TWO_KEY),
  toggleFav(id) { const f = get().fav.includes(id) ? get().fav.filter((x) => x !== id) : [id, ...get().fav]; writeList(FAV_KEY, f); set({ fav: f }); },
  used(id) { const r = [id, ...get().recent.filter((x) => x !== id)].slice(0, 12); writeList(REC_KEY, r); set({ recent: r }); },
  copy(f) { set({ copied: structuredClone(f) }); },
  setTwoStep(v) { try { localStorage.setItem(TWO_KEY, v ? '1' : '0'); } catch { /* private mode */ } set({ twoStep: v }); },
}));

// ---------------------------------------------------------------- helpers

/** 'floor' finishes keep their size in tileW / tileH (as in 3.0); others in tw / th. */
export type FinishKind = 'floor' | 'finish';

export function makeFinish(kind: FinishKind, id: string, color?: string, angle = 0): FinishLike & { tileW?: number; tileH?: number; angle: number } {
  const r = richFinish(id, color);
  if (kind === 'floor') {
    const { tw, th, ...rest } = r;
    return { ...rest, tileW: tw, tileH: th, angle };
  }
  return { ...r, angle };
}

const sizeOf = (f: FinishLike) => { const d = mat(f.material); return [f.tw ?? f.tileW ?? d.w, f.th ?? f.tileH ?? d.h]; };
/** 5.0: a floor keeps its size only in tileW / tileH; a leftover tw / th (from a pasted wall style) would override it. */
const floorSize = (f: FinishLike & { tileW?: number; tileH?: number }, w?: number, h?: number): FinishLike => { const { tw, th, ...rest } = f; return { ...rest, tileW: w ?? tw ?? f.tileW, tileH: h ?? th ?? f.tileH } as FinishLike; };
const withSize = (kind: FinishKind, f: FinishLike, w: number, h: number): FinishLike => (kind === 'floor' ? floorSize(f, w, h) : { ...f, tw: w, th: h });

const onSight = new WeakMap<Element, () => void>();
const eye = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) { eye!.unobserve(e.target); onSight.get(e.target)?.(); } }, { rootMargin: '60px' });

/** The picture of a material: its drawn pattern at once; when it comes into sight, a real sample of its surface. */
export function MatPicture({ f, size, title, opacity }: { f: FinishLike; size: number; title?: string; opacity?: number }) {
  const ref = useRef<HTMLElement | null>(null), last = useRef<{ mat: string; url: string } | null>(null);
  const [inSight, setInSight] = useState(!eye), [q, setQ] = useState<Sample | null>(null);
  const key = JSON.stringify(f), r = useMemo(() => resolveFinish(JSON.parse(key) as FinishLike), [key]), drawn = useMemo(() => thumbUrl(r.spec, 56), [r]);
  useEffect(() => { const e = ref.current; if (inSight || !eye || !e) return; onSight.set(e, () => setInSight(true)); eye.observe(e); return () => eye.unobserve(e); }, [inSight]);
  // While a colour is being dragged, only the colour it stops at is made.
  const changed = useRef(0);
  useEffect(() => { if (!inSight) return; const now = performance.now(), drag = now - changed.current < 250; changed.current = now; const t = setTimeout(() => setQ(sampleOf(JSON.parse(key) as FinishLike)), drag ? 120 : 0); return () => clearTimeout(t); }, [key, inSight]);
  const card = useSyncExternalStore(onCards, () => (q && q.r.def.id === r.def.id ? cardUrl(q) : null));
  if (card) last.current = { mat: r.def.id, url: card };
  const url = card ?? (last.current?.mat === r.def.id ? last.current.url : null) ?? drawn;
  const see = (e: HTMLElement | null) => { ref.current = e; };
  return url
    ? <img ref={see} className="mat-thumb" src={url} width={size} height={size} alt="" title={title} style={{ opacity }} onError={() => { last.current = null; }} />
    : <span ref={see} className="mat-thumb" style={{ width: size, height: size, background: r.spec.color }} title={title} />;
}

export function FinishThumb({ f, size = 40, title }: { f: FinishLike; size?: number; title?: string }) {
  return <MatPicture f={f} size={size} title={title} opacity={Math.max(0.35, resolveFinish(f).opacity)} />;
}

export const asSold = (m: MatDef): FinishLike => ({ material: m.id, color: m.color, v: 4 });

// ---------------------------------------------------------------- picker

interface Props {
  label: string;
  value: FinishLike;
  /** Where the material goes; several uses show the materials of any of them. */
  use: MatUse | MatUse[];
  kind?: FinishKind;
  onChange: (f: FinishLike, record?: boolean) => void;
  projectId: string;
  adv: boolean;
  /** Offer a picture from the device as a custom wallpaper (walls). */
  onImage?: (img: { id: string; name: string; dataUrl: string; w: number; h: number }) => void;
  /** Start open (the wall designer opens the face being edited). */
  open?: boolean;
  testId?: string;
  /** Shows a material before it is applied (hovering the list, or chosen in two-step mode); null ends the preview. */
  onPreview?: (f: FinishLike | null) => void;
  /** The wall face area this finish covers (face coordinates, mm): offers moving and centring the pattern. */
  area?: { x0: number; x1: number; z0: number; z1: number };
  /** 5.0: simple categories shown instead of the catalogue's (e.g. paint, wallpaper, plaster... for a wall surface). */
  quick?: QuickCat[];
  /** 6.1: nothing is chosen yet: only the list, without the present material and its settings. */
  bare?: boolean;
}

/** 5.0: a simple category of the picker: a name and which materials it shows. */
export interface QuickCat { id: string; label: string; test: (m: MatDef) => boolean }

export function MaterialPicker({ label, value, use, kind = 'finish', onChange, projectId, adv, onImage, open: open0 = false, testId, onPreview, area, quick, bare = false }: Props) {
  const [open, setOpen] = useState(open0);
  const [cat, setCat] = useState<string>('all');
  const [style, setStyle] = useState<'all' | WpStyle>('all');
  const [q, setQ] = useState('');
  /** Two-step mode: the material chosen but not applied yet. */
  const [pending, setPending] = useState<MatDef | null>(null);
  /** Keep the width : height ratio when one of them changes (null = the default: on for wallpapers and pictures). */
  const [lock, setLock] = useState<boolean | null>(null);
  const prefs = useMatPrefs();
  const fileRef = useRef<HTMLInputElement>(null);
  const r = resolveFinish(value);
  const def = r.def;
  const [tw, th] = sizeOf(value);
  const rich = value.v === 4;
  const useKey = Array.isArray(use) ? use.join(',') : use;
  const fits = useMemo(() => { const us = useKey.split(',') as MatUse[]; return (m: MatDef) => m.use.some((u) => us.includes(u)); }, [useKey]);
  const cats = useMemo(() => MAT_CATS.filter((c) => CATALOG.some((m) => m.cat === c.id && fits(m))), [fits]);
  const list = useMemo(() => {
    const base = q.trim() ? searchMats(q).filter(fits) : CATALOG.filter(fits);
    if (cat === 'fav') return prefs.fav.map((id) => CATALOG.find((m) => m.id === id)).filter((m): m is MatDef => !!m && fits(m));
    if (cat === 'recent') return prefs.recent.map((id) => CATALOG.find((m) => m.id === id)).filter((m): m is MatDef => !!m && fits(m));
    const qc = quick?.find((c) => c.id === cat);
    if (qc) return base.filter((m) => qc.test(m) && (qc.id !== 'wallpaper' || style === 'all' || m.style === style));
    if (cat === 'wallpaper') return base.filter((m) => m.cat === cat && (style === 'all' || m.style === style));
    return cat === 'all' ? base : base.filter((m) => m.cat === cat);
  }, [q, fits, cat, style, prefs.fav, prefs.recent, quick]);
  const styles = useMemo(() => WP_STYLES.filter((st) => CATALOG.some((m) => m.style === st.id && fits(m))), [fits]);
  const set = (patch: Partial<FinishLike>, record = true) => onChange({ ...(rich ? value : makeFinish(kind, value.material, value.color, value.angle ?? 0)), ...patch, v: 4 }, record);
  const finOf = (m: MatDef) => makeFinish(kind, m.id, undefined, value.angle ?? 0);
  const apply = (m: MatDef) => { prefs.used(m.id); setPending(null); onPreview?.(null); onChange({ ...finOf(m) }); };
  const cancel = () => { setPending(null); onPreview?.(null); };
  const pick = (m: MatDef) => { if (!prefs.twoStep) { apply(m); return; } setPending(m); onPreview?.(finOf(m)); };
  const hover = (m: MatDef | null) => onPreview?.(m ? finOf(m) : pending ? finOf(pending) : null);
  const textured = r.textured && !r.img;
  const layouts = layoutsFor(def);
  const jointed = def.pattern === 'tile' || def.pattern === 'plank' || def.pattern === 'brick' || def.pattern === 'stone' || def.pattern === 'mosaic' || def.pattern === 'hex' || def.pattern === 'pavers';
  const two = def.color2 !== def.color || def.cat === 'wallpaper' || def.pattern === 'marble';
  const chk = () => useStore.getState().checkpoint(projectId);
  const locked = lock ?? (def.cat === 'wallpaper' || !!r.img);
  const base = () => (rich ? value : makeFinish(kind, value.material, value.color, value.angle ?? 0));
  const setW = (v: number) => onChange({ ...withSize(kind, base(), v, locked && tw > 0 ? Math.max(10, Math.round((v * th) / tw)) : th), v: 4 });
  const setH = (v: number) => onChange({ ...withSize(kind, base(), locked && th > 0 ? Math.max(20, Math.round((v * tw) / th)) : tw, v), v: 4 });
  const moved = value.ox !== undefined || value.oy !== undefined;
  const centre = () => {
    if (!area) return;
    const rep = r.img ? { w: r.spec.tw, h: r.spec.th } : repeatMM(r.spec);
    set(centredShift(r.angle, rep.w, rep.h, (area.x0 + area.x1) / 2, (area.z0 + area.z1) / 2));
  };
  const unmove = () => { const { ox: _x, oy: _y, ...rest } = value; onChange({ ...rest, v: 4 }); };

  const addImage = async (file: File) => {
    try {
      const url = await new Promise<string>((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = () => rej(new Error('read')); fr.readAsDataURL(file); });
      const img = await new Promise<HTMLImageElement>((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('decode')); im.src = url; });
      // Kept small: at most 1024 px on the long side, as JPEG, inside the project only.
      const k = Math.min(1, 1024 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      const dataUrl = c.toDataURL('image/jpeg', 0.85);
      const id = `img${Date.now().toString(36)}`;
      onImage?.({ id, name: file.name.slice(0, 60), dataUrl, w: c.width, h: c.height });
      onChange({ ...withSize(kind, { ...makeFinish(kind, 'wp-plain', '#ffffff', 0), img: id }, 1000, Math.round((1000 * c.height) / c.width)), v: 4 });
      toast('התמונה נשמרה בתוך הפרויקט בלבד (לא הועלתה לשום מקום).');
    } catch { toast('לא ניתן לקרוא את התמונה. נסי קובץ JPG או PNG.'); }
  };

  return (
    <div className="mat-picker" data-testid={testId}>
      {!bare && <div className="mat-current">
        <FinishThumb f={value} size={44} title={def.label} />
        <div className="mat-current-text">
          <span className="small muted">{label}</span>
          <b>{r.img ? 'תמונה אישית' : def.label}</b>
          {!rich && <span className="small muted">מראה מגרסה 3.0 – ישתנה רק אם תערכי</span>}
        </div>
        <button type="button" className="btn sm" aria-expanded={open} onClick={() => { if (open) cancel(); setOpen(!open); }}>{open ? 'סגירה' : 'בחירת חומר'}</button>
      </div>}
      {open && (
        <div className="mat-body">
          <input className="input" placeholder="חיפוש: פרקט אלון, שיש, טפט פרחוני…" value={q} onChange={(e) => setQ(e.target.value)} aria-label={`חיפוש חומר – ${label}`} />
          <div className="mat-cats" role="tablist" aria-label="קטגוריות חומרים">
            {[{ id: 'all', label: 'הכול' }, { id: 'fav', label: '★ מועדפים' }, { id: 'recent', label: 'אחרונים' }, ...(quick ? quick.filter((c) => CATALOG.some((m) => fits(m) && c.test(m))) : cats)].map((c) => (
              <button key={c.id} type="button" role="tab" aria-selected={cat === c.id} className={`chip ${cat === c.id ? 'on' : ''}`} onClick={() => setCat(c.id)}>{c.label}</button>
            ))}
          </div>
          {cat === 'wallpaper' && styles.length > 1 && (
            <div className="mat-cats" role="tablist" aria-label="סגנון טפט" data-testid="wp-styles">
              {[{ id: 'all' as const, label: 'כל הסגנונות' }, ...styles].map((st) => (
                <button key={st.id} type="button" role="tab" aria-selected={style === st.id} className={`chip ${style === st.id ? 'on' : ''}`} onClick={() => setStyle(st.id)}>{st.label}</button>
              ))}
            </div>
          )}
          <Check checked={prefs.twoStep} onChange={(v) => { prefs.setTwoStep(v); if (!v) cancel(); }}>לבחור קודם ולהחיל בכפתור "החלה"</Check>
          <div className="mat-grid" onMouseLeave={() => hover(null)}>
            {list.map((m) => (
              <button key={m.id} type="button" className={`mat-item ${m.id === value.material && !r.img ? 'on' : ''} ${pending?.id === m.id ? 'pending' : ''}`} aria-pressed={m.id === value.material && !r.img} title={m.label} onClick={() => pick(m)}
                onMouseEnter={onPreview ? () => hover(m) : undefined} onFocus={onPreview ? () => hover(m) : undefined} onBlur={onPreview ? () => hover(null) : undefined}>
                <MatPicture f={asSold(m)} size={46} />
                <span>{m.label}</span>
              </button>
            ))}
            {!list.length && <span className="small muted">{cat === 'fav' ? 'עדיין אין מועדפים. סמני ★ ליד חומר שאהבת.' : cat === 'recent' ? 'עדיין לא נבחרו חומרים.' : 'לא נמצא חומר כזה.'}</span>}
          </div>
          {/* Below the list, so that showing or hiding it does not move the list under the pointer. */}
          {pending && (
            <div className="mat-pending" data-testid="mat-pending">
              <MatPicture f={asSold(pending)} size={40} />
              <span className="mat-current-text"><b>{pending.label}</b><span className="small muted">נבחר – עוד לא הוחל</span></span>
              <button type="button" className="btn sm primary" onClick={() => apply(pending)}>החלה</button>
              <button type="button" className="btn sm ghost" onClick={cancel}>ביטול</button>
            </div>
          )}
          {onImage && use === 'wall' && (
            <>
              <button type="button" className="btn sm ghost" onClick={() => fileRef.current?.click()}>תמונה מהמכשיר כטפט אישי</button>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void addImage(f); e.target.value = ''; }} />
            </>
          )}
        </div>
      )}
      {/* Settings of the chosen material. */}
      {!bare && <div className="mat-settings">
        <div className="field">
          <span>צבע</span>
          <div className="row" style={{ gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
            <input className="input color-input" style={{ width: 54 }} type="color" value={isHex(value.color) ? value.color : '#cccccc'} aria-label={`צבע – ${label}`} onFocus={chk} onChange={(e) => set({ color: e.target.value }, false)} />
            {(adv ? PALETTES : PALETTES.slice(0, 2)).flatMap((p) => p.colors.slice(0, adv ? 8 : 6)).map((c, i) => <button key={`${c}${i}`} type="button" className="swatch" title={c} aria-label={`צבע ${c}`} style={{ background: c, outline: c === value.color ? '2px solid var(--accent)' : undefined }} onClick={() => set({ color: c })} />)}
            <button type="button" className="btn sm ghost" title="הצבע המקורי של החומר" onClick={() => set({ color: def.color })}>מקורי</button>
          </div>
          {adv && <HexField value={value.color} onChange={(c) => set({ color: c })} label={`HEX – ${label}`} />}
        </div>
        {adv && two && (
          <div className="field"><span>צבע משני (דוגמה, עורקים)</span>
            <div className="row" style={{ gap: 4 }}>
              <input className="input color-input" style={{ width: 54 }} type="color" value={isHex(value.color2 ?? '') ? value.color2 : def.color2} aria-label={`צבע משני – ${label}`} onFocus={chk} onChange={(e) => set({ color2: e.target.value }, false)} />
              <HexField value={value.color2 ?? def.color2} onChange={(c) => set({ color2: c })} label={`HEX משני – ${label}`} />
            </div>
          </div>
        )}
        {(textured || r.img) && (
          <div className="grid3">
            <MField label={def.pattern === 'plank' ? 'אורך לוח' : 'רוחב אריח / דוגמה'} value={tw} min={20} max={20000} onChange={setW} />
            <MField label={def.pattern === 'plank' ? 'רוחב לוח' : 'גובה אריח / דוגמה'} value={th} min={10} max={20000} onChange={setH} />
            <MField label="כיוון / סיבוב" kind="deg" value={value.angle ?? 0} allowNegative onChange={(v) => set({ angle: v })} />
          </div>
        )}
        {kind === 'floor' && textured && (
          <label className="field"><span>כיוון ההנחה</span>
            <Seg value={[0, 45, 90].includes(((value.angle ?? 0) % 180 + 180) % 180) ? ((value.angle ?? 0) % 180 + 180) % 180 : -1} options={[{ v: 0, label: 'לאורך' }, { v: 90, label: 'לרוחב' }, { v: 45, label: 'באלכסון' }]} onChange={(v) => set({ angle: v })} ariaLabel={`כיוון ההנחה – ${label}`} />
          </label>
        )}
        {(textured || r.img) && <Check checked={locked} onChange={setLock}>שמירת פרופורציות (בלי מתיחה של הדוגמה)</Check>}
        {area && (textured || r.img) && (
          <div className="mat-move" data-testid="pattern-move">
            <div className="grid2">
              <MField label="הזזת הדוגמה – אופקית" value={value.ox ?? 0} allowNegative min={-50000} max={50000} onChange={(v) => set({ ox: v, oy: value.oy ?? 0 })} />
              <MField label="הזזת הדוגמה – אנכית" value={value.oy ?? 0} allowNegative min={-50000} max={50000} onChange={(v) => set({ ox: value.ox ?? 0, oy: v })} />
            </div>
            <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
              <button type="button" className="btn sm ghost" onClick={centre}>מרכוז הדוגמה</button>
              {moved && <button type="button" className="btn sm ghost" onClick={unmove}>ביטול ההזזה</button>}
            </div>
            <span className="small muted">ההזזה נמדדת מהקצה השמאלי של הפן (כשעומדים מולו) ומהרצפה.</span>
          </div>
        )}
        {textured && layouts.length > 0 && (
          <label className="field"><span>פריסה</span>
            <select className="input" value={value.layout ?? def.layout ?? layouts[0]} onChange={(e) => set({ layout: e.target.value as FinishLike['layout'] })} aria-label={`פריסה – ${label}`}>
              {layouts.map((l) => <option key={l} value={l}>{LAYOUT_LABELS[l]}</option>)}
            </select>
          </label>
        )}
        {textured && jointed && (adv || def.cat === 'tile') && (
          <div className="grid2">
            <label className="field"><span>צבע רובה / מישק</span><input className="input color-input" type="color" value={isHex(value.grout ?? '') ? value.grout : def.grout ?? '#bdb8ae'} aria-label={`צבע רובה – ${label}`} onFocus={chk} onChange={(e) => set({ grout: e.target.value }, false)} /></label>
            <MField label="רוחב מישק" kind="n" unit="מ״מ" value={value.groutW ?? def.groutW ?? 0} min={0} max={30} onChange={(v) => set({ groutW: v })} />
          </div>
        )}
        <label className="field"><span>ברק</span><Seg value={nearestGloss(value.rough ?? def.rough)} options={GLOSS.map((g) => ({ v: g.v, label: g.label }))} onChange={(v) => set({ rough: v })} ariaLabel={`ברק – ${label}`} /></label>
        {adv && (
          <div className="grid2">
            <label className="field"><span>מתכתיות</span><input type="range" min={0} max={1} step={0.05} value={value.metal ?? def.metal} onChange={(e) => set({ metal: Number(e.target.value) }, false)} aria-label={`מתכתיות – ${label}`} /></label>
            <label className="field"><span>אטימות</span><input type="range" min={0.15} max={1} step={0.05} value={value.opacity ?? def.opacity} onChange={(e) => set({ opacity: Number(e.target.value) }, false)} aria-label={`אטימות – ${label}`} /></label>
          </div>
        )}
        <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
          <button type="button" className="btn sm ghost" aria-pressed={prefs.fav.includes(def.id)} onClick={() => prefs.toggleFav(def.id)}>{prefs.fav.includes(def.id) ? '★ במועדפים' : '☆ למועדפים'}</button>
          <button type="button" className="btn sm ghost" onClick={() => { prefs.copy(value); toast('הסגנון הועתק. בחרי משטח אחר ולחצי "הדבקת סגנון".'); }}>העתקת סגנון</button>
          <button type="button" className="btn sm ghost" disabled={!prefs.copied} onClick={() => { const c = prefs.copied; if (!c) return; onChange(kind === 'floor' ? { ...floorSize(c), angle: c.angle ?? 0, v: 4 } : { ...c, v: 4 }); }}>הדבקת סגנון</button>
          <button type="button" className="btn sm ghost" onClick={() => onChange(makeFinish(kind, def.id, undefined, 0))}>איפוס</button>
        </div>
      </div>}
    </div>
  );
}

const nearestGloss = (rough: number) => GLOSS.reduce((a, g) => (Math.abs(g.v - rough) < Math.abs(a - rough) ? g.v : a), GLOSS[0].v);

function HexField({ value, onChange, label }: { value: string; onChange: (c: string) => void; label: string }) {
  const [t, setT] = useState(value);
  const [focus, setFocus] = useState(false);
  const shown = focus ? t : value;
  return (
    <input className={`input ${isHex(shown) ? '' : 'invalid'}`} style={{ width: 96, direction: 'ltr' }} value={shown} aria-label={label} maxLength={7}
      onFocus={() => { setFocus(true); setT(value); }} onBlur={() => setFocus(false)}
      onChange={(e) => { let v = e.target.value.trim(); if (v && v[0] !== '#') v = `#${v}`; setT(v); if (isHex(v)) onChange(v.toLowerCase()); }} />
  );
}
