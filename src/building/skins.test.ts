// 6.1: the finish outside goes on over the edge of the floor between two storeys, and of a flat roof.
import { describe, expect, it } from 'vitest';
import '../site/library';
import { v2 } from '../geometry/vec';
import { B } from './demo';
import { richWall } from './factories';
import { newLevel } from './migrate';
import { buildModel, skinOf, type BPrim, type BSolid } from './model';
import { computeBSection } from './section';
import { elevationPresets } from './elevations';

const ids = () => { let n = 0; return () => `i${++n}`; };
type Prism = Extract<BPrim, { t: 'prism' }>;
function house() {
  const id = ids(), b = new B(id), G = b.L, U = id();
  b.d.levels.push({ ...newLevel(U, 'up', 3200, 'upper') });
  for (const w of b.rect(0, 0, 8000, 6000, 300, 'new', G)) w.right = richWall('travertine');
  const up = b.rect(0, 0, 8000, 6000, 300, 'new', U);
  for (const w of up) w.right = richWall('shlicht', '#aa3322');
  up[1].right = { ...up[1].right, color: '#22aa33' };
  return { d: b.d, G, U };
}
const slab = (s: BSolid[], id: RegExp) => s.find((x) => id.test(x.id))!.prims[0] as Prism;

describe('the edge of a floor in the face of a wall', () => {
  it('shows the finish of the storey above it, side by side as the walls have it', () => {
    const { d, U } = house(), m = buildModel(d), p = slab(m.solids, new RegExp(`^auto-floor-${U}`));
    expect(p.skins?.length).toBe(4);
    expect(skinOf(p.skins!, v2(0, 0), v2(8000, 0), v2(0, -1))?.color).toBe('#aa3322');
    expect(skinOf(p.skins!, v2(8000, 0), v2(8000, 6000), v2(1, 0))?.color).toBe('#22aa33');
    expect(skinOf(p.skins!, v2(0, 0), v2(8000, 0), v2(0, -1))?.tex?.material).toBe('shlicht');
    // Not for a side that looks the other way, or beside the wall.
    expect(skinOf(p.skins!, v2(0, 0), v2(8000, 0), v2(0, 1))).toBeUndefined();
    expect(skinOf(p.skins!, v2(0, -50), v2(8000, -50), v2(0, -1))).toBeUndefined();
  });
  it('the lowest floor lies in the ground and keeps its own look; a flat roof has the finish of the walls', () => {
    const { d, G, U } = house(), m = buildModel(d);
    expect(slab(m.solids, new RegExp(`^auto-floor-${G}`)).skins).toBeUndefined();
    expect(slab(m.solids, new RegExp(`^auto-ceiling-${U}`)).skins?.length).toBe(4);
  });
  it('the drawings stay as they were', () => {
    const { d } = house(), m = buildModel(d), r = computeBSection(d, m, { ...elevationPresets(d, m)[0].sec, id: 's' })!;
    expect(r.beyond.some((c) => c.role === 'slab' && c.color === '#d9d6cf')).toBe(true);
  });
});
