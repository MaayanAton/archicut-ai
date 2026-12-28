// 6.0: the render studio ("סטודיו להדמיה"): a final image of the current view, made from the project itself. Two ways:
//   - quick: the engine of the 3D view itself, up to 4K (rendered in tiles), one frame or many frames averaged;
//   - 6.1, professional: a real light simulation (see src/tracer), at a quality of its own that does not depend on the
//     quality of the working view, up to 4K or A4 / A3 for print.
// Also depth of field, a 360° panorama and a video along the saved cameras.

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { drawnFully } from '../../surface/store';
import type { VizEngine } from '../../render6/engine';
import type { SavedCamera } from '../../building/types';
import { fmtHour } from '../../render6/sun';
import { Check, Seg } from '../common';
import { Icons } from '../icons';
import { BY_HOUR, type VizState } from './viz';
import { FINAL, FINAL_ORDER, expected, fmtSpan, startPro, type FinalLevel, type ProRequest } from './proStore';

const SIZES = [{ v: 1920, label: 'Full HD' }, { v: 2560, label: '2K' }, { v: 3840, label: '4K' }];
/** 6.1: sheets of paper at 300 dots per inch (long side, short side, px). */
const PAPER: Record<string, { label: string; long: number; short: number }> = { a4: { label: 'דף A4', long: 3508, short: 2480 }, a3: { label: 'דף A3', long: 4961, short: 3508 } };
const PRO_SIZES = [{ v: '1280', label: 'HD (1280)' }, { v: '1920', label: 'Full HD (1920)' }, { v: '2560', label: '2K (2560)' }, { v: '3840', label: '4K (3840)' }, { v: 'a4', label: 'A4 להדפסה, 300 DPI' }, { v: 'a3', label: 'A3 להדפסה, 300 DPI' }];
const ASPECTS = [{ v: '16:9', label: '16:9' }, { v: '3:2', label: '3:2' }, { v: '4:3', label: '4:3' }, { v: '1:1', label: 'ריבוע' }, { v: '4:5', label: '4:5' }, { v: '9:16', label: 'סטורי' }];
const SAMPLES = [{ v: 0, label: 'מיידי' }, { v: 24, label: '24 תמונות' }, { v: 64, label: '64 תמונות' }];

/** 6.1: width of a 360° picture by quality. */
const PANO: Record<FinalLevel, number> = { low: 2048, medium: 4096, high: 4096, ultra: 6144 };

const ratio = (a: string) => { const [x, y] = a.split(':').map(Number); return x / y; };

/** Output size: the long side is the chosen size. */
export function outSize(long: number, aspect: number): { w: number; h: number } {
  return aspect >= 1 ? { w: long, h: Math.round(long / aspect) } : { w: Math.round(long * aspect), h: long };
}

export interface StudioResult { url: string; w: number; h: number; ms: number; kind: 'still' | 'pano' | 'video'; name: string; samples: number }

/** The view's camera, driven along a path by the studio (and given back afterwards). */
export interface PathDriver { begin(): void; set(p: THREE.Vector3, t: THREE.Vector3, fov: number): void; end(): void }

/** A video format the browser can record (WebM in Chrome, Edge and Firefox; MP4 in Safari). */
function videoType(): { mime: string; ext: string } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const [mime, ext] of [['video/webm;codecs=vp9', 'webm'], ['video/webm;codecs=vp8', 'webm'], ['video/webm', 'webm'], ['video/mp4', 'mp4']] as const) if (MediaRecorder.isTypeSupported(mime)) return { mime, ext };
  return null;
}

export function Studio({ eng, name, viz, setViz, onClose, redraw, cams = [], driver, onToSheet, scene }: { eng: VizEngine; name: string; viz: VizState; setViz: (p: Partial<VizState>) => void; onClose: () => void; redraw: () => void; cams?: SavedCamera[]; driver?: PathDriver; onToSheet?: (url: string) => Promise<void>; scene: ProRequest['scene'] }) {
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
  const [segSec, setSegSec] = useState(4);
  const [vSize, setVSize] = useState(1280);
  const [hours, setHours] = useState(true);
  const stop = useRef(false);
  const paper = way === 'pro' ? PAPER[proSize] : undefined;
  const A = paper ? (upright ? paper.short / paper.long : paper.long / paper.short) : ratio(aspect);

  // Depth of field shows live in the view while the studio is open.
  useEffect(() => { eng.setDof(focus * 1000, dof ? blur : 0); redraw(); }, [eng, dof, focus, blur]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { eng.setDof(0, 0); redraw(); }, [eng]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (res) URL.revokeObjectURL(res.url); }, [res]);

  /** The camera framed like the frame drawn over the view (the output may be wider or narrower than the screen). */
  const withFrame = async <T,>(fn: () => Promise<T>): Promise<T> => {
    const cam = eng.camera as THREE.PerspectiveCamera | THREE.OrthographicCamera;
    const view = eng.canvas.clientWidth / Math.max(1, eng.canvas.clientHeight);
    if ((cam as THREE.PerspectiveCamera).isPerspectiveCamera) {
      const pc = cam as THREE.PerspectiveCamera;
      const fov = pc.fov;
      // Wider than the screen: the same width is kept (a lower vertical angle); narrower: the same height.
      if (A > view) pc.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov / 2)) * (view / A)));
      try { return await fn(); } finally { pc.fov = fov; pc.updateProjectionMatrix(); }
    }
    const oc = cam as THREE.OrthographicCamera;
    const keep = [oc.left, oc.right, oc.top, oc.bottom];
    const hh = (oc.top - oc.bottom) / 2, cx = (oc.right + oc.left) / 2, cy = (oc.top + oc.bottom) / 2;
    const nh = A > view ? hh * (view / A) : hh, nw = nh * A;
    oc.left = cx - nw; oc.right = cx + nw; oc.top = cy + nh; oc.bottom = cy - nh;
    try { return await fn(); } finally { [oc.left, oc.right, oc.top, oc.bottom] = keep; oc.updateProjectionMatrix(); }
  };

  const fileBase = (kind: string) => `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'ArchiCut'} - ${kind} ${fmtHour(viz.hour).replace(':', '-')}`;
  const fileName = (kind: string, ext: string) => `${fileBase(kind)}.${ext}`;

  /** 6.1: the professional render of the framed view (or of everything around the camera). */
  const pro = async (around: boolean) => {
    const at = around ? { w: PANO[level], h: PANO[level] / 2 } : proOut;
    let camera = eng.camera.clone() as ProRequest['camera'];
    await withFrame(async () => { camera = eng.camera.clone() as ProRequest['camera']; });
    if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) (camera as THREE.PerspectiveCamera).aspect = A;
    await startPro({
      eng, camera, scene, ...at, pano: around, level, dpi: !around && paper ? 300 : null, file: fileBase(around ? 'פנורמה 360' : 'רינדור'),
      lens: dof && !around ? blur * 45 : 0, focus: focus * 1000,
      adjust: { exposure: viz.exposure, balance: 0.5, white: 0.4, glow: 0.4, contrast: viz.contrast, saturation: viz.saturation, warmth: viz.warmth, vignette: around ? 0 : viz.vignette },
      toSheet: around ? undefined : onToSheet,
    });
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
      await withFrame(async () => {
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
      await finish(await drawnFully(() => eng.panorama(face)), 'pano', t0, 1);
    } catch (e) { console.error(e); } finally { setBusy(null); redraw(); }
  };

  /**
   * A short video along the saved cameras, in their order: a smooth curve through their positions and targets (and,
   * when asked, their hours: a day-to-sunset move). It is recorded as it plays, so a slow computer gives fewer frames
   * per second, never a faster or shorter film.
   */
  const video = async () => {
    const vt = videoType();
    if (!vt || !driver || cams.length < 2) return;
    stop.current = false;
    setRes(null);
    const W = vSize, H = Math.round(vSize / (16 / 9));
    const pos = new THREE.CatmullRomCurve3(cams.map((c) => new THREE.Vector3(...c.pos)), false, 'centripetal');
    const tgt = new THREE.CatmullRomCurve3(cams.map((c) => new THREE.Vector3(...c.target)), false, 'centripetal');
    const dur = (cams.length - 1) * segSec * 1000;
    const hourAt = (t: number) => {
      const x = t * (cams.length - 1), i = Math.min(cams.length - 2, Math.floor(x)), f = x - i;
      const a = cams[i].hour ?? viz.hour, b = cams[i + 1].hour ?? viz.hour;
      return a + (b - a) * f;
    };
    const t0 = performance.now();
    const oldPR = eng.renderer.getPixelRatio();
    const canvas = eng.canvas;
    const oldW = canvas.clientWidth, oldH = canvas.clientHeight;
    const stream = canvas.captureStream(30);
    const rec = new MediaRecorder(stream, { mimeType: vt.mime, videoBitsPerSecond: vSize >= 1920 ? 12e6 : 6e6 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const done = new Promise<void>((r) => { rec.onstop = () => r(); });
    setBusy({ done: 0, of: Math.round(dur / 100), what: 'מקליט סרטון' });
    driver.begin();
    eng.busy = true;
    eng.renderer.setPixelRatio(1);
    eng.resize(W, H);
    const cam = eng.camera as THREE.PerspectiveCamera;
    const oldAspect = cam.aspect;
    cam.aspect = W / H;
    try {
      rec.start(250);
      const start = performance.now();
      for (;;) {
        const k = Math.min(1, (performance.now() - start) / dur);
        // Ease in at the first camera and out at the last.
        const t = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        const x = t * (cams.length - 1), i = Math.min(cams.length - 2, Math.floor(x)), f = x - i;
        driver.set(pos.getPoint(t), tgt.getPoint(t), cams[i].fov + (cams[i + 1].fov - cams[i].fov) * f);
        cam.aspect = W / H;
        cam.updateProjectionMatrix();
        if (hours) eng.setEnv({ hour: hourAt(t), ...BY_HOUR });
        eng.render();
        setBusy({ done: Math.round((k * dur) / 100), of: Math.round(dur / 100), what: 'מקליט סרטון' });
        if (k >= 1 || stop.current) break;
        await new Promise((r) => requestAnimationFrame(r));
      }
      // A last moment on the final view.
      await new Promise((r) => setTimeout(r, 400));
      rec.stop();
      await done;
      if (chunks.length) {
        const blob = new Blob(chunks, { type: vt.mime.split(';')[0] });
        setRes({ url: URL.createObjectURL(blob), w: W, h: H, ms: performance.now() - t0, kind: 'video', name: fileName('סרטון מסלול', vt.ext), samples: 0 });
      }
    } catch (e) {
      console.error(e);
      if (rec.state !== 'inactive') rec.stop();
    } finally {
      stream.getTracks().forEach((tr) => tr.stop());
      if (hours) eng.setEnv({ hour: viz.hour, sunAz: viz.sunAz, sunAlt: viz.sunAlt });
      eng.renderer.setPixelRatio(oldPR);
      eng.resize(oldW, oldH);
      cam.aspect = oldAspect;
      cam.updateProjectionMatrix();
      eng.busy = false;
      driver.end();
      setBusy(null);
      redraw();
    }
  };

  const { w, h } = outSize(size, A);
  const proOut = paper ? { w: upright ? paper.short : paper.long, h: upright ? paper.long : paper.short } : outSize(Number(proSize) || 1920, A);
  const time = expected(proOut.w * proOut.h, level);
  const canVideo = !!videoType() && !!driver;
  return (
    <>
      <StudioFrame aspect={A} />
      <div className="env-panel studio-panel" role="dialog" aria-label="סטודיו להדמיה">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <strong>סטודיו להדמיה</strong>
          <button className="btn ghost icon sm" onClick={onClose} aria-label="סגירת הסטודיו">{Icons.close}</button>
        </div>
        <p className="small muted">התמונה נוצרת מהפרויקט עצמו, מהמבט שבמסגרת. כוונו את המבט, השעה והנוף והתחילו.</p>
        <Seg value={way} options={[{ v: 'pro' as const, label: 'רינדור מקצועי' }, { v: 'fast' as const, label: 'מהיר, כמו בתצוגה' }]} onChange={setWay} ariaLabel="שיטת הרינדור" />
        {way === 'pro' ? <>
          <p className="small muted">חישוב אור אמיתי: השמש, השמיים והמנורות מוחזרים מכל קיר ורצפה. לוקח יותר זמן, והעבודה על הפרויקט יכולה להימשך בינתיים.</p>
          <div className="env-row"><span>איכות סופית</span><Seg value={level} options={FINAL_ORDER.map((l) => ({ v: l, label: FINAL[l].label }))} onChange={setLevel} ariaLabel="איכות הרינדור הסופי" /></div>
          <p className="small muted">{FINAL[level].hint} {time ? `במחשב הזה ${fmtSpan(time)}.` : 'הזמן המשוער יוצג אחרי כמה שניות של חישוב.'}</p>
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
        <div className="env-row"><span>חשיפה</span><input type="range" min={-2} max={2} step={0.05} value={viz.exposure} aria-label="חשיפה בסטודיו" onChange={(e) => setViz({ exposure: Number(e.target.value) })} /><output>{viz.exposure.toFixed(2)}</output></div>
        <div className="env-row"><span>ניגודיות</span><input type="range" min={-0.4} max={0.4} step={0.02} value={viz.contrast} aria-label="ניגודיות בסטודיו" onChange={(e) => setViz({ contrast: Number(e.target.value) })} /><output>{viz.contrast.toFixed(2)}</output></div>
        <div className="env-row"><span>חום</span><input type="range" min={-1} max={1} step={0.05} value={viz.warmth} aria-label="חום הצבע בסטודיו" onChange={(e) => setViz({ warmth: Number(e.target.value) })} /><output>{viz.warmth.toFixed(2)}</output></div>
        <Check checked={dof} onChange={setDof}>עומק שדה (רקע מטושטש)</Check>
        {dof && <>
          <div className="env-row"><span>מרחק מיקוד</span><input type="range" min={0.5} max={40} step={0.1} value={focus} aria-label="מרחק המיקוד" onChange={(e) => setFocus(Number(e.target.value))} /><output>{focus.toFixed(1)} מ׳</output></div>
          <div className="env-row"><span>טשטוש</span><input type="range" min={0.05} max={1} step={0.05} value={blur} aria-label="עוצמת הטשטוש" onChange={(e) => setBlur(Number(e.target.value))} /><output>{Math.round(blur * 100)}%</output></div>
        </>}
        {way === 'pro' ? (
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button className="btn primary" data-testid="pro-start" disabled={!!busy} onClick={() => void pro(false)}>{Icons.photo} התחלת רינדור</button>
            <button className="btn" disabled={!!busy} onClick={() => void pro(true)} title="תמונה שווה־מלבנית (equirectangular) מנקודת המצלמה, לצפייה בצופה 360°">{Icons.pano} פנורמה 360°</button>
          </div>
        ) : (
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button className="btn primary" disabled={!!busy} onClick={render}>{Icons.photo} יצירת תמונה</button>
            <button className="btn" disabled={!!busy} onClick={pano} title="תמונה שווה־מלבנית (equirectangular) מנקודת המצלמה, לצפייה בצופה 360°">{Icons.pano} פנורמה 360°</button>
          </div>
        )}
        <h4 className="studio-h">סרטון מסלול מצלמה</h4>
        {cams.length < 2 ? <p className="small muted">שמרו לפחות שני מבטים (בלחצן "מצלמות") והסרטון יעבור ביניהם בתנועה רכה, לפי הסדר.</p> : <>
          <div className="env-row"><span>בין מבטים</span><select className="input" value={segSec} onChange={(e) => setSegSec(Number(e.target.value))} aria-label="שניות בין שני מבטים">{[3, 4, 6, 9].map((v) => <option key={v} value={v}>{v} שניות</option>)}</select><output>{(cams.length - 1) * segSec} שנ׳</output></div>
          <div className="env-row"><span>גודל</span><Seg value={vSize} options={[{ v: 1280, label: '720p' }, { v: 1920, label: '1080p' }]} onChange={setVSize} ariaLabel="גודל הסרטון" /></div>
          {cams.some((c) => c.hour !== undefined && Math.abs(c.hour - (cams[0].hour ?? c.hour)) > 0.05) && <Check checked={hours} onChange={setHours}>מעבר שעות לפי המבטים (למשל אל השקיעה)</Check>}
          <button className="btn" disabled={!!busy || !canVideo} onClick={video} title={canVideo ? 'הסרטון מוקלט בזמן אמת מהתצוגה' : 'הדפדפן אינו תומך בהקלטת וידאו'}>{Icons.film} הקלטת סרטון ({cams.length} מבטים)</button>
          {!canVideo && <p className="small muted">הדפדפן הזה אינו תומך בהקלטת וידאו מהתצוגה.</p>}
        </>}
        {busy && (
          <div className="studio-busy" role="status">
            <span>{busy.what}{busy.of > 1 ? ` · ${busy.done} / ${busy.of}` : ''}</span>
            {busy.of > 1 && <progress max={busy.of} value={busy.done} />}
            {busy.of > 1 && <button className="btn sm" onClick={() => { stop.current = true; }}>{busy.what === 'מקליט סרטון' ? 'עצירה' : 'ביטול'}</button>}
          </div>
        )}
        {res && (
          <div className="studio-result" data-testid="studio-result">
            {res.kind === 'video' ? <video src={res.url} controls muted playsInline /> : <a href={res.url} target="_blank" rel="noreferrer"><img src={res.url} alt="התמונה שנוצרה" /></a>}
            <div className="small"><bdi dir="ltr">{res.w}×{res.h}</bdi> · {(res.ms / 1000).toFixed(1)} שנ׳{res.samples > 1 ? ` · ${res.samples} דגימות` : ''}</div>
            <a className="btn sm primary" href={res.url} download={res.name}>{Icons.download} {res.kind === 'video' ? 'הורדת הסרטון' : 'הורדת התמונה'}</a>
            {res.kind === 'still' && onToSheet && <button className="btn sm" data-testid="studio-to-sheet" onClick={() => onToSheet(res.url)}>{Icons.sheet} הוספה לגיליון ההגשה</button>}
          </div>
        )}
      </div>
    </>
  );
}

/** The output frame over the view: what is outside it is dimmed. */
function StudioFrame({ aspect }: { aspect: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setBox({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  const view = box.w / Math.max(1, box.h);
  const fw = aspect > view ? box.w : box.h * aspect, fh = aspect > view ? box.w / aspect : box.h;
  return (
    <div ref={ref} className="studio-frame-host" aria-hidden="true">
      {box.w > 0 && <div className="studio-frame" style={{ width: fw, height: fh, left: (box.w - fw) / 2, top: (box.h - fh) / 2 }}><i /><i /><i /><i /></div>}
    </div>
  );
}
