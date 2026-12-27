// 6.1 model lab (development only, served by `vite dev` at /lab2.html; not part of the built app). Scripts drive it from
// the browser: build a small building or a site from the app's own factories and look at it from any camera.
//   await lab.building(data, { pos, target, fov, w, h, q, hour, land, look, samples }) → JPEG data URL
//   await lab.site(data, { … }) → JPEG data URL

import * as THREE from 'three';
import * as bFactories from '../building/factories';
import * as bMigrate from '../building/migrate';
import * as bOpenings from '../building/openings';
import * as bFurniture from '../building/furniture';
import * as bRoofs from '../building/roofs';
import * as bStairs from '../building/stairs';
import * as demo6 from '../building/demo6';
import * as bThree from '../building/three';
import * as bModel from '../building/model';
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
  setGroundHoles(holesOf(d));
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

let k = 0;
(window as unknown as { lab: unknown }).lab = {
  THREE, building, site, id: () => `L${++k}`,
  b: { ...bFactories, ...bMigrate, ...bOpenings, ...bFurniture, ...bRoofs, ...bStairs, ...demo6, buildModel: bModel.buildModel },
  s: { ...sLibrary, ...sMigrate, ...sTemplates, ...sSection },
};
