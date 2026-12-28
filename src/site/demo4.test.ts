// The 4.0 park demo: known editable elements only, sample height data, the monumental gate's real openings in
// section A-A, the groups of the plan (play, sport, water, shade, services, shelters), and a sheet that fits.

import { describe, expect, it } from 'vitest';
import { demoGrandParkData } from './demo4';
import { buildSiteModel, computeSection } from './section';
import { isKnownKind, lib } from './library';
import { itemSize, sheetProblems } from './render/sheet';
import { elementSolids } from './prims';

let n = 0;
const ids = () => `g${n++}`;

describe('4.0 demo park with a monumental gate', () => {
  const d = demoGrandParkData(ids);
  const model = buildSiteModel(d);
  const kinds = new Set(d.elements.map((e) => e.kind));

  it('is a 90 × 60 m lot made only of known library elements with unique ids', () => {
    const b = model.terrain.domain;
    expect([b.minX, b.minY, b.maxX, b.maxY]).toEqual([0, 0, 90000, 60000]);
    for (const e of d.elements) expect(isKnownKind(e.kind), e.kind).toBe(true);
    expect(new Set(d.elements.map((e) => e.id)).size).toBe(d.elements.length);
    expect(d.elements.length).toBeGreaterThan(150);
  });

  it('has every group the plan asks for', () => {
    const want = [
      'gate-triumphal', 'path', 'plaza', 'fountain-tiered', 'tree-olive', 'tree-oak', 'tree-pine', 'tree-cypress', 'tree-jacaranda', 'tree-willow', 'tree-ficus',
      'swing', 'slide', 'seesaw', 'carousel', 'sandbox', 'climbing-dome', 'basketball', 'football-goal', 'pingpong', 'pullup-bars',
      'bench-curved', 'bench-backless', 'seat-wall', 'picnic-set', 'shade-sail', 'gazebo', 'pergola', 'umbrella', 'splash-pad', 'pond', 'pool-kids', 'water-channel',
      'toilets', 'kiosk', 'shelter-above', 'shelter-under', 'parking', 'parking-space', 'amphitheater', 'lamp-double', 'lamp-garden', 'sign-info',
    ];
    for (const k of want) expect(kinds.has(k), `has ${lib(k).label}`).toBe(true);
  });

  it('marks its heights as manual sample data and the shelters as illustrations', () => {
    for (const p of d.terrain.points) expect(p.source).toBe('manual');
    expect(d.terrain.mounds.length).toBe(1);
    expect(d.info.projectTitle).toContain('הדגמה');
    for (const k of ['shelter-above', 'shelter-under']) {
      expect(lib(k).note).toMatch(/המחשה/);
      expect(d.elements.find((e) => e.kind === k)!.name).toContain('להמחשה');
    }
  });

  it('section A-A passes through the middle opening of the gate (nothing cut below the arch), the fountain and the gazebo', () => {
    const r = computeSection(model, d.sections.find((s) => s.label === 'A')!)!;
    const gate = d.elements.find((e) => e.kind === 'gate-triumphal')!;
    const cut = r.cut.filter((c) => c.id === gate.id && c.poly);
    expect(cut.length).toBeGreaterThan(0);
    expect(Math.min(...cut.flatMap((c) => c.poly!.map((q) => q.z)))).toBeGreaterThan(6500);
    const cutKinds = new Set(r.cutIds.map((id) => d.elements.find((e) => e.id === id)!.kind));
    for (const k of ['fountain-tiered', 'gazebo', 'path']) expect(cutKinds.has(k), k).toBe(true);
    expect(gate.finish?.material).toBe('travertine');
  });

  it('sections B-B and C-C cross the playground, the courts, the hill and the pond', () => {
    const cutOf = (label: string) => { const r = computeSection(model, d.sections.find((s) => s.label === label)!)!; return new Set(r.cutIds.map((id) => d.elements.find((e) => e.id === id)!.kind)); };
    const b = cutOf('B');
    for (const k of ['swing', 'slide', 'football-goal', 'ground-synthetic']) expect(b.has(k), `B ${k}`).toBe(true);
    const c = cutOf('C');
    for (const k of ['pond', 'lawn']) expect(c.has(k), `C ${k}`).toBe(true);
    const zs = computeSection(model, d.sections.find((s) => s.label === 'C')!)!.ground.map((g) => g.z);
    expect(Math.max(...zs)).toBeGreaterThan(2500); // the leisure hill
  });

  it('every element builds finite solids, and the water garden has water below the rims', () => {
    for (const e of d.elements) {
      const s = elementSolids(e, model.terrain);
      for (const p of s.prims) {
        const pts = p.t === 'prism' ? p.poly : p.t === 'sheet' ? [p.a, p.b] : [p.c];
        for (const q of pts) expect(Number.isFinite(q.x) && Number.isFinite(q.y), e.kind).toBe(true);
      }
    }
    const pond = d.elements.find((e) => e.kind === 'pond')!;
    expect(elementSolids(pond, model.terrain).prims.some((p) => p.role === 'water')).toBe(true);
  });

  it('comes with an A1 sheet whose drawings fit without overlapping', () => {
    const s = d.sheets[0];
    expect(s.paper).toBe('A1');
    expect(sheetProblems(d, model, s)).toEqual([]);
    const rects = s.items.map((it) => ({ it, ...itemSize(d, model, it) }));
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j];
      const ov = a.it.x < b.it.x + b.w && b.it.x < a.it.x + a.w && a.it.y < b.it.y + b.h && b.it.y < a.it.y + a.h;
      expect(ov, `${a.it.type} overlaps ${b.it.type}`).toBe(false);
    }
  });
});
