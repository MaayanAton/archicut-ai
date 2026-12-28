// 6.1: where blades of grass grow (meadow.ts): a mark on the meshes of lawns, `userData.lawn`.

import type * as THREE from 'three';
import type { FinishLike } from '../../materials/finish';
import { mat } from '../../materials/catalog';
import { linear } from '../../surface/compose';
import { SHEETS } from '../../surface/sheets';

export interface Lawn {
  /** Mean colour of the lawn (linear). */
  color: [number, number, number];
  /** Usual length of its blades, mm. */
  length: number;
  /** The ground of a landscape: draws its colours (part 0, with the height) or the length of its blades (part 1) from above. */
  cover?: THREE.ShaderMaterial;
}

const LENGTH: Record<string, number> = { 'grass-natural': 52, 'grass-synthetic': 30 };

/** The lawn that a finish of the catalogue shows (null: no lawn). Its mean colour is the one its picture gets (surface/compose.ts). */
export function lawnOf(f: FinishLike): Lawn | null {
  const length = LENGTH[f.material];
  if (!length) return null;
  const own = linear(f.color), usual = linear(mat('grass-natural').color);
  return { length, color: SHEETS.grass.mean.map((v, i) => Math.min(0.9, (v * 1.2 * own[i]) / Math.max(0.004, usual[i]))) as [number, number, number] };
}
