// Creating empty building data and bringing stored or imported building data up to the current schema.
// Migration only adds missing fields with safe defaults; it never changes a value the user entered.

import { cleanLight } from './light';
import { v2, type Vec2 } from '../geometry/vec';
import { repairSinks } from './place';
import { cleanFilm } from '../film/data';
import { cleanMeasures } from '../measure/model';

const ROOF_FORM_IDS = new Set(['flat', 'shed', 'gable', 'hip', 'pyramid', 'spire', 'cone', 'dome', 'vault', 'multi', 'butterfly', 'free']);
import { BUILD_LABELS, BUILDING_SCHEMA, RAIL_LABELS, YARD, type BuildingData, type Level, type RailDesign, type RailKind, type SheetInfo, type StairRail, type WallZone } from './types';
import { isOpeningKind } from './openings';
import { COVE_LIMITS, NEW_COVE } from './cove61';
import { cleanAround } from './around61';
import { cleanElements } from '../site/migrate';

export const emptyBInfo = (): SheetInfo => ({ projectTitle: '', student: '', course: '', lecturer: '', institution: '', date: '', sheetNo: '' });

/** Default sizes for a new level. They are ordinary editable defaults, shown in the level panel. */
export const newLevel = (id: string, name = 'קומת קרקע', elevation = 0, kind: Level['kind'] = 'ground'): Level => ({
  id, name, kind, elevation, ceilingHeight: 2700, slabThickness: 250, autoFloor: true, autoCeiling: true, background: null, bgOrigin: v2(0, 0), bgLocked: false,
});

export function emptyBuilding(levelId: string): BuildingData {
  return {
    schema: BUILDING_SCHEMA,
    levels: [newLevel(levelId)],
    walls: [], openings: [], rooms: [], slabs: [], stairs: [], roofs: [], furniture: [], columns: [], beams: [], annotations: [],
    sections: [], sheets: [], info: emptyBInfo(), lot: [], groundLevel: 0, renovation: false, drawPhase: 'new',
    grid: { size: 100, show: true, snap: true }, north: 0,
  };
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const isVec = (x: unknown): x is Vec2 => isObj(x) && isNum(x.x) && isNum(x.y);
const isPts = (x: unknown): x is Vec2[] => Array.isArray(x) && x.every(isVec);
const phase = (x: unknown) => (x === 'existing' || x === 'demolish' || x === 'new' ? x : 'new');

export class BuildingDataError extends Error {}

// ---------------------------------------------------------------- 4.0 fields (all optional)

const SHAPES = new Set(['rect', 'arch', 'segment', 'pointed', 'ellipse', 'round', 'oval']);
const VARIANTS = new Set(['passage', 'barn', 'protected', 'deco', 'grid', 'niche', 'metal', 'pivot']);
const GLASS_KINDS = new Set(['clear', 'frosted', 'tinted', 'textured', 'colored', 'reflective']);
const SCREEN_KINDS = new Set(['fixed', 'sliding', 'pleated', 'roller']);
const isStr = (x: unknown): x is string => typeof x === 'string';

/** A finish with its 4.0 fields checked: fields of the wrong type are dropped, the 3.0 fields are kept as they are. */
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const hex = (x: unknown, fallback: string) => (isStr(x) && HEX.test(x) ? x : fallback);

export function cleanFinish<T extends { material: string; color: string }>(f: unknown, fallback: T): T {
  if (!isObj(f) || !isStr(f.material) || !isStr(f.color)) return fallback;
  const out: Record<string, unknown> = { ...f };
  if (!HEX.test(f.color)) out.color = fallback.color;
  for (const k of ['tw', 'th', 'tileW', 'tileH', 'angle', 'groutW', 'rough', 'metal', 'opacity', 'ox', 'oy']) if (k in out && !isNum(out[k])) delete out[k];
  // A size of 0 means "no pattern" (3.0 floors of concrete keep tileW: 0); only negative sizes are dropped.
  for (const k of ['tw', 'th', 'tileW', 'tileH']) if (k in out && (out[k] as number) < 0) delete out[k];
  for (const k of ['color2', 'grout', 'img', 'layout']) if (k in out && !isStr(out[k])) delete out[k];
  for (const k of ['color2', 'grout']) if (k in out && !HEX.test(out[k] as string)) delete out[k];
  if ('v' in out && out.v !== 4) delete out.v;
  return out as T;
}

function clean4<T extends Record<string, unknown>>(x: T): T {
  const o: Record<string, unknown> = x;
  if ('locked' in o && typeof o.locked !== 'boolean') delete o.locked;
  if ('hidden' in o && typeof o.hidden !== 'boolean') delete o.hidden;
  if ('layer' in o && !isStr(o.layer)) delete o.layer;
  return x;
}

const RAILS = new Set(Object.keys(RAIL_LABELS)), BUILDS = new Set(Object.keys(BUILD_LABELS));
/** Heights a railing may have, mm. */
export const RAIL_HEIGHT = [200, 2500] as const;
const within = (x: unknown, lo: number, hi: number) => (isNum(x) ? Math.max(lo, Math.min(hi, x)) : null);

/** 6.1: a railing with only valid values, or null. */
function cleanRail(r: unknown): RailDesign | null {
  if (!isObj(r) || !isStr(r.kind) || !RAILS.has(r.kind)) return null;
  const fin = (k: string, material: string, color: string) => (isObj(r[k]) ? { [k]: cleanFinish(r[k], { material, color }) } : {});
  return {
    kind: r.kind as RailKind, h: within(r.h, ...RAIL_HEIGHT) ?? 1050, grip: r.grip === 'flat' || r.grip === 'none' ? r.grip : 'round',
    ...fin('gripFin', 'fw-oak', '#c8a878'), ...fin('metalFin', 'steel-black', '#2f3134'), ...fin('wallFin', 'plaster', '#f1eee8'), ...(isStr(r.tint) && HEX.test(r.tint) ? { tint: r.tint } : {}),
  };
}

/** 6.1 fields of a stair: kept only when valid. */
function cleanStair(s: BuildingData['stairs'][number]): BuildingData['stairs'][number] {
  if ('form' in s && s.form !== 'curved' && s.form !== 'spiral') delete s.form;
  for (const [k, lo, hi] of [['sweep', 20, 1440], ['radius', 20, 20000], ['tread', 10, 400]] as const) if (k in s) { const v = within(s[k], lo, hi); if (v === null) delete s[k]; else s[k] = v; }
  if ('build' in s && !BUILDS.has(s.build as string)) delete s.build;
  for (const k of ['closed', 'cutLine'] as const) if (k in s && typeof s[k] !== 'boolean') delete s[k];
  for (const k of ['treadFin', 'bodyFin'] as const) if (k in s) { if (isObj(s[k])) s[k] = cleanFinish(s[k], { material: 'stone', color: '#cfc8bb' }); else delete s[k]; }
  if ('led' in s) { if (isObj(s.led)) s.led = cleanLight(s.led); else delete s.led; }
  if ('rail' in s) {
    const r = s.rail as unknown as Record<string, unknown>, c = cleanRail(r);
    if (c) s.rail = { ...c, sides: isStr(r.sides) && ['left', 'right', 'both', 'none'].includes(r.sides) ? (r.sides as StairRail['sides']) : 'auto', top: r.top !== false, ...(r.wall === true ? { wall: true } : {}) }; else delete s.rail;
  }
  return s;
}

/** Accepts building data from storage or a file. Throws BuildingDataError for data from a newer version. */
export function migrateBuilding(raw: unknown, newId: () => string): { data: BuildingData; dropped: number } {
  const lid = newId();
  const base = emptyBuilding(lid);
  if (!isObj(raw)) return { data: base, dropped: 0 };
  const schema = isNum(raw.schema) ? raw.schema : 0;
  if (schema > BUILDING_SCHEMA) throw new BuildingDataError('הפרויקט נוצר בגרסה חדשה יותר של האפליקציה.');
  let dropped = 0;
  const keep = <T>(arr: unknown, ok: (x: Record<string, unknown>) => boolean, fix: (x: Record<string, unknown>) => T): T[] => {
    const out: T[] = [];
    for (const x of Array.isArray(arr) ? arr : []) { if (isObj(x) && typeof x.id === 'string' && ok(x)) out.push(fix(x)); else dropped++; }
    return out;
  };
  const levels = keep(raw.levels, (x) => isNum(x.elevation), (x) => ({ ...newLevel(String(x.id)), ...(x as object), bgOrigin: isVec(x.bgOrigin) ? x.bgOrigin : v2(0, 0) }) as Level);
  if (!levels.length) levels.push(base.levels[0]);
  const lids = new Set(levels.map((l) => l.id));
  const onLevel = (x: Record<string, unknown>) => typeof x.levelId === 'string' && lids.has(x.levelId);
  const paint = () => ({ material: 'paint', color: '#f4f1ea' });
  const walls = keep(raw.walls, (x) => onLevel(x) && isVec(x.a) && isVec(x.b) && isNum(x.thickness), (x) => {
    const w = clean4({ kind: 'interior', height: null, core: '#d9d6cf', left: paint(), right: paint(), ...(x as object), phase: phase(x.phase) }) as BuildingData['walls'][number];
    w.left = cleanFinish(w.left, paint());
    w.right = cleanFinish(w.right, paint());
    if ('zones' in w) {
      const zs = Array.isArray(w.zones) ? w.zones.filter((z) => isObj(z) && isStr(z.id) && (z.side === 'L' || z.side === 'R') && isNum(z.z0) && isObj(z.finish)) : [];
      if (zs.length) w.zones = zs.map((z) => {
        const out: Record<string, unknown> = { ...z, s0: isNum(z.s0) ? z.s0 : null, s1: isNum(z.s1) ? z.s1 : null, z1: isNum(z.z1) ? z.z1 : null, finish: cleanFinish(z.finish, paint()) };
        // 5.0 room zones: a room id and the flag, or neither.
        if (!(isStr(z.room) && z.seg === true)) { delete out.room; delete out.seg; }
        return out as unknown as WallZone;
      });
      else delete w.zones;
    }
    return w;
  });
  const wids = new Set(walls.map((w) => w.id));
  const data: BuildingData = {
    ...base,
    ...(raw as Partial<BuildingData>),
    schema: BUILDING_SCHEMA,
    levels,
    walls,
    openings: keep(raw.openings, (x) => typeof x.wallId === 'string' && wids.has(x.wallId) && isOpeningKind(x.kind) && isNum(x.pos) && isNum(x.width) && isNum(x.height), (x) => {
      const o = clean4({ sill: 0, side: 'L', hinge: 'start', color: '#f5f5f2', material: 'wood', ...(x as object), phase: phase(x.phase) }) as BuildingData['openings'][number];
      if ('shape' in o && !SHAPES.has(o.shape as string)) delete o.shape;
      if ('variant' in o && !VARIANTS.has(o.variant as string)) delete o.variant;
      for (const k of ['rise', 'depth'] as const) if (k in o && !isNum(o[k])) delete o[k];
      // 6.0 fields: kept only when valid.
      if ('glassType' in o && !GLASS_KINDS.has(o.glassType as string)) delete o.glassType;
      if ('screen' in o && !SCREEN_KINDS.has(o.screen as string)) delete o.screen;
      for (const k of ['screenClosed', 'divV', 'divH', 'frameW', 'leaves'] as const) if (k in o && !isNum(o[k])) delete o[k];
      if ('fold' in o && typeof o.fold !== 'boolean') delete o.fold;
      // 6.1: pocket doors, how far a door stands open, and the leaf.
      if ('pocket' in o && o.pocket !== 'single' && o.pocket !== 'double') delete o.pocket;
      if ('open' in o) { if (isNum(o.open)) o.open = Math.max(0, Math.min(1, o.open)); else delete o.open; }
      if ('leafGlass' in o && typeof o.leafGlass !== 'boolean') delete o.leafGlass;
      if ('leafFin' in o) { if (isObj(o.leafFin)) o.leafFin = cleanFinish(o.leafFin, { material: 'paint', color: isStr(o.leaf) ? o.leaf : '#f5f5f2' }); else delete o.leafFin; }
      return o;
    }),
    rooms: keep(raw.rooms, (x) => onLevel(x) && isVec(x.seed), (x) => {
      const ff = { material: 'porcelain', color: '#d6d2ca', tileW: 600, tileH: 600, angle: 0 };
      const r = clean4({ name: 'חדר', mode: 'auto', state: 'all', showArea: true, floor: ff, ...(x as object), pts: isPts(x.pts) ? x.pts : [] as Vec2[] }) as BuildingData['rooms'][number];
      r.floor = cleanFinish(r.floor, ff);
      if ('ceiling' in r) {
        const c = r.ceiling as unknown;
        if (isObj(c) && isObj(c.finish)) r.ceiling = { drop: 0, beams: 0, beamW: 150, beamH: 200, beamDir: 0, beamColor: '#8a6a4a', ...c, finish: cleanFinish(c.finish, { material: 'paint', color: '#f7f6f2' }) } as NonNullable<typeof r.ceiling>;
        else delete r.ceiling;
        // 6.1: hidden light.
        if (r.ceiling && 'cove' in r.ceiling) {
          const q = r.ceiling.cove as unknown, lim = (v: unknown, [a, b]: readonly [number, number], or: number) => (isNum(v) ? Math.max(a, Math.min(b, v)) : or);
          if (isObj(q) && (q.kind === 'border' || q.kind === 'island')) { const n = NEW_COVE[q.kind]; r.ceiling.cove = { kind: q.kind, band: lim(q.band, COVE_LIMITS.band, n.band), depth: lim(q.depth, COVE_LIMITS.depth, n.depth), ...cleanLight(q) }; } else delete r.ceiling.cove;
        }
      }
      if ('safeRoom' in r && typeof r.safeRoom !== 'boolean') delete r.safeRoom;
      return r;
    }),
    slabs: keep(raw.slabs, (x) => onLevel(x) && isPts(x.pts), (x) => {
      const s = { kind: 'floor', thickness: 200, top: 0, railing: 0, color: '#d9d6cf', material: 'concrete', ...(x as object), phase: phase(x.phase) } as BuildingData['slabs'][number];
      if ('rail' in s) { const r = cleanRail(s.rail); if (r) s.rail = r; else delete s.rail; }
      return s;
    }),
    stairs: keep(raw.stairs, (x) => onLevel(x) && isVec(x.p), (x) => cleanStair({ shape: 'straight', rot: 0, width: 1000, rise: 2950, risers: 17, going: 280, landing: 1000, gap: 100, turn: 'left', cutUpper: true, color: '#cfc8bb', material: 'stone', ...(x as object), phase: phase(x.phase) } as BuildingData['stairs'][number])),
    roofs: keep(raw.roofs, (x) => onLevel(x) && isPts(x.pts), (x) => {
      const r = { shape: 'flat', base: 2700, thickness: 250, slope: 25, overhang: 0, parapet: 0, gableWalls: true, color: '#8f8a83', material: 'concrete', ...(x as object), phase: phase(x.phase) } as BuildingData['roofs'][number];
      // 5.0 roof fields: kept only when valid.
      if ('form' in r && !ROOF_FORM_IDS.has(r.form as string)) delete r.form;
      for (const k of ['rise', 'radius'] as const) if (k in r && r[k] !== null && !isNum(r[k])) delete r[k];
      if ('peaks' in r && !isNum(r.peaks)) delete r.peaks;
      if ('corners' in r && !(Array.isArray(r.corners) && r.corners.length === 4 && r.corners.every(isNum))) delete r.corners;
      if ('finish' in r) { if (isObj(r.finish)) r.finish = cleanFinish(r.finish, { material: 'concrete', color: r.color }); else delete r.finish; }
      // 6.1: curve, flat sides, open dome, under side, windows and glass.
      if ('profile' in r && !['round', 'pointed', 'parabola', 'bell'].includes(r.profile as string)) delete r.profile;
      if ('sides' in r && !isNum(r.sides)) delete r.sides;
      if ('openBelow' in r && typeof r.openBelow !== 'boolean') delete r.openBelow;
      if ('walls' in r && typeof r.walls !== 'boolean') delete r.walls;
      if ('under' in r) { if (isObj(r.under)) r.under = cleanFinish(r.under, { material: 'plaster', color: '#f4f2ec' }); else delete r.under; }
      if ('windows' in r) {
        const ws = keep(r.windows, (x) => isNum(x.x) && isNum(x.y) && isNum(x.w) && isNum(x.h) && ['window', 'fixed', 'bubble'].includes(x.kind as string), (x) => ({
          id: String(x.id), kind: x.kind, x: clamp01(x.x as number), y: clamp01(x.y as number), w: Math.max(200, Math.min(12000, x.w as number)), h: Math.max(200, Math.min(12000, x.h as number)), color: hex(x.color, '#e9eaeb'),
          ...(x.round === true ? { round: true } : {}), ...(isStr(x.glassType) ? { glassType: x.glassType } : {}), ...(isStr(x.tint) && HEX.test(x.tint) ? { tint: x.tint } : {}), ...(isNum(x.open) ? { open: clamp01(x.open) } : {}),
        }) as NonNullable<BuildingData['roofs'][number]['windows']>[number]);
        if (ws.length) r.windows = ws; else delete r.windows;
      }
      if ('glass' in r) {
        const g = r.glass as unknown;
        if (isObj(g) && ['all', 'middle', 'side1', 'side2', 'end1', 'end2'].includes(g.part as string))
          r.glass = { part: g.part as 'all', share: isNum(g.share) ? Math.max(0.05, Math.min(1, g.share)) : 0.5, ...(isStr(g.type) ? { type: g.type } : {}), ...(isStr(g.tint) && HEX.test(g.tint) ? { tint: g.tint } : {}), bar: hex(g.bar, '#e9eaeb'), barW: isNum(g.barW) ? Math.max(20, Math.min(300, g.barW)) : 60, stepA: isNum(g.stepA) ? Math.max(300, g.stepA) : 1200, stepB: isNum(g.stepB) ? Math.max(300, g.stepB) : 1500 };
        else delete r.glass;
      }
      return r;
    }),
    furniture: keep(raw.furniture, (x) => onLevel(x) && isVec(x.p) && typeof x.kind === 'string', (x) => {
      const f = clean4({ name: '', rot: 0, w: 500, d: 500, h: 500, elev: 0, color: '#999999', color2: '#777777', material: 'paint', ...(x as object), phase: phase(x.phase) }) as BuildingData['furniture'][number];
      if ('mats' in f && !(Array.isArray(f.mats) && f.mats.every((m) => m === null || isStr(m)))) delete f.mats;
      if (!isStr(f.color) || !HEX.test(f.color)) f.color = '#999999';
      if (!isStr(f.color2) || !HEX.test(f.color2)) f.color2 = '#777777';
      if ('color3' in f && !(isStr(f.color3) && HEX.test(f.color3))) delete f.color3;
      if ('light' in f) { const l = f.light as unknown; if (isObj(l)) f.light = cleanLight(l); else delete f.light; }
      // 6.1: the design of the item. An unknown one is kept (it may come from a later version) and drawn by the item's kind.
      if ('model' in f && !(isStr(f.model) && /^[a-z0-9-]{1,40}$/.test(f.model))) delete f.model;
      if ('flip' in f && f.flip !== true) delete f.flip;
      if ('fins' in f) {
        // 5.0: full finishes of the slots (a wrong entry becomes null: the slot keeps its material's defaults).
        const l = f.fins as unknown;
        if (Array.isArray(l)) f.fins = l.slice(0, 6).map((x) => (isObj(x) && isStr(x.material) && isStr(x.color) ? cleanFinish(x, { material: x.material, color: '#999999' }) : null)); else delete f.fins;
      }
      if ('opt' in f) {
        // 5.0: item options (numbers or short texts only).
        const o = f.opt as unknown;
        const ok = isObj(o) ? Object.entries(o).filter(([k, v]) => k.length <= 40 && (isNum(v) || (isStr(v) && v.length <= 40))) : [];
        if (ok.length) f.opt = Object.fromEntries(ok) as Record<string, number | string>; else delete f.opt;
      }
      return f;
    }),
    columns: keep(raw.columns, (x) => onLevel(x) && isVec(x.p), (x) => ({ w: 300, d: 300, round: false, rot: 0, height: null, color: '#cfcac0', ...(x as object), phase: phase(x.phase) }) as BuildingData['columns'][number]),
    beams: keep(raw.beams, (x) => onLevel(x) && isVec(x.a) && isVec(x.b), (x) => ({ w: 200, h: 400, color: '#cfcac0', ...(x as object), phase: phase(x.phase) }) as BuildingData['beams'][number]),
    annotations: keep(raw.annotations, (x) => onLevel(x) && (x.type === 'dim' ? isVec(x.a) && isVec(x.b) : x.type === 'text' && isVec(x.p)), (x) => x as unknown as BuildingData['annotations'][number]),
    sections: keep(raw.sections, (x) => isVec(x.a) && isVec(x.b), (x) => ({ mode: 'section', side: 1, depth: 20000, showDims: true, showLevels: true, showFurniture: true, label: 'A', ...(x as object) }) as BuildingData['sections'][number]),
    sheets: keep(raw.sheets, (x) => Array.isArray(x.items), (x) => x as unknown as BuildingData['sheets'][number]),
    info: { ...base.info, ...(isObj(raw.info) ? raw.info : {}) },
    lot: isPts(raw.lot) ? raw.lot : [],
    groundLevel: isNum(raw.groundLevel) ? raw.groundLevel : 0,
    renovation: raw.renovation === true,
    drawPhase: phase(raw.drawPhase),
    grid: { ...base.grid, ...(isObj(raw.grid) ? raw.grid : {}) },
    north: isNum(raw.north) ? raw.north : 0,
  };
  // 4.0 collections: kept only when valid; absent in projects from 3.0.
  if ('floorZones' in raw) {
    const fz = keep(raw.floorZones, (x) => onLevel(x) && isPts(x.pts) && isObj(x.floor), (x) => clean4({ name: 'אזור רצפה', ...(x as object), floor: cleanFinish(x.floor, { material: 'porcelain', color: '#d6d2ca', tileW: 600, tileH: 600, angle: 0 }) }) as NonNullable<BuildingData['floorZones']>[number]);
    if (fz.length) data.floorZones = fz; else delete data.floorZones;
  }
  if ('layers' in raw) {
    const ls = keep(raw.layers, (x) => isStr(x.name), (x) => ({ id: String(x.id), name: String(x.name), visible: x.visible !== false, locked: x.locked === true }));
    if (ls.length) data.layers = ls; else delete data.layers;
  }
  if ('images' in raw) {
    const im = keep(raw.images, (x) => isStr(x.dataUrl) && /^data:image\/(png|jpeg|webp);base64,/.test(x.dataUrl), (x) => ({ id: String(x.id), name: isStr(x.name) ? x.name : 'תמונה', dataUrl: String(x.dataUrl), w: isNum(x.w) ? x.w : 0, h: isNum(x.h) ? x.h : 0 }));
    if (im.length) data.images = im; else delete data.images;
  }
  // 6.0: view settings, saved cameras, the plan image under the drawing and design alternatives (all optional).
  if ('viz' in raw) { const v = cleanViz(raw.viz); if (v) data.viz = v; else delete data.viz; }
  if ('cameras' in raw) { const cs = cleanCameras(raw.cameras); if (cs.length) data.cameras = cs; else delete data.cameras; }
  if ('film' in raw) { const f = cleanFilm(raw.film); if (f) data.film = f; else delete data.film; }
  if ('underlay' in raw) {
    const u = raw.underlay;
    if (isObj(u) && isStr(u.imageId) && isStr(u.levelId) && isNum(u.x) && isNum(u.y) && isNum(u.scale) && u.scale > 0)
      data.underlay = { imageId: u.imageId, levelId: u.levelId, x: u.x, y: u.y, scale: u.scale, rot: isNum(u.rot) ? u.rot : 0, opacity: isNum(u.opacity) ? Math.max(0.05, Math.min(1, u.opacity)) : 0.5, locked: u.locked === true, visible: u.visible !== false, calibrated: u.calibrated === true };
    else delete data.underlay;
  }
  if ('alternatives' in raw) {
    const al = keep(raw.alternatives, (x) => isStr(x.name) && isObj(x.data), (x) => x as unknown as NonNullable<BuildingData['alternatives']>[number]);
    if (al.length) data.alternatives = al; else delete data.alternatives;
  }
  // 6.1: the unit of lengths, measurements and which dimensions are shown.
  if ('units' in raw && raw.units !== 'cm' && raw.units !== 'm') delete data.units;
  if ('measures' in raw) {
    const secs = new Set(data.sections.map((x) => x.id));
    const ms = cleanMeasures(raw.measures, (x) => (x.sectionId !== undefined ? secs.has(x.sectionId) : x.levelId === YARD || lids.has(x.levelId)));
    if (ms?.length) data.measures = ms; else delete data.measures;
  }
  if ('measureView' in raw) {
    const v = raw.measureView, on = isObj(v) ? (['hide', 'outer', 'chain', 'rooms', 'plot'] as const).filter((k) => v[k] === true) : [];
    if (on.length) data.measureView = Object.fromEntries(on.map((k) => [k, true])); else delete data.measureView;
  }
  // 6.1: the neighbourhood around the house, and what was drawn outside it.
  if ('around' in raw) { const a = cleanAround(raw.around); if (a) data.around = a; else delete data.around; }
  if ('yard' in raw) { const y = cleanElements(raw.yard).elements; if (y.length) data.yard = y; else delete data.yard; }
  for (const list of [data.slabs, data.stairs, data.roofs, data.columns, data.beams, data.annotations] as unknown as Record<string, unknown>[][]) for (const x of list) clean4(x);
  repairSinks(data);
  return { data, dropped };
}

/** 6.0: view settings of a project (building or site): plain values only. */
export function cleanViz(v: unknown): BuildingData['viz'] | undefined {
  if (!isObj(v)) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) if ((isNum(x) || (isStr(x) && x.length <= 40) || typeof x === 'boolean') && k.length <= 30) out[k] = x;
  return out as BuildingData['viz'];
}

/** 6.0: saved cameras of a project (building or site): position and target as three numbers, a sane lens. */
export function cleanCameras(raw: unknown): NonNullable<BuildingData['cameras']> {
  const tri = (x: unknown): x is [number, number, number] => Array.isArray(x) && x.length === 3 && x.every(isNum);
  const out: NonNullable<BuildingData['cameras']> = [];
  for (const x of Array.isArray(raw) ? raw : []) {
    if (!isObj(x) || typeof x.id !== 'string' || !tri(x.pos) || !tri(x.target)) continue;
    const cam: Record<string, unknown> = { ...x, id: String(x.id), name: isStr(x.name) ? x.name : 'מבט', fov: isNum(x.fov) ? Math.max(10, Math.min(120, x.fov)) : 50 };
    // 6.1: what the photo mode keeps with a view.
    for (const [k, lo, hi] of [['focus', 0.1, 500], ['blur', 0, 2], ['exposure', -3, 3], ['contrast', -1, 1], ['warmth', -1, 1]] as const) if (k in cam) { if (isNum(cam[k])) cam[k] = Math.max(lo, Math.min(hi, cam[k])); else delete cam[k]; }
    if ('upright' in cam && cam.upright !== true) delete cam.upright;
    if ('aspect' in cam && !(isStr(cam.aspect) && cam.aspect.length <= 12)) delete cam.aspect;
    if ('open' in cam && cam.open !== 'open' && cam.open !== 'bare') delete cam.open;
    if ('upTo' in cam && !(isStr(cam.upTo) && cam.upTo.length <= 60)) delete cam.upTo;
    if ('pic' in cam && !(isStr(cam.pic) && cam.pic.length <= 40_000 && /^data:image\/(webp|jpeg|png);base64,[\w+/=]+$/.test(cam.pic))) delete cam.pic;
    out.push(cam as unknown as NonNullable<BuildingData['cameras']>[number]);
  }
  return out;
}
