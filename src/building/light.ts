// The light of a lamp as it is saved: on or off, its strength and its colour. Used by lamps of rooms and of gardens.

import type { LightState } from './types';

/** Colour of a light from its temperature setting. */
export function lightColor(temp: string | undefined): string {
  if (!temp || temp === 'warm') return '#ffd7a8';
  if (temp === 'neutral') return '#fff1de';
  if (temp === 'cold') return '#e3ecff';
  return /^#[0-9a-f]{6}$/i.test(temp) ? temp : '#ffd7a8';
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
/** A light from a file, with everything that cannot be right replaced. */
export const cleanLight = (l: Record<string, unknown>): LightState => ({
  on: l.on !== false,
  dim: typeof l.dim === 'number' && Number.isFinite(l.dim) ? Math.max(0, Math.min(1, l.dim)) : 1,
  temp: typeof l.temp === 'string' && (['warm', 'neutral', 'cold'].includes(l.temp) || HEX.test(l.temp)) ? l.temp : 'warm',
});
