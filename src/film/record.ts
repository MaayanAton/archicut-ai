// 6.1: records a film: every picture is drawn for its own moment, however long that takes, packed by the browser's own
// video encoder (H.264) and written as an MP4 file. A slow computer needs longer; the film is as smooth as on a fast one.

import { surfacesHere, surfacesLeft } from '../surface/store';
import type { VizEngine } from '../render6/engine';
import type { QualityMode } from '../render6/quality';
import { mp4, type Packed, type Track, vpcC } from './mp4';
import { fontsReady, type Over, paintOver } from './paint';
import type { Film, Moment, Shot } from './plan';

export type FilmLevel = 'low' | 'medium' | 'high' | 'ultra';
/** What a level of the film means: the look of the scene, the frames each picture is made of, and bits for each pixel. */
export const FILM_LEVELS: Record<FilmLevel, { mode: QualityMode; n: number; bits: number; label: string; hint: string }> = {
  low: { mode: 'performance', n: 1, bits: 0.11, label: 'נמוכה', hint: 'טיוטה מהירה לבדיקת המסלול: בלי צללים ועם חומרים פשוטים.' },
  medium: { mode: 'balanced', n: 4, bits: 0.14, label: 'בינונית', hint: 'צללים, חומרים מפורטים ותנועה רכה. מתאימה גם למחשב נייד רגיל.' },
  high: { mode: 'high', n: 10, bits: 0.18, label: 'גבוהה', hint: 'כל תמונה מורכבת מעשר תמונות: קצוות חלקים, צללים רכים וטשטוש תנועה טבעי.' },
  ultra: { mode: 'pro', n: 24, bits: 0.24, label: 'אולטרה', hint: 'האיכות המרבית: 24 תמונות לכל תמונה בסרטון. מתאימה להשאיר את המחשב לעבוד לבד.' },
};

/** What the recorder asks of a 3D view. */
export interface FilmStage {
  readonly eng: VizEngine;
  /** Puts the camera, doors and neighbours at a moment. dt: seconds since the one before (0: another part of the same picture). */
  place(shot: Shot, dt: number, jump: boolean): void;
  /** The time of day; null: that of the project. */
  hour(h: number | null): void;
}

export interface Progress { /** Pictures. */ done: number; of: number; /** Time left, ms (0: not known yet). */ left: number }
export interface RecordJob {
  film: Film; stage: FilmStage; over: Over;
  w: number; h: number; fps: number; level: FilmLevel;
  /** The pictures are also shown here while they are made. */
  canvas: HTMLCanvasElement;
  tell(p: Progress): void;
  /** go: on; cancel: nothing is kept; finish: a film of what is there. */
  wish(): 'go' | 'cancel' | 'finish';
}
export interface FilmFile { blob: Blob; ext: 'mp4' | 'webm'; w: number; h: number; seconds: number; ms: number }

/** The shutter is open for half of the time between two pictures, as in a film camera. */
const SHUTTER = 0.5;
const KEY_EVERY = 2;

/** H.264's levels: how many pixels a second (in blocks of 16 × 16) and how large a picture each allows. */
const LEVELS: [number, number, number][] = [[31, 108000, 3600], [32, 216000, 5120], [40, 245760, 8192], [42, 522240, 8704], [51, 983040, 36864], [52, 2073600, 36864]];

/** What the encoder of this browser can do for such a film; the best one first. null: nothing. */
export async function encoding(w: number, h: number, fps: number, bits: number): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined') return null;
  const size = Math.ceil(w / 16) * Math.ceil(h / 16), level = (LEVELS.find(([, rate, most]) => size <= most && size * fps <= rate) ?? LEVELS[LEVELS.length - 1])[0].toString(16).padStart(2, '0');
  const common = { width: w, height: h, framerate: fps, bitrate: Math.round(w * h * fps * bits), bitrateMode: 'variable' as const, latencyMode: 'quality' as const };
  for (const codec of [`avc1.6400${level}`, `avc1.4d00${level}`, `avc1.42e0${level}`, 'vp09.00.51.08', 'vp09.00.41.08']) {
    const c: VideoEncoderConfig = { ...common, codec, ...(codec.startsWith('avc') ? { avc: { format: 'avc' as const } } : {}) };
    try { if ((await VideoEncoder.isConfigSupported(c)).supported) return c; } catch { /* not known here */ }
  }
  return null;
}

/** The colours as the numbers a file holds (ISO/IEC 23091-2). */
function colorOf(c: VideoColorSpaceInit | undefined): Track['color'] {
  const P: Record<string, number> = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9, smpte432: 12 }, T: Record<string, number> = { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13, linear: 8 }, M: Record<string, number> = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, 'bt2020-ncl': 9 };
  return c?.matrix ? [P[c.primaries ?? ''] ?? 1, T[c.transfer ?? ''] ?? 1, M[c.matrix] ?? 1, !!c.fullRange] : undefined;
}

/** Lets the page answer, also when it is in the background (where timers hardly run). */
const breathe = (() => { let go: (() => void) | null = null, port: MessagePort | null = null; return () => new Promise<void>((ok) => { if (!port) { const c = new MessageChannel(); c.port1.onmessage = () => { const f = go; go = null; f?.(); }; port = c.port2; } go = ok; port.postMessage(0); }); })();

/** The packed pictures, kept as files of the browser rather than in the page's memory. */
class Store {
  readonly all: Packed[] = [];
  private from = 0; private bytes = 0;
  add(c: EncodedVideoChunk) {
    const data = new Uint8Array(c.byteLength);
    c.copyTo(data);
    this.all.push({ data, size: data.length, key: c.type === 'key', time: c.timestamp });
    if ((this.bytes += data.length) > 16e6) this.put();
  }
  private put() {
    const part = this.all.slice(this.from), file = new Blob(part.map((p) => p.data as Uint8Array<ArrayBuffer>));
    let at = 0;
    for (const p of part) { p.data = file.slice(at, at + p.size); at += p.size; }
    this.from = this.all.length; this.bytes = 0;
  }
}

/** Draws picture after picture, in any rhythm: what is behind the file and the live recording alike. */
class Shooter {
  private readonly held = document.createElement('canvas');
  private heldPart = -1;
  private hour: number | null = null; private lit: number | null = null;
  private at = -1;
  private readonly j: Omit<RecordJob, 'tell' | 'wish'>;
  private readonly n: number;
  constructor(j: Omit<RecordJob, 'tell' | 'wish'>, n: number) { this.j = j; this.n = n; }

  /** The picture of this moment, on the job's canvas. open: how long the shutter is open, seconds. */
  async shoot(t: number, open: number): Promise<void> {
    const { film, stage, canvas, w, h } = this.j, { eng } = stage, m = film.at(t), dt = this.at < 0 ? 0 : t - this.at, end = film.partEnd(t);
    let jump = this.at < 0;
    await this.light(m);
    if (m.over && this.heldPart !== m.part) {
      // The picture before stays, and fades. (When there was none, it is drawn.)
      if (jump) await this.draw(() => film.at(t), 0, true);
      this.held.width = w; this.held.height = h;
      this.held.getContext('2d')!.drawImage(eng.canvas, 0, 0, w, h);
      this.heldPart = m.part; jump = true;
    }
    eng.clock = t;
    await this.draw((k) => { const q = film.at(Math.min(t + k * open, end)); return q.over ?? q; }, dt, jump);
    this.at = t;
    const g = canvas.getContext('2d', { alpha: false })!;
    g.drawImage(eng.canvas, 0, 0, w, h);
    paintOver(g, { x: 0, y: 0, w, h }, m, { ...this.j.over, held: this.held });
  }

  private async draw(shot: (k: number) => Shot, dt: number, jump: boolean) {
    const { stage } = this.j, one = (step: number, leap: boolean) => stage.eng.filmFrame(this.n, step, leap, (k) => stage.place(shot(k), k ? 0 : step, leap && !k));
    await one(dt, jump);
    // Until everything in the picture shows its full surface.
    for (let tries = 4; tries && surfacesLeft(); tries--) { await surfacesHere(9000); await one(0, false); }
  }

  /** The time of day goes with the film; the light in the rooms follows it in steps. */
  private async light({ hour }: Moment) {
    const { stage } = this.j;
    if (hour === undefined || (this.hour !== null && Math.abs(hour - this.hour) < 1e-4)) { if (this.lit !== null && this.hour !== null && this.lit !== this.hour) { await stage.eng.lightReady(15000); this.lit = this.hour; } return; }
    stage.hour((this.hour = hour));
    if (this.lit === null || Math.abs(hour - this.lit) > 0.3) { await stage.eng.lightReady(15000); this.lit = hour; }
  }
}

/** Records the whole film into a file. null: it was called off. Throws when the browser or the graphics card cannot. */
export async function record(j: RecordJob): Promise<FilmFile | null> {
  const { film, stage, w, h, fps, canvas } = j, { eng } = stage, { n, bits } = FILM_LEVELS[j.level], t0 = performance.now();
  const config = await encoding(w, h, fps, bits);
  await fontsReady();
  canvas.width = w; canvas.height = h;
  const give = eng.beginFilm(w, h, n), shooter = new Shooter(j, n);
  try {
    await eng.lightReady(30000);
    if (!config) return await live(j, shooter, t0);
    const store = new Store(), total = Math.max(1, Math.round(film.end * fps)), gl = eng.renderer.getContext();
    let said: VideoDecoderConfig | undefined, wrong: unknown = null, done = 0;
    const enc = new VideoEncoder({ output: (c, meta) => { said ??= meta?.decoderConfig; store.add(c); }, error: (e) => { wrong = e; } });
    enc.configure(config);
    const first = performance.now();
    try {
      for (let i = 0; i < total; i++) {
        const wish = j.wish();
        if (wish === 'cancel') return null;
        if (wish === 'finish' && i) break;
        await shooter.shoot(i / fps, SHUTTER / fps);
        if (gl.isContextLost()) throw new Error('context lost');
        const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
        enc.encode(frame, { keyFrame: i % (fps * KEY_EVERY) === 0 });
        frame.close();
        // The encoder keeps up with the pictures; it is never given more than a few at once.
        while (enc.encodeQueueSize > 3 && !wrong) await breathe();
        if (wrong) throw wrong;
        done = i + 1;
        j.tell({ done, of: total, left: i < 3 ? 0 : ((performance.now() - first) / done) * (total - done) });
        await breathe();
      }
      await enc.flush();
      if (wrong) throw wrong;
    } finally { if (enc.state !== 'closed') enc.close(); }
    remember(j.level, w * h, (performance.now() - first) / done);
    const avc = config.codec.startsWith('avc'), color = colorOf(said?.colorSpace), desc = said?.description, settings = desc ? (ArrayBuffer.isView(desc) ? new Uint8Array(desc.buffer, desc.byteOffset, desc.byteLength) : new Uint8Array(desc as ArrayBuffer)) : vpcC(config.codec, color);
    const parts = mp4({ w, h, fps, kind: avc ? 'avc' : 'vp9', config: settings.slice(), color }, store.all, j.over.title ?? '');
    return { blob: new Blob(parts as BlobPart[], { type: 'video/mp4' }), ext: 'mp4', w, h, seconds: done / fps, ms: performance.now() - t0 };
  } finally { give(); }
}

/** A browser without an encoder of its own: the film is recorded while it plays, in as many pictures as the computer manages. */
async function live(j: RecordJob, shooter: Shooter, t0: number): Promise<FilmFile | null> {
  const mime = typeof MediaRecorder === 'undefined' ? undefined : ['video/mp4;codecs=avc1.640028', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((t) => MediaRecorder.isTypeSupported(t));
  if (!mime) throw new Error('no encoder');
  const { film, w, h, fps, canvas } = j, stream = canvas.captureStream(fps), chunks: Blob[] = [];
  await shooter.shoot(0, 0);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: Math.round(w * h * fps * FILM_LEVELS[j.level].bits) }), over = new Promise<void>((ok) => { rec.onstop = () => ok(); });
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  rec.start(500);
  const from = performance.now();
  let t = 0;
  try {
    for (; t < film.end && j.wish() === 'go';) {
      t = Math.min(film.end, (performance.now() - from) / 1000);
      await shooter.shoot(t, 0);
      j.tell({ done: Math.round(t * fps), of: Math.round(film.end * fps), left: (film.end - t) * 1000 });
      await new Promise((ok) => { setTimeout(ok, 4); });
    }
  } finally { rec.stop(); await over; stream.getTracks().forEach((x) => x.stop()); }
  return j.wish() === 'cancel' ? null : { blob: new Blob(chunks, { type: mime.split(';')[0] }), ext: mime.includes('mp4') ? 'mp4' : 'webm', w, h, seconds: t, ms: performance.now() - t0 };
}

// ------------------------------------------------------------------ how long it takes here

const KEY = 'archicut-61-film-speed';
type Speeds = Partial<Record<FilmLevel, { px: number; ms: number }>>;
const speeds = (): Speeds => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Speeds; } catch { return {}; } };
function remember(level: FilmLevel, px: number, ms: number) { if (Number.isFinite(ms) && ms > 0) try { localStorage.setItem(KEY, JSON.stringify({ ...speeds(), [level]: { px, ms: Math.round(ms) } })); } catch { /* private mode */ } }
/** How long such a film takes on this computer, ms; null: none was made here yet. */
export function filmTime(level: FilmLevel, px: number, pictures: number): number | null {
  const s = speeds(), own = s[level], other = own ? null : (Object.entries(s) as [FilmLevel, { px: number; ms: number }][])[0];
  const ms = own ? own.ms * (px / own.px) ** 0.8 : other ? other[1].ms * (px / other[1].px) ** 0.8 * ((FILM_LEVELS[level].n + 1) / (FILM_LEVELS[other[0]].n + 1)) : null;
  return ms === null || !Number.isFinite(ms) ? null : ms * pictures;
}
/** About how large the file gets, bytes. */
export const filmBytes = (w: number, h: number, fps: number, seconds: number, level: FilmLevel) => (w * h * fps * FILM_LEVELS[level].bits * seconds) / 8;
