// 6.1: the average colour of a finish as it is drawn, as linear light: what a wall or a floor of it throws back into the
// room (render6/light).

import { linear, type RGB } from '../surface/compose';
import { recipeOf } from '../surface/recipes';
import { AVERAGES } from './averages';
import { resolveFinish, type FinishLike, type Resolved } from './finish';

/**
 * Real white paint gives back about nine tenths of the light, less than the white of a screen: a room of screen white
 * would be flat, and yellow after countless bounces. Used wherever light is worked out (final render, light of rooms).
 */
export const PAINT = 0.92;
/** Share of the light on a curtain that comes out on its other side: sheer cloth more than thick cloth. */
export const through = (sheer: boolean) => (sheer ? 0.45 : 0.3);

/** A quick estimate of the average colour: that of the material and its joints. */
export function estimate(r: Resolved): RGB {
  const p = recipeOf(r), color = linear(p && !p.tint ? p.a.c1 : r.spec.color);
  if (!p?.gap || !(r.spec.groutW > 0)) return color;
  // Joints count by their share of the surface.
  const k = Math.min(0.5, r.spec.groutW / Math.max(1, r.spec.tw) + r.spec.groutW / Math.max(1, r.spec.th)), g = linear(p.gap.look?.c1 ?? p.gap.color);
  return color.map((v, i) => v + (g[i] - v) * k) as RGB;
}

const known = new Map<string, RGB>();

/** Average colour and how much light passes (0 = nothing … 1 = all). */
export function averageOf(f: FinishLike): { color: RGB; clear: number; rough: number; metal: number } {
  const r = resolveFinish(f), key = `${r.def.id}|${r.spec.color}|${r.spec.color2}|${r.spec.grout}|${r.spec.groutW}|${r.spec.tw}|${r.spec.th}`;
  let color = known.get(key);
  if (!color) {
    // Veins, grain, chips and grooves, as they were measured once.
    const real = AVERAGES[r.def.id];
    color = estimate(r);
    if (real) color = color.map((v, i) => (real[i] < 0 ? v * (1 + real[i]) : v + real[i] * (1 - v))) as RGB;
    if (known.size > 2000) known.clear();
    known.set(key, color);
  }
  return { color, clear: 1 - r.opacity, rough: r.rough, metal: r.metal };
}
