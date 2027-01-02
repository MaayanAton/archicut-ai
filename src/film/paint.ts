// 6.1: what lies over the pictures of a film: the picture before that melts away, the names of the places, the title
// and the dark at its end. The preview in the view and the recorded file are painted by the same hand.

import type { Moment } from './plan';

/** The part of the canvas that the film fills, px. */
export interface Box { x: number; y: number; w: number; h: number }
export interface Over {
  /** The title, and a smaller line under it. */
  title?: string; under?: string;
  /** The last picture before the one that melts into it. */
  held?: CanvasImageSource | null;
}

const FONT = "Rubik, system-ui, 'Segoe UI', Arial, sans-serif";

/** The fonts of names and titles, before the first of them is painted. */
export const fontsReady = (): Promise<unknown> => Promise.all([document.fonts.load(`600 40px ${FONT}`, 'אב'), document.fonts.load(`400 40px ${FONT}`, 'אב')]).catch(() => null);

/** Writes a line as large as it fits. */
function line(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, weight: number, most: number): number {
  let px = size;
  g.font = `${weight} ${px}px ${FONT}`;
  const w = g.measureText(text).width;
  if (w > most) { px *= most / w; g.font = `${weight} ${px}px ${FONT}`; }
  g.fillText(text, x, y);
  return Math.min(w, most);
}

/** Paints over a picture that is already there (or over nothing, above a live view). all: the size of the whole canvas. */
export function paintOver(g: CanvasRenderingContext2D, b: Box, m: Moment, o: Over, all: { w: number; h: number } = b) {
  g.save();
  if (m.over && o.held) { g.globalAlpha = 1 - m.over.k; g.drawImage(o.held, 0, 0, all.w, all.h); g.globalAlpha = 1; }
  g.direction = 'rtl';
  // Sizes follow the shorter side, so that names are as easy to read in an upright film.
  const u = Math.min(b.w, b.h * 1.35) / 100;
  if (m.title && o.title) {
    const k = m.title;
    g.fillStyle = `rgba(10, 13, 18, ${0.42 * k})`;
    g.fillRect(b.x, b.y, b.w, b.h);
    g.globalAlpha = k;
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.shadowColor = 'rgba(0, 0, 0, 0.45)'; g.shadowBlur = u * 1.6;
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2 + (1 - k) * u, wide = line(g, o.title, cx, cy, u * 7, 600, b.w * 0.86);
    g.shadowBlur = 0;
    g.fillStyle = '#e08a1e'; g.fillRect(cx - Math.min(wide, u * 16) / 2, cy + u * 2.6, Math.min(wide, u * 16), Math.max(1, u * 0.28));
    g.fillStyle = 'rgba(255, 255, 255, 0.92)';
    if (o.under) line(g, o.under, cx, cy + u * 7.2, u * 3, 400, b.w * 0.8);
    g.globalAlpha = 1;
  }
  if (m.name) {
    const { text, k } = m.name, size = u * 3.3, pad = u * 4.5, right = b.x + b.w - pad + (1 - k) * u * 1.5, base = b.y + b.h - pad;
    g.globalAlpha = k;
    // A soft shade from below: names can be read before a white wall too.
    const shade = g.createLinearGradient(0, b.y + b.h - u * 17, 0, b.y + b.h);
    shade.addColorStop(0, 'rgba(8, 10, 14, 0)'); shade.addColorStop(1, 'rgba(8, 10, 14, 0.5)');
    g.fillStyle = shade; g.fillRect(b.x, b.y + b.h - u * 17, b.w, u * 17);
    g.fillStyle = '#e08a1e'; g.fillRect(right - u * 0.45, base - size * 0.92, u * 0.45, size * 1.12);
    g.fillStyle = '#fff'; g.textAlign = 'right'; g.textBaseline = 'alphabetic';
    g.shadowColor = 'rgba(0, 0, 0, 0.5)'; g.shadowBlur = u;
    line(g, text, right - u * 1.7, base, size, 600, b.w - pad * 2 - u * 2);
    g.shadowBlur = 0; g.globalAlpha = 1;
  }
  if (m.dark) { g.fillStyle = `rgba(0, 0, 0, ${m.dark})`; g.fillRect(b.x, b.y, b.w, b.h); }
  g.restore();
}
