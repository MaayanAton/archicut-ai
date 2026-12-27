// Items that go below the floor (6.0 pools, 6.1 sunken spa tubs): the opening each one makes in the floor finishes, the
// slabs and the ground around it. One place for the plan model, the 3D ground and the sections.

import { type Vec2, v2 } from '../geometry/vec';
import { rotatePt } from '../site/poly';
import type { Furniture } from './types';
import { SUNKEN_KINDS } from './furniture6';

/** The opening: half sizes around the item's centre (mm), and whether it is round. */
export interface SunkHole { hw: number; hh: number; round: boolean }

/** The opening an item needs in the floor under it, or null when it stands on the floor. */
export function sunkHole(f: Furniture): SunkHole | null {
  if (!SUNKEN_KINDS.has(f.kind)) return null;
  const coping = f.kind === 'pool-lap' ? 250 : 300;
  return { hw: Math.max(50, f.w / 2 - coping), hh: Math.max(50, f.d / 2 - coping), round: f.kind === 'pool-round' };
}

/** Outline of the opening in plan. */
export function sunkOutline(f: Furniture): Vec2[] | null {
  const h = sunkHole(f);
  if (!h) return null;
  const local = h.round
    ? Array.from({ length: 48 }, (_, i) => v2(h.hw * Math.cos((i * Math.PI) / 24), h.hw * Math.sin((i * Math.PI) / 24)))
    : [v2(-h.hw, -h.hh), v2(h.hw, -h.hh), v2(h.hw, h.hh), v2(-h.hw, h.hh)];
  return local.map((q) => rotatePt(v2(f.p.x + q.x, f.p.y + q.y), f.rot, f.p));
}
