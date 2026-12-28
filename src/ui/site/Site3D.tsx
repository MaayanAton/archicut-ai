// The 3D view of a site project. 6.0: drawn by the visualisation engine (sky, landscape around the site, sun for the
// time of day, image-based light, soft shadows, lamps at dusk), with the quality modes, the time-of-day bar, saved
// cameras and the render studio. The site's own terrain and elements are the same as in 5.0: only the look changes.

import { addStillToSheets, stillForSheet } from '../view3d/studioSheet';
import { itemSize, sheetArea } from '../../site/render/sheet';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { useStore } from '../../document/store';
import { uid } from '../../document/factory';
import type { Project } from '../../document/types';
import { v2 } from '../../geometry/vec';
import { Check, Seg, toast } from '../common';
import { Icons } from '../icons';
import type { SiteData, SiteElement } from '../../site/types';
import type { SavedCamera } from '../../building/types';
import type { SiteModel } from '../../site/section';
import { SITE_PLANTS } from '../../render6/plants/plants';
import { elementGroup, finalSiteObjects, presetDir, siteBounds, surfaceLayers, terrainGroup, type ViewPreset } from '../../site/three';
import { translateEl } from '../../site/edit';
import { baseLevel } from '../../site/prims';
import { fmtLevel } from '../../site/units';
import { lib } from '../../site/library';
import { useSiteUi } from './siteUi';
import { elementOutline, elementPath } from '../../site/outline';
import { closestOnSegment } from '../../site/poly';

/** Streets and paths a walkthrough can start on. */
const WALKWAYS = new Set(['road', 'street-shared', 'path', 'path-stepping']);
import type { GroundHole } from '../../render6/groundHoles';

/** Kinds whose ground is dug out (basins). */
const DUG = new Set(['pond', 'pool', 'pool-kids', 'fountain']);
import { setBuildingLook } from '../../building/three';
import { onTextureLoaded, setTextureQuality } from '../../materials/three';
import { setSurfaceDetail } from '../../surface/store';
import { VizEngine, type LampDef } from '../../render6/engine';
import { QUALITY, autoStep } from '../../render6/quality';
import { Batcher } from '../../render6/batch';
import { Live } from '../../render6/live';
import { nearRadius } from '../../render6/landscape';
import { setGroundHoles } from '../../render6/groundHoles';
import { fmtHour } from '../../render6/sun';
import { EnvPanel, Preparing, QualityPick, ViewMenu, VizHud, envOf, useQualityChoice, useVizState } from '../view3d/viz';
import { Studio, type PathDriver } from '../view3d/Studio';

type SProject = Extract<Project, { type: 'site' }>;

interface Tween { p0: THREE.Vector3; p1: THREE.Vector3; t0: THREE.Vector3; t1: THREE.Vector3; start: number; dur: number }

interface St {
  eng: VizEngine;
  persp: THREE.PerspectiveCamera;
  ortho: THREE.OrthographicCamera;
  camera: THREE.Camera;
  controls: OrbitControls;
  content: THREE.Group;
  terrain: THREE.Group | null;
  selBox: THREE.Box3Helper | null;
  render: () => void;
  bounds: { c: THREE.Vector3; R: number };
  tween: Tween | null;
  /** 6.1: the elements joined by material, and what is drawn when. */
  batcher: Batcher;
  live: Live;
  updateWalk?: () => void;
}

const PRESETS: { v: ViewPreset; label: string }[] = [
  { v: 'iso', label: 'איזומטרי' },
  { v: 'top', label: 'מבט על' },
  { v: 'south', label: 'מדרום' },
  { v: 'north', label: 'מצפון' },
  { v: 'east', label: 'ממזרח' },
  { v: 'west', label: 'ממערב' },
];

const SPEEDS = [{ v: 1.4, label: 'הליכה' }, { v: 3.5, label: 'ריצה' }, { v: 8, label: 'אופניים' }];

type Panel = null | 'env' | 'cams' | 'studio';

/** Light fittings of the site (street lamps): a light at the top of each, for dusk and night. */
function siteLamps(model: SiteModel): LampDef[] {
  const out: LampDef[] = [];
  for (const it of model.items) {
    if (!/lamp|light|bollard/.test(it.e.kind)) continue;
    const g = it.e.geom;
    if (g.type !== 'point') continue;
    const h = it.e.params.h ?? 4000;
    out.push({ x: g.p.x, y: g.p.y, z: baseLevel(it.e, model.terrain) + h - 150, color: '#ffd9a0', power: h > 2000 ? 1.6 : 0.5, type: 'point' });
  }
  return out;
}

export function Site3D({ project, model, setData, compact = false }: { project: SProject; model: SiteModel; setData: (fn: (d: SiteData) => SiteData, record?: boolean) => void; compact?: boolean }) {
  const d = project.data;
  const host = useRef<HTMLDivElement>(null);
  const st = useRef<St | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [proj, setProj] = useState<'persp' | 'ortho'>('persp');
  const [preset, setPreset] = useState<ViewPreset | 'cam'>('iso');
  // Shadows double the drawing work; in big projects they start off (the checkbox turns them on).
  const [shadows, setShadows] = useState(() => project.data.elements.length <= 400);
  const [walk, setWalk] = useState(false);
  const [night, setNight] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [speed, setSpeed] = useState(1.4);
  const [eyeH, setEyeH] = useState(1600);
  const [q, chooseQ, autoMove] = useQualityChoice();
  const qRef = useRef({ q, autoMove });
  qRef.current = { q, autoMove };
  const [qKey, setQKey] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const [viz, setViz] = useVizState(d.viz, (v) => setData((dd) => ({ ...dd, viz: v }), false), 'park');
  const sel = useSiteUi((s) => s.sel);
  const dataRef = useRef(d);
  dataRef.current = d;
  const modelRef = useRef(model);
  modelRef.current = model;
  const walkRef = useRef({ on: false, yaw: 0, pitch: 0, pos: new THREE.Vector3(), keys: new Set<string>(), speed: 1.4, eye: 1600, last: 0 });
  walkRef.current.speed = speed;
  walkRef.current.eye = eyeH;
  const saved = useRef<{ cam: THREE.Camera; pos: THREE.Vector3; q: THREE.Quaternion; fov: number; target: THREE.Vector3 } | null>(null);

  // ---------- renderer, once ----------
  useEffect(() => {
    const el = host.current!;
    let eng: VizEngine;
    try {
      eng = new VizEngine();
    } catch {
      setError('המכשיר לא תומך בתצוגה תלת־ממדית (WebGL). התוכנית, החתכים והגיליונות ממשיכים לעבוד.');
      return;
    }
    const canvas = eng.canvas;
    el.appendChild(canvas);
    const persp = new THREE.PerspectiveCamera(45, 1, 10, 1e7);
    persp.up.set(0, 0, 1);
    const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -1e7, 1e7);
    ortho.up.set(0, 0, 1);
    const content = new THREE.Group(), batcher = new Batcher(content);
    eng.scene.add(content, batcher.group, batcher.first);
    eng.depthFirst = batcher.first;
    const plain = new THREE.Color(0xeef1f4);
    const fitClip = () => {
      const { c, R } = s.bounds;
      const reach = Math.max(R * 2.5 + 12000, nearRadius(R) * 1.05 + R);
      const dist = s.camera.position.distanceTo(c);
      if (s.camera === persp) {
        persp.near = walkRef.current.on ? 40 : Math.max(30, Math.min(Math.max(0, dist - R) * 0.5, 2000));
        persp.far = Math.max(persp.near * 10, dist + reach);
        persp.updateProjectionMatrix();
      } else {
        ortho.near = dist - reach; ortho.far = dist + reach;
        ortho.updateProjectionMatrix();
      }
    };
    const live = new Live(eng, {
      before() {
        fitClip();
        if (eng.camera !== s.camera) eng.setCamera(s.camera);
        eng.plainBackground = s.camera === ortho ? plain : null;
        eng.refreshNear();
      },
      after() {},
      idle: (ms) => (!batcher.pending ? null : batcher.work(ms) ? 'done' : 'more'),
      level(dir) {
        const { q: now, autoMove: move } = qRef.current, to = now.choice === 'auto' ? autoStep(project.id, now.mode, dir) : null;
        if (to) move(to);
      },
      waiting: setWaiting,
    });
    eng.onChange = () => live.renew();
    eng.onRestored = () => { batcher.clear(); batcher.sync(); batcher.work(Infinity); live.reset(); };
    const s: St = { eng, persp, ortho, camera: persp, controls: null as unknown as OrbitControls, content, terrain: null, selBox: null, render: () => live.request(), bounds: { c: new THREE.Vector3(), R: 10000 }, tween: null, batcher, live };
    st.current = s;

    // Selecting and moving elements. Registered before OrbitControls so a drag on the selection does not orbit.
    const ray = new THREE.Raycaster();
    const ndc = (ev: PointerEvent) => { const r = canvas.getBoundingClientRect(); return new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1); };
    const pick = (ev: PointerEvent): string | null => {
      ray.setFromCamera(ndc(ev), s.camera);
      const hit = ray.intersectObjects(content.children, true).find((h) => h.object.userData.id);
      return hit ? (hit.object.userData.id as string) : null;
    };
    let down: { x: number; y: number; id: string | null; drag: null | { plane: THREE.Plane; start: THREE.Vector3; orig: SiteElement[]; moved: boolean } } | null = null;
    const onDown = (ev: PointerEvent) => {
      s.tween = null;
      if (walkRef.current.on) { down = { x: ev.clientX, y: ev.clientY, id: null, drag: null }; return; }
      const id = pick(ev);
      down = { x: ev.clientX, y: ev.clientY, id, drag: null };
      const selNow = useSiteUi.getState().sel;
      if (id && selNow.includes(id) && ev.button === 0) {
        const els = dataRef.current.elements.filter((e) => selNow.includes(e.id));
        const z = baseLevel(els[0], modelRef.current.terrain);
        const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -z);
        ray.setFromCamera(ndc(ev), s.camera);
        const start = new THREE.Vector3();
        if (ray.ray.intersectPlane(plane, start)) {
          down.drag = { plane, start, orig: els, moved: false };
          s.controls.enabled = false;
          canvas.setPointerCapture(ev.pointerId);
        }
      }
    };
    const onMove = (ev: PointerEvent) => {
      const w = walkRef.current;
      live.touch();
      if (w.on && down && ev.buttons) {
        w.yaw -= (ev.movementX || 0) * 0.004;
        w.pitch = Math.max(-1.2, Math.min(1.2, w.pitch - (ev.movementY || 0) * 0.004));
        s.updateWalk?.();
        return;
      }
      if (!down?.drag) return;
      ray.setFromCamera(ndc(ev), s.camera);
      const p = new THREE.Vector3();
      if (!ray.ray.intersectPlane(down.drag.plane, p)) return;
      let dx = p.x - down.drag.start.x, dy = p.y - down.drag.start.y;
      const dd = dataRef.current;
      if (dd.grid.snap && !ev.altKey) { const g = dd.grid.size; dx = Math.round(dx / g) * g; dy = Math.round(dy / g) * g; }
      if (!down.drag.moved) { if (Math.hypot(ev.clientX - down.x, ev.clientY - down.y) < 4) return; down.drag.moved = true; useStore.getState().checkpoint(project.id); }
      const moved = new Map(down.drag.orig.map((o) => [o.id, translateEl(o, v2(dx, dy))]));
      setData((x) => ({ ...x, elements: x.elements.map((e) => moved.get(e.id) ?? e) }), false);
    };
    const onUp = (ev: PointerEvent) => {
      if (!down) return;
      const wasDrag = down.drag?.moved;
      const click = Math.hypot(ev.clientX - down.x, ev.clientY - down.y) < 5;
      s.controls.enabled = !walkRef.current.on;
      if (!wasDrag && click && !walkRef.current.on) {
        const id = down.id;
        const ui = useSiteUi.getState();
        if (ev.shiftKey && id) ui.select(ui.sel.includes(id) ? ui.sel.filter((x) => x !== id) : [...ui.sel, id]);
        else ui.select(id ? [id] : []);
      }
      down = null;
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);

    const controls = new OrbitControls(persp, canvas);
    controls.enableDamping = false;
    controls.screenSpacePanning = true;
    controls.addEventListener('change', s.render);
    controls.addEventListener('start', () => { s.tween = null; });
    s.controls = controls;

    s.updateWalk = () => {
      const w = walkRef.current;
      const cam = s.persp;
      cam.position.copy(w.pos);
      const dir = new THREE.Vector3(Math.cos(w.pitch) * Math.cos(w.yaw), Math.cos(w.pitch) * Math.sin(w.yaw), Math.sin(w.pitch));
      cam.lookAt(w.pos.clone().add(dir));
      s.render();
    };

    let raf = 0;
    const tick = (now: number) => {
      const w = walkRef.current;
      const dt = Math.min(0.1, w.last ? (now - w.last) / 1000 : 0);
      w.last = now;
      if (w.on && w.keys.size) {
        const step = w.speed * 1000 * dt;
        const f = new THREE.Vector3(Math.cos(w.yaw), Math.sin(w.yaw), 0), r = new THREE.Vector3(Math.sin(w.yaw), -Math.cos(w.yaw), 0);
        if (w.keys.has('f')) w.pos.addScaledVector(f, step);
        if (w.keys.has('b')) w.pos.addScaledVector(f, -step);
        if (w.keys.has('r')) w.pos.addScaledVector(r, step);
        if (w.keys.has('l')) w.pos.addScaledVector(r, -step);
        if (w.keys.has('tl')) w.yaw += 1.8 * dt;
        if (w.keys.has('tr')) w.yaw -= 1.8 * dt;
        // The eyes follow the ground.
        w.pos.z = modelRef.current.terrain.z(v2(w.pos.x, w.pos.y)) + w.eye;
        s.updateWalk?.();
      }
      const tw = s.tween;
      if (tw) {
        const k = Math.min(1, (now - tw.start) / tw.dur), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        s.camera.position.lerpVectors(tw.p0, tw.p1, e);
        s.controls.target.lerpVectors(tw.t0, tw.t1, e);
        s.controls.update();
        if (k >= 1) s.tween = null;
        s.render();
      }
      live.tick(now);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const keyMap: Record<string, string> = { ArrowUp: 'f', KeyW: 'f', ArrowDown: 'b', KeyS: 'b', KeyA: 'l', KeyD: 'r', ArrowLeft: 'tl', ArrowRight: 'tr', KeyQ: 'tl', KeyE: 'tr' };
    const kd = (e: KeyboardEvent) => { if (!walkRef.current.on) return; const k = keyMap[e.code]; if (k) { walkRef.current.keys.add(k); e.preventDefault(); } };
    const ku = (e: KeyboardEvent) => { const k = keyMap[e.code]; if (k) walkRef.current.keys.delete(k); };
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);

    const ro = new ResizeObserver(() => resize());
    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      eng.resize(w, h);
      persp.aspect = w / h;
      persp.updateProjectionMatrix();
      const r = s.bounds.R * 0.8 * Math.max(1, h / w);
      ortho.left = (-r * w) / h; ortho.right = (r * w) / h; ortho.top = r; ortho.bottom = -r;
      ortho.updateProjectionMatrix();
      s.render();
    };
    ro.observe(el);
    resize();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      controls.dispose();
      batcher.clear();
      eng.scene.remove(content);
      eng.dispose();
      el.innerHTML = '';
      st.current = null;
      fitted.current = false;
      joinedFor.current = -1;
      lastTerrain.current = null;
    };
  }, [project.id, setData]);

  // ---------- 6.0: quality mode ----------
  useEffect(() => {
    const s = st.current;
    if (!s) return;
    setBuildingLook(q.mode !== 'performance');
    setTextureQuality(q.mode === 'performance' ? 'basic' : 'high');
    setSurfaceDetail(QUALITY[q.mode].surfaces);
    s.batcher.clear();
    s.eng.setQuality(q.mode);
    s.live.reset();
    setQKey((k) => k + 1);
  }, [q.mode, project.id]);

  // 6.1: pictures of materials arrive by themselves: the resting view takes them in.
  useEffect(() => onTextureLoaded(() => st.current?.live.renew()), []);

  // ---------- content: rebuild what changed ----------
  const lastTerrain = useRef<unknown>(null);
  const holesRef = useRef<GroundHole[]>([]);
  /** 6.1: the site for the professional render, at full detail. */
  const finalScene = async () => { const t = st.current?.terrain; return { roots: t ? [t, ...(await finalSiteObjects(model, t.userData.step as number))] : [], holes: holesRef.current }; };
  const fitted = useRef(false);
  const joinedFor = useRef(-1);
  useEffect(() => {
    const s = st.current;
    if (!s || !qKey) return;
    let tg: ReturnType<typeof terrainGroup> | null = null;
    // 6.0 look: leafy plants (the same sizes as in the plan and the sections), swaying when the quality has wind.
    const q6 = QUALITY[q.mode], leafy = q.mode !== 'performance';
    if (lastTerrain.current !== model.terrain || !s.terrain || s.terrain.userData.real !== leafy) {
      if (s.terrain) { s.eng.scene.remove(s.terrain); s.terrain.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
      tg = terrainGroup(d, model, leafy);
      s.terrain = tg.group;
      s.terrain.userData.real = leafy;
      s.terrain.userData.step = tg.step;
      s.terrain.userData.zMin = tg.zMin;
      s.eng.scene.add(s.terrain);
      lastTerrain.current = model.terrain;
    }
    const step = s.terrain.userData.step as number;
    const keep = new Set<THREE.Object3D>();
    let windy = false;
    const layers = surfaceLayers(model);
    // Fewer leaves on each plant when there are very many of them.
    const plants = model.items.filter((it) => it.e.kind in SITE_PLANTS || it.e.kind === 'hedge').length, detail = plants > 150 ? 0 : q.mode === 'pro' && plants < 40 ? 2 : 1;
    for (const it of model.items) {
      const green = leafy && it.s.prims.some((p) => p.role === 'foliage' || p.role === 'water');
      if (green && q6.wind) windy = true;
      const g = elementGroup(it.e.id, it.s, model.terrain, step, leafy ? { kind: it.e.kind, wind: green && q6.wind, e: it.e, detail: green ? detail : 1 } : undefined, layers.get(it.s));
      keep.add(g);
      if (g.parent !== s.content) s.content.add(g);
    }
    for (const c of s.content.children.slice()) if (!keep.has(c)) { s.content.remove(c); c.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
    // The elements are drawn as one joined mesh per material. After a change they are drawn one by one until the
    // materials it touched are joined again, in the next pause (so dragging stays responsive).
    const fresh = joinedFor.current !== qKey;
    joinedFor.current = qKey;
    s.batcher.sync();
    if (fresh) s.batcher.work(Infinity);
    s.eng.touchShadows();
    const b = siteBounds(model, s.terrain.userData.zMin as number);
    s.bounds = { c: b.c, R: b.R };
    // The landscape around the site meets it at the lowest point of its edge.
    const dom = model.terrain.domain;
    let edgeZ = Infinity;
    for (let i = 0; i <= 16; i++) {
      const fx = dom.minX + ((dom.maxX - dom.minX) * i) / 16, fy = dom.minY + ((dom.maxY - dom.minY) * i) / 16;
      for (const p of [v2(fx, dom.minY), v2(fx, dom.maxY), v2(dom.minX, fy), v2(dom.maxX, fy)]) edgeZ = Math.min(edgeZ, model.terrain.z(p));
    }
    if (!Number.isFinite(edgeZ)) edgeZ = model.terrain.base;
    // The landscape's near ground lies just below the site; where the site's ground is dug out (ponds, pools,
    // fountains) it is left out too, so it does not show inside the basins.
    const holes: GroundHole[] = [];
    holesRef.current = holes;
    for (const it of model.items) {
      if (!DUG.has(it.e.kind)) continue;
      const ol = elementOutline(it.e);
      if (!ol.length) continue;
      const xs = ol.map((p) => p.x), ys = ol.map((p) => p.y);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      holes.push({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hw: (x1 - x0) / 2, hh: (y1 - y0) / 2, rot: 0, round: it.e.kind === 'fountain', r: 0 });
    }
    setGroundHoles(holes);
    const box = new THREE.Box3(new THREE.Vector3(dom.minX, dom.minY, edgeZ), new THREE.Vector3(dom.maxX, dom.maxY, b.zMax));
    s.eng.setBounds(b.c, b.R, edgeZ - 60, box);
    s.eng.setLamps(siteLamps(model));
    s.eng.windy = windy;
    if (!fitted.current) { fitted.current = true; applyPreset('iso', proj, false); }
    s.render();
  }, [model, d, qKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- 6.0: environment ----------
  useEffect(() => {
    const s = st.current;
    if (!s) return;
    s.eng.setEnv(envOf(viz, d.north ?? 0, night));
    s.eng.setLampsDay(viz.lampsDay);
    s.render();
  }, [viz, night, d.north, qKey]);
  useEffect(() => { st.current?.eng.setShadows(shadows); st.current?.render(); }, [shadows, qKey]);

  // Selection box.
  useEffect(() => {
    const s = st.current;
    if (!s) return;
    if (s.selBox) { s.eng.scene.remove(s.selBox); s.selBox = null; }
    const groups = s.content.children.filter((g) => sel.includes(g.userData.id));
    if (groups.length) {
      const box = new THREE.Box3();
      for (const g of groups) box.expandByObject(g);
      s.selBox = new THREE.Box3Helper(box, new THREE.Color(0xe8590c));
      (s.selBox.material as THREE.LineBasicMaterial).toneMapped = false;
      s.eng.scene.add(s.selBox);
    }
    s.render();
  }, [sel, model]);

  const moveTo = (pos: THREE.Vector3, target: THREE.Vector3, smooth: boolean) => {
    const s = st.current;
    if (!s) return;
    if (smooth && s.camera === s.persp) s.tween = { p0: s.camera.position.clone(), p1: pos.clone(), t0: s.controls.target.clone(), t1: target.clone(), start: performance.now(), dur: 650 };
    else { s.tween = null; s.camera.position.copy(pos); s.controls.target.copy(target); s.controls.update(); }
    s.render();
  };

  const applyPreset = (v: ViewPreset, which = proj, smooth = true) => {
    const s = st.current;
    if (!s) return;
    setPreset(v);
    const { c, R } = s.bounds;
    const dir = presetDir(v);
    const cam = which === 'persp' ? s.persp : s.ortho;
    const switched = s.camera !== cam;
    s.camera = cam;
    s.controls.object = cam;
    const el = host.current!;
    if (which === 'persp') {
      if (s.persp.fov !== 45) { s.persp.fov = 45; s.persp.updateProjectionMatrix(); }
      // Fit the site in the narrower of the two fields of view, so it is whole on a phone held upright too.
      const aspect = (el.clientWidth || 1) / (el.clientHeight || 1);
      const half = Math.min(THREE.MathUtils.degToRad(22.5), Math.atan(Math.tan(THREE.MathUtils.degToRad(22.5)) * aspect));
      moveTo(c.clone().addScaledVector(dir, (R * 0.85) / Math.sin(half)), c, smooth && !switched);
    } else {
      s.ortho.zoom = 1;
      const w = el.clientWidth || 1, h = el.clientHeight || 1;
      const r = R * 0.8 * Math.max(1, h / w);
      s.ortho.left = (-r * w) / h; s.ortho.right = (r * w) / h; s.ortho.top = r; s.ortho.bottom = -r;
      s.ortho.updateProjectionMatrix();
      moveTo(c.clone().addScaledVector(dir, R * 4), c, false);
    }
  };

  const stopWalk = () => { walkRef.current.on = false; walkRef.current.keys.clear(); setWalk(false); if (st.current) st.current.controls.enabled = true; };
  const startWalk = (at?: { pos: THREE.Vector3; target: THREE.Vector3 }) => {
    const s = st.current;
    if (!s) return;
    const w = walkRef.current;
    if (walk && !at) { stopWalk(); applyPreset(preset === 'cam' ? 'iso' : preset, 'persp'); return; }
    setProj('persp');
    s.tween = null;
    s.camera = s.persp;
    s.controls.object = s.persp;
    s.controls.enabled = false;
    w.on = true;
    if (s.persp.fov !== 60) { s.persp.fov = 60; s.persp.updateProjectionMatrix(); }
    if (at) {
      w.pos.copy(at.pos);
      const dv = at.target.clone().sub(at.pos);
      w.yaw = Math.atan2(dv.y, dv.x);
      w.pitch = Math.atan2(dv.z, Math.hypot(dv.x, dv.y));
    } else {
      const dom = model.terrain.domain;
      // 6.0: start on the street or path nearest to the middle of the south edge, looking along it into the site;
      // without any, at the south edge looking north (as before).
      const from = v2(dom.minX + (dom.maxX - dom.minX) * 0.5, dom.minY + 1500);
      const mid = v2((dom.minX + dom.maxX) / 2, (dom.minY + dom.maxY) / 2);
      let best: { p: { x: number; y: number }; yaw: number; d: number } | null = null;
      for (const it of model.items) {
        if (!WALKWAYS.has(it.e.kind) || it.e.geom.type !== 'line') continue;
        const path = elementPath(it.e);
        for (let i = 0; i + 1 < path.length; i++) {
          const c = closestOnSegment(from, path[i], path[i + 1]);
          if (best && c.d >= best.d) continue;
          let yaw = Math.atan2(path[i + 1].y - path[i].y, path[i + 1].x - path[i].x);
          if (Math.cos(yaw) * (mid.x - c.q.x) + Math.sin(yaw) * (mid.y - c.q.y) < 0) yaw += Math.PI;
          best = { p: c.q, yaw, d: c.d };
        }
      }
      w.pos.set(best ? best.p.x : from.x, best ? best.p.y : from.y, 0);
      w.pos.z = model.terrain.z(v2(w.pos.x, w.pos.y)) + eyeH;
      w.yaw = best ? best.yaw : Math.PI / 2;
      w.pitch = -0.05;
    }
    setWalk(true);
    s.updateWalk?.();
  };
  useEffect(() => {
    const w = walkRef.current;
    if (!w.on) return;
    w.pos.z = model.terrain.z(v2(w.pos.x, w.pos.y)) + eyeH;
    st.current?.updateWalk?.();
  }, [eyeH]); // eslint-disable-line react-hooks/exhaustive-deps
  const hold = (k: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); walkRef.current.keys.add(k); },
    onPointerUp: () => walkRef.current.keys.delete(k),
    onPointerLeave: () => walkRef.current.keys.delete(k),
  });

  /** 6.0: F brings the selected elements to the middle of the view, close up, from the current direction. */
  const focusSelection = () => {
    const s = st.current;
    const ids = new Set(useSiteUi.getState().sel);
    if (!s || !ids.size || s.camera !== s.persp) return;
    const box = new THREE.Box3();
    for (const g of s.content.children) if (ids.has(g.userData.id)) box.expandByObject(g);
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3()), r = Math.max(1500, box.getSize(new THREE.Vector3()).length() / 2);
    const dir = s.camera.position.clone().sub(s.controls.target).normalize();
    const dist = r / Math.sin(THREE.MathUtils.degToRad(s.persp.fov / 2)) * 1.1;
    s.tween = { p0: s.camera.position.clone(), p1: c.clone().addScaledVector(dir, dist), t0: s.controls.target.clone(), t1: c, start: performance.now(), dur: 650 };
    setPreset('cam');
    s.render();
  };

  // 6.0: keyboard: T = top view, F = the selection close up, Esc leaves the walkthrough (only in the full 3D tab).
  useEffect(() => {
    if (compact) return;
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') || document.querySelector('.overlay')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Escape' && walkRef.current.on) { stopWalk(); return; }
      if (e.code === 'KeyT' && !walkRef.current.on) { setProj('persp'); applyPreset('top', 'persp'); }
      if (e.code === 'KeyF' && !walkRef.current.on) focusSelection();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  // ---------- saved cameras ----------
  const cams = d.cameras ?? [];
  const saveCam = () => {
    const s = st.current;
    if (!s || s.camera !== s.persp) { toast('אפשר לשמור מבט בפרספקטיבה בלבד.'); return; }
    const p = s.persp.position;
    const tg = walkRef.current.on ? p.clone().add(s.persp.getWorldDirection(new THREE.Vector3()).multiplyScalar(3000)) : s.controls.target.clone();
    const r = (x: number) => Math.round(x);
    let n = cams.length + 1;
    while (cams.some((c) => c.name === `מבט ${n}`)) n++;
    const cam: SavedCamera = { id: uid(), name: `מבט ${n}`, pos: [r(p.x), r(p.y), r(p.z)], target: [r(tg.x), r(tg.y), r(tg.z)], fov: Math.round(s.persp.fov), hour: viz.hour, landscape: viz.landscape, ...(walkRef.current.on ? { eye: true } : {}) };
    setData((dd) => ({ ...dd, cameras: [...(dd.cameras ?? []), cam] }));
    toast(`המבט נשמר בשם "${cam.name}"`);
  };
  const goCam = (c: SavedCamera) => {
    const s = st.current;
    if (!s) return;
    const pos = new THREE.Vector3(...c.pos), target = new THREE.Vector3(...c.target);
    if (c.hour !== undefined || c.landscape) setViz({ ...(c.hour !== undefined ? { hour: c.hour } : {}), ...(c.landscape ? { landscape: c.landscape as typeof viz.landscape } : {}) });
    setNight(false);
    if (c.eye) { startWalk({ pos, target }); setPreset('cam'); return; }
    if (walk) stopWalk();
    setProj('persp');
    const switched = s.camera !== s.persp;
    s.camera = s.persp;
    s.controls.object = s.persp;
    if (s.persp.fov !== c.fov) { s.persp.fov = c.fov; s.persp.updateProjectionMatrix(); }
    moveTo(pos, target, !switched);
    setPreset('cam');
  };
  const driver: PathDriver = {
    begin() {
      const s = st.current;
      if (!s) return;
      s.tween = null;
      const p = s.persp;
      saved.current = { cam: s.camera, pos: p.position.clone(), q: p.quaternion.clone(), fov: p.fov, target: s.controls.target.clone() };
      s.camera = p;
      s.eng.setCamera(p);
      s.eng.plainBackground = null;
      p.near = 60; p.far = 2e6;
    },
    set(pos, target, fov) {
      const p = st.current?.persp;
      if (!p) return;
      p.position.copy(pos); p.up.set(0, 0, 1); p.lookAt(target); p.fov = fov; p.updateMatrixWorld();
    },
    end() {
      const s = st.current, sv = saved.current;
      if (!s || !sv) return;
      s.camera = sv.cam;
      s.persp.position.copy(sv.pos); s.persp.quaternion.copy(sv.q); s.persp.fov = sv.fov; s.persp.updateProjectionMatrix();
      s.controls.target.copy(sv.target);
      if (!walkRef.current.on) s.controls.update(); else s.updateWalk?.();
      saved.current = null;
      s.render();
    },
  };

  const selEl = sel.length === 1 ? d.elements.find((e) => e.id === sel[0]) : null;
  const waterView = ['sea', 'beach', 'med', 'sunset-sea', 'lake', 'river'].includes(viz.landscape);

  return (
    <div className="stage-col three-stage v6">
      {!compact && (
        <div className="toolbar view3d-bar" role="toolbar" aria-label="מבטים">
          <Seg value={preset as ViewPreset} options={PRESETS.map((p) => ({ v: p.v, label: p.label }))} onChange={(v) => { if (walk) stopWalk(); applyPreset(v); }} ariaLabel="מבט" />
          <button className={`btn sm ${walk ? 'active' : ''}`} aria-pressed={walk} aria-label="סיור בגובה העיניים" title="הליכה בגובה העיניים" onClick={() => startWalk()}>{Icons.walk} סיור</button>
          <ViewMenu>
            <Check checked={shadows} onChange={setShadows}>צללים</Check>
            <div className="env-row two"><span>הטלה</span><Seg value={proj} options={[{ v: 'persp', label: 'פרספקטיבה' }, { v: 'ortho', label: 'מקבילי' }]} onChange={(v) => { setProj(v); if (walk) stopWalk(); applyPreset(preset === 'cam' ? 'iso' : preset, v); }} ariaLabel="סוג הטלה" /></div>
            <QualityPick choice={q.choice} mode={q.mode} onChange={chooseQ} />
          </ViewMenu>
          <button className={`btn sm ${panel === 'env' ? 'active' : ''}`} aria-pressed={panel === 'env'} onClick={() => setPanel(panel === 'env' ? null : 'env')}>{Icons.sun} סביבה ותאורה</button>
          <button className={`btn sm ${panel === 'cams' ? 'active' : ''}`} aria-pressed={panel === 'cams'} onClick={() => setPanel(panel === 'cams' ? null : 'cams')}>{Icons.camera} מצלמות{cams.length ? ` (${cams.length})` : ''}</button>
          <button className={`btn sm primary ${panel === 'studio' ? 'active' : ''}`} aria-pressed={panel === 'studio'} onClick={() => setPanel(panel === 'studio' ? null : 'studio')}>{Icons.photo} סטודיו להדמיה</button>
        </div>
      )}
      <div className="three-wrap">
        <div className="three-host" ref={host} data-testid="site-3d" />
        {waiting && <Preparing />}
        {error && <div className="notice warn" style={{ margin: 16, position: 'relative' }}>{Icons.warn}<span>{error}</span></div>}
        {walk && (
          <div className="walk-pad" aria-label="שליטה בסיור">
            <button className="btn icon" aria-label="פנייה שמאלה" {...hold('tl')}>↶</button>
            <button className="btn icon" aria-label="קדימה" {...hold('f')}>▲</button>
            <button className="btn icon" aria-label="פנייה ימינה" {...hold('tr')}>↷</button>
            <button className="btn icon" aria-label="צעד שמאלה" {...hold('l')}>◀</button>
            <button className="btn icon" aria-label="אחורה" {...hold('b')}>▼</button>
            <button className="btn icon" aria-label="צעד ימינה" {...hold('r')}>▶</button>
          </div>
        )}
        {walk && !compact && (
          <div className="walk-opts" role="group" aria-label="הגדרות הסיור">
            <Seg value={speed} options={SPEEDS.map((x) => ({ v: x.v, label: x.label }))} onChange={setSpeed} ariaLabel="מהירות התנועה" />
            <label className="env-row tight"><span>גובה העיניים</span>
              <input type="range" min={900} max={2000} step={10} value={eyeH} aria-label="גובה העיניים" onChange={(e) => setEyeH(Number(e.target.value))} />
              <output>{(eyeH / 1000).toFixed(2)} מ׳</output>
            </label>
          </div>
        )}
        {!compact && !error && <VizHud s={viz} set={setViz} night={night} setNight={setNight} />}
        {!compact && panel === 'env' && <EnvPanel s={viz} set={setViz} north={d.north ?? 0} waterView={waterView} onClose={() => setPanel(null)} />}
        {!compact && panel === 'cams' && (
          <div className="env-panel cams-panel" role="dialog" aria-label="מצלמות שמורות">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong>מצלמות שמורות</strong>
              <button className="btn ghost icon sm" onClick={() => setPanel(null)} aria-label="סגירת המצלמות">{Icons.close}</button>
            </div>
            <button className="btn sm primary" onClick={saveCam}>{Icons.plus} שמירת המבט הנוכחי</button>
            {!cams.length && <p className="small muted">עדיין אין מבטים שמורים. כוונו את המבט ולחצו "שמירת המבט הנוכחי".</p>}
            <ul className="cam-list">
              {cams.map((c) => (
                <li key={c.id}>
                  <button className="btn sm" onClick={() => goCam(c)} title="מעבר חלק אל המבט">{c.eye ? Icons.walk : Icons.camera}</button>
                  <input className="input" value={c.name} aria-label="שם המבט" onChange={(e) => setData((dd) => ({ ...dd, cameras: (dd.cameras ?? []).map((x) => (x.id === c.id ? { ...x, name: e.target.value } : x)) }), false)} />
                  <span className="small muted">{c.hour !== undefined ? fmtHour(c.hour) : ''}</span>
                  <button className="btn ghost icon sm" aria-label={`מחיקת ${c.name}`} onClick={() => setData((dd) => ({ ...dd, cameras: (dd.cameras ?? []).filter((x) => x.id !== c.id) }))}>{Icons.trash}</button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {!compact && panel === 'studio' && st.current && (
          <Studio eng={st.current.eng} name={project.name} viz={viz} setViz={setViz} onClose={() => setPanel(null)} redraw={() => st.current?.render()} cams={cams} driver={driver} scene={finalScene} onToSheet={async (url) => { const img = await stillForSheet(url); let to = ''; setData((dd) => { const r = addStillToSheets(dd.sheets, img, 'הדמיה', uid, (s) => ({ area: sheetArea(s), taken: s.items.map((it) => ({ x: it.x, y: it.y, ...itemSize(dd, modelRef.current, it) })) })); to = r.sheet.name; return { ...dd, sheets: r.sheets }; }); toast(`התמונה נוספה לגיליון "${to}". אפשר להזיז ולשנות את גודלה בלשונית הגיליונות.`); }} />
        )}
        <div className={`three-hint small ${compact ? '' : 'top'}`}>
          {walk ? `סיור: חיצים או W/A/S/D להליכה, Q/E לפנייה, גרירה להסתכלות. גובה העיניים ${(eyeH / 1000).toFixed(2)} מ׳ מעל הקרקע.` : `גרירה: סיבוב · גלגלת/צביטה: זום · קליק ימני או שתי אצבעות: הזזה · לחיצה: בחירה · גרירת אלמנט נבחר: הזזה${compact ? '' : ' · T: מבט על · F: התקרבות לנבחר'}`}
          {selEl && !walk && <> · נבחר: {selEl.name || lib(selEl.kind).label} ({fmtLevel(baseLevel(selEl, model.terrain))})</>}
        </div>
      </div>
    </div>
  );
}
