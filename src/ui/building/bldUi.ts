// Interface state of the building editor (not saved in the project): tab, level, tool, selection, view state.

import { create } from 'zustand';
import type { OpeningKind, SlabKind, ViewState } from '../../building/types';
import type { SurfRef } from '../../building/surfaces';
import type { MeasureKind } from '../../measure/model';

/** 'yard' (6.1): the garden and the plot around the house. */
export type BTab = 'plan' | '3d' | 'yard' | 'sections' | 'tables' | 'sheets';

export type BTool =
  | { t: 'select' }
  | { t: 'wall' }
  | { t: 'room' }
  | { t: 'roomPoly' }
  | { t: 'opening'; kind: OpeningKind; preset?: string }
  /** 4.0: a part of a floor with its own finish. */
  | { t: 'floorZone' }
  /** model: the design that the new item gets (6.1). */
  | { t: 'furniture'; kind: string; model?: string }
  | { t: 'stair' }
  | { t: 'column' }
  | { t: 'beam' }
  | { t: 'slab'; kind: SlabKind }
  | { t: 'roof' }
  | { t: 'lot' }
  | { t: 'text' }
  /** 6.1: saved measurements (they replace the separate dimension and quick measuring tools). */
  | { t: 'measure'; kind: MeasureKind }
  | { t: 'section' }
  | { t: 'calibrate' };

/** Settings that new elements get (the tool panel edits them). Sizes in mm. */
export interface Presets {
  wallThickness: number;
  wallHeight: number | null;
  wallKind: 'exterior' | 'interior' | 'partition';
  openW: number | null;
  openH: number | null;
  openSill: number | null;
  furnRot: number;
  roomName: string;
}

interface BldUi {
  projectId: string | null;
  tab: BTab;
  levelId: string | null;
  tool: BTool;
  sel: string[];
  /** 5.0: wall surfaces chosen for design (a side of a wall, or a room's part of it), with the walls in sel. */
  surf: SurfRef[];
  state: ViewState;
  advanced: boolean;
  split: boolean;
  ghost: boolean;
  panelOpen: boolean;
  presets: Presets;
  /** Element to show (from the warnings list). */
  focus: string | null;
  /** Section shown in the sections tab. */
  selSection: string | null;
  /** 6.1: the roof window being edited (of the selected roof). */
  roofWin: string | null;
  /** 6.1: a measurement is being drawn on the section beside the plan (its keys are not for the plan). */
  measuring: 'section' | null;
  reset(projectId: string, levelId: string, renovation: boolean): void;
  setTool(t: BTool): void;
  select(ids: string[], surf?: SurfRef[]): void;
}

const ADV_KEY = 'archicut-building-advanced';
const readAdv = () => { try { return localStorage.getItem(ADV_KEY) === '1'; } catch { return false; } };

export const useBldUi = create<BldUi>((set, get) => ({
  projectId: null,
  tab: 'plan',
  levelId: null,
  tool: { t: 'select' },
  sel: [],
  surf: [],
  state: 'proposed',
  advanced: readAdv(),
  split: false,
  ghost: true,
  panelOpen: typeof window === 'undefined' || window.innerWidth >= 600,
  presets: { wallThickness: 200, wallHeight: null, wallKind: 'exterior', openW: null, openH: null, openSill: null, furnRot: 0, roomName: '' },
  focus: null,
  selSection: null,
  roofWin: null,
  measuring: null,
  reset(projectId, levelId, renovation) {
    if (get().projectId === projectId) return;
    set({ projectId, tab: 'plan', levelId, tool: { t: 'select' }, sel: [], surf: [], state: renovation ? 'compare' : 'proposed', focus: null, selSection: null, roofWin: null });
  },
  setTool(t) { set({ tool: t, ...(t.t !== 'select' ? { sel: [], surf: [] } : {}) }); },
  select(ids, surf) { set({ sel: ids, surf: surf ?? get().surf.filter((r) => ids.includes(r.wallId)) }); },
}));

export function setBldAdvanced(v: boolean) {
  useBldUi.setState({ advanced: v });
  try { localStorage.setItem(ADV_KEY, v ? '1' : '0'); } catch { /* private mode */ }
}
