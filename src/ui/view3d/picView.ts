// 6.1: a render on the screen while it is being made and while its look is adjusted. Large pictures are shown reduced;
// the picture itself always stays complete.

import type { RenderJob } from '../../tracer/job';
import { halfTable, toHalf } from '../../tracer/half';
import { Picture, develop, prepare, type Aids, type Develop } from '../../tracer/picture';

export class PicView {
  readonly canvas = document.createElement('canvas');
  /** The shown picture is k times smaller than the render. */
  readonly k: number;
  private pic: Picture;
  private g: CanvasRenderingContext2D;
  private job: RenderJob;
  private look: Develop;
  private aids: Aids | null = null;
  private tiny: { pic: Picture; c: HTMLCanvasElement } | null = null;
  private late = 0;
  private seeded = false;

  constructor(job: RenderJob, look: Develop) {
    this.job = job; this.look = look;
    const { w, h } = job.spec;
    this.k = Math.max(1, Math.round(Math.max(w, h) / 1900));
    this.pic = new Picture(Math.floor(w / this.k), Math.floor(h / this.k));
    this.canvas.width = this.pic.w; this.canvas.height = this.pic.h;
    this.g = this.canvas.getContext('2d', { alpha: false })!;
    job.onTile = (x, y, tw, th) => this.tile(x, y, tw, th);
  }

  /** The quick small picture, drawn large: the first thing to look at. */
  seed() {
    const s = this.job.look;
    if (!s || this.seeded) return;
    this.seeded = true;
    this.aids = this.job.aids;
    const H = halfTable(), { w, h, px } = this.pic;
    for (let y = 0; y < h; y++) {
      const fy = Math.max(0, Math.min(s.h - 1.001, ((y + 0.5) / h) * s.h - 0.5)), j = fy | 0, ty = fy - j, j1 = Math.min(s.h - 1, j + 1);
      for (let x = 0; x < w; x++) {
        const fx = Math.max(0, Math.min(s.w - 1.001, ((x + 0.5) / w) * s.w - 0.5)), i = fx | 0, tx = fx - i, i1 = Math.min(s.w - 1, i + 1), o = (y * w + x) * 3;
        for (let q = 0; q < 3; q++) px[o + q] = toHalf((H[s.px[(j * s.w + i) * 3 + q]] * (1 - tx) + H[s.px[(j * s.w + i1) * 3 + q]] * tx) * (1 - ty) + (H[s.px[(j1 * s.w + i) * 3 + q]] * (1 - tx) + H[s.px[(j1 * s.w + i1) * 3 + q]] * tx) * ty);
      }
    }
    this.draw(0, 0, w, h);
  }

  private tile(x: number, y: number, w: number, h: number) {
    if (!this.seeded) return;
    const k = this.k, x0 = Math.floor(x / k), y0 = Math.floor(y / k), x1 = Math.min(this.pic.w, Math.ceil((x + w) / k)), y1 = Math.min(this.pic.h, Math.ceil((y + h) / k));
    if (x1 <= x0 || y1 <= y0) return;
    this.reduce(x0, y0, x1, y1);
    this.draw(x0, y0, x1 - x0, y1 - y0);
  }

  private reduce(x0: number, y0: number, x1: number, y1: number) {
    const H = halfTable(), src = this.job.pic, k = this.k, n = 1 / (k * k);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const o = (y * this.pic.w + x) * 3;
      if (k === 1) { this.pic.px[o] = src.px[o]; this.pic.px[o + 1] = src.px[o + 1]; this.pic.px[o + 2] = src.px[o + 2]; continue; }
      let r = 0, g = 0, b = 0;
      for (let j = 0; j < k; j++) { let i = ((y * k + j) * src.w + x * k) * 3; for (let q = 0; q < k; q++, i += 3) { r += H[src.px[i]]; g += H[src.px[i + 1]]; b += H[src.px[i + 2]]; } }
      this.pic.px[o] = toHalf(r * n); this.pic.px[o + 1] = toHalf(g * n); this.pic.px[o + 2] = toHalf(b * n);
    }
  }

  private draw(x: number, y: number, w: number, h: number) {
    const img = this.g.createImageData(w, h);
    develop(this.pic, x, y, w, h, this.look, this.aids, img.data);
    this.g.putImageData(img, x, y);
  }

  /** The render is complete: edges of light are measured again from the finished picture. */
  finish() {
    window.clearTimeout(this.late);
    this.reduce(0, 0, this.pic.w, this.pic.h);
    this.aids = prepare(this.pic, this.job.exposure, this.job.cast);
    this.tiny = null;
    this.draw(0, 0, this.pic.w, this.pic.h);
  }
  get finalAids() { return this.aids; }

  /** Another look: at once on a small copy, and a moment after the last change on the whole picture. */
  setLook(d: Develop) {
    this.look = d;
    if (!this.seeded) return;
    if (!this.tiny || !this.job.over) { const c = document.createElement('canvas'), pic = this.pic.smaller(Math.max(1, Math.round(this.pic.w / 420))); c.width = pic.w; c.height = pic.h; this.tiny = { pic, c }; }
    const { pic, c } = this.tiny, tg = c.getContext('2d')!, img = tg.createImageData(pic.w, pic.h);
    develop(pic, 0, 0, pic.w, pic.h, d, this.aids, img.data, false);
    tg.putImageData(img, 0, 0);
    this.g.imageSmoothingQuality = 'high';
    this.g.drawImage(c, 0, 0, this.pic.w, this.pic.h);
    window.clearTimeout(this.late);
    this.late = window.setTimeout(() => this.draw(0, 0, this.pic.w, this.pic.h), 160);
  }

  dispose() { window.clearTimeout(this.late); this.job.onTile = () => {}; }
}
