// 6.1 model lab (development only, served by `vite dev` at /lab2.html; not part of the built app). Scripts drive it from
// the browser: build a small building or a site from the app's own factories and look at it from any camera.
//   await lab.building(data, { pos, target, fov, w, h, q, hour, land, look, samples }) → JPEG data URL
//   await lab.site(data, { … }) → JPEG data URL
//   await lab.draw(data, { kind: 'plan' | 'south' | … | 'section', a, b }) → JPEG data URL of the drawing

import { REAL } from './land/trees';
import * as THREE from 'three';
import * as bFactories from '../building/factories';
import * as bMigrate from '../building/migrate';
import * as bOpenings from '../building/openings';
import * as bFurniture from '../building/furniture';
import * as bRoofs from '../building/roofs';
import * as bStairs from '../building/stairs';
import { STAIR_LOOKS } from '../building/stairTools';
import * as demo4 from '../building/demo4';
import * as demo6 from '../building/demo6';
import * as demo61 from '../building/demo61';
import * as templates6 from '../building/templates6';
import * as bThree from '../building/three';
import * as bModel from '../building/model';
import * as bPlan from '../building/render/plan';
import * as bSection from '../building/section';
import * as bViews from '../building/viewpoints';
import * as bSecDraw from '../building/render/section';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactElement, ReactNode } from 'react';
import type { ViewCtx } from '../drawing/viewport';
import * as sLibrary from '../site/library';
import * as sMigrate from '../site/migrate';
import * as sTemplates from '../site/templates6';
import * as sSection from '../site/section';
import * as sThree from '../site/three';
import * as sPlan from '../site/render/plan';
import * as sSecDraw from '../site/render/section';
import type { BuildingData, VizData } from '../building/types';
import * as bOut from '../building/render/outside';
import { outsideOf } from '../building/outside';
import { finalOutside, OutsideView } from './outside';
import { designsIn } from '../site/homeItems';
import { OPEN_AIR } from './light/rooms';
import { siteLamps } from './siteLamps';
import type { SiteData } from '../site/types';
import { VizEngine } from './engine';
import { darkLamps, finalObjects, lampDefs, modelsIn, roomsSource, solidObject, windowLights } from './buildingScene';
import * as designs from '../library/designs';
import { mat } from '../materials/catalog';
import { richFinish } from '../materials/finish';
import { linenReady } from '../library/cloth';
import { loadModel, loadModels, setViewLook } from '../library/store';
import { designGroup } from './models/design';
import { halfTable } from '../tracer/half';
import { rgb9e5 } from '../tracer/core';
import { holesOf, setGroundHoles } from './groundHoles';
import { QUALITY, type QualityMode } from './quality';
import type { LandscapeId } from './landscape';
import { setTextureQuality } from '../materials/three';
import { drawnFully, packSurfaces, setSurfaceDetail, surfaceStats } from '../surface/store';
import { hedgeMeshes, paintOf, plantMeshes, SITE_PLANTS, type PlantDetail, type PlantSize } from './plants/plants';
import { envOf, vizFrom } from '../ui/view3d/viz';
import { extractScene, sceneBytes } from '../tracer/extract';
import { renderSource, traceCamera, traceInput } from '../tracer/input';
import { develop, prepare, type Develop } from '../tracer/picture';
import { FINAL, type FinalLevel } from '../ui/view3d/proStore';
import { seenBy } from '../ui/view3d/proRun';
import { RenderJob, type Thread } from '../tracer/job';
import { loadWeights } from '../tracer/denoise';
import TraceWorker from '../tracer/worker?worker&inline';

export interface Shot {
  /** Any setting of the view (6.1: the sun by hand, lamps…). */
  viz?: VizData;
  pos?: [number, number, number]; target?: [number, number, number]; fov?: number; w?: number; h?: number;
  q?: QualityMode; hour?: number; day?: number; land?: LandscapeId; samples?: number; look?: 'v5' | 'v6'; detail?: boolean;
  roofs?: boolean; ceilings?: boolean; night?: boolean; interior?: boolean; /** 6.1: false: without the real light in the rooms. */ rooms?: boolean; /** Bring the models of the furniture first (default), and with which pictures. */ models?: boolean; pics?: 'low' | 'view' | 'full'; /** The objects of the final render. */ final?: boolean; levels?: string[]; exposure?: number;
}

const host = document.getElementById('view')!;
let eng: VizEngine | null = null;

function engine(W: number, H: number, q: QualityMode) {
  if (!eng) { eng = new VizEngine(); host.appendChild(eng.canvas); }
  eng.setQuality(q);
  eng.canvas.style.width = `${W}px`; eng.canvas.style.height = `${H}px`;
  eng.resize(W, H);
  return eng;
}

function camera(s: Shot, box: THREE.Box3, aspect: number) {
  const c = new THREE.PerspectiveCamera(s.fov ?? 40, aspect, 30, 4e6);
  c.up.set(0, 0, 1);
  const mid = box.getCenter(new THREE.Vector3()), R = box.getSize(new THREE.Vector3()).length() / 2;
  const t = s.target ? new THREE.Vector3(...s.target) : mid;
  if (s.pos) c.position.set(...s.pos); else c.position.copy(t).add(new THREE.Vector3(-0.7, -1, 0.6).normalize().multiplyScalar((R * 1.15) / Math.sin(((s.fov ?? 40) * Math.PI) / 360)));
  c.lookAt(t);
  c.updateMatrixWorld();
  return c;
}

async function finish(e: VizEngine, s: Shot, W: number, H: number) {
  e.changed(); e.render(); e.render();
  await drawnFully(() => e.render());
  await e.lightReady(60000);
  const canvas = s.samples ? await e.progressiveStill(W, H, s.samples, () => {}) : e.canvas;
  if (!s.samples) e.render();
  const c2 = document.createElement('canvas');
  c2.width = W; c2.height = H;
  c2.getContext('2d')!.drawImage(canvas, 0, 0, W, H);
  return c2.toDataURL('image/jpeg', 0.92);
}

/** The far layer alone, towards the sun and away from it, for some hours: one picture. */
async function sky(o: { hours: number[]; land?: string; day?: number; clouds?: number; kind?: string; w?: number; h?: number; fov?: number; turn?: number[]; up?: number; z?: number; q?: QualityMode; exposure?: number }) {
  const W = o.w ?? 480, H = o.h ?? 270, e = engine(W, H, o.q ?? 'balanced'), turn = o.turn ?? [0, 180];
  clear(e);
  e.setBounds(new THREE.Vector3(0, 0, 0), 12000, 0, new THREE.Box3(new THREE.Vector3(-6000, -6000, 0), new THREE.Vector3(6000, 6000, 3000)));
  const c2 = document.createElement('canvas'); c2.width = W * turn.length; c2.height = H * o.hours.length;
  const g = c2.getContext('2d')!; g.font = '14px sans-serif'; g.fillStyle = '#f33';
  for (const [j, hour] of o.hours.entries()) for (const [i, a] of turn.entries()) {
    e.setEnv({ ...envOf(vizFrom({ landscape: o.land ?? 'open', hour, day: o.day ?? 230, clouds: o.clouds ?? 0.25, exposure: o.exposure ?? 0 }, 'open'), 0, false), ...(o.kind ? { cloudKind: o.kind as never } : {}) });
    const az = Math.atan2(e.sunDir.y, e.sunDir.x) + (a * Math.PI) / 180, up = ((o.up ?? 12) * Math.PI) / 180, cam = new THREE.PerspectiveCamera(o.fov ?? 60, W / H, 30, 4e6);
    cam.up.set(0, 0, 1); cam.position.set(0, 0, o.z ?? 1700); cam.lookAt(Math.cos(az) * Math.cos(up) * 1000, Math.sin(az) * Math.cos(up) * 1000, (o.z ?? 1700) + Math.sin(up) * 1000); cam.updateMatrixWorld();
    e.setCamera(cam);
    e.render(); await e.skyReady(); e.render();
    g.drawImage(e.canvas, i * W, j * H, W, H); g.fillText(`${hour}  sun ${(Math.asin(e.sunDir.z) * 57.3).toFixed(1)}°`, i * W + 8, j * H + 18);
  }
  return c2.toDataURL('image/jpeg', 0.92);
}

/** Landscapes with a white block (10 × 8 × 3 m) for scale: from eye level and from higher up, one row for each. */
async function land(o: { ids: string[]; hour?: number; day?: number; w?: number; h?: number; q?: QualityMode; views?: { pos: [number, number, number]; to: [number, number, number]; fov?: number }[]; clouds?: number; /** How many trees stand as real plants. */ real?: number }) {
  if (o.real !== undefined) REAL[o.q ?? 'balanced'] = o.real;
  const W = o.w ?? 640, H = o.h ?? 360, e = engine(W, H, o.q ?? 'balanced'), views = o.views ?? [{ pos: [-13000, -9000, 1650], to: [20000, 3000, 2400] }, { pos: [-30000, -24000, 15000], to: [30000, 10000, 0] }];
  clear(e);
  const box = new THREE.Mesh(new THREE.BoxGeometry(10000, 8000, 3000), new THREE.MeshStandardMaterial({ color: '#e8e4dc', roughness: 0.9 }));
  box.position.z = 1500; box.castShadow = box.receiveShadow = true; box.userData.lab = true; e.scene.add(box); box.updateMatrixWorld();
  e.setBounds(new THREE.Vector3(0, 0, 1500), 7000, 0, new THREE.Box3().setFromObject(box));
  const c2 = document.createElement('canvas'); c2.width = W * views.length; c2.height = H * o.ids.length;
  const g = c2.getContext('2d')!, info: string[] = []; g.font = '14px sans-serif'; g.fillStyle = '#f33';
  for (const [j, id] of o.ids.entries()) {
    const t0 = performance.now();
    e.setEnv(envOf(vizFrom({ landscape: id, hour: o.hour ?? 15.5, day: o.day ?? 200, clouds: o.clouds ?? 0.2 }, 'open'), 0, false));
    for (const [i, v] of views.entries()) {
      const cam = new THREE.PerspectiveCamera(v.fov ?? 55, W / H, 30, 4e6);
      cam.up.set(0, 0, 1); cam.position.set(...v.pos); cam.lookAt(...v.to); cam.updateMatrixWorld();
      e.setCamera(cam);
      e.render(); const t1 = performance.now(); await e.skyReady(); await drawnFully(() => e.render()); e.render();
      if (!i) info.push(`${id} ${Math.round(t1 - t0)} ms, ${e.renderer.info.render.calls} calls`);
      g.drawImage(e.canvas, i * W, j * H, W, H); g.fillText(id, i * W + 8, j * H + 18);
    }
  }
  return { img: c2.toDataURL('image/jpeg', 0.92), info };
}

function clear(e: VizEngine) { for (const o of e.scene.children.slice()) if (o.userData.lab) e.scene.remove(o); }

const envFor = (v: VizData | undefined, north: number, s: Shot) =>
  envOf({ ...vizFrom({ ...v, ...s.viz, ...(s.land ? { landscape: s.land } : {}), ...(s.hour !== undefined ? { hour: s.hour } : {}), ...(s.day !== undefined ? { day: s.day } : {}), ...(s.exposure !== undefined ? { exposure: s.exposure } : {}) }, 'park') }, north, !!s.night);

/** How long the last neighbourhood took to be made, ms. */
let outsideMs = 0;
async function building(d: BuildingData, s: Shot = {}) {
  const W = s.w ?? 960, H = s.h ?? 640;
  const m = bModel.buildModel(d);
  const o = { levels: s.levels ? new Set(s.levels) : null, roofs: s.roofs ?? true, ceilings: s.ceilings ?? true, furniture: true } as Parameters<typeof bThree.visibleSolids>[1];
  const solids = bThree.visibleSolids(m, o);
  const b = bThree.solidsBounds(solids);
  bThree.setBuildingLook(s.look !== 'v5', true);
  setTextureQuality(s.look === 'v5' ? 'basic' : 'high'); setSurfaceDetail(QUALITY[s.q ?? 'balanced'].surfaces);
  const e = engine(W, H, s.q ?? 'high');
  clear(e);
  setViewLook(s.pics ?? (s.q === 'performance' ? 'low' : 'view'));
  await linenReady();
  if (s.models !== false) await loadModels(modelsIn(d, solids), s.pics ?? (s.q === 'performance' ? 'low' : 'view'));
  e.setCamera(camera(s, b.box, W / H));
  const out = outsideOf(d, m), lamps = lampDefs(m, null, darkLamps(m, s.viz?.lampsIn !== false, s.viz?.lampsOut !== false));
  if (out && s.final) {
    const t0 = performance.now();
    for (const g of await finalOutside(out, e.camera, { all: false, hide: true, house: b.box, ground: d.groundLevel, sun: e.shine })) { g.userData.lab = true; e.scene.add(g); }
    outsideMs = performance.now() - t0;
    const all = [out.around?.model, out.own].filter((x) => !!x);
    e.setAround(null); e.setGroundCuts(all.flatMap(sThree.landCuts)); lamps.push(...all.flatMap(siteLamps));
  } else if (out) {
    const v = new OutsideView(), t0 = performance.now();
    v.set(out, { mode: s.q ?? 'high', wind: false, key: '' });
    v.finish(); outsideMs = performance.now() - t0;
    v.group.userData.lab = true; e.scene.add(v.group);
    e.setAround(v.area); e.setGroundCuts([...(v.now?.cuts ?? []), ...(out.own ? sThree.landCuts(out.own) : [])]); lamps.push(...(v.now?.lamps ?? []), ...(out.own ? siteLamps(out.own) : []));
  } else { e.setAround(null); e.setGroundCuts([]); }
  e.setBounds(b.c, b.R, d.groundLevel, b.box);
  e.setEnv(envFor(d.viz, d.north, s));
  e.interior = s.interior ? 1 : 0;
  setGroundHoles(holes = holesOf(d));
  const dark = darkLamps(m, s.viz?.lampsIn !== false, s.viz?.lampsOut !== false);
  if (s.final) for (const g of await finalObjects(d, solids, undefined, dark)) { g.userData.lab = true; e.scene.add(g); }
  else for (const x of solids) { const g = solidObject(d, x, { detail: s.detail ?? (s.look !== 'v5' && e.q.detail), wind: false, texKey: String(e.q.texPx), dark }); g.userData.lab = true; e.scene.add(g); }
  e.setWindows(windowLights(m, null));
  e.setLamps(lamps);
  e.setLampsDay(!!s.viz?.lampsDay, s.viz?.lampPower, s.viz?.lampTone);
  e.setRooms(s.rooms === false ? null : roomsSource(d, m, solids, null));
  return finish(e, s, W, H);
}

async function site(d: SiteData, s: Shot = {}) {
  const W = s.w ?? 960, H = s.h ?? 640;
  const m = sSection.buildSiteModel(d);
  bThree.setBuildingLook(s.look !== 'v5', true);
  setTextureQuality(s.look === 'v5' ? 'basic' : 'high'); setSurfaceDetail(QUALITY[s.q ?? 'balanced'].surfaces);
  const e = engine(W, H, s.q ?? 'high');
  clear(e);
  setViewLook(s.pics ?? (s.q === 'performance' ? 'low' : 'view'));
  await loadModels(designsIn(m), s.pics ?? (s.q === 'performance' ? 'low' : 'view'));
  const tg = sThree.terrainGroup(d, m, s.q !== 'performance');
  tg.group.userData.lab = true;
  e.scene.add(tg.group);
  const layers = sThree.surfaceLayers(m);
  for (const it of m.items) {
    const g = sThree.elementGroup(it.e.id, it.s, m.terrain, tg.step, s.q !== 'performance' ? { kind: it.e.kind, wind: false, e: it.e, detail: s.q === 'pro' ? 2 : 1 } : undefined, layers.get(it.s));
    g.userData.lab = true;
    e.scene.add(g);
  }
  const b = sThree.siteBounds(m, tg.zMin), dom = m.terrain.domain;
  const box = new THREE.Box3(new THREE.Vector3(dom.minX, dom.minY, m.terrain.base), new THREE.Vector3(dom.maxX, dom.maxY, b.zMax));
  e.setCamera(camera(s, box, W / H));
  e.setBounds(b.c, b.R, m.terrain.base - 60, box);
  holes = []; setGroundHoles(holes);
  e.setGroundCuts(sThree.landCuts(m));
  e.setRooms(OPEN_AIR);
  e.setLamps(siteLamps(m));
  e.setEnv(envFor(d.viz, d.north ?? 0, s));
  return finish(e, s, W, H);
}

/** Plants of the site library side by side on plain ground; k: a kind, or a hedge (then dia is its length and trunkD its width). */
async function plants(list: { k: string; x: number; y: number; dia?: number; h?: number; trunkH?: number; trunkD?: number; color?: string; seed?: number; d?: PlantDetail }[], s: Shot & { ground?: string; bare?: boolean } = {}) {
  const W = s.w ?? 960, H = s.h ?? 640, e = engine(W, H, s.q ?? 'balanced'), root = new THREE.Group(), box = new THREE.Box3(), info: string[] = [];
  clear(e); setSurfaceDetail(QUALITY[s.q ?? 'balanced'].surfaces); setTextureQuality('high'); bThree.setBuildingLook(true, true, s.q === 'performance');
  root.userData.lab = true;
  for (const [i, o] of list.entries()) {
    const L = sLibrary.lib(o.k as never), q = { ...L.params, ...Object.fromEntries(Object.entries(o).filter(([k, v]) => typeof v === 'number' && k !== 'x' && k !== 'y' && k !== 'seed' && k !== 'd')) } as Record<string, number>, t0 = performance.now();
    const usual = L.color ?? sLibrary.MATERIALS[L.material as never as keyof typeof sLibrary.MATERIALS].color, paint = paintOf(o.color ?? usual, usual), seed = o.seed ?? i * 7 + 3, d = o.d ?? 1;
    const l = o.k === 'hedge' ? hedgeMeshes(new THREE.Vector3(o.x - (o.dia ?? 4000) / 2, o.y, 0), new THREE.Vector3(o.x + (o.dia ?? 4000) / 2, o.y, 0), q.width, q.h, paint, seed, d, false)
      : plantMeshes(SITE_PLANTS[o.k], { dia: q.dia, h: q.h, trunkH: q.trunkH ?? 0, trunkD: q.trunkD ?? 0, paint } as PlantSize, seed, d, false, { x: o.x, y: o.y, z: 0 });
    info.push(`${o.k} ${Math.round(performance.now() - t0)} ms ${l.map((m) => m.geometry.index!.count / 3).join('+')}`);
    for (const m of l) { root.add(m); m.updateMatrixWorld(true); if (!s.bare || m.userData.wood) box.expandByObject(m); }
    if (s.bare) for (const m of l) m.visible = !(m.material as THREE.Material).userData.leaves;
  }
  const g = new THREE.Mesh(new THREE.PlaneGeometry(200000, 200000), new THREE.MeshStandardMaterial({ color: s.ground ?? '#8f8a78', roughness: 1 })); g.receiveShadow = true; root.add(g);
  e.scene.add(root);
  e.setCamera(camera(s, box, W / H));
  e.setBounds(box.getCenter(new THREE.Vector3()), box.getSize(new THREE.Vector3()).length() / 2, 0, box);
  e.setEnv(envFor(undefined, 0, { land: 'open', ...s }));
  holes = [];
  const img = await finish(e, s, W, H);
  return { img, info };
}

/** Any objects on plain ground (or without it), made while the look of the materials is set. */
async function show(make: () => THREE.Object3D | Promise<THREE.Object3D>, s: Shot & { ground?: string | null } = {}) {
  const W = s.w ?? 960, H = s.h ?? 640, e = engine(W, H, s.q ?? 'balanced'), box = new THREE.Box3();
  clear(e); setSurfaceDetail(QUALITY[s.q ?? 'balanced'].surfaces); setTextureQuality('high'); bThree.setBuildingLook(true, true, s.q === 'performance');
  const root = await make(); root.userData.lab = true; root.updateMatrixWorld(true); box.setFromObject(root);
  if (s.ground !== null) { const g = new THREE.Mesh(new THREE.PlaneGeometry(400000, 400000), new THREE.MeshStandardMaterial({ color: s.ground ?? '#8f8a78', roughness: 1 })); g.receiveShadow = true; g.userData.lab = true; e.scene.add(g); }
  e.scene.add(root);
  e.setCamera(camera(s, box, W / H));
  e.setBounds(box.getCenter(new THREE.Vector3()), box.getSize(new THREE.Vector3()).length() / 2, 0, box);
  e.setEnv(envFor(undefined, 0, { land: 'open', ...s }));
  holes = [];
  return finish(e, s, W, H);
}

/** A plan (kind 'plan'), section or elevation of a building as an image, drawn by the app's own renderers. */
async function draw(d: BuildingData, o: { kind: 'plan' | 'south' | 'north' | 'east' | 'west' | 'section'; a?: [number, number]; b?: [number, number]; w?: number; h?: number; box?: [number, number, number, number]; depth?: number; outside?: 'garden' | 'around' | 'top'; reach?: number; dims?: boolean; level?: number }) {
  const W = o.w ?? 960, H = o.h ?? 640, m = bModel.buildModel(d), L = d.levels[o.level ?? 0].id;
  const world = { minX: 0, minY: 0, maxX: 1, maxY: 1 };
  let body: (ctx: ViewCtx) => ReactNode;
  const out = o.outside && outsideOf(d, m);
  if (o.kind === 'plan') {
    Object.assign(world, out ? bOut.outsideBox(out, o.outside === 'garden' ? 0 : o.reach) : bPlan.levelBox(d, m, L));
    body = (ctx) => [
      out && bOut.renderOutsidePlan(out, ctx, { garden: true, around: o.outside !== 'garden', ...(o.outside === 'top' ? { pale: { garden: 0, around: 0.2 } } : {}) }),
      o.outside === 'top' ? bOut.renderHouseAbove(d, m, ctx) : bPlan.renderBuildingPlan(d, m, L, ctx, { furniture: true, dims: o.dims }),
    ];
  } else {
    const box = bPlan.buildingBox(d, m), ln = o.kind === 'section' ? { a: { x: o.a![0], y: o.a![1] }, b: { x: o.b![0], y: o.b![1] }, side: 1 as const } : bSection.elevationLine(box, o.kind);
    const sec = { id: 'x', label: 'A', mode: o.kind === 'section' ? 'section' as const : 'elevation' as const, ...ln, depth: o.depth ?? 60000, showDims: o.dims ?? true, showLevels: true, showFurniture: true };
    const r = bSection.computeBSection(d, m, sec)!, behind = out && bOut.outsideBehind(out, sec, o.reach);
    Object.assign(world, bSecDraw.bSectionBox(r));
    body = (ctx) => bSecDraw.renderBSection(r, ctx, { mode: sec.mode, showDims: o.dims ?? true, showLevels: true, behind: bOut.behindIn(behind, ctx) });
  }
  if (o.box) Object.assign(world, { minX: o.box[0], minY: o.box[1], maxX: o.box[2], maxY: o.box[3] });
  return picture(body, world, W, H, 3.4);
}

/** A drawing of a site: its plan, or a section or an elevation along a line. */
async function drawSite(d: SiteData, o: { kind: 'plan' | 'section' | 'elevation'; a?: [number, number]; b?: [number, number]; side?: 1 | -1; depth?: number; w?: number; h?: number; box?: [number, number, number, number]; pu?: number }): Promise<string> {
  const W = o.w ?? 960, H = o.h ?? 640, m = sSection.buildSiteModel(d);
  let world: { minX: number; minY: number; maxX: number; maxY: number }, body: (ctx: ViewCtx) => ReactNode;
  if (o.kind === 'plan') { world = sPlan.sitePlanBox(d, m); body = (ctx) => sPlan.renderSitePlan(d, m, ctx, {}); } else {
    const r = sSection.computeSection(m, { id: 'x', label: 'A', mode: o.kind, a: { x: o.a![0], y: o.a![1] }, b: { x: o.b![0], y: o.b![1] }, side: o.side ?? 1, depth: o.depth ?? 60000, showDims: true, showLevels: true } as never)!;
    world = sSecDraw.sectionBox(r); body = (ctx) => sSecDraw.renderSiteSection(r, ctx, { mode: o.kind as 'section', showDims: true, showLevels: true });
  }
  if (o.box) world = { minX: o.box[0], minY: o.box[1], maxX: o.box[2], maxY: o.box[3] };
  return picture(body, world, W, H, o.pu ?? 3.4);
}
/** A drawing as a JPEG. */
async function picture(body: (ctx: ViewCtx) => ReactNode, world: { minX: number; minY: number; maxX: number; maxY: number }, W: number, H: number, pu: number): Promise<string> {
  const kk = Math.min(W / (world.maxX - world.minX), H / (world.maxY - world.minY));
  const ctx: ViewCtx = { k: kk, pu, bw: false, screen: false, T: (p) => ({ x: (p.x - world.minX) * kk, y: H - (p.y - world.minY) * kk }) };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#fff"/>${renderToStaticMarkup(body(ctx) as ReactElement)}</svg>`;
  const img = new Image();
  img.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  await img.decode();
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  c.getContext('2d')!.drawImage(img, 0, 0);
  return c.toDataURL('image/jpeg', 0.95);
}

/** Average light in the cells of a picture (nx × ny, from the top), 3 numbers each: of the live view, and of a professional render. */
function cells(at: (x: number, y: number, k: number) => number, W: number, H: number, nx = 9, ny = 6): number[][] {
  return Array.from({ length: nx * ny }, (_, i) => [0, 1, 2].map((k) => { let s = 0, n = 0; for (let y = Math.floor(((Math.floor(i / nx)) * H) / ny); y < ((Math.floor(i / nx) + 1) * H) / ny; y += 2) for (let x = Math.floor(((i % nx) * W) / nx); x < (((i % nx) + 1) * W) / nx; x += 2) { s += at(x, y, k); n++; } return s / n; }));
}
function liveCells(nx = 9, ny = 6) {
  const e = eng!, from = (e as unknown as { sceneRT: THREE.WebGLRenderTarget }).sceneRT;
  e.render();
  const W = from.width, H = from.height, px = new Uint16Array(W * H * 4), T = halfTable();
  e.renderer.readRenderTargetPixels(from, 0, 0, W, H, px);
  return cells((x, y, k) => T[px[((H - 1 - y) * W + x) * 4 + k]], W, H, nx, ny);
}

/** The last scene shown by building() or site(), rendered by the light simulation (for looking at results). */
async function trace(o: { w?: number; h?: number; spp?: number; settle?: number; depth?: number; exposure?: number; balance?: number; glow?: number; lens?: number; focus?: number; envW?: number; threads?: number; clean?: boolean; pano?: boolean; tex?: number; white?: number; level?: FinalLevel; band?: number; name?: string; grass?: boolean } = {}) {
  const lv = o.level ? FINAL[o.level] : null;
  const e = eng!, W = o.w ?? 480, H = o.h ?? 320, t0 = performance.now(), cam = e.camera as THREE.PerspectiveCamera;
  const roots = e.scene.children.filter((x) => x.userData.lab), grass = o.grass === false ? null : e.grassFor(roots, cam, W, H, !!o.pano);
  const scene = await extractScene(traceInput(e, { roots: grass ? [...roots, grass.root] : roots, holes, envWidth: o.envW ?? 1024 }), { texMax: o.tex ?? 1024, texBudget: 96e6, ...seenBy({ camera: cam, w: W, h: H, pano: !!o.pano }) });
  grass?.dispose();
  const t1 = performance.now(), log: string[] = [];
  const job = new RenderJob({
    ...renderSource(e, cam, scene, { w: W, h: H, lens: o.lens ?? 0, focus: o.focus ?? 5000, pano: o.pano }),
    samples: o.spp ?? lv?.samples ?? 16, settle: o.settle ?? lv?.settle ?? 0, depth: o.depth ?? lv?.depth ?? 6, threads: o.threads ?? 3, band: o.band, spawn: () => new TraceWorker() as unknown as Thread, weights: o.clean === false ? null : loadWeights(),
  });
  let ph = '';
  job.onChange = () => { if (job.phase !== ph) { ph = job.phase; log.push(`${ph} ${Math.round(performance.now() - t1)}${ph === 'render' ? ` left ${Math.round(job.left)}` : ''}`); } };
  await job.run();
  const ex = o.exposure ?? job.exposure, env = e.env, d = { exposure: ex, balance: o.balance ?? 0.5, white: o.white ?? 0.4, glow: o.glow ?? 0.4, grade: { brightness: env.brightness, contrast: env.contrast, saturation: env.saturation, warmth: env.warmth, vignette: o.pano ? 0 : env.vignette } };
  const t2 = performance.now(), c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!, img = g.createImageData(W, H);
  develop(job.pic, 0, 0, W, H, d, prepare(job.pic, ex, job.cast), img.data);
  g.putImageData(img, 0, 0);
  if (o.name) pics.set(o.name, { job, d });
  const T = halfTable();
  return { img: c.toDataURL('image/png'), cells: cells((x, y, k) => T[job.pic.px[(y * W + x) * 3 + k]], W, H), info: { phase: job.phase, error: job.error, extract: Math.round(t1 - t0), log: log.join(' | '), total: Math.round(t2 - t1), develop: Math.round(performance.now() - t2), spp: +job.spp.toFixed(1), exposure: +ex.toFixed(3), cast: job.cast.map((v) => +v.toFixed(3)), live: +e.renderer.toneMappingExposure.toFixed(3), sceneMB: +(sceneBytes(scene) / 1e6).toFixed(1), tris: scene.tri.length / 3, inst: scene.inst.byteLength / 128, texMB: +(scene.texPx.length / 1e6).toFixed(1), fov: cam.fov } };
}

/**
 * A photo of one design in a white studio, for the library's cards (scripts/library/thumbs.cjs). The model is lit by large
 * soft lamps; what hangs on a wall gets a wall, what hangs from the ceiling gets nothing, the rest stands on a white floor.
 */
async function thumb(id: string, o: { w?: number; h?: number; spp?: number; turn?: number; up?: number } = {}) {
  const W = o.w ?? 400, H = o.h ?? 340, x = designs.designById(id)!, kind = x.kinds[0], m = await loadModel(id, 'full');
  const f = bFactories.newFurniture('t', 'l', kind, { x: 0, y: 0 }, 0, 'new', { ...designs.designPatch(x), light: { on: true, dim: 1, temp: 'warm' } });
  setTextureQuality('high'); bThree.setBuildingLook(true, true);
  const g = designGroup(f, x, m, { look: 'full', far: false }, !!x.light), root = new THREE.Group();
  g.userData.id = 'item';
  root.add(g);
  const wall = /^(wall-|art-|mirror-(?!tall)|clock-|vanity-|shelf-round)/.test(id), hang = !!x.hang || /^(chand|pend|island|ceil)/.test(id), flat = f.h < 40;
  const white = new THREE.MeshStandardMaterial({ color: '#f4f4f4', roughness: 1 }), plane = (mat: THREE.Matrix4) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000), white); q.applyMatrix4(mat); root.add(q); };
  if (wall) plane(new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, f.d / 2 + 1, 0));
  else if (!hang) plane(new THREE.Matrix4().setPosition(0, 0, -0.5));
  const z1 = x.hang ? Math.min(f.h, x.h * x.hang[0] * 1.5) : f.h, lit = x.light ? designs.designLight(x, f.w, f.d, f.h) : null;
  // From the front, a little from the side and from above, as furniture is photographed.
  return photo(root, g, { W, H, spp: o.spp, z1, size: Math.max(f.w, f.d, z1), turn: o.turn ?? (wall ? -16 : flat ? -28 : -32), up: o.up ?? (wall ? 3 : hang ? -7 : flat ? 42 : f.h < 700 && Math.max(f.w, f.d) > f.h ? 24 : 15), hang, wall, lit, bright: hang && !wall ? 0.8 : wall && x.light ? 0.74 : undefined });
}

/** A picture of a stair with one of the ready-made looks, for the cards of its panel (scripts/library/thumbs.cjs stairs). */
async function stairThumb(look: string, o: { w?: number; h?: number; spp?: number } = {}) {
  const d = bMigrate.emptyBuilding('l'), s = { ...bFactories.newStair('t', d, { ...d.levels[0], ceilingHeight: 1900, slabThickness: 200 }, { x: 0, y: 0 }), rise: 1875, risers: 11, width: 1000, cutUpper: false, ...STAIR_LOOKS.find((l) => l.id === look)!.look() };
  Object.assign(d.levels[0], { autoFloor: false, autoCeiling: false }); d.stairs = [s];
  setTextureQuality('high'); bThree.setBuildingLook(true, true);
  const g = new THREE.Group(), root = new THREE.Group();
  for (const q of bThree.visibleSolids(bModel.buildModel(d), { levels: null, roofs: true, ceilings: true, furniture: true })) g.add(solidObject(d, q, { detail: true, wind: false, texKey: 'thumb' }));
  root.add(g);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000), new THREE.MeshStandardMaterial({ color: '#f4f4f4', roughness: 1 })); floor.position.z = -0.5; root.add(floor);
  return photo(root, g, { W: o.w ?? 400, H: o.h ?? 340, spp: o.spp, z1: 1e5, size: 3000, turn: -30, up: 12 });
}

/** The studio: what is on the picture (g, up to the height z1) with everything around it (root), seen from an angle. */
async function photo(root: THREE.Group, g: THREE.Object3D, o: { W: number; H: number; spp?: number; z1: number; size: number; turn: number; up: number; hang?: boolean; wall?: boolean; lit?: readonly number[] | null; bright?: number }) {
  const { W, H, z1, hang, lit } = o;
  root.updateMatrixWorld(true);
  const turn = (o.turn * Math.PI) / 180, up = (o.up * Math.PI) / 180, mid = new THREE.Vector3(0, 0, Math.min(z1, o.size) / 2);
  const cam = new THREE.PerspectiveCamera(20, W / H, 10, 1e6);
  cam.up.set(0, 0, 1);
  const dir = new THREE.Vector3(Math.sin(turn) * Math.cos(up), -Math.cos(turn) * Math.cos(up), Math.sin(up)), pts: THREE.Vector3[] = [];
  g.traverse((q) => { const p = (q as THREE.Mesh).geometry?.getAttribute('position'); if (p) for (let i = 0, n = Math.ceil(p.count / 1500); i < p.count; i += n) if (p.getZ(i) <= z1 + 1) pts.push(new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i))); });
  let dist = o.size * 6;
  for (let k = 0; k < 8; k++) { // as near as the picture allows, in its middle
    cam.position.copy(mid).addScaledVector(dir, dist); cam.lookAt(mid); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    let a = 9, b = 9, c = -9, e = -9;
    for (const p of pts) { const q = p.clone().project(cam); a = Math.min(a, q.x); c = Math.max(c, q.x); b = Math.min(b, q.y); e = Math.max(e, q.y); }
    const t = Math.tan((10 * Math.PI) / 180), r = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), u = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    mid.addScaledVector(r, ((a + c) / 2) * dist * t * (W / H)).addScaledVector(u, ((b + e) / 2) * dist * t);
    dist *= Math.max(c - a, e - b) / 2 / 0.9;
  }
  cam.position.copy(mid).addScaledVector(dir, dist); cam.lookAt(mid); cam.updateMatrixWorld();
  const ew = 256, eh = 128, px = new Uint32Array(ew * eh), glow = (d: THREE.Vector3, at: THREE.Vector3, size: number) => THREE.MathUtils.smoothstep(d.dot(at), Math.cos(size * 1.35), Math.cos(size * 0.75));
  const key = new THREE.Vector3(-0.75, -0.55, 0.75).normalize(), fill = new THREE.Vector3(0.95, -0.3, 0.35).normalize(), top = new THREE.Vector3(0.1, 0.25, 1).normalize();
  for (let j = 0; j < eh; j++) for (let i = 0; i < ew; i++) {
    const th = ((j + 0.5) / eh) * Math.PI, ph = ((i + 0.5) / ew - 0.5) * 2 * Math.PI, d = new THREE.Vector3(Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th));
    const v = 0.42 + 0.2 * d.z + 5 * glow(d, key, 0.42) + 1.6 * glow(d, fill, 0.35) + 1.7 * glow(d, top, 0.55);
    px[j * ew + i] = rgb9e5(v, v, v * 1.01);
  }
  const scene = await extractScene({ roots: [root], lamps: lit ? [{ id: 'item', p: lit, i: [22000, 17000, 11000], range: 0, type: 'point', r: 30 } as never] : [], portals: [], holes: [], inside: [0, 0, 0, 0, 0, 0], env: { w: ew, h: eh, px, k: 1 }, sun: { dir: [0, 0, 1], e: [0, 0, 0], radius: 0.01 }, lampK: lit ? 1 : 0 }, { texMax: 1024, texBudget: 96e6 });
  const job = new RenderJob({ w: W, h: H, scene, camera: (w, h) => traceCamera(cam, w, h), plate: (_W, _H, _x, _y, w, h) => new Float32Array(w * h * 3).fill(hang ? 0.95 : 1.6), samples: o.spp ?? 24, settle: 0, depth: 6, threads: 3, spawn: () => new TraceWorker() as unknown as Thread, weights: loadWeights() });
  await job.run();
  const T = halfTable(), c = document.createElement('canvas'); c.width = W; c.height = H;
  const q = c.getContext('2d')!, img = q.createImageData(W, H), P = job.pic.px;
  // The white floor comes out just above white, so that only the soft shadow under the item remains of it.
  const floor: number[] = [];
  for (let i = 0; i < W; i++) floor.push(T[P[i * 3 + 1]], T[P[((H - 1) * W + i) * 3 + 1]]);
  floor.sort((a, b) => a - b);
  const ex = hang && !o.wall ? o.bright! : (o.bright ?? 1.06) / Math.max(0.05, floor[Math.floor(floor.length * 0.6)]);
  for (let i = 0; i < W * H; i++) {
    for (let k = 0; k < 3; k++) { let v = T[P[i * 3 + k]] * ex; v = v < 0.7 ? v : 0.7 + 0.3 * (1 - Math.exp(-(v - 0.7) / 0.22)); img.data[i * 4 + k] = 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055); }
    img.data[i * 4 + 3] = 255;
  }
  q.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}

const pics = new Map<string, { job: RenderJob; d: Develop }>();
/** How far a kept picture is from another one, in grey levels of the screen (both developed like the second one). */
function apart(a: string, ref: string) {
  const B = pics.get(ref)!, A = pics.get(a)!, w = B.job.spec.w, h = B.job.spec.h, aids = prepare(B.job.pic, B.job.exposure, B.job.cast);
  const x = new Uint8ClampedArray(w * h * 4), y = new Uint8ClampedArray(w * h * 4);
  develop(A.job.pic, 0, 0, w, h, B.d, aids, x, false); develop(B.job.pic, 0, 0, w, h, B.d, aids, y, false);
  const e: number[] = [];
  let s = 0;
  for (let i = 0; i < x.length; i += 4) { const q = Math.abs(x[i] - y[i]) * 0.3 + Math.abs(x[i + 1] - y[i + 1]) * 0.6 + Math.abs(x[i + 2] - y[i + 2]) * 0.1; e.push(q); s += q * q; }
  e.sort((p, q) => p - q);
  return { rms: +Math.sqrt(s / e.length).toFixed(2), p95: +e[Math.floor(e.length * 0.95)].toFixed(1), p99: +e[Math.floor(e.length * 0.99)].toFixed(1) };
}

let holes: ReturnType<typeof holesOf> = [];
let k = 0;
(window as unknown as { lab: unknown }).lab = { sky, land,
  THREE, building, site, plants, show, draw, drawSite, trace, liveCells, thumb, stairThumb, apart, id: () => `L${++k}`, engine: () => eng, outsideMs: () => outsideMs,
  b: { ...bFactories, ...bMigrate, ...bOpenings, ...bFurniture, ...bRoofs, ...bStairs, ...demo4, ...demo6, ...demo61, ...templates6, buildModel: bModel.buildModel, ...bViews },
  l: designs, stats: surfaceStats, plain: () => packSurfaces(false),
  s: { ...sLibrary, ...sMigrate, ...sTemplates, ...sSection }, m: { mat, richFinish },
};
