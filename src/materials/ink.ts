// Colours, chance and the repeat of a pattern: what every drawing of a finish (texture.ts, papers.ts) is made with.

import type { TexSpec } from './texture';

export function rgb(hex: string): [number, number, number] {
  const h = /^#?([0-9a-f]{6})$/i.exec(hex)?.[1] ?? '999999';
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
export const clamp = (x: number) => Math.max(0, Math.min(255, Math.round(x)));
export const css = (c: [number, number, number], a = 1) => (a >= 1 ? `rgb(${clamp(c[0])},${clamp(c[1])},${clamp(c[2])})` : `rgba(${clamp(c[0])},${clamp(c[1])},${clamp(c[2])},${a})`);
/** Lighter (k > 0) or darker (k < 0) version of a colour; k in -1..1. */
export function shade(c: [number, number, number], k: number): [number, number, number] {
  return k >= 0 ? [c[0] + (255 - c[0]) * k, c[1] + (255 - c[1]) * k, c[2] + (255 - c[2]) * k] : [c[0] * (1 + k), c[1] * (1 + k), c[2] * (1 + k)];
}
export const mix = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Deterministic pseudo-random numbers: the same material always looks the same. */
export function rng(seed: number) {
  let s = (seed % 2147483646) + 1;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}
export const hash2 = (a: number, b: number) => { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };

export type G = CanvasRenderingContext2D;
export interface Ctx { g: G; W: number; H: number; k: number; s: TexSpec; c1: [number, number, number]; c2: [number, number, number]; cg: [number, number, number]; rnd: () => number }

/** Draws `fn` once at each wrapped position so shapes crossing an edge continue on the other side (seamless repeat). */
export function wrap(x: Ctx, cx: number, cy: number, r: number, fn: (dx: number, dy: number) => void) {
  for (const ox of [0, -x.W, x.W]) for (const oy of [0, -x.H, x.H]) {
    if (cx + ox + r < 0 || cx + ox - r > x.W || cy + oy + r < 0 || cy + oy - r > x.H) continue;
    fn(ox, oy);
  }
}
