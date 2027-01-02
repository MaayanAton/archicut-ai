// 6.0 templates: real projects that build without warnings, furnished without clashes or blocked doors.
import { describe, expect, it } from 'vitest';
import { buildModel } from './model';
import { BUILDING_TEMPLATES } from './templates6';
import { checkRoomLayout } from './furnish6';
import { isKnownFurniture } from './furniture';

let n = 0;
const id = () => `t${++n}`;

describe('6.0 building templates', () => {
  for (const t of BUILDING_TEMPLATES) {
    it(`${t.name}: closed rooms, furnished, no clashes`, () => {
      const d = t.make(id);
      const m = buildModel(d);
      expect(m.warnings.filter((w) => !/ריהוט|פריט/.test(w.msg)), t.id).toEqual([]);
      expect(m.levels[0].rooms.every((r) => r.net), t.id).toBe(true);
      expect(d.furniture.length, t.id).toBeGreaterThan(t.id.startsWith('room') ? 5 : 30);
      expect(d.furniture.every((f) => isKnownFurniture(f.kind))).toBe(true);
      for (const r of d.rooms) {
        const bad = checkRoomLayout(d, m, r.id).filter((i) => i.kind === 'overlap' || i.kind === 'door' || i.kind === 'outside');
        expect(bad, `${t.id} ${r.name}`).toEqual([]);
      }
      expect(d.cameras?.length).toBeGreaterThanOrEqual(2);
    });
  }
});
