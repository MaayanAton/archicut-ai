// 6.1: where blades of grass grow (meadow.ts): a mark on the meshes of lawns, `userData.lawn`.

import * as THREE from 'three';
import type { FinishLike } from '../../materials/finish';
import { mat } from '../../materials/catalog';
import { linear } from '../../surface/compose';
import { type SheetId, SHEETS } from '../../surface/sheets';

export interface Lawn {
  /** Mean colour of the lawn (linear). */
  color: [number, number, number];
  /** Usual length of its blades, mm. */
  length: number;
  /** Flowers on some of the blades: 1 to 15 a hue around the colour circle, 16 white. */
  bloom?: number;
  /** The ground of a landscape: draws its colours (part 0, with the height) or the length of its blades (part 1) from above. */
  cover?: THREE.ShaderMaterial;
}

/** What grows on a finish: how long (mm), in the colours of which picture and of which usual colour. */
const GROWS: Record<string, { length: number; sheet: SheetId; usual: string; blooms?: boolean }> = {
  'grass-natural': { length: 52, sheet: 'grass', usual: 'grass-natural' }, 'grass-synthetic': { length: 30, sheet: 'grass', usual: 'grass-natural' },
  groundcover: { length: 105, sheet: 'leaves', usual: 'groundcover' }, flowerbed: { length: 140, sheet: 'leaves', usual: 'flowerbed', blooms: true },
};
/** A flower's colour as a number for `bloom`. */
export function bloomOf(hex: string): number {
  const c = new THREE.Color(hex).getHSL({ h: 0, s: 0, l: 0 });
  return c.s < 0.15 || c.l > 0.93 ? 16 : 1 + (Math.round(c.h * 15) % 15);
}

/** The lawn that a finish of the catalogue shows (null: no lawn). Its mean colour is the one its picture gets (surface/compose.ts). */
export function lawnOf(f: FinishLike): Lawn | null {
  const g = GROWS[f.material];
  if (!g) return null;
  const own = linear(f.color), usual = linear(mat(g.usual).color);
  return { length: g.length, color: SHEETS[g.sheet].mean.map((v, i) => Math.min(0.9, (v * 1.2 * own[i]) / Math.max(0.004, usual[i]))) as [number, number, number], ...(g.blooms ? { bloom: bloomOf(f.color2 ?? mat(f.material).color2 ?? '#e07a9a') } : {}) };
}
