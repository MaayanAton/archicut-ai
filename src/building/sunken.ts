// Items that go below the floor (6.0 pools, 6.1 sunken spa tubs): the opening each one makes in the floor finishes, the
// slabs and the ground around it. One place for the plan model, the 3D ground and the sections.

import { type Vec2, v2 } from '../geometry/vec';
import { rotatePt } from '../site/poly';
import type { Furniture } from './types';
import { optOf } from './furniture';
import { SUNKEN_KINDS } from './furniture6';
import { isSpa, spaCorner, spaOf, spaRing } from './spa';

/** The opening: half sizes around the item's centre (mm), whether it is round (an ellipse), the radius of its corners
 *  otherwise, and how deep the item goes below the floor it stands on. */
export interface SunkHole { hw: number; hh: number; round: boolean; r: number; depth: number }

/** The spa tub's opening is this much smaller than its outside, so no gap shows around it. */
const TIGHT = 2;

/** The opening an item needs in the floor under it, or null when it stands on the floor. */
export function sunkHole(f: Furniture): SunkHole | null {
  if (isSpa(f.kind)) {
    const s = spaOf(f.kind, f.w, f.d, f.h, optOf(f)), i = s.clad + TIGHT;
    return s.bottom >= 0 ? null : { hw: f.w / 2 - i, hh: f.d / 2 - i, round: s.round, r: s.round ? 0 : spaCorner(s, i), depth: -s.bottom };
  }
  if (!SUNKEN_KINDS.has(f.kind)) return null;
  const coping = f.kind === 'pool-lap' ? 250 : 300, round = f.kind === 'pool-round';
  const hw = Math.max(50, f.w / 2 - coping);
  // A round pool takes its size from its width.
  return { hw, hh: round ? hw : Math.max(50, f.d / 2 - coping), round, r: 0, depth: f.h };
}

/** Outline of the opening in plan. */
export function sunkOutline(f: Furniture): Vec2[] | null {
  const h = sunkHole(f);
  if (!h) return null;
  const local = h.round
    ? Array.from({ length: 48 }, (_, i) => v2(h.hw * Math.cos((i * Math.PI) / 24), h.hh * Math.sin((i * Math.PI) / 24)))
    : isSpa(f.kind) ? spaRing(spaOf(f.kind, f.w, f.d, f.h, optOf(f)), f.w / 2 - h.hw, 56).map(([x, y]) => v2(x, y))
      : [v2(-h.hw, -h.hh), v2(h.hw, -h.hh), v2(h.hw, h.hh), v2(-h.hw, h.hh)];
  return local.map((q) => rotatePt(v2(f.p.x + q.x, f.p.y + q.y), f.rot, f.p));
}
