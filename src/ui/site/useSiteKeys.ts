// Keyboard shortcuts for elements of a site: in a site project, and for the garden of a house.

import { useEffect, useRef } from 'react';
import { uid } from '../../document/factory';
import { v2 } from '../../geometry/vec';
import { rotateEl, selectionCenter, translateEl } from '../../site/edit';
import type { SiteData } from '../../site/types';
import { useSiteUi } from './siteUi';

/** on: where the keys work now ('plan' also moves with the arrows); false: nowhere. */
export function useSiteKeys(d: SiteData, setData: (fn: (d: SiteData) => SiteData, record?: boolean) => void, on: () => 'plan' | '3d' | false, onHelp: () => void) {
  const now = useRef({ d, setData, on, onHelp });
  now.current = { d, setData, on, onHelp };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if (document.querySelector('.overlay')) return;
      const { d, setData, on, onHelp } = now.current, where = on(), s = useSiteUi.getState();
      if (!where) return;
      const sel = d.elements.filter((x) => s.sel.includes(x.id));
      const mod = e.ctrlKey || e.metaKey;
      if ((e.key === 'Delete' || (e.key === 'Backspace' && s.tool.t === 'select')) && sel.length) {
        e.preventDefault();
        setData((dd) => ({ ...dd, elements: dd.elements.filter((x) => !s.sel.includes(x.id)) }));
        s.select([]);
      } else if (mod && e.key.toLowerCase() === 'd' && sel.length) {
        e.preventDefault();
        const off = Math.max(d.grid.size, 1000);
        const copies = sel.map((x) => ({ ...translateEl(x, v2(off, -off)), id: uid() }));
        setData((dd) => ({ ...dd, elements: [...dd.elements, ...copies] }));
        s.select(copies.map((c) => c.id));
      } else if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        const locked = new Set(d.layers.filter((l) => l.locked || !l.visible).map((l) => l.id));
        s.select(d.elements.filter((x) => !locked.has(x.layer)).map((x) => x.id));
      } else if (!mod && e.key.toLowerCase() === 'r' && sel.length) {
        e.preventDefault();
        const c = selectionCenter(sel);
        const deg = e.shiftKey ? -15 : 15;
        const map = new Map(sel.map((x) => [x.id, rotateEl(x, deg, c)]));
        setData((dd) => ({ ...dd, elements: dd.elements.map((x) => map.get(x.id) ?? x) }));
      } else if (e.key.startsWith('Arrow') && sel.length && where === 'plan') {
        e.preventDefault();
        const g = (d.grid.size || 100) * (e.shiftKey ? 10 : 1);
        const dv = e.key === 'ArrowLeft' ? v2(-g, 0) : e.key === 'ArrowRight' ? v2(g, 0) : e.key === 'ArrowUp' ? v2(0, g) : v2(0, -g);
        const map = new Map(sel.map((x) => [x.id, translateEl(x, dv)]));
        setData((dd) => ({ ...dd, elements: dd.elements.map((x) => map.get(x.id) ?? x) }));
      } else if (!mod && e.key.toLowerCase() === 'v') s.setTool({ t: 'select' });
      else if (!mod && where === 'plan' && e.key.toLowerCase() === 'm') s.setTool({ t: 'measure', kind: 'dist' });
      else if (e.key === '?') onHelp();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
}
