// 6.1: automatic furnishing of bathrooms: everything that belongs in one, and room to stand in front of it.
import { describe, expect, it } from 'vitest';
import '../site/library';
import { v2 } from '../geometry/vec';
import { DESIGNS } from '../library/designs';
import { B4 } from './demo4';
import { changeDesign } from './designItem';
import { newFurniture } from './factories';
import { buildModel } from './model';
import { checkRoomLayout, furnishRoom } from './furnish6';
import { STYLES6 } from './styles6';

/** A bathroom of W × D (mm) with a door in its south wall (at this part of the wall) and a window across from it. */
function furnished(W: number, D: number, door: number, use: 'bath' | 'wc', before?: (b: B4) => void, style = 'modern') {
  let n = 0;
  const b = new B4(() => `i${++n}`);
  b.rect(-250, -250, W + 500, D + 500, 250);
  b.open(v2(Math.min(W - 450, Math.max(450, W * door)), -125), 'door', { w: 700, toward: v2(W / 2, 500) });
  b.preset(v2(W / 2, D + 125), 'win-bath-textured', { width: 600 });
  b.room('חדר רחצה', v2(W / 2, D / 2), 'ceramic');
  before?.(b);
  const m = buildModel(b.d), id = b.d.rooms[0].id, r = furnishRoom(b.d, m, id, use, style);
  return { ...r, kinds: r.added.map((f) => f.kind), issues: checkRoomLayout(r.data, m, id) };
}
const SIZES = [1500, 1700, 1900, 2200, 2500, 2900].flatMap((W) => [2000, 2400, 2900, 3500, 4200].flatMap((D) => [0.3, 0.7].map((door) => [W, D, door] as const)));
const washes = (k: string) => /^(shower|bathtub|tub)/.test(k), basin = (k: string) => /basin|vanity|sink/.test(k);

describe('automatic furnishing of bathrooms (6.1)', () => {
  it('fits a toilet, a basin and a shower in rooms of ordinary sizes, with free floor in front of each', () => {
    let whole = 0;
    for (const [W, D, door] of SIZES) {
      const r = furnished(W, D, door, 'bath'), at = `${W} × ${D}, door ${door}`;
      expect(r.issues, at).toEqual([]);
      expect(r.kinds.filter((k) => /^toilet/.test(k)), at).toHaveLength(1);
      expect(r.kinds.some(basin), at).toBe(true);
      // What did not fit is said, and never silently left out.
      expect(r.kinds.some(washes), at).toBe(!r.missing.includes('מקלחון'));
      if (!r.missing.length) whole++;
    }
    expect(whole).toBeGreaterThanOrEqual(SIZES.length - 3);
  }, 30_000);

  it('makes a small toilet room without a shower', () => {
    for (const [W, D, door] of SIZES) if (W * D <= 4.2e6) {
      const r = furnished(W, D, door, 'wc');
      expect(r.issues, `${W} × ${D}`).toEqual([]);
      expect(r.kinds.some((k) => /^toilet/.test(k))).toBe(true);
      expect(r.kinds.some(washes)).toBe(false);
    }
  });

  it('puts a washing machine in a bathroom only when the home has no place for one', () => {
    expect(furnished(2900, 3500, 0.7, 'bath').kinds).toContain('washer');
    const other = furnished(2900, 3500, 0.7, 'bath', (b) => { b.rect(4000, -250, 2500, 2500, 250); b.room('חדר כביסה', v2(5200, 1000), 'ceramic'); });
    expect(other.kinds).not.toContain('washer');
  });

  it('stands a towel ladder on the floor, and hangs the rail again when the ladder is taken back', () => {
    const rail = newFurniture('f1', 'L1', 'towel-rail', v2(0, 0), 0, 'new'), ladder = DESIGNS.find((x) => x.id === 'ladder-throw')!;
    expect(rail.elev).toBeGreaterThan(0);
    const on = changeDesign(rail, ladder);
    expect(on.elev).toBe(0);
    expect(changeDesign(on, null).elev).toBe(rail.elev);
    for (const s of STYLES6) for (const f of furnished(2500, 3500, 0.3, 'bath', undefined, s.id).data.furniture) if (f.model === ladder.id) expect(f.elev, s.id).toBe(0);
  });
});
