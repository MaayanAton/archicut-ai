// 6.1: what one sees in the windows of the neighbours' houses: one picture by day (dark rooms, curtains, blinds) and one of
// their light at night. Drawn by code; sixteen different windows, half of them lit in the evening.

import * as THREE from 'three';
import { rng } from '../render6/noise';
import { CELLS } from './mesh';

type G = CanvasRenderingContext2D;
/** What is in a window. */
interface Scene { room?: boolean; thing?: 'sofa' | 'kitchen' | 'picture' | 'plant' | 'shelf'; lamp?: boolean; drapes?: 'both' | 'left' | 'right'; sheer?: boolean; blind?: number; slats?: boolean; /** Light at night: colour, or dark. */ lit?: [number, number, number] }

const WARM: [number, number, number] = [255, 205, 140], SOFT: [number, number, number] = [255, 218, 170], COOL: [number, number, number] = [225, 232, 245], TV: [number, number, number] = [110, 140, 205];
const SCENES: Scene[] = [
  { room: true, thing: 'sofa', lamp: true, drapes: 'both', lit: WARM }, { sheer: true, lit: SOFT }, { room: true, thing: 'picture', lamp: true, lit: SOFT }, { room: true, thing: 'plant', blind: 0.42, lit: WARM },
  { room: true, thing: 'kitchen', lamp: true, lit: COOL }, { room: true, slats: true, lit: WARM }, { room: true, thing: 'plant', drapes: 'left', lit: SOFT }, { room: true, thing: 'sofa', drapes: 'right', lit: TV },
  { room: true, thing: 'shelf', drapes: 'both' }, { sheer: true }, { room: true, thing: 'picture' }, { room: true, blind: 0.86 },
  { room: true, thing: 'sofa', drapes: 'right' }, { room: true, slats: true }, { room: true, thing: 'plant' }, { room: true, thing: 'kitchen', blind: 0.3 },
];

/** One window; k: how bright its parts are in this picture. */
function draw(g: G, S: number, s: Scene, night: boolean, seed: number) {
  const R = rng(seed), L = s.lit ?? [0, 0, 0];
  // A grey between 0 and 1 as seen now: by day as it is, at night in the colour of the light.
  const c = (day: number, lit: number, a = 1) => (night ? `rgba(${Math.round(L[0] * lit)},${Math.round(L[1] * lit)},${Math.round(L[2] * lit)},${a})` : `rgba(${Math.round(255 * day)},${Math.round(253 * day)},${Math.round(248 * day)},${a})`);
  const poly = (f: string, ...p: number[]) => { g.fillStyle = f; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i] * S, p[i + 1] * S); g.closePath(); g.fill(); };
  const rect = (f: string, x: number, y: number, w: number, h: number) => { g.fillStyle = f; g.fillRect(x * S, y * S, w * S, h * S); };
  g.fillStyle = c(0.1, 0); g.fillRect(0, 0, S, S);
  if (s.room) {
    const [x0, x1, y0, y1] = [0.17, 0.83, 0.17, 0.74];
    poly(c(0.27, 1), 0, 0, 1, 0, x1, y0, x0, y0); poly(c(0.15, 0.62), 0, 0, x0, y0, x0, y1, 0, 1); poly(c(0.16, 0.66), 1, 0, x1, y0, x1, y1, 1, 1); poly(c(0.2, 0.38), 0, 1, 1, 1, x1, y1, x0, y1);
    const b = g.createLinearGradient(0, y0 * S, 0, y1 * S); b.addColorStop(0, c(0.21, 0.92)); b.addColorStop(1, c(0.16, 0.62)); g.fillStyle = b; g.fillRect(x0 * S, y0 * S, (x1 - x0) * S, (y1 - y0) * S);
    const dark = c(0.085, 0.24), mid = c(0.13, 0.4);
    if (s.thing === 'sofa') { rect(dark, 0.26, 0.6, 0.46, 0.2); rect(mid, 0.24, 0.66, 0.06, 0.16); rect(mid, 0.69, 0.66, 0.06, 0.16); rect(c(0.24, 0.8), 0.36, 0.28, 0.24, 0.17); rect(c(0.12, 0.45), 0.375, 0.295, 0.21, 0.14); }
    if (s.thing === 'picture') { rect(c(0.3, 0.95), 0.3, 0.26, 0.16, 0.22); rect(c(0.13, 0.5), 0.315, 0.28, 0.13, 0.18); rect(dark, 0.55, 0.58, 0.24, 0.16); rect(mid, 0.57, 0.54, 0.05, 0.04); }
    if (s.thing === 'kitchen') { rect(c(0.33, 1), 0.17, 0.2, 0.66, 0.17); rect(dark, 0.17, 0.36, 0.66, 0.012); rect(c(0.3, 0.85), 0.17, 0.56, 0.66, 0.2); rect(dark, 0.17, 0.545, 0.66, 0.018); for (let i = 1; i < 5; i++) { rect(dark, 0.17 + i * 0.132, 0.2, 0.004, 0.17); rect(dark, 0.17 + i * 0.132, 0.56, 0.004, 0.2); } }
    if (s.thing === 'shelf') { rect(dark, 0.3, 0.22, 0.4, 0.52); for (let i = 0; i < 4; i++) { rect(c(0.19, 0.6), 0.315, 0.24 + i * 0.125, 0.37, 0.1); for (let j = 0; j < 9; j++) if (R() < 0.75) rect(c(0.1 + 0.2 * R(), 0.25 + 0.4 * R()), 0.32 + j * 0.04, 0.265 + i * 0.125 + 0.02 * R(), 0.03, 0.07); } }
    if (s.thing === 'plant') { rect(c(0.2, 0.5), 0.6, 0.78, 0.13, 0.17); g.strokeStyle = c(0.12, 0.2); for (let i = 0; i < 15; i++) { const a = -Math.PI / 2 + (R() - 0.5) * 2.3, l = 0.2 + 0.2 * R(); g.lineWidth = S * (0.012 + 0.016 * R()); g.beginPath(); g.moveTo(0.665 * S, 0.79 * S); g.quadraticCurveTo((0.665 + Math.cos(a) * l * 0.5) * S, (0.76 + Math.sin(a) * l) * S, (0.665 + Math.cos(a) * l) * S, (0.8 + Math.sin(a) * l * 0.85) * S); g.stroke(); } }
    if (s.lamp) { const x = 0.42 + 0.16 * R(); rect(c(0.1, 0.4), x - 0.002, 0.02, 0.004, 0.2); if (night) { const h = g.createRadialGradient(x * S, 0.27 * S, 0, x * S, 0.27 * S, 0.34 * S); h.addColorStop(0, `rgba(${L[0]},${L[1]},${L[2]},0.75)`); h.addColorStop(1, `rgba(${L[0]},${L[1]},${L[2]},0)`); g.fillStyle = h; g.fillRect(0, 0, S, S); } g.fillStyle = night ? '#ffffff' : c(0.42, 1); g.beginPath(); g.ellipse(x * S, 0.26 * S, 0.075 * S, 0.05 * S, 0, 0, 7); g.fill(); }
  }
  /** Cloth that hangs in folds between two places; clear: how much is seen through it. */
  const cloth = (x0: number, x1: number, clear: number) => {
    const n = Math.max(3, Math.round((x1 - x0) * 26)), ph = R() * 6;
    for (let i = 0, px = Math.round((x1 - x0) * S); i < px; i++) { const t = i / px, f = 0.5 + 0.5 * Math.sin(t * n * 6.283 + ph + 1.3 * Math.sin(t * 9 + ph)), k = 0.7 + 0.3 * f; g.fillStyle = c(0.66 * k, 0.74 * k, 1 - clear); g.fillRect(x0 * S + i, 0, 1.2, S); }
    const d = g.createLinearGradient(0, 0, 0, S); d.addColorStop(0, night ? 'rgba(0,0,0,0)' : 'rgba(0,0,0,0.28)'); d.addColorStop(0.35, 'rgba(0,0,0,0)'); d.addColorStop(1, night ? 'rgba(0,0,0,0.3)' : 'rgba(0,0,0,0.06)'); g.fillStyle = d; g.fillRect(x0 * S, 0, (x1 - x0) * S, S);
  };
  if (s.sheer) cloth(0, 1, 0.12);
  if (s.drapes === 'both' || s.drapes === 'left') cloth(0, 0.24, 0);
  if (s.drapes === 'both' || s.drapes === 'right') cloth(0.77, 1, 0);
  if (s.blind) { rect(c(0.68, 0.8), 0, 0, 1, s.blind); rect(c(0.5, 0.5), 0, s.blind, 1, 0.018); rect(c(0.05, 0.1, 0.5), 0, s.blind + 0.018, 1, 0.02); }
  if (s.slats) for (let y = 0; y < 1; y += 0.036) { rect(c(0.62, 0.72), 0, y, 1, 0.021); rect(c(0.42, 0.4), 0, y + 0.021, 1, 0.004); }
  // (A window that is dark at night gives no light at all.)
  if (night && !s.lit) { g.fillStyle = '#000'; g.fillRect(0, 0, S, S); }
}

const kept = new Map<number, { day: THREE.Texture; night: THREE.Texture }>();
/** The pictures, `px` on a side. */
export function windowPictures(px: number): { day: THREE.Texture; night: THREE.Texture } | null {
  if (typeof document === 'undefined') return null;
  const hit = kept.get(px); if (hit) return hit;
  const S = px / CELLS, make = (night: boolean) => {
    const c = document.createElement('canvas'); c.width = c.height = px; const g = c.getContext('2d')!;
    SCENES.forEach((s, i) => { g.save(); g.translate((i % CELLS) * S, px - (Math.floor(i / CELLS) + 1) * S); g.beginPath(); g.rect(0, 0, S, S); g.clip(); draw(g, S, s, night, i * 31 + 5); g.restore(); });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  };
  const p = { day: make(false), night: make(true) };
  kept.set(px, p);
  return p;
}
