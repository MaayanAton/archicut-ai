// 6.1: pocket doors and how far doors stand open. A pocket door's leaf slides into a real cavity inside the wall, so the
// wall must have room for it: that room is reserved like the opening itself (no other opening may be there).

import type { Opening, Wall } from './types';
import type { OpeningDef } from './openings';
import type { Cell } from './wall4';

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const frameW = (o: Pick<Opening, 'frameW'>) => Math.max(20, Math.min(150, o.frameW ?? 50));
const curved = (o: Pick<Opening, 'shape'>) => !!o.shape && o.shape !== 'rect';
const isPocket = (o: Pick<Opening, 'pocket' | 'shape' | 'variant'>) => !!o.pocket && !curved(o) && o.variant !== 'passage' && o.variant !== 'niche';

/** How far a door stands open, 0 … 1. Without a setting: swinging doors open, sliding ones closed (as before 6.1). */
export function openAmount(o: Pick<Opening, 'open' | 'variant' | 'pocket' | 'shape'>, def: Pick<OpeningDef, 'style'>): number {
  if (typeof o.open === 'number' && Number.isFinite(o.open)) return clamp01(o.open);
  if (isPocket(o)) return 0;
  return o.variant === 'barn' || o.variant === 'pivot' || def.style === 'swing' || def.style === 'swing2' ? 1 : 0;
}

/** Can this opening be opened and closed (a door, or sliding / folding glass)? */
export function canOpen(o: Pick<Opening, 'variant' | 'fold' | 'leaves' | 'shape'>, def: Pick<OpeningDef, 'style' | 'door' | 'glass'>): boolean {
  if (o.variant === 'passage' || o.variant === 'niche') return false;
  if (curved(o)) return def.door && !def.glass && (def.style === 'swing' || def.style === 'swing2');
  return def.door || ((def.style === 'window-sliding' || !!o.fold) && o.leaves !== 1);
}

/** Room left at the far end of the pocket, and what stays of the leaf inside the wall when the door is closed, mm. */
const END = 20, HOLD = 15;

/** Free length a pocket door needs beside its opening (before it, after it), mm. */
export function pocketReach(o: Pick<Opening, 'pocket' | 'width' | 'hinge' | 'frameW' | 'shape' | 'variant'>): [number, number] {
  if (!isPocket(o)) return [0, 0];
  const fw = frameW(o), clear = Math.max(50, o.width - 2 * fw), leaf = o.pocket === 'double' ? clear / 2 : clear;
  const r = Math.round(HOLD + leaf + 5 + END - fw);
  return o.pocket === 'double' ? [r, r] : o.hinge === 'start' ? [r, 0] : [0, r];
}

export interface Pocket {
  fw: number;
  /** Width of the cavity in the wall and thickness of the leaf, mm. */
  cavity: number;
  leafT: number;
  /** Each leaf: where it stands now (a … b along the wall), and the cavity it slides into. */
  spans: { at: 'start' | 'end'; a: number; b: number; c0: number; c1: number }[];
}

/** The pocket door of an opening, or null when it is not one. */
export function pocketOf(o: Opening, wall: Pick<Wall, 'thickness'>): Pocket | null {
  if (!isPocket(o)) return null;
  const t = wall.thickness, fw = frameW(o);
  const cavity = Math.max(16, Math.min(70, t - 24)), leafT = Math.max(10, Math.min(40, cavity - 14));
  const s0 = o.pos - o.width / 2, s1 = o.pos + o.width / 2, i0 = s0 + fw, i1 = s1 - fw;
  const open = openAmount(o, { style: 'sliding' });
  const [before, after] = pocketReach(o);
  const spans: Pocket['spans'] = [];
  const clear = i1 - i0;
  if (o.pocket === 'double') {
    const m = (i0 + i1) / 2, go = (clear / 2 + 5) * open;
    spans.push({ at: 'start', a: i0 - HOLD - go, b: m - go, c0: s0 - before, c1: s0 });
    spans.push({ at: 'end', a: m + go, b: i1 + HOLD + go, c0: s1, c1: s1 + after });
  } else {
    const go = (clear + 5) * open;
    if (o.hinge === 'start') spans.push({ at: 'start', a: i0 - HOLD - go, b: i1 - go, c0: s0 - before, c1: s0 });
    else spans.push({ at: 'end', a: i0 + go, b: i1 + HOLD + go, c0: s1, c1: s1 + after });
  }
  return { fw, cavity, leafT, spans };
}

/** The wall's pieces with the cavities of its pocket doors left empty (two skins with a gap between them). */
export function pocketCells(cells: Cell[], wall: Wall, openings: Opening[], length: number): Cell[] {
  let out = cells; // the same list when there is no pocket door
  for (const o of openings) {
    const pk = pocketOf(o, wall);
    if (!pk) continue;
    const top = o.sill + o.height, h2 = wall.thickness / 2, c2 = pk.cavity / 2;
    for (const q of pk.spans) {
      const c0 = Math.max(0, q.c0), c1 = Math.min(length, q.c1);
      if (c1 - c0 < 1) continue;
      out = out.flatMap((c) => {
        const a = c.s0 ?? -Infinity, b = c.s1 ?? Infinity;
        // Only plain full-height pieces: an opening in the way is reported by the checks, not cut.
        if (c.tr || b <= c0 + 0.1 || a >= c1 - 0.1 || c.b0 !== 0 || c.b1 !== 0 || c.t0 !== c.t1 || c.t0 <= top) return [c];
        const lo = Math.max(a, c0), hi = Math.min(b, c1), H = c.t0;
        const res: Cell[] = [];
        if (lo - a > 0.1) res.push({ ...c, s1: lo });
        res.push({ s0: lo, s1: hi, b0: 0, b1: 0, t0: top, t1: top, tr: [c2, h2] }, { s0: lo, s1: hi, b0: 0, b1: 0, t0: top, t1: top, tr: [-h2, -c2] }, { s0: lo, s1: hi, b0: top, b1: top, t0: H, t1: H });
        if (b - hi > 0.1) res.push({ ...c, s0: hi });
        return res;
      });
    }
  }
  return out;
}
