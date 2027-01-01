// Interface state of the site editor (not saved in the project): tool, selection, mode.

import { create } from 'zustand';
import type { Vec2 } from '../../geometry/vec';
import type { MeasureKind } from '../../measure/model';

export type SiteTab = 'plan' | '3d' | 'topo' | 'sections' | 'sheets';

export type SiteTool =
  | { t: 'select' }
  | { t: 'place'; kind: string }
  /** kind (6.1): a measurement that is kept with the drawing; without it, the slope between two points is only shown. */
  | { t: 'measure'; kind?: MeasureKind }
  | { t: 'hpoint' }
  | { t: 'mound' }
  | { t: 'section' }
  | { t: 'calibrate' };

export interface MeasureResult { a: Vec2; b: Vec2 }

interface SiteUi {
  /** Phone and tablet: the side panel can be folded to give the drawing more room. */
  panelOpen: boolean;
  projectId: string | null;
  tab: SiteTab;
  tool: SiteTool;
  sel: string[];
  /** 6.1: the measurement that is chosen. */
  selM: string | null;
  selHp: string | null;
  selMound: string | null;
  selSection: string | null;
  advanced: boolean;
  areaMode: 'polygon' | 'rect';
  curved: boolean;
  split: boolean;
  measure: MeasureResult | null;
  /** 6.0: plants a scatter would add (shown on the plan while the scatter panel is open). */
  scatterPreview: { p: Vec2; r: number }[] | null;
  reset(projectId: string): void;
  setTool(t: SiteTool): void;
  select(ids: string[]): void;
  selectMeasure(id: string | null): void;
}

const ADV_KEY = 'archicut-site-advanced';
const readAdv = () => { try { return localStorage.getItem(ADV_KEY) === '1'; } catch { return false; } };

export const useSiteUi = create<SiteUi>((set, get) => ({
  projectId: null,
  tab: 'plan',
  tool: { t: 'select' },
  sel: [],
  selM: null,
  selHp: null,
  selMound: null,
  selSection: null,
  advanced: readAdv(),
  areaMode: 'polygon',
  curved: false,
  split: false,
  // On a phone the drawing starts with the whole screen; the panel opens with one tap.
  panelOpen: typeof window === 'undefined' || window.innerWidth >= 600,
  measure: null,
  scatterPreview: null,
  reset(projectId) {
    if (get().projectId === projectId) return;
    set({ projectId, tab: 'plan', tool: { t: 'select' }, sel: [], selM: null, selHp: null, selMound: null, selSection: null, measure: null, scatterPreview: null });
  },
  setTool(t) { set({ tool: t, measure: null, selM: null, ...(t.t !== 'select' ? { sel: [], selHp: null, selMound: null } : {}) }); },
  select(ids) { set({ sel: ids, selM: null, selHp: null, selMound: null }); },
  selectMeasure(id) { set({ selM: id, sel: [], selHp: null, selMound: null }); },
}));

export function setAdvanced(v: boolean) {
  useSiteUi.setState({ advanced: v });
  try { localStorage.setItem(ADV_KEY, v ? '1' : '0'); } catch { /* private mode */ }
}
