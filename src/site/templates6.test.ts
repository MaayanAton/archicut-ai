// 6.0 site templates: real elements of the library, inside their lot, buildable in 3D and sections.
import { describe, expect, it } from 'vitest';
import { SITE_TEMPLATES } from './templates6';
import { isKnownKind } from './library';
import { buildSiteModel } from './section';
import { zoningTable } from './urban';

let n = 0;
const id = () => `s${++n}`;

describe('6.0 site templates', () => {
  for (const t of SITE_TEMPLATES) {
    it(`${t.name}: known elements, unique ids, a model`, () => {
      const d = t.make(id);
      expect(d.elements.length).toBeGreaterThan(20);
      expect(d.elements.every((e) => isKnownKind(e.kind)), t.id).toBe(true);
      expect(new Set(d.elements.map((e) => e.id)).size).toBe(d.elements.length);
      const m = buildSiteModel(d);
      expect(m).toBeTruthy();
      expect(d.cameras?.length).toBeGreaterThanOrEqual(1);
    });
  }
  it('the neighbourhood and the compound have land uses and building masses in the zoning table', () => {
    for (const k of ['neighbourhood', 'compound']) {
      const d = SITE_TEMPLATES.find((t) => t.id === k)!.make(id);
      const z = zoningTable(d);
      expect(z.massGfa, k).toBeGreaterThan(10000e6);
      expect(z.rows.length, k).toBeGreaterThan(0);
    }
    const c = SITE_TEMPLATES.find((t) => t.id === 'compound')!.make(id);
    expect(c.elements.filter((e) => e.kind === 'parking-space').length).toBeGreaterThan(12);
  });
});
