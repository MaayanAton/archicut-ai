// Creating empty site data and bringing older or incomplete site data up to the current schema.
// Migration only adds missing fields with safe defaults; it never changes a value the user entered.

import { cleanAround } from '../building/around61';
import { cleanLight } from '../building/light';
import { v2 } from '../geometry/vec';
import { DEFAULT_LAYERS, isKnownKind, lib } from './library';
import { SITE_SCHEMA, type SheetInfo, type SiteData, type SiteElement, type SiteLayer, type TerrainData } from './types';
import { cleanCameras, cleanViz } from '../building/migrate';
import { cleanFilm } from '../film/data';
import { cleanMeasures } from '../measure/model';

export const emptyInfo = (): SheetInfo => ({ projectTitle: '', student: '', course: '', lecturer: '', institution: '', date: '', sheetNo: '' });

export const emptyTerrain = (): TerrainData => ({ base: 0, points: [], mounds: [], contourStep: 250, showContours: true, showPoints: true });

export function emptySite(): SiteData {
  return {
    schema: SITE_SCHEMA,
    elements: [],
    layers: DEFAULT_LAYERS.map((l) => ({ ...l })),
    terrain: emptyTerrain(),
    sections: [],
    sheets: [],
    info: emptyInfo(),
    background: null,
    backgroundOrigin: v2(0, 0),
    grid: { size: 500, show: true, snap: true },
    snap: { points: true, lines: true },
    north: 0,
  };
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const isVec = (x: unknown) => isObj(x) && isNum(x.x) && isNum(x.y);

function validGeom(g: unknown): boolean {
  if (!isObj(g)) return false;
  if (g.type === 'point') return isVec(g.p);
  if (g.type === 'line' || g.type === 'area') return Array.isArray(g.pts) && g.pts.every(isVec);
  if (g.type === 'dim') return isVec(g.a) && isVec(g.b);
  return false;
}

export class SiteDataError extends Error {}

/** The elements of a site as they can be drawn; unreadable ones are left out and counted. */
export function cleanElements(raw: unknown, layers: SiteLayer[] = DEFAULT_LAYERS): { elements: SiteElement[]; dropped: number } {
  const elements: SiteElement[] = [];
  let dropped = 0;
  for (const e of Array.isArray(raw) ? raw : []) {
    if (!isObj(e) || typeof e.id !== 'string' || typeof e.kind !== 'string' || !validGeom(e.geom)) { dropped++; continue; }
    const L = lib(e.kind);
    const el = e as unknown as SiteElement;
    elements.push({
      ...el,
      layer: typeof el.layer === 'string' && layers.some((l) => l.id === el.layer) ? el.layer : L.layer,
      name: typeof el.name === 'string' ? el.name : '',
      params: { ...(isKnownKind(el.kind) ? L.params : {}), ...(isObj(el.params) ? el.params : {}) },
      elevMode: el.elevMode === 'absolute' ? 'absolute' : 'ground',
      elev: isNum(el.elev) ? el.elev : 0,
      color: typeof el.color === 'string' ? el.color : '#999999',
      material: (typeof el.material === 'string' ? el.material : L.material) as SiteElement['material'],
    });
    // 6.1: the setting of its light.
    if ('light' in e) { const last = elements[elements.length - 1]; if (isObj(e.light)) last.light = cleanLight(e.light); else delete last.light; }
  }
  return { elements, dropped };
}

/**
 * Accepts site data from storage or from an imported file and returns a complete, current SiteData.
 * Throws SiteDataError when the data is from a newer version. Unreadable elements are dropped and counted.
 */
export function migrateSite(raw: unknown): { data: SiteData; dropped: number } {
  const base = emptySite();
  if (!isObj(raw)) return { data: base, dropped: 0 };
  const schema = isNum(raw.schema) ? raw.schema : 0;
  if (schema > SITE_SCHEMA) throw new SiteDataError('הפרויקט נוצר בגרסה חדשה יותר של האפליקציה.');
  let dropped = 0;
  const layers: SiteLayer[] = Array.isArray(raw.layers) ? (raw.layers as SiteLayer[]).filter((l) => isObj(l) && typeof l.id === 'string') : base.layers;
  for (const l of DEFAULT_LAYERS) if (!layers.some((x) => x.id === l.id)) layers.push({ ...l });
  const { elements, dropped: lost } = cleanElements(raw.elements, layers);
  dropped += lost;
  const t = isObj(raw.terrain) ? raw.terrain : {};
  const terrain: TerrainData = {
    ...base.terrain,
    ...(t as Partial<TerrainData>),
    points: Array.isArray(t.points) ? (t.points as TerrainData['points']).filter((p) => isObj(p) && isVec(p.p) && isNum(p.z)) : [],
    mounds: Array.isArray(t.mounds) ? (t.mounds as TerrainData['mounds']).filter((m) => isObj(m) && isVec(m.c) && isNum(m.r) && isNum(m.h)) : [],
  };
  const data: SiteData = {
    ...base,
    ...(raw as Partial<SiteData>),
    schema: SITE_SCHEMA,
    elements,
    layers,
    terrain,
    sections: Array.isArray(raw.sections) ? (raw.sections as SiteData['sections']).filter((s) => isObj(s) && isVec(s.a) && isVec(s.b)) : [],
    sheets: Array.isArray(raw.sheets) ? (raw.sheets as SiteData['sheets']).filter((s) => isObj(s) && Array.isArray(s.items)) : [],
    info: { ...base.info, ...(isObj(raw.info) ? raw.info : {}) },
    grid: { ...base.grid, ...(isObj(raw.grid) ? raw.grid : {}) },
    snap: { ...base.snap, ...(isObj(raw.snap) ? raw.snap : {}) },
    backgroundOrigin: isVec(raw.backgroundOrigin) ? (raw.backgroundOrigin as SiteData['backgroundOrigin']) : base.backgroundOrigin,
    north: isNum(raw.north) ? raw.north : 0,
  };
  // 6.0: view settings and saved cameras of the 3D view (optional).
  if ('viz' in raw) { const v = cleanViz(raw.viz); if (v) data.viz = v; else delete data.viz; }
  if ('cameras' in raw) { const cs = cleanCameras(raw.cameras); if (cs.length) data.cameras = cs; else delete data.cameras; }
  if ('film' in raw) { const f = cleanFilm(raw.film); if (f) data.film = f; else delete data.film; }
  // 6.1: the unit of lengths, and measurements.
  if ('units' in raw && raw.units !== 'cm') delete data.units;
  if ('measures' in raw) {
    const secs = new Set(data.sections.map((s) => s.id)), ms = cleanMeasures(raw.measures, (x) => x.sectionId === undefined || secs.has(x.sectionId));
    if (ms?.length) data.measures = ms; else delete data.measures;
  }
  if ('measureView' in raw) { if (isObj(raw.measureView) && raw.measureView.hide === true) data.measureView = { hide: true }; else delete data.measureView; }
  if ('around' in raw) { const a = cleanAround(raw.around); if (a) data.around = { ...a, garden: false }; else delete data.around; }
  return { data, dropped };
}
