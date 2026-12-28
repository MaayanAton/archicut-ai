// 4.0: a live drawing of one wall face in the wall designer, as seen standing in front of it: the face finish, its
// zones and the openings, with the pattern at its real size, angle and shift, placed as the 3D model places it.
// While the material list is hovered (or a material is chosen but not applied yet) it shows that material instead.

import { useEffect, useRef, useState } from 'react';
import type { CustomImage, WallZone } from '../../building/types';
import { zoneArea, type FaceArea, type FaceGeom } from './faceGeom';
import { isRich, resolveFinish, type FinishLike } from '../../materials/finish';
import { drawTexture, repeatMM, texKey } from '../../materials/texture';
import { faceOrigin, patternMatrix } from '../../materials/preview';
import { tileOf } from '../../surface/card';
import { cardUrl, onCards } from '../../surface/store';

const MAX_W = 300, MAX_H = 120, PAD = 4, BAR = 16, DPR = 2;

// ---------------------------------------------------------------- textures (cached, drawn once per look)

const texCanvases = new Map<string, HTMLCanvasElement>();
function texCanvas(spec: Parameters<typeof drawTexture>[1]): HTMLCanvasElement {
  const key = texKey(spec);
  let c = texCanvases.get(key);
  if (!c) {
    c = document.createElement('canvas');
    drawTexture(c, spec, 256);
    if (texCanvases.size > 80) texCanvases.clear();
    texCanvases.set(key, c);
  }
  return c;
}

/** One repeat of the real surface; null while it is being made. */
const tiles = new Map<string, HTMLImageElement>();
function tile(url: string, onLoad: () => void): HTMLImageElement | null {
  let im = tiles.get(url);
  if (!im) { im = new Image(); im.src = url; if (tiles.size > 60) tiles.clear(); tiles.set(url, im); }
  if (!im.complete) { im.addEventListener('load', onLoad, { once: true }); return null; }
  return im.naturalWidth ? im : null;
}

const imgCache = new Map<string, HTMLImageElement>();
function customImage(id: string, images: CustomImage[] | undefined, onLoad: () => void): HTMLImageElement | null {
  const src = images?.find((i) => i.id === id)?.dataUrl;
  if (!src) return null;
  const key = `${id}|${src.length}`;
  let im = imgCache.get(key);
  if (!im) { im = new Image(); im.src = src; imgCache.set(key, im); }
  if (!im.complete) { im.addEventListener('load', onLoad, { once: true }); return null; }
  return im.naturalWidth ? im : null;
}

/** Fill style of a finish on a face drawn at k px per mm (CanvasPattern placed as in 3D, or a plain colour). */
function finishFill(g: CanvasRenderingContext2D, f: FinishLike, k: number, fg: FaceGeom, images: CustomImage[] | undefined, onLoad: () => void): string | CanvasPattern {
  // Finishes from 3.0 keep their plain colour (as in 3D).
  if (!isRich(f)) return f.color;
  const r = resolveFinish(f);
  let src: CanvasImageSource | null = null, cw = 1, ch = 1, rep = repeatMM(r.spec);
  if (r.img) {
    const im = customImage(r.img, images, onLoad);
    if (!im) return '#e6e3dc';
    src = im; cw = im.naturalWidth; ch = im.naturalHeight; rep = { w: r.spec.tw, h: r.spec.th };
  } else {
    const q = tileOf(f, k * DPR), url = q && cardUrl(q), im = url ? tile(url, onLoad) : null;
    if (q && im) { src = im; cw = im.naturalWidth; ch = im.naturalHeight; rep = { w: q.recipe.w, h: q.recipe.h }; }
    else if (r.textured) { const c = texCanvas(r.spec); src = c; cw = c.width; ch = c.height; }
  }
  if (!src) return r.spec.color;
  const pat = g.createPattern(src, 'repeat');
  if (!pat) return r.spec.color;
  const m = patternMatrix(r.angle, rep.w, rep.h, cw, ch, k, fg.H, faceOrigin(f, fg.a0, fg.zLevel));
  pat.setTransform(new DOMMatrix([m.a, m.b, m.c, m.d, m.e, m.f]));
  return pat;
}

// ---------------------------------------------------------------- the drawing

interface Props {
  fg: FaceGeom;
  base: FinishLike;
  zones: WallZone[];
  images?: CustomImage[];
  /** A material shown before it is applied: on the whole face (zoneId null) or on one zone. */
  preview?: { zoneId: string | null; f: FinishLike } | null;
  testId?: string;
}

export function FacePreview({ fg, base, zones, images, preview, testId }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [, setTick] = useState(0);
  const k = Math.min(MAX_W / fg.len, MAX_H / fg.H);
  useEffect(() => onCards(() => setTick((t) => t + 1)), []);
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext('2d');
    if (!c || !g) return;
    const onLoad = () => setTick((t) => t + 1);
    const Wc = fg.len * k, Hc = fg.H * k;
    c.width = Math.ceil((Wc + 2 * PAD) * DPR); c.height = Math.ceil((Hc + 2 * PAD + BAR) * DPR);
    c.style.width = `${c.width / DPR}px`; c.style.height = `${c.height / DPR}px`;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    // From here on: X = k·x, Y = k·(H − z), in CSS pixels.
    g.setTransform(DPR, 0, 0, DPR, PAD * DPR, PAD * DPR);
    const paint = (f: FinishLike, a: FaceArea) => {
      if (a.x1 - a.x0 < 1 || a.z1 - a.z0 < 1) return;
      g.save();
      g.beginPath(); g.rect(k * a.x0, k * (fg.H - a.z1), k * (a.x1 - a.x0), k * (a.z1 - a.z0)); g.clip();
      g.fillStyle = finishFill(g, f, k, fg, images, onLoad);
      g.fillRect(0, 0, Wc, Hc);
      g.restore();
    };
    paint(preview && preview.zoneId === null ? preview.f : base, { x0: 0, x1: fg.len, z0: 0, z1: fg.H });
    // Zones always use their 4.0 look (as in 3D).
    for (const z of zones) paint(preview && preview.zoneId === z.id ? preview.f : { ...z.finish, v: 4 }, zoneArea(fg, z));
    // Openings: wallpapers and claddings never cover them.
    g.save();
    g.beginPath(); g.rect(0, 0, Wc, Hc); g.clip();
    for (const h of fg.holes) {
      g.beginPath();
      h.pts.forEach((p, i) => (i ? g.lineTo(k * p.x, k * (fg.H - p.z)) : g.moveTo(k * p.x, k * (fg.H - p.z))));
      g.closePath();
      g.fillStyle = h.niche ? 'rgba(40, 36, 30, 0.28)' : h.door ? '#efe9df' : '#d5e5ef';
      g.fill();
      g.setLineDash(h.niche ? [3, 2] : []);
      g.strokeStyle = '#4e5962'; g.lineWidth = 1; g.stroke();
    }
    g.restore();
    g.setLineDash([]);
    g.strokeStyle = '#3c454d'; g.lineWidth = 1;
    g.strokeRect(0, 0, Wc, Hc);
    // Scale bar: 1 m (0.5 m on short faces).
    const m = fg.len >= 1500 ? 1000 : 500;
    const y = Hc + 9;
    g.beginPath(); g.moveTo(0, y); g.lineTo(k * m, y); g.moveTo(0, y - 3); g.lineTo(0, y + 3); g.moveTo(k * m, y - 3); g.lineTo(k * m, y + 3); g.stroke();
    g.fillStyle = '#3c454d'; g.font = '10px system-ui, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left';
    g.fillText(m === 1000 ? '1 מ׳' : '0.5 מ׳', k * m + 4, y);
  });
  return (
    <div className="face-preview">
      <canvas ref={ref} data-testid={testId} data-k={k} data-len={Math.round(fg.len)} data-h={Math.round(fg.H)} data-preview={preview ? '1' : '0'} aria-label="תצוגה מקדימה של הפן" role="img" />
      <span className={`small ${preview ? 'preview-on' : 'muted'}`}>{preview ? 'תצוגה מקדימה – עוד לא הוחל' : 'כך נראה הפן כשעומדים מולו (הפתחים נשארים פתוחים)'}</span>
    </div>
  );
}
