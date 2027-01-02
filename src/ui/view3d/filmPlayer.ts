// 6.1: plays a film in the view itself, as fast as the computer manages: to look at it, to stop it and to go to any
// moment of it before it is recorded.

import { type Box, fontsReady, type Over, paintOver } from '../../film/paint';
import type { Film } from '../../film/plan';
import type { FilmHost } from './filmHost';

export class FilmPlayer {
  /** Where the film is, seconds. */
  t = 0;
  playing = false;
  /** Title and names. */
  over: Over = {};
  /** What lies over the view beside the film: its panel, and the bar below. */
  beside: { panel: HTMLElement | null; bar: HTMLElement | null } = { panel: null, bar: null };
  /** Called a few times a second while it plays, and when it stops. */
  tell: (() => void) | null = null;
  private film: Film | null = null;
  private readonly host: FilmHost;
  private readonly sheet: HTMLCanvasElement;
  private readonly held = document.createElement('canvas');
  private heldPart = -1; private part = -2; private hour: number | null = null;
  private raf = 0; private last = 0; private told = 0;

  constructor(host: FilmHost, sheet: HTMLCanvasElement) { this.host = host; this.sheet = sheet; void fontsReady().then(() => this.paint()); }

  /** Another film (it was changed): stays at the same moment, if there is one. */
  show(film: Film | null, t = this.t) { this.film = film; this.part = -2; this.heldPart = -1; this.seek(t); }

  play() { if (!this.film?.end) return; if (this.t > this.film.end - 0.05) this.seek(0); this.playing = true; this.last = 0; cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(this.tick); this.tell?.(); }
  pause() { this.playing = false; cancelAnimationFrame(this.raf); this.paint(); this.tell?.(); }

  /** To another moment of the film. */
  seek(t: number) {
    if (!this.film) return;
    this.t = Math.max(0, Math.min(this.film.end, t)); this.part = -2; this.heldPart = -1;
    this.put(0); this.tell?.();
  }

  private tick = (now: number) => {
    if (!this.playing || !this.film) return;
    // (A machine that hangs for a moment does not skip a part of the film.)
    const dt = this.last ? Math.min(0.25, (now - this.last) / 1000) : 0;
    this.last = now;
    this.t = Math.min(this.film.end, this.t + dt);
    this.put(dt);
    if (this.t >= this.film.end) { this.playing = false; this.tell?.(); return; }
    if (now - this.told > 100) { this.told = now; this.tell?.(); }
    this.raf = requestAnimationFrame(this.tick);
  };

  private put(dt: number) {
    const { film, host, held } = this;
    // (While it is recorded, the view belongs to the recording.)
    if (!film?.end || host.eng.busy) return;
    const m = film.at(this.t), jump = this.part === -2 || (m.part !== this.part && !!m.over) || Math.abs(m.part - this.part) > 1;
    // (Only while it plays is there a picture before this one that can melt away.)
    if (m.over && m.part !== this.part && this.part !== -2) { const { canvas } = host.eng; held.width = canvas.width; held.height = canvas.height; held.getContext('2d')!.drawImage(canvas, 0, 0); this.heldPart = m.part; }
    this.part = m.part;
    if ((m.hour ?? null) !== this.hour) host.hour((this.hour = m.hour ?? null));
    const b = this.box, { clientWidth: W, clientHeight: H } = this.sheet;
    host.seat = W && H ? { x: b.x / W, y: b.y / H, w: b.w / W, h: b.h / H } : null;
    host.place(m.over ?? m, dt, jump);
    host.draw();
    this.paint();
  }

  /** The film's frame in the view: as large as it fits beside the panel, or above it. */
  get box(): Box {
    const { clientWidth: W, clientHeight: H } = this.sheet, { panel, bar } = this.beside, a = this.host.aspect, edge = 12;
    const s = this.sheet.getBoundingClientRect(), p = panel?.getBoundingClientRect(), low = bar ? H - (bar.getBoundingClientRect().top - s.top) : 0;
    const fit = (x: number, y: number, w: number, h: number): Box => { const fw = Math.max(40, Math.min(w, h * a)), fh = fw / a; return { x: x + (w - fw) / 2, y: y + (h - fh) / 2, w: fw, h: fh }; };
    if (!p?.width) return fit(0, 0, W, H);
    const right = fit(p.right - s.left + edge, edge, W - (p.right - s.left) - 2 * edge, H - low - 2 * edge), above = fit(edge, edge, W - 2 * edge, p.top - s.top - 2 * edge);
    return right.w > above.w ? right : above;
  }

  /** Names, title and the melting picture over the view. */
  paint() {
    const { sheet, film } = this, k = Math.min(2, window.devicePixelRatio || 1), w = Math.round(sheet.clientWidth * k), h = Math.round(sheet.clientHeight * k);
    if (!w || !h) return;
    if (sheet.width !== w || sheet.height !== h) { sheet.width = w; sheet.height = h; }
    const g = sheet.getContext('2d')!;
    g.clearRect(0, 0, w, h);
    if (!film?.end) return;
    const m = film.at(this.t), b = this.box;
    // (A film that stands still at its dark end shows its picture all the same.)
    if (!this.playing) delete m.dark;
    paintOver(g, { x: b.x * k, y: b.y * k, w: b.w * k, h: b.h * k }, m, { ...this.over, held: this.heldPart === m.part ? this.held : null }, { w, h });
    sheet.dataset.frame = [b.x, b.y, b.w, b.h].map((v) => v.toFixed(1)).join(' ');
    // What is not in the film's picture is darker.
    g.beginPath(); g.rect(0, 0, w, h); g.rect(b.x * k, b.y * k, b.w * k, b.h * k);
    g.fillStyle = 'rgba(10, 14, 20, 0.55)'; g.fill('evenodd');
    g.strokeStyle = 'rgba(255, 255, 255, 0.85)'; g.lineWidth = k; g.strokeRect(b.x * k - k / 2, b.y * k - k / 2, b.w * k + k, b.h * k + k);
  }

  close() { this.playing = false; cancelAnimationFrame(this.raf); this.film = null; this.tell = null; }
}
