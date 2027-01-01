// Colours of drawings: lighter, darker, and grey for black and white.

/** Colour for print: in black-and-white mode, a light grey of the same brightness. */
export function tone(hex: string, bw: boolean, lighten = 0): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (bw) { const l = Math.round(0.3 * r + 0.59 * g + 0.11 * b); r = g = b = l; }
  if (lighten) { r = Math.round(r + (255 - r) * lighten); g = Math.round(g + (255 - g) * lighten); b = Math.round(b + (255 - b) * lighten); }
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}
/** For outlines. */
export const darker = (hex: string, bw: boolean) => {
  const t = tone(hex, bw);
  const n = parseInt(t.slice(1), 16);
  const f = (v: number) => Math.round(v * 0.55);
  return `#${((1 << 24) | (f((n >> 16) & 255) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255)).toString(16).slice(1)}`;
};
