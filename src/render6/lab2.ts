// 6.1 model lab (development only, served by `vite dev` at /lab2.html; not part of the built app). Scripts drive it from
// the browser: build a small building or a site from the app's own factories and look at it from any camera.
//   await lab.building(data, { pos, target, fov, w, h, q, hour, land, look, samples }) → JPEG data URL
//   await lab.site(data, { … }) → JPEG data URL
//   await lab.draw(data, { kind: 'plan' | 'south' | … | 'section', a, b }) → JPEG data URL of the drawing

import * as THREE from 'three';
import * as bFactories from '../building/factories';
import * as bMigrate from '../building/migrate';
import * as bOpenings from '../building/openings';
import * as bFurniture from '../building/furniture';
import * as bRoofs from '../building/roofs';
import * as bStairs from '../building/stairs';
import * as demo4 from '../building/demo4';
import * as demo6 from '../building/demo6';
import * as templates6 from '../building/templates6';
import * as bThree from '../building/three';
import * as bModel from '../building/model';
import * as bPlan from '../building/render/plan';
import * as bSection from '../building/section';
import * as bSecDraw from '../building/render/section';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactElement, ReactNode } from 'react';
import type { ViewCtx } from '../drawing/viewport';
import * as sLibrary from '../site/library';
import * as sMigrate from '../site/migrate';
import * as sTemplates from '../site/templates6';
import * as sSection from '../site/section';
import * as sThree from '../site/three';
import type { BuildingData, VizData } from '../building/types';
import type { SiteData } from '../site/types';
import { VizEngine } from './engine';
import { solidObject, windowLights } from './buildingScene';
import { holesOf, setGroundHoles } from './groundHoles';
import type { QualityMode } from './quality';
import type { LandscapeId } from './landscape';
import { setTextureQuality } from '../materials/three';
import { envOf, vizFrom } from '../ui/view3d/viz';
import { extractScene, sceneBytes } from '../tracer/extract';
import { renderSource, traceInput } from '../tracer/input';
import { develop, prepare, type Develop } from '../tracer/picture';
import { FINAL, type FinalLevel } from '../ui/view3d/proStore';
import { RenderJob, type Thread } from '../tracer/job';
import { loadWeights } from '../tracer/denoise';
import TraceWorker from '../tracer/worker?worker&inline';

export interface Shot {
  pos?: [number, number, number]; target?: [number, number, number]; fov?: number; w?: number; h?: number;
  q?: QualityMode; hour?: number; day?: number; land?: LandscapeId; samples?: number; look?: 'v5' | 'v6'; detail?: boolean;
  roofs?: boolean; ceilings?: boolean; night?: boolean; interior?: boolean; levels?: string[]; exposure?: number;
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
  e.render(); e.render();
  const canvas = s.samples ? await e.progressiveStill(W, H, s.samples, () => {}) : e.canvas;
  if (!s.samples) e.render();
  const c2 = document.createElement('canvas');
  c2.width = W; c2.height = H;
  c2.getContext('2d')!.drawImage(canvas, 0, 0, W, H);
  return c2.toDataURL('image/jpeg', 0.92);
}

function clear(e: VizEngine) { for (const o of e.scene.children.slice()) if (o.userData.lab) e.scene.remove(o); }

const envFor = (v: VizData | undefined, north: number, s: Shot) =>
  envOf({ ...vizFrom({ ...v, ...(s.land ? { landscape: s.land } : {}), ...(s.hour !== undefined ? { hour: s.hour } : {}), ...(s.day !== undefined ? { day: s.day } : {}), ...(s.exposure !== undefined ? { exposure: s.exposure } : {}) }, 'park') }, north, !!s.night);

async function building(d: BuildingData, s: Shot = {}) {
  const W = s.w ?? 960, H = s.h ?? 640;
  const m = bModel.buildModel(d);
  const o = { levels: s.levels ? new Set(s.levels) : null, roofs: s.roofs ?? true, ceilings: s.ceilings ?? true, furniture: true } as Parameters<typeof bThree.visibleSolids>[1];
  const solids = bThree.visibleSolids(m, o);
  const b = bThree.solidsBounds(solids);
  bThree.setBuildingLook(s.look !== 'v5');
  setTextureQuality(s.look === 'v5' ? 'basic' : 'high');
  const e = engine(W, H, s.q ?? 'high');
  clear(e);
  e.setCamera(camera(s, b.box, W / H));
  e.setBounds(b.c, b.R, d.groundLevel, b.box);
  e.setEnv(envFor(d.viz, d.north, s));
  e.interior = s.interior ? 1 : 0;
  setGroundHoles(holes = holesOf(d));
  for (const x of solids) { const g = solidObject(d, x, { detail: s.detail ?? (s.look !== 'v5' && e.q.detail), wind: false, texKey: String(e.q.texPx) }); g.userData.lab = true; e.scene.add(g); }
  e.setWindows(windowLights(m, null));
  e.setLamps(m.lights.filter((l) => !l.decorative));
  return finish(e, s, W, H);
}

async function site(d: SiteData, s: Shot = {}) {
  const W = s.w ?? 960, H = s.h ?? 640;
  const m = sSection.buildSiteModel(d);
  bThree.setBuildingLook(s.look !== 'v5');
  setTextureQuality(s.look === 'v5' ? 'basic' : 'high');
  const e = engine(W, H, s.q ?? 'high');
  clear(e);
  const tg = sThree.terrainGroup(d, m);
  tg.group.userData.lab = true;
  e.scene.add(tg.group);
  const layers = sThree.surfaceLayers(m);
  for (const it of m.items) {
    const green = s.look !== 'v5' && it.s.prims.some((p) => p.role === 'foliage' || p.role === 'water');
    const g = sThree.elementGroup(it.e.id, it.s, m.terrain, tg.step, green ? { kind: it.e.kind, wind: false } : undefined, layers.get(it.s));
    g.userData.lab = true;
    e.scene.add(g);
  }
  const b = sThree.siteBounds(m, tg.zMin), dom = m.terrain.domain;
  const box = new THREE.Box3(new THREE.Vector3(dom.minX, dom.minY, m.terrain.base), new THREE.Vector3(dom.maxX, dom.maxY, b.zMax));
  e.setCamera(camera(s, box, W / H));
  e.setBounds(b.c, b.R, m.terrain.base - 60, box);
  e.setEnv(envFor(d.viz, d.north ?? 0, s));
  return finish(e, s, W, H);
}

/** A plan (kind 'plan'), section or elevation of a building as an image, drawn by the app's own renderers. */
async function draw(d: BuildingData, o: { kind: 'plan' | 'south' | 'north' | 'east' | 'west' | 'section'; a?: [number, number]; b?: [number, number]; w?: number; h?: number; box?: [number, number, number, number]; depth?: number; dims?: boolean }) {
  const W = o.w ?? 960, H = o.h ?? 640, m = bModel.buildModel(d), L = d.levels[0].id;
  const world = { minX: 0, minY: 0, maxX: 1, maxY: 1 };
  let body: (ctx: ViewCtx) => ReactNode;
  if (o.kind === 'plan') { Object.assign(world, bPlan.levelBox(d, m, L)); body = (ctx) => bPlan.renderBuildingPlan(d, m, L, ctx, { furniture: true }); } else {
    const box = bPlan.buildingBox(d, m), ln = o.kind === 'section' ? { a: { x: o.a![0], y: o.a![1] }, b: { x: o.b![0], y: o.b![1] }, side: 1 as const } : bSection.elevationLine(box, o.kind);
    const r = bSection.computeBSection(d, m, { id: 'x', label: 'A', mode: o.kind === 'section' ? 'section' : 'elevation', ...ln, depth: o.depth ?? 60000, showDims: o.dims ?? true, showLevels: true, showFurniture: true })!;
    Object.assign(world, bSecDraw.bSectionBox(r));
    body = (ctx) => bSecDraw.renderBSection(r, ctx, { mode: o.kind === 'section' ? 'section' : 'elevation', showDims: o.dims ?? true, showLevels: true });
  }
  if (o.box) Object.assign(world, { minX: o.box[0], minY: o.box[1], maxX: o.box[2], maxY: o.box[3] });
  const kk = Math.min(W / (world.maxX - world.minX), H / (world.maxY - world.minY));
  const ctx: ViewCtx = { k: kk, pu: 3.4, bw: false, screen: false, T: (p) => ({ x: (p.x - world.minX) * kk, y: H - (p.y - world.minY) * kk }) };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#fff"/>${renderToStaticMarkup(body(ctx) as ReactElement)}</svg>`;
  const img = new Image();
  img.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  await img.decode();
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  c.getContext('2d')!.drawImage(img, 0, 0);
  return c.toDataURL('image/jpeg', 0.95);
}

/** The last scene shown by building() or site(), rendered by the light simulation (for looking at results). */
async function trace(o: { w?: number; h?: number; spp?: number; settle?: number; depth?: number; exposure?: number; balance?: number; glow?: number; lens?: number; focus?: number; envW?: number; threads?: number; clean?: boolean; pano?: boolean; tex?: number; white?: number; level?: FinalLevel; band?: number; name?: string } = {}) {
  const lv = o.level ? FINAL[o.level] : null;
  const e = eng!, W = o.w ?? 480, H = o.h ?? 320, t0 = performance.now(), cam = e.camera as THREE.PerspectiveCamera;
  const scene = await extractScene(traceInput(e, { roots: e.scene.children.filter((x) => x.userData.lab), holes, envWidth: o.envW ?? 1024 }), { texMax: o.tex ?? 1024, texBudget: 96e6 });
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
  return { img: c.toDataURL('image/png'), info: { phase: job.phase, error: job.error, extract: Math.round(t1 - t0), log: log.join(' | '), total: Math.round(t2 - t1), develop: Math.round(performance.now() - t2), spp: +job.spp.toFixed(1), exposure: +ex.toFixed(3), cast: +job.cast.toFixed(3), live: +e.renderer.toneMappingExposure.toFixed(3), sceneMB: +(sceneBytes(scene) / 1e6).toFixed(1), tris: scene.tri.length / 3, inst: scene.inst.byteLength / 128, texMB: +(scene.texPx.length / 1e6).toFixed(1), fov: cam.fov } };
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
(window as unknown as { lab: unknown }).lab = {
  THREE, building, site, draw, trace, apart, id: () => `L${++k}`, engine: () => eng,
  b: { ...bFactories, ...bMigrate, ...bOpenings, ...bFurniture, ...bRoofs, ...bStairs, ...demo4, ...demo6, ...templates6, buildModel: bModel.buildModel },
  s: { ...sLibrary, ...sMigrate, ...sTemplates, ...sSection },
};
