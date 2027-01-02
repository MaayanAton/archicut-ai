import { describe, expect, it } from 'vitest';
import { TEMPLATES6, TEMPLATE_GROUPS, projectFromTemplate } from './templates6';
import { makeProjectFile, parseProjectFile } from '../storage/storage';
import { upgradable } from '../building/designItem';

describe('6.0 template library', () => {
  it('has the 14 templates of the 6.0 list and the house of 6.1, each in a known group', () => {
    expect(TEMPLATES6.length).toBe(15);
    expect(new Set(TEMPLATES6.map((t) => t.id)).size).toBe(15);
    const groups = new Set(TEMPLATE_GROUPS.map((g) => g.id));
    for (const t of TEMPLATES6) expect(groups.has(t.group)).toBe(true);
    const names = TEMPLATES6.map((t) => t.name).join(' | ');
    for (const n of ['בית מודרני', 'בית יוקרתי מול הים', 'בית ים תיכוני', 'בית כפרי', 'בית עם בריכה', 'דירת מגורים', 'סלון מודרני', 'מטבח יוקרתי', 'חדר שינה', 'גינה פרטית', 'פארק עירוני', 'משעול', 'שכונה קטנה', 'מתחם מגורים']) expect(names).toContain(n);
  });

  it('makes ordinary new projects (not demos) with fresh ids every time', () => {
    for (const t of TEMPLATES6) {
      const a = projectFromTemplate(t), b = projectFromTemplate(t, 'עותק');
      expect(a.type).toBe(t.type);
      expect(a.demo).toBe(false);
      expect(a.id).not.toBe(b.id);
      expect(b.name).toBe('עותק');
      expect(a.titleBlock.title).toBe(t.name);
      if (a.type === 'building' && b.type === 'building') {
        expect(a.data.walls.length).toBeGreaterThan(3);
        expect(a.data.walls[0].id).not.toBe(b.data.walls[0].id);
        // 6.1: what has a detailed design comes with it; nothing is left to offer.
        expect(upgradable(a.data).map((u) => u.f.kind), t.id).toEqual([]);
      }
      if (a.type === 'site' && b.type === 'site') {
        expect(a.data.elements.length).toBeGreaterThan(10);
        expect(a.data.sheets.length).toBeGreaterThan(0);
      }
    }
  }, 30_000);

  it('survives export to a project file and import back', () => {
    const list = TEMPLATES6.map((t) => projectFromTemplate(t));
    const back = parseProjectFile(JSON.stringify(makeProjectFile(list)));
    expect(back.length).toBe(list.length);
    for (let i = 0; i < list.length; i++) {
      expect(back[i].type).toBe(list[i].type);
      expect(JSON.stringify(back[i].type === 'building' || back[i].type === 'site' ? back[i].data : null).length).toBeGreaterThan(1000);
      if (back[i].type === 'building' && list[i].type === 'building') expect((back[i].data as { furniture: unknown[] }).furniture.length).toBe((list[i].data as { furniture: unknown[] }).furniture.length);
      if (back[i].type === 'site' && list[i].type === 'site') expect((back[i].data as { elements: unknown[] }).elements.length).toBe((list[i].data as { elements: unknown[] }).elements.length);
    }
  });
});
