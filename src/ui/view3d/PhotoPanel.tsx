// 6.1: the photo tab of the studio. First where the picture is taken from: good angles that the app found, with small
// pictures of them, and the ones that were saved. Then the camera: lens, upright lines, steps, what is sharp, light and
// colour. Then the picture itself, in two ways:
//   - professional: a real light simulation (see src/tracer), at a quality of its own that does not depend on the
//     quality of the working view, up to 4K or A4 / A3 for print;
//   - quick: the engine of the 3D view itself, up to 4K (rendered in tiles), one frame or many frames averaged.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { SavedCamera } from '../../building/types';
import { uid } from '../../document/factory';
import type { Box } from '../../film/paint';
import type { Angle, Angles } from '../../photo/angles';
import { fileSafe } from '../../photo/zip';
import type { VizEngine } from '../../render6/engine';
import { fovOfLens, lensMm } from '../../render6/lens';
import { fmtHour } from '../../render6/sun';
import { drawnFully } from '../../surface/store';
import { Check, Seg, toast } from '../common';
import { Icons } from '../icons';
import { frameBox } from './box';
import { type PhotoHost, type Pose, WIDE } from './photoHost';
import type { VizState } from './viz';
import { FINAL, FINAL_ORDER, expected, fmtSpan, startPro, type FinalLevel, type ProRequest } from './proStore';
import { runSeries, useSeries } from './series';

const SIZES = [{ v: 1920, label: 'Full HD' }, { v: 2560, label: '2K' }, { v: 3840, label: '4K' }];
/** 6.1: sheets of paper at 300 dots per inch (long side, short side, px). */
const PAPER: Record<string, { label: string; long: number; short: number }> = { a4: { label: 'דף A4', long: 3508, short: 2480 }, a3: { label: 'דף A3', long: 4961, short: 3508 } };
const PRO_SIZES = [{ v: '1280', label: 'HD (1280)' }, { v: '1920', label: 'Full HD (1920)' }, { v: '2560', label: '2K (2560)' }, { v: '3840', label: '4K (3840)' }, { v: 'a4', label: 'A4 להדפסה, 300 DPI' }, { v: 'a3', label: 'A3 להדפסה, 300 DPI' }];
const ASPECTS = [{ v: '16:9', label: '16:9' }, { v: '3:2', label: '3:2' }, { v: '4:3', label: '4:3' }, { v: '1:1', label: 'ריבוע' }, { v: '4:5', label: '4:5' }, { v: '9:16', label: 'סטורי' }];
const SAMPLES = [{ v: 0, label: 'מיידי' }, { v: 24, label: '24 תמונות' }, { v: 64, label: '64 תמונות' }];
/** 6.1: width of a 360° picture by quality. */
const PANO: Record<FinalLevel, number> = { low: 2048, medium: 4096, high: 4096, ultra: 6144 };
/** The lenses of the slider, mm. */
const LENSES = [12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 35, 40, 45, 50, 60, 70, 85, 100, 120];
const lensWords = (mm: number) => (mm < 19 ? 'רחבה מאוד, לחדר קטן' : mm < 29 ? 'רחבה, לחדרים ולבית שלם' : mm < 42 ? 'רגילה, לחזית ממרחק' : mm < 65 ? 'טבעית, כמו העין' : 'מקרבת, לפרטים');

const ratio = (a: string) => { const [x, y] = a.split(':').map(Number); return x / y; };
/** Output size: the long side is the chosen size. */
export function outSize(long: number, aspect: number): { w: number; h: number } {
  return aspect >= 1 ? { w: long, h: Math.round(long / aspect) } : { w: Math.round(long * aspect), h: long };
}

interface StudioResult { url: string; w: number; h: number; ms: number; kind: 'still' | 'pano'; name: string; samples: number }

/** Size of a small picture, px. */
const W = 168, H = 94;
/** The angles that were found, and their small pictures, for as long as the project is the same. look: the light they were taken in. */
interface Found { angles: Angles; pics: Map<string, { look: string; url: string }> }
const found = new WeakMap<object, Found>();

export interface PhotoProps {
  eng: VizEngine; name: string;
  viz: VizState; setViz: (p: Partial<VizState>) => void;
  redraw: () => void;
  onToSheet?: (url: string) => Promise<void>;
  scene: ProRequest['scene'];
  host: PhotoHost;
  cams: SavedCamera[]; setCams: (fn: (c: SavedCamera[]) => SavedCamera[], record?: boolean) => void;
  /** The light of the view, as a saved angle keeps it; and the light of a saved angle, for the view. */
  light: () => Partial<SavedCamera>; goLight: (c: SavedCamera) => void;
  /** The view shows the house without its ceilings, or also without its roof. */
  open?: 'open' | 'bare';
  /** Only the storeys up to this one are shown. */
  upTo?: string;
  /** Another one each time there is something else to take pictures of. */
  stamp: object;
}

/** A button that goes on for as long as it is held. */
function Hold({ label, children, go }: { label: string; children: ReactNode; go: (first: boolean) => void }) {
  const t = useRef(0), stop = () => window.clearInterval(t.current);
  useEffect(() => stop, []);
  return (
    <button className="btn icon sm" aria-label={label} title={label}
      onPointerDown={(e) => { if (e.button) return; go(true); stop(); const from = performance.now(); t.current = window.setInterval(() => { if (performance.now() - from > 320) go(false); }, 40); }}
      onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(true); } }}>{children}</button>
  );
}

export function PhotoPanel({ eng, name, viz, setViz, redraw, onToSheet, scene, head, host, cams, setCams, light, goLight, open, upTo, stamp }: PhotoProps & { head: ReactNode }) {
  const [way, setWay] = useState<'pro' | 'fast'>('pro');
  const [proSize, setProSize] = useState('1920');
  const [upright, setUpright] = useState(false);
  const [level, setLevel] = useState<FinalLevel>('medium');
  const [size, setSize] = useState(1920);
  const [aspect, setAspect] = useState('16:9');
  const [fmt, setFmt] = useState<'png' | 'jpeg'>('png');
  const [samples, setSamples] = useState(24);
  const [dof, setDof] = useState(false);
  const [focus, setFocus] = useState(5);
  const [blur, setBlur] = useState(0.35);
  const [busy, setBusy] = useState<null | { done: number; of: number; what: string }>(null);
  const [res, setRes] = useState<StudioResult | null>(null);
  const [tab, setTab] = useState<'good' | 'mine'>('good');
  const [all, setAll] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  /** Saved angles are being picked for a series of renders. */
  const [pick, setPick] = useState<string[] | null>(null);
  const [angles, setAngles] = useState<Found | null>(() => found.get(stamp) ?? null);
  /** Counts what the host and the small pictures changed. */
  const [, tell] = useState(0), again = () => tell((k) => k + 1);
  const stop = useRef(false), panel = useRef<HTMLDivElement>(null);
  const paper = way === 'pro' ? PAPER[proSize] : undefined;
  const A = paper ? (upright ? paper.short / paper.long : paper.long / paper.short) : ratio(aspect);

  // ---------------------------------------------------------------- the camera of the view is the camera of the picture
  useEffect(() => { host.begin(); again(); return () => host.end(); }, [host]);
  const box = useFrame(host, A, panel);
  // Depth of field shows live in the view while the studio is open; a click on the picture says what is sharp.
  useEffect(() => { eng.setDof(focus * 1000, dof ? blur : 0); host.focusing = dof ? setFocus : null; redraw(); }, [eng, dof, focus, blur]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { eng.setDof(0, 0); redraw(); }, [eng]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (res) URL.revokeObjectURL(res.url); }, [res]);
  /** What is in the middle of the picture becomes sharp. */
  const sharpen = () => { const m = box && host.sharpAt((box.x + box.w / 2) / box.W, (box.y + box.h * 0.55) / box.H); if (m) setFocus(Math.min(60, Math.max(0.5, Math.round(m * 10) / 10))); };

  // ---------------------------------------------------------------- angles and their small pictures
  useEffect(() => {
    const old = found.get(stamp);
    if (old) { setAngles(old); return; }
    const t = window.setTimeout(() => { const f: Found = { angles: host.angles(), pics: new Map() }; found.set(stamp, f); setAngles(f); }, 80);
    return () => window.clearTimeout(t);
  }, [stamp, host]);
  const look = useMemo(() => JSON.stringify([viz, light()]), [viz, light]);
  const poseOf = (a: Angle): Pose => ({ eye: a.eye, target: a.target, mm: A < 1 ? Math.max(16, a.mm * A ** 0.35) : a.mm, upright: a.upright, foot: a.foot, open: a.open, upTo: a.upTo });
  const poseOfCam = (c: SavedCamera): Pose => ({ eye: c.pos, target: c.target, mm: lensMm(c.fov, WIDE), upright: !!c.upright, foot: !!c.eye, open: c.open ?? (/ללא גג/.test(c.name) ? 'bare' : undefined), upTo: c.upTo });
  const camKey = (c: SavedCamera) => `${c.id}|${c.pos.join()}|${c.target.join()}|${c.fov}`;
  const groups = angles?.angles.groups ?? [], best = angles?.angles.best ?? [], more = groups.reduce((n, g) => n + g.list.length, 0) - best.length;
  const wanted = !angles ? [] : tab === 'good' ? (all ? groups.flatMap((g) => g.list) : best).map((a) => ({ key: a.id, pose: { ...poseOf(a), mm: a.mm } })) : cams.filter((c) => !c.pic).map((c) => ({ key: camKey(c), pose: poseOfCam(c) }));
  const waits = useSeries((s) => !!s.now) || !!busy;
  const listed = wanted.map((x) => x.key).join();
  useEffect(() => {
    const need = angles ? wanted.filter((x) => angles.pics.get(x.key)?.look !== look) : [];
    if (!angles || !need.length || waits) return;
    let off = false;
    const t = window.setTimeout(() => void host.pictures(need, W * 2, H * 2, (key, c) => { angles.pics.set(key, { look, url: c.toDataURL('image/jpeg', 0.82) }); again(); }, () => off), need.some((x) => !angles.pics.has(x.key)) ? 60 : 1000);
    return () => { off = true; window.clearTimeout(t); };
  }, [angles, listed, look, waits]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (id: string, p: Pose) => { setChosen(id); host.choose(p, () => { again(); if (dof) window.setTimeout(sharpen, 60); }, id); };
  /** The picture's shape as a saved angle keeps it. */
  const shape = paper ? `${proSize}${upright ? '|tall' : ''}` : aspect;
  /** The shape and the size of a saved angle's picture. */
  const sizeOf = (c: SavedCamera): { proSize: string; upright: boolean; aspect: string } => {
    const [v, tall] = (c.aspect ?? '').split('|');
    return PAPER[v] ? { proSize: v, upright: !!tall, aspect } : ASPECTS.some((x) => x.v === v) ? { proSize: paper ? '1920' : proSize, upright, aspect: v } : { proSize, upright, aspect };
  };
  const goCam = (c: SavedCamera, as = sizeOf(c)) => {
    if (PAPER[as.proSize]) setWay('pro');
    setProSize(as.proSize); setUpright(as.upright); setAspect(as.aspect);
    goLight(c);
    if (c.blur !== undefined) { setDof(c.blur > 0); if (c.blur) { setBlur(c.blur); setFocus(c.focus ?? focus); } }
    setChosen(c.id);
    host.choose(poseOfCam(c), again, camKey(c));
  };
  /** The picture in the frame now, small. */
  const small = (): string | undefined => {
    const { canvas } = eng;
    if (!box) return undefined;
    const c = document.createElement('canvas'), k = canvas.width / box.W;
    c.width = Math.round(A >= W / H ? W : H * A); c.height = Math.round(c.width / A);
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(canvas, box.x * k, box.y * k, box.w * k, box.h * k, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/webp', 0.72);
    return url.length < 30_000 ? url : c.toDataURL('image/jpeg', 0.5);
  };
  const asSaved = (): Omit<SavedCamera, 'id' | 'name'> | null => {
    const p = host.pose();
    return p && { pos: p.eye, target: p.target, fov: Math.round(fovOfLens(p.mm, WIDE) * 10) / 10, ...light(), ...(p.foot ? { eye: true } : {}), ...(p.upright ? { upright: true } : {}), ...(open ? { open } : {}), ...(upTo ? { upTo } : {}), blur: dof ? blur : 0, ...(dof ? { focus } : {}), exposure: viz.exposure, contrast: viz.contrast, warmth: viz.warmth, aspect: shape, pic: small() };
  };
  const mine = cams.find((c) => c.id === chosen);
  const save = () => {
    const v = asSaved();
    if (!v) { toast('זווית נשמרת רק במבט פרספקטיבה. אפשר לבחור זווית מהרשימה, או לשנות את ההטלה ב"תצוגה".'); return; }
    const from = groups.flatMap((g) => g.list).find((a) => a.id === chosen)?.name ?? mine?.name ?? 'זווית', taken = (n: string) => cams.some((c) => c.name === n);
    let called = from === 'זווית' ? 'זווית 1' : from;
    for (let n = 2; taken(called); n++) called = `${from.replace(/ \d+$/, '')} ${n}`;
    const id = uid();
    setCams((cs) => [...cs, { id, name: called, ...v }]);
    setChosen(id); setTab('mine');
    toast(`הזווית נשמרה בשם "${called}"`);
  };
  const update = () => {
    const v = asSaved();
    if (!v || !mine) return;
    setCams((cs) => cs.map((c) => (c.id === mine.id ? { id: c.id, name: c.name, ...v } : c)));
    toast(`"${mine.name}" עודכנה`);
  };

  // ---------------------------------------------------------------- the picture
  const fileBase = (kind: string) => `${fileSafe(name) || 'ArchiCut'} - ${fileSafe(kind)} ${fmtHour(viz.hour).replace(':', '-')}`;
  const fileName = (kind: string, ext: string) => `${fileBase(kind)}.${ext}`;

  /** 6.1: the professional render of the framed view (or of everything around the camera). */
  const pro = async (around: boolean, called = 'רינדור') => {
    const at = around ? { w: PANO[level], h: PANO[level] / 2 } : proOut;
    const camera = await host.framed(async (c) => c.clone() as ProRequest['camera']);
    if ('aspect' in camera) camera.aspect = A;
    await startPro({
      eng, camera, scene, ...at, pano: around, level, dpi: !around && paper ? 300 : null, file: fileBase(around ? 'פנורמה 360' : called),
      lens: dof && !around ? blur * 45 : 0, focus: focus * 1000,
      adjust: { exposure: viz.exposure, balance: 0.5, white: 0.4, glow: 0.4, contrast: viz.contrast, saturation: viz.saturation, warmth: viz.warmth, vignette: around ? 0 : viz.vignette },
      toSheet: around ? undefined : onToSheet,
    });
  };

  /** Pictures of several saved angles, one after the other, each in its own light and shape. */
  const now = useRef({ goCam, pro });
  now.current = { goCam, pro };
  const outOf = (x: { proSize: string; upright: boolean; aspect: string }) => { const p = PAPER[x.proSize]; return p ? { w: x.upright ? p.short : p.long, h: x.upright ? p.long : p.short } : outSize(Number(x.proSize) || 1920, ratio(x.aspect)); };
  const timesOf = (list: SavedCamera[]) => list.map((c) => { const o = outOf(sizeOf(c)); return expected(o.w * o.h, level); });
  const series = async (list: SavedCamera[]) => {
    const sizes = list.map(sizeOf);
    setWay('pro'); setPick(null);
    await runSeries(`${fileSafe(name) || 'ArchiCut'} - הדמיות`, list.map((c) => c.name), timesOf(list), async (i) => {
      now.current.goCam(list[i], sizes[i]);
      await host.there();
      await now.current.pro(false, list[i].name);
    }, onToSheet);
  };

  const finish = async (c: HTMLCanvasElement, kind: 'still' | 'pano', t0: number, n: number) => {
    const type = fmt === 'png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, type, 0.93));
    if (!blob) throw new Error('blob');
    setRes({ url: URL.createObjectURL(blob), w: c.width, h: c.height, ms: performance.now() - t0, kind, name: fileName(kind === 'pano' ? 'פנורמה 360' : 'הדמיה', fmt === 'png' ? 'png' : 'jpg'), samples: n });
  };

  const render = async () => {
    const { w, h } = outSize(size, A);
    stop.current = false;
    setRes(null);
    const t0 = performance.now();
    try {
      setBusy({ done: 0, of: 1, what: 'יוצר תמונה…' });
      await eng.lightReady();
      await host.framed(async () => {
        if (!samples) {
          await new Promise((r) => setTimeout(r, 30));
          await finish(await drawnFully(() => eng.still(w, h)), 'still', t0, 1);
        } else {
          setBusy({ done: 0, of: samples, what: 'רינדור מצטבר' });
          await drawnFully(() => eng.still(320, Math.round((320 * h) / w)));
          const c = await eng.progressiveStill(w, h, samples, (k) => setBusy({ done: k, of: samples * (w * h > 2560 * 1440 ? 4 : 1), what: 'רינדור מצטבר' }), () => stop.current);
          await finish(c, 'still', t0, samples);
        }
      });
    } catch (e) {
      if (String(e).includes('cancelled')) setBusy(null);
      else console.error(e);
    } finally {
      setBusy(null);
      redraw();
    }
  };

  const pano = async () => {
    stop.current = false;
    setRes(null);
    const t0 = performance.now();
    setBusy({ done: 0, of: 1, what: 'יוצר פנורמה 360°…' });
    await eng.lightReady();
    await new Promise((r) => setTimeout(r, 30));
    try {
      const face = size >= 3840 ? 2048 : size >= 2560 ? 1280 : 1024;
      await finish(await host.framed(() => drawnFully(() => eng.panorama(face))), 'pano', t0, 1);
    } catch (e) { console.error(e); } finally { setBusy(null); redraw(); }
  };

  const { w, h } = outSize(size, A);
  const proOut = paper ? { w: upright ? paper.short : paper.long, h: upright ? paper.long : paper.short } : outSize(Number(proSize) || 1920, A);
  const time = expected(proOut.w * proOut.h, level);
  const flat = host.flat, mm = Math.round(host.mm), at = LENSES.reduce((b, x, i) => (Math.abs(Math.log(x / host.mm)) < Math.abs(Math.log(LENSES[b] / host.mm)) ? i : b), 0);
  const wideAngle = Math.round((2 * Math.atan((18 / host.mm) * Math.min(1, A)) * 180) / Math.PI);
  const step = (right: number, ahead: number, up: number) => (first: boolean) => { const k = first ? 1 : 0.28; host.step(right * k, ahead * k, up * k); again(); };
  const tile = (id: string, label: string, url: string | undefined, onClick: () => void, picked?: boolean) => (
    <li key={id}><button className="shot" {...(picked === undefined ? { 'aria-pressed': chosen === id } : { role: 'checkbox', 'aria-checked': picked })} onClick={onClick} title={label}>
      {url ? <img src={url} alt="" draggable={false} /> : <i className="shot-wait" aria-hidden="true">{Icons.camera}</i>}<span>{label}</span>{picked && <i className="shot-tick" aria-hidden="true">{Icons.check}</i>}
    </button></li>
  );
  const picked = pick ? cams.filter((c) => pick.includes(c.id)) : [], times = timesOf(picked), total = times.some((x) => x === null) ? null : times.reduce<number>((n, x) => n + x!, 0);
  const shots = (list: Angle[]) => <ul className="shots">{list.map((a) => tile(a.id, a.name, angles?.pics.get(a.id)?.url, () => go(a.id, poseOf(a))))}</ul>;
  return (
    <>
      <StudioFrame box={box} />
      <div className="env-panel studio-panel photo-panel" role="dialog" aria-label="סטודיו להדמיה" ref={panel}>
        {head}
        {pick ? <p className="small">סמנו את הזוויות לצילום. כל תמונה נוצרת באור ובצורה שנשמרו איתה, אחת אחרי השנייה, גם בלי להשגיח.</p>
          : <Seg value={tab} options={[{ v: 'good' as const, label: 'זוויות מומלצות' }, { v: 'mine' as const, label: `השמורות (${cams.length})` }]} onChange={setTab} ariaLabel="זוויות צילום" />}
        {tab === 'good' && (!angles ? <p className="small muted" role="status">מחפש זוויות טובות…</p> : !best.length ? <p className="small muted">עדיין אין מה לצלם: ציירו חדר או הוסיפו בית, והזוויות יופיעו כאן.</p> : <>
          {all ? groups.map((g) => <div key={g.name}><b className="small">{g.name}</b>{shots(g.list)}</div>) : shots(best)}
          {more > 0 && <button className="btn ghost sm" aria-expanded={all} onClick={() => setAll((v) => !v)}>{all ? 'רק המומלצות ביותר' : more === 1 ? 'עוד זווית אחת' : `עוד ${more} זוויות`}</button>}
        </>)}
        {tab === 'mine' && (cams.length ? <ul className="shots">{cams.map((c) => tile(c.id, c.name, c.pic ?? angles?.pics.get(camKey(c))?.url, pick ? () => setPick(pick.includes(c.id) ? pick.filter((x) => x !== c.id) : [...pick, c.id]) : () => goCam(c), pick ? pick.includes(c.id) : undefined))}</ul> : <p className="small muted">עדיין אין זוויות שמורות. בחרו זווית, כוונו את המצלמה ולחצו "שמירת הזווית".</p>)}
        {!pick && tab === 'mine' && mine && <div className="shot-edit">
          <input className="input" value={mine.name} maxLength={60} aria-label="שם הזווית" onChange={(e) => setCams((cs) => cs.map((c) => (c.id === mine.id ? { ...c, name: e.target.value } : c)), false)} />
          <button className="btn sm" onClick={update} title="שומר את המצלמה, האור והמיקוד כמו שהם עכשיו במקום הקודמים">עדכון</button>
          <button className="btn ghost icon sm" aria-label={`מחיקת ${mine.name}`} onClick={() => { setCams((cs) => cs.filter((c) => c.id !== mine.id)); setChosen(null); }}>{Icons.trash}</button>
        </div>}
        {!pick && <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button className="btn sm" data-testid="shot-save" onClick={save}>{Icons.plus} שמירת הזווית</button>
          {host.away && <button className="btn ghost sm" data-testid="shot-back" onClick={() => { host.back(); setChosen(null); again(); }}>{Icons.back} למבט הקודם</button>}
          {tab === 'mine' && cams.length > 1 && <button className="btn sm" data-testid="series-pick" onClick={() => setPick(cams.map((c) => c.id))}>{Icons.photo} רינדור של כמה זוויות…</button>}
        </div>}

        {!pick && <>
        {!flat && <>
          <h3 className="studio-h">המצלמה</h3>
          <label className="env-row"><span>שדה ראייה</span><input type="range" min={0} max={LENSES.length - 1} step={1} value={LENSES.length - 1 - at} aria-label="שדה הראייה" aria-valuetext={`${wideAngle} מעלות, עדשה ${mm} מ״מ`} onChange={(e) => { host.mm = LENSES[LENSES.length - 1 - Number(e.target.value)]; host.fit(); again(); }} /><output>{wideAngle}°</output></label>
          <p className="small muted">עדשה <bdi className="val" dir="ltr" data-testid="lens">{mm}</bdi> מ״מ: {lensWords(host.mm)}.</p>
          <div className="env-row shot-steps"><span>הזזה</span><div dir="ltr">
            <Hold label="המצלמה שמאלה" go={step(-200, 0, 0)}>◀</Hold><Hold label="המצלמה ימינה" go={step(200, 0, 0)}>▶</Hold>
            <Hold label="המצלמה קדימה" go={step(0, 250, 0)}>▲</Hold><Hold label="המצלמה אחורה" go={step(0, -250, 0)}>▼</Hold>
            <Hold label="המצלמה למעלה" go={step(0, 0, 80)}>⤒</Hold><Hold label="המצלמה למטה" go={step(0, 0, -80)}>⤓</Hold>
          </div><output title="גובה המצלמה מעל הרצפה או הקרקע">{(host.height / 1000).toFixed(2)} מ׳</output></div>
          <p className="small muted">{host.foot ? 'גרירה על התמונה מסובבת את המצלמה במקום.' : 'גרירה מסובבת סביב הבית, גלגלת מקרבת, וקליק ימני מזיז.'}</p>
          <Check checked={host.upright} onChange={(v) => { host.upright = v; again(); }}>קירות ישרים (בלי קווים שנוטים)</Check>
        </>}
        <div className="env-row"><span>חשיפה</span><input type="range" min={-2} max={2} step={0.05} value={viz.exposure} aria-label="חשיפה בסטודיו" onChange={(e) => setViz({ exposure: Number(e.target.value) })} /><output>{viz.exposure.toFixed(2)}</output></div>
        <Check checked={dof} onChange={(v) => { if (v) sharpen(); setDof(v); }}>עומק שדה (רקע מטושטש)</Check>
        {dof && <>
          <p className="small muted">לחיצה על משהו בתמונה עושה אותו חד.</p>
          <div className="env-row"><span>מרחק מיקוד</span><input type="range" min={0.5} max={Math.max(40, focus)} step={0.1} value={focus} aria-label="מרחק המיקוד" onChange={(e) => setFocus(Number(e.target.value))} /><output>{focus.toFixed(1)} מ׳</output></div>
          <div className="env-row"><span>טשטוש</span><input type="range" min={0.05} max={1} step={0.05} value={blur} aria-label="עוצמת הטשטוש" onChange={(e) => setBlur(Number(e.target.value))} /><output>{Math.round(blur * 100)}%</output></div>
        </>}
        <details>
          <summary className="small">צבע התמונה</summary>
          <div className="env-row"><span>ניגודיות</span><input type="range" min={-0.4} max={0.4} step={0.02} value={viz.contrast} aria-label="ניגודיות בסטודיו" onChange={(e) => setViz({ contrast: Number(e.target.value) })} /><output>{viz.contrast.toFixed(2)}</output></div>
          <div className="env-row"><span>חום</span><input type="range" min={-1} max={1} step={0.05} value={viz.warmth} aria-label="חום הצבע בסטודיו" onChange={(e) => setViz({ warmth: Number(e.target.value) })} /><output>{viz.warmth.toFixed(2)}</output></div>
        </details>
        </>}

        <h3 className="studio-h">{pick ? 'התמונות' : 'התמונה'}</h3>
        {!pick && <Seg value={way} options={[{ v: 'pro' as const, label: 'רינדור מקצועי' }, { v: 'fast' as const, label: 'מהיר, כמו בתצוגה' }]} onChange={setWay} ariaLabel="שיטת הרינדור" />}
        {way === 'pro' || pick ? <>
          {!pick && <p className="small muted">חישוב אור אמיתי: השמש, השמיים והמנורות מוחזרים מכל קיר ורצפה. לוקח יותר זמן, והעבודה על הפרויקט יכולה להימשך בינתיים.</p>}
          <div className="env-row tall"><span>איכות סופית</span><Seg value={level} options={FINAL_ORDER.map((l) => ({ v: l, label: FINAL[l].label }))} onChange={setLevel} ariaLabel="איכות הרינדור הסופי" /></div>
          <p className="small muted">{FINAL[level].hint} {pick ? (total ? `במחשב הזה ${fmtSpan(total)} לכל התמונות.` : '') : time ? `במחשב הזה ${fmtSpan(time)}.` : 'הזמן המשוער יוצג אחרי כמה שניות של חישוב.'}</p>
          <div className="env-row"><span>גודל</span><select className="input" value={proSize} onChange={(e) => setProSize(e.target.value)} aria-label="גודל הרינדור">{PRO_SIZES.map((x) => <option key={x.v} value={x.v}>{x.label}</option>)}</select><output dir="ltr">{proOut.w}×{proOut.h}</output></div>
          {paper ? <div className="env-row"><span>כיוון הדף</span><Seg value={upright ? 1 : 0} options={[{ v: 0, label: 'לרוחב' }, { v: 1, label: 'לאורך' }]} onChange={(v) => setUpright(v === 1)} ariaLabel="כיוון הדף" /></div>
            : <div className="env-row"><span>יחס</span><select className="input" value={aspect} onChange={(e) => setAspect(e.target.value)} aria-label="יחס התמונה">{ASPECTS.map((a) => <option key={a.v} value={a.v}>{a.label}</option>)}</select></div>}
        </> : <>
          <div className="env-row"><span>גודל</span><Seg value={size} options={SIZES.map((x) => ({ v: x.v, label: x.label }))} onChange={setSize} ariaLabel="גודל התמונה" /></div>
          <div className="env-row"><span>יחס</span><select className="input" value={aspect} onChange={(e) => setAspect(e.target.value)} aria-label="יחס התמונה">{ASPECTS.map((a) => <option key={a.v} value={a.v}>{a.label}</option>)}</select><output dir="ltr">{w}×{h}</output></div>
          <div className="env-row"><span>קובץ</span><Seg value={fmt} options={[{ v: 'png', label: 'PNG' }, { v: 'jpeg', label: 'JPEG' }]} onChange={setFmt} ariaLabel="סוג הקובץ" /></div>
          <div className="env-row"><span>איכות</span><Seg value={samples} options={SAMPLES.map((x) => ({ v: x.v, label: x.label }))} onChange={setSamples} ariaLabel="איכות הרינדור" /></div>
          <p className="small muted">{samples ? `רינדור מצטבר: ${samples} תמונות מתמזגות לקצוות חלקים ולצללים רכים. במחשב חזק כחצי דקה; במחשב חלש כמה דקות.` : 'תמונה אחת באיכות התצוגה הנוכחית (מהיר).'}</p>
        </>}
        {busy && (
          <div className="studio-busy" role="status">
            <span>{busy.what}{busy.of > 1 ? ` · ${busy.done} / ${busy.of}` : ''}</span>
            {busy.of > 1 && <progress max={busy.of} value={busy.done} />}
            {busy.of > 1 && <button className="btn sm" onClick={() => { stop.current = true; }}>ביטול</button>}
          </div>
        )}
        {res && (
          <div className="studio-result" data-testid="studio-result">
            <a href={res.url} target="_blank" rel="noreferrer"><img src={res.url} alt="התמונה שנוצרה" /></a>
            <div className="small"><bdi dir="ltr">{res.w}×{res.h}</bdi> · {(res.ms / 1000).toFixed(1)} שנ׳{res.samples > 1 ? ` · ${res.samples} דגימות` : ''}</div>
            <a className="btn sm primary" href={res.url} download={res.name}>{Icons.download} הורדת התמונה</a>
            {res.kind === 'still' && onToSheet && <button className="btn sm" data-testid="studio-to-sheet" onClick={() => onToSheet(res.url)}>{Icons.sheet} הוספה לגיליון ההגשה</button>}
          </div>
        )}
        {pick ? <div className="shot-go">
          <button className="btn primary" data-testid="series-start" disabled={!picked.length} onClick={() => void series(picked)}>{Icons.photo} {picked.length === 1 ? 'רינדור תמונה אחת' : `רינדור ${picked.length} תמונות`}</button>
          <button className="btn" onClick={() => setPick(null)}>ביטול</button>
        </div> : <div className="shot-go">
          {way === 'pro' ? <button className="btn primary" data-testid="pro-start" disabled={!!busy} onClick={() => void pro(false, groups.flatMap((g) => g.list).find((a) => a.id === chosen)?.name ?? mine?.name)}>{Icons.photo} התחלת רינדור</button>
            : <button className="btn primary" disabled={!!busy} onClick={render}>{Icons.photo} יצירת תמונה</button>}
          <button className="btn" disabled={!!busy || flat} onClick={() => void (way === 'pro' ? pro(true) : pano())} title="תמונה שווה־מלבנית (equirectangular) מנקודת המצלמה, לצפייה בצופה 360°">{Icons.pano} פנורמה 360°</button>
        </div>}
      </div>
    </>
  );
}

/** The frame of the picture in the view (px), and the size of the view. */
type Frame = Box & { W: number; H: number };
/** Keeps the frame beside the panel, and the camera of the view with it. */
function useFrame(host: PhotoHost, aspect: number, panel: { current: HTMLDivElement | null }): Frame | null {
  const [box, setBox] = useState<Frame | null>(null);
  useEffect(() => {
    const { canvas } = host.eng, wrap = canvas.closest('.three-wrap') ?? canvas.parentElement!;
    let last = '';
    const put = () => {
      const v = canvas.getBoundingClientRect(), hud = wrap.querySelector('.viz-hud')?.getBoundingClientRect();
      if (!v.width || !v.height) return;
      const b = { ...frameBox(v, panel.current?.getBoundingClientRect(), hud?.height ? Math.max(0, v.bottom - hud.top) : 0, aspect), W: v.width, H: v.height }, k = Object.values(b).map((x) => x.toFixed(1)).join();
      if (k === last) return;
      last = k;
      host.frame(b, v.width, v.height, aspect);
      setBox(b);
    };
    const ro = new ResizeObserver(put);
    for (const el of [canvas, wrap, panel.current]) if (el) ro.observe(el);
    put();
    return () => ro.disconnect();
  }, [host, aspect, panel]);
  return box;
}

/** The output frame over the view: what is outside it is dimmed. */
function StudioFrame({ box }: { box: Frame | null }) {
  return (
    <div className="studio-frame-host" aria-hidden="true">
      {box && <div className="studio-frame" data-testid="shot-frame" style={{ width: box.w, height: box.h, left: box.x, top: box.y }}><i /><i /><i /><i /></div>}
    </div>
  );
}
