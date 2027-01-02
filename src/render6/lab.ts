// 6.0 rendering lab (development only, served by `vite dev` at /lab.html; not part of the built app). Renders the
// flagship demo from one of its saved cameras three ways, for the engine comparison:
//   mode=v5  – the 5.0 pipeline (flat colours, hemisphere + sun, plain ground);
//   mode=rt  – the 6.0 real-time engine (sky, landscape, image-based light, soft shadows, AO, PBR, detailed models);
//   mode=pt  – the professional still: many frames averaged (jittered camera and sun: smooth edges, soft shadows).
// Query: ?mode=rt&cam=0&q=high&w=1280&h=720&hour=17.6&land=sea&samples=64

import * as THREE from 'three';
import { demoSeasideHouse } from '../building/demo6';
import { buildModel } from '../building/model';
import { groundMesh, setBuildingLook, setupLights, solidsBounds, visibleSolids } from '../building/three';
import { VizEngine } from './engine';
import { solidObject, windowLights } from './buildingScene';
import { holesOf, setGroundHoles } from './groundHoles';
import type { QualityMode } from './quality';
import type { LandscapeId } from './landscape';
import { setTextureQuality } from '../materials/three';

const q = new URLSearchParams(location.search);
const mode = q.get('mode') ?? 'rt';
const camI = Number(q.get('cam') ?? 0);
const W = Number(q.get('w') ?? 1280), H = Number(q.get('h') ?? 720);
const info = document.getElementById('info')!;
const host = document.getElementById('view')!;
const out: Record<string, unknown> = { ready: false };
(window as unknown as { __lab: typeof out }).__lab = out;

let n = 0;
const d = demoSeasideHouse(() => `L${++n}`);
const m = buildModel(d);
const cams = d.cameras ?? [];
const sc = cams[Math.max(0, Math.min(cams.length - 1, camI))];
const dollhouse = /ללא גג/.test(sc.name);
const opts = { levels: null, roofs: !dollhouse, ceilings: !dollhouse, furniture: true };
const solids = visibleSolids(m, opts);
const all = visibleSolids(m, { levels: null, roofs: true, ceilings: true, furniture: true });
const b = solidsBounds(all);

function camera(aspect: number) {
  const c = new THREE.PerspectiveCamera(sc.fov, aspect, sc.eye ? 30 : 200, 2e6);
  c.up.set(0, 0, 1);
  c.position.set(...sc.pos);
  c.lookAt(new THREE.Vector3(...sc.target));
  c.updateMatrixWorld();
  return c;
}

async function run() {
  const t0 = performance.now();
  if (mode === 'v5') {
    setBuildingLook(false);
    setTextureQuality('high');
    const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    r.setSize(W, H, false);
    r.setClearColor(0xeef1f4);
    r.shadowMap.enabled = true;
    host.appendChild(r.domElement);
    const scene = new THREE.Scene();
    for (const s of solids) scene.add(solidObject(d, s, { detail: false, wind: false, texKey: 'v5' }));
    scene.add(groundMesh(d, b.box));
    setupLights(scene, b.c, b.R, { az: 210, alt: 50 }, true);
    const c = camera(W / H);
    r.render(scene, c);
    out.ms = performance.now() - t0;
    info.textContent = `5.0 pipeline · ${Math.round(out.ms as number)} ms`;
    out.ready = true;
    return;
  }
  setBuildingLook(true);
  const qm = (q.get('q') ?? (mode === 'pt' ? 'pro' : 'high')) as QualityMode;
  const eng = new VizEngine();
  eng.setQuality(qm);
  host.appendChild(eng.canvas);
  eng.canvas.style.width = `${W}px`; eng.canvas.style.height = `${H}px`;
  eng.resize(W, H);
  const c = camera(W / H);
  eng.setCamera(c);
  eng.setBounds(b.c, b.R, d.groundLevel, b.box);
  const v = d.viz ?? {};
  eng.setEnv({ landscape: (q.get('land') ?? v.landscape ?? 'sea') as LandscapeId, viewDir: v.viewDir ?? -90, hour: Number(q.get('hour') ?? sc.hour ?? v.hour ?? 15.5), day: v.day ?? 230, lat: v.lat ?? 32, north: d.north, clouds: v.clouds ?? 0.25 });
  eng.interior = sc.eye ? 1 : 0;
  setGroundHoles(holesOf(d));
  for (const s of solids) eng.scene.add(solidObject(d, s, { detail: eng.q.detail, wind: false, texKey: String(eng.q.texPx) }));
  eng.setWindows(windowLights(m, null));
  eng.setLamps(m.lights.filter((l) => !l.decorative));
  // Two frames: the first builds the landscape and the light probe.
  eng.render();
  eng.render();
  out.rtMs = performance.now() - t0;
  if (mode === 'rt') {
    info.textContent = `6.0 real-time · ${qm} · ${Math.round(out.rtMs as number)} ms`;
    const t1 = performance.now();
    for (let i = 0; i < 5; i++) eng.render();
    out.frameMs = (performance.now() - t1) / 5;
    out.ready = true;
    return;
  }
  // Professional still: progressive accumulation (jittered camera for anti-aliasing, the sun jittered over its disc for
  // soft shadows, full ambient occlusion), averaged over many frames.
  const want = Number(q.get('samples') ?? 64);
  const t2 = performance.now();
  const canvas = await eng.progressiveStill(W, H, want, (k) => { info.textContent = `progressive · ${k} / ${want}`; });
  out.ptMs = performance.now() - t2;
  out.samples = want;
  host.innerHTML = '';
  host.appendChild(canvas);
  info.textContent = `progressive render · ${want} samples · ${Math.round((out.ptMs as number) / 1000)} s`;
  out.ready = true;
}

run().catch((e) => { out.error = String(e?.stack ?? e); info.textContent = String(e); out.ready = true; });
