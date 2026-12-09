// Synchronised 3D view of the building: built from the same model as the plan, sections and tables.
// Selecting here selects in the plan; dragging a selected piece of furniture (or a column / stair) moves it in the plan too.

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { useStore } from '../../document/store';
import type { Project } from '../../document/types';
import { v2 } from '../../geometry/vec';
import { Check, Seg } from '../common';
import { Icons } from '../icons';
import type { BuildingModel } from '../../building/model';
import { levelOf, sortedLevels } from '../../building/model';
import { findEl, translateIds } from '../../building/edit';
import { clearGroupCache, groundMesh, presetDir, setupLights, solidGroup, solidsBounds, visibleSolids, type ViewPreset } from '../../building/three';
import { onTextureLoaded, setCustomImages, setTextureQuality } from '../../materials/three';
import type { BuildingData } from '../../building/types';
import { EL_LABELS } from '../../building/edit';
import { useBldUi } from './bldUi';
import { hintBelow, type SetB } from './PlanEditor';
import { findSurface, surfaceAt, toggleSurf, type SurfRef } from '../../building/surfaces';
import { wallLength } from '../../building/openings';

type BProject = Extract<Project, { type: 'building' }>;

interface St {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  persp: THREE.PerspectiveCamera;
  ortho: THREE.OrthographicCamera;
  camera: THREE.Camera;
  controls: OrbitControls;
  content: THREE.Group;
  ground: THREE.Mesh | null;
  lights: THREE.Object3D[];
  /** 4.0: lights of the light fittings (night mode). */
  lamps: THREE.Object3D[];
  selBox: THREE.Box3Helper | null;
  /** 5.0: highlight of the chosen wall surfaces. */
  surfMarks: THREE.Group | null;
  render: () => void;
  bounds: { c: THREE.Vector3; R: number };
  updateWalk?: () => void;
}

const PRESETS: { v: ViewPreset; label: string }[] = [
  { v: 'iso', label: 'איזומטרי' },
  { v: 'top', label: 'מבט על' },
  { v: 'south', label: 'דרום' },
  { v: 'north', label: 'צפון' },
  { v: 'east', label: 'מזרח' },
  { v: 'west', label: 'מערב' },
];

export type LevelShow = 'all' | 'upto' | 'only';

/** Elements that can be dragged in 3D (on the floor plane). */
const DRAGGABLE = new Set(['furniture', 'column', 'stair']);

export function Building3D({ project, model, setData, levelId, compact = false }: { project: BProject; model: BuildingModel; setData: SetB; levelId: string; compact?: boolean }) {
  const d = project.data;
  const host = useRef<HTMLDivElement>(null);
  const st = useRef<St | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [proj, setProj] = useState<'persp' | 'ortho'>('persp');
  const [preset, setPreset] = useState<ViewPreset>('iso');
  const [shadows, setShadows] = useState(true);
  const [sun, setSun] = useState({ az: 210, alt: 50 });
  const [walk, setWalk] = useState(false);
  const [levelShow, setLevelShow] = useState<LevelShow>('all');
  const [roofs, setRoofs] = useState(true);
  const [ceilings, setCeilings] = useState(false);
  const [furniture, setFurniture] = useState(true);
  const [cut, setCut] = useState(false);
  const [night, setNight] = useState(false);
  const [quality, setQuality] = useState<'basic' | 'high'>(() => { try { return localStorage.getItem('archicut-3d-quality') === 'basic' ? 'basic' : 'high'; } catch { return 'high'; } });
  const [qKey, setQKey] = useState(0);
  const sel = useBldUi((s) => s.sel);
  const dataRef = useRef(d);
  dataRef.current = d;
  const levelRef = useRef(levelId);
  levelRef.current = levelId;
  const modelRef = useRef(model);
  modelRef.current = model;
  /** The first content of a new 3D view frames the camera (also after the view is set up again). */
  const fitted = useRef(false);
  const walkRef = useRef({ on: false, yaw: 0, pitch: 0, pos: new THREE.Vector3(), keys: new Set<string>(), z: 0 });

  const level = levelOf(d, levelId);
  const sorted = sortedLevels(d);
  const shownLevels = levelShow === 'all' ? null : new Set(sorted.filter((l) => (levelShow === 'only' ? l.id === levelId : l.elevation <= level.elevation + 1)).map((l) => l.id));
  // With a horizontal cut, the levels above the active one are hidden (their floors would cover the cut).
  const levelsForView = cut ? new Set(sorted.filter((l) => l.elevation <= level.elevation + 1 && (levelShow !== 'only' || l.id === levelId)).map((l) => l.id)) : shownLevels;
  const opts = { levels: levelsForView, roofs: roofs && !cut, ceilings: ceilings && !cut, furniture, cutZ: cut ? level.elevation + 1200 : undefined };

  // ---------- renderer, once ----------
  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    } catch {
      setError('המכשיר לא תומך בתצוגה תלת־ממדית (WebGL). התוכנית, החתכים, הטבלאות והגיליונות ממשיכים לעבוד.');
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0xeef1f4);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const persp = new THREE.PerspectiveCamera(45, 1, 10, 1e7);
    persp.up.set(0, 0, 1);
    const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -1e7, 1e7);
    ortho.up.set(0, 0, 1);
    const content = new THREE.Group();
    scene.add(content);
    const s: St = { renderer, scene, persp, ortho, camera: persp, controls: null as unknown as OrbitControls, content, ground: null, lights: [], lamps: [], selBox: null, surfMarks: null, render: () => {}, bounds: { c: new THREE.Vector3(), R: 10000 } };
    let frame = 0;
    // 5.0: the depth range follows the camera (a fixed 10 mm .. 10 km range made thin parts such as a sink or a
    // tap flicker and vanish into the worktop when seen from a few metres away).
    const fitClip = () => {
      const { c, R } = s.bounds;
      const reach = R * 2.5 + 12000; // the building and the ground plane around it
      const cam = s.camera;
      const dist = cam.position.distanceTo(c);
      if (cam === persp) {
        const groundZ = (dataRef.current.groundLevel ?? 0) - 30;
        const dn = Math.min(Math.max(0, dist - R), Math.abs(cam.position.z - groundZ));
        const dT = walkRef.current.on ? 0 : cam.position.distanceTo(s.controls.target);
        persp.near = walkRef.current.on ? 25 : dn > 0 ? Math.max(10, dn * 0.7) : Math.max(10, Math.min(dT / 60, 150));
        persp.far = Math.max(persp.near * 10, dist + reach);
        persp.updateProjectionMatrix();
      } else {
        ortho.near = dist - reach; ortho.far = dist + reach;
        ortho.updateProjectionMatrix();
      }
    };
    s.render = () => { if (frame) return; frame = requestAnimationFrame(() => { frame = 0; fitClip(); renderer.render(scene, s.camera); }); };
    st.current = s;

    const ray = new THREE.Raycaster();
    const ndc = (ev: PointerEvent) => { const r = renderer.domElement.getBoundingClientRect(); return new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1); };
    /** 5.0: every element under the pointer, nearest first (one entry per element), with the first hit's point. */
    const pickAll = (ev: PointerEvent): { ids: string[]; hits: THREE.Intersection[] } => {
      ray.setFromCamera(ndc(ev), s.camera);
      const ids: string[] = [], hits: THREE.Intersection[] = [];
      for (const h of ray.intersectObjects(content.children, true)) {
        const id = h.object.userData.id as string | undefined;
        if (!id || ids.includes(id) || !findEl(dataRef.current, id)) continue;
        ids.push(id); hits.push(h);
      }
      return { ids, hits };
    };
    /** A second click at the same spot selects the next element under it (the floor under a rug, a wall behind a lamp). */
    let lastClick: { x: number; y: number } | null = null;
    let down: { x: number; y: number; id: string | null; ids: string[]; hits: THREE.Intersection[]; drag: null | { plane: THREE.Plane; start: THREE.Vector3; orig: BuildingData; ids: string[]; moved: boolean } } | null = null;
    const onDown = (ev: PointerEvent) => {
      if (walkRef.current.on) { down = { x: ev.clientX, y: ev.clientY, id: null, ids: [], hits: [], drag: null }; return; }
      const { ids, hits } = pickAll(ev);
      const id = ids[0] ?? null;
      down = { x: ev.clientX, y: ev.clientY, id, ids, hits, drag: null };
      const selNow = useBldUi.getState().sel;
      const dd = dataRef.current;
      const movable = selNow.filter((x) => DRAGGABLE.has(findEl(dd, x)?.type ?? ''));
      if (id && selNow.includes(id) && movable.includes(id) && ev.button === 0) {
        const lvl = dd.levels.find((l) => l.id === (findEl(dd, id)!.el as unknown as { levelId: string }).levelId);
        const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -(lvl?.elevation ?? 0));
        ray.setFromCamera(ndc(ev), s.camera);
        const start = new THREE.Vector3();
        if (ray.ray.intersectPlane(plane, start)) {
          down.drag = { plane, start, orig: dd, ids: movable, moved: false };
          s.controls.enabled = false;
          renderer.domElement.setPointerCapture(ev.pointerId);
        }
      }
    };
    const onMove = (ev: PointerEvent) => {
      const w = walkRef.current;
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
      const { orig, ids } = down.drag;
      setData(() => translateIds(orig, ids, v2(dx, dy)), false);
    };
    const onUp = (ev: PointerEvent) => {
      if (!down) return;
      const wasDrag = down.drag?.moved;
      const click = Math.hypot(ev.clientX - down.x, ev.clientY - down.y) < 5;
      s.controls.enabled = !walkRef.current.on;
      if (!wasDrag && click && !walkRef.current.on) {
        let id = down.id;
        const ui = useBldUi.getState();
        const again = !!lastClick && Math.hypot(ev.clientX - lastClick.x, ev.clientY - lastClick.y) < 6;
        if (!ev.shiftKey && again && ui.sel.length === 1 && down.ids.length > 1) {
          const i = down.ids.indexOf(ui.sel[0]);
          if (i >= 0) id = down.ids[(i + 1) % down.ids.length];
        } else if (!ev.shiftKey && down.ids.length > 1) hintBelow(dataRef.current, down.ids);
        lastClick = { x: ev.clientX, y: ev.clientY };
        // 5.0: a wall is chosen with the surface that was clicked (its side from the face hit, the room there).
        const hit = id ? down.hits[down.ids.indexOf(id)] : undefined;
        const wl = id ? dataRef.current.walls.find((x) => x.id === id) : undefined;
        const sref = wl && hit ? surfaceFromHit(modelRef.current, wl, hit) : null;
        if (ev.shiftKey && id && sref) { const surf = toggleSurf(ui.surf, sref); ui.select([...new Set([...ui.sel.filter((x) => !dataRef.current.walls.some((w) => w.id === x) || surf.some((r) => r.wallId === x)), ...surf.map((r) => r.wallId)])], surf); }
        else if (ev.shiftKey && id) ui.select(ui.sel.includes(id) ? ui.sel.filter((x) => x !== id) : [...ui.sel, id]);
        else ui.select(id ? [id] : [], sref ? [sref] : []);
      }
      down = null;
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('pointercancel', onUp);

    const controls = new OrbitControls(persp, renderer.domElement);
    controls.enableDamping = false;
    controls.screenSpacePanning = true;
    controls.addEventListener('change', s.render);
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
    const tick = () => {
      const w = walkRef.current;
      if (w.on && w.keys.size) {
        const speed = 40; // mm per frame ≈ 2.4 km/h at 60 fps
        const f = new THREE.Vector3(Math.cos(w.yaw), Math.sin(w.yaw), 0), r = new THREE.Vector3(Math.sin(w.yaw), -Math.cos(w.yaw), 0);
        if (w.keys.has('f')) w.pos.addScaledVector(f, speed);
        if (w.keys.has('b')) w.pos.addScaledVector(f, -speed);
        if (w.keys.has('r')) w.pos.addScaledVector(r, speed);
        if (w.keys.has('l')) w.pos.addScaledVector(r, -speed);
        if (w.keys.has('tl')) w.yaw += 0.03;
        if (w.keys.has('tr')) w.yaw -= 0.03;
        w.pos.z = w.z;
        s.updateWalk?.();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const keyMap: Record<string, string> = { ArrowUp: 'f', KeyW: 'f', ArrowDown: 'b', KeyS: 'b', KeyA: 'l', KeyD: 'r', ArrowLeft: 'tl', ArrowRight: 'tr', KeyQ: 'tl', KeyE: 'tr' };
    const kd = (e: KeyboardEvent) => { if (!walkRef.current.on) return; const k = keyMap[e.code]; if (k) { walkRef.current.keys.add(k); e.preventDefault(); e.stopPropagation(); } };
    const ku = (e: KeyboardEvent) => { const k = keyMap[e.code]; if (k) walkRef.current.keys.delete(k); };
    window.addEventListener('keydown', kd, true);
    window.addEventListener('keyup', ku);

    const ro = new ResizeObserver(() => resize());
    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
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
      cancelAnimationFrame(frame);
      ro.disconnect();
      window.removeEventListener('keydown', kd, true);
      window.removeEventListener('keyup', ku);
      controls.dispose();
      renderer.dispose();
      el.innerHTML = '';
      st.current = null;
      fitted.current = false;
    };
  }, [project.id, setData]);

  // ---------- 4.0: custom images, texture quality ----------
  useEffect(() => { setCustomImages(d.images); }, [d.images]);
  useEffect(() => onTextureLoaded(() => st.current?.render()), []);
  useEffect(() => {
    setTextureQuality(quality);
    try { localStorage.setItem('archicut-3d-quality', quality); } catch { /* private mode */ }
    const s = st.current;
    if (s) s.renderer.setPixelRatio(quality === 'high' ? Math.min(window.devicePixelRatio, 2) : 1);
  }, [quality]);

  // ---------- content ----------
  const optsKey = `${[...(opts.levels ?? [])].join(',')}|${opts.roofs}|${opts.ceilings}|${opts.furniture}|${opts.cutZ}|${qKey}`;
  useEffect(() => {
    const s = st.current;
    if (!s) return;
    const solids = visibleSolids(model, opts);
    const keep = new Set<THREE.Object3D>();
    for (const so of solids) {
      const g = solidGroup(so);
      keep.add(g);
      if (g.parent !== s.content) s.content.add(g);
    }
    for (const c of s.content.children.slice()) if (!keep.has(c)) s.content.remove(c);
    const all = visibleSolids(model, { levels: null, roofs: true, ceilings: true, furniture: true });
    const b = solidsBounds(all.length ? all : solids);
    const boundsChanged = !fitted.current || b.c.distanceTo(s.bounds.c) > 500 || Math.abs(b.R - s.bounds.R) > 500;
    s.bounds = { c: b.c, R: b.R };
    if (s.ground) { s.scene.remove(s.ground); s.ground.geometry.dispose(); }
    s.ground = groundMesh(d, b.box);
    s.scene.add(s.ground);
    if (boundsChanged || !s.lights.length) {
      for (const l of s.lights) s.scene.remove(l);
      const before = s.scene.children.length;
      setupLights(s.scene, b.c, b.R, sun, shadows);
      s.lights = s.scene.children.slice(before);
    }
    if (!fitted.current) { fitted.current = true; applyPreset('iso'); }
    s.render();
  }, [model, optsKey, d.groundLevel]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lights and shadows.
  useEffect(() => {
    const s = st.current;
    if (!s) return;
    for (const l of s.lights) s.scene.remove(l);
    const before = s.scene.children.length;
    setupLights(s.scene, s.bounds.c, s.bounds.R, sun, shadows && !night);
    s.lights = s.scene.children.slice(before);
    s.renderer.shadowMap.enabled = shadows && !night;
    s.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true; });
    s.render();
  }, [sun, shadows, night]);

  // 4.0: night mode: the daylight is dimmed and the light fittings that are on light the scene (at most 12 lights,
  // the active level first, so the view stays fast). Decorative fittings only glow.
  const lampKey = night ? model.lights.map((l) => `${l.id}|${l.x}|${l.y}|${l.z}|${l.color}|${l.power}|${l.type}|${l.decorative}`).join(';') : '';
  useEffect(() => {
    const s = st.current;
    if (!s) return;
    for (const l of s.lamps) s.scene.remove(l);
    s.lamps = [];
    for (const l of s.lights) {
      const L = l as THREE.Light;
      if ((L as THREE.HemisphereLight).isHemisphereLight) L.intensity = night ? 0.16 : 1.25;
      else if ((L as THREE.DirectionalLight).isDirectionalLight) L.intensity = night ? 0.06 : 2.0;
    }
    s.renderer.setClearColor(night ? 0x1c2330 : 0xeef1f4);
    if (night) {
      const list = model.lights.filter((l) => !l.decorative).sort((a, b) => Number(b.levelId === levelId) - Number(a.levelId === levelId) || b.power - a.power).slice(0, 12);
      for (const l of list) {
        const col = new THREE.Color(l.color);
        if (l.type === 'spot') {
          const sp = new THREE.SpotLight(col, 3.2 * l.power, 6000, Math.PI / 3.2, 0.6, 0);
          sp.position.set(l.x, l.y, l.z);
          sp.target.position.set(l.x, l.y, l.z - 1000);
          s.scene.add(sp, sp.target);
          s.lamps.push(sp, sp.target);
        } else {
          const pl = new THREE.PointLight(col, (l.type === 'strip' ? 1.6 : 2.4) * l.power, l.type === 'strip' ? 3200 : 5200, 0);
          pl.position.set(l.x, l.y, l.z);
          s.scene.add(pl);
          s.lamps.push(pl);
        }
      }
    }
    s.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true; });
    s.render();
  }, [lampKey, night, levelId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Selection box.
  useEffect(() => {
    const s = st.current;
    if (!s) return;
    if (s.selBox) { s.scene.remove(s.selBox); s.selBox = null; }
    const groups = s.content.children.filter((g) => sel.includes(g.userData.id));
    if (groups.length) {
      const box = new THREE.Box3();
      for (const g of groups) box.expandByObject(g);
      s.selBox = new THREE.Box3Helper(box, new THREE.Color(0xe8590c));
      s.scene.add(s.selBox);
    }
    s.render();
  }, [sel, model, optsKey]);

  // 5.0: the chosen wall surfaces, clearly marked: a light orange layer on the face with a bold outline.
  const surf = useBldUi((s) => s.surf);
  useEffect(() => {
    const s = st.current;
    if (!s) return;
    if (s.surfMarks) { s.scene.remove(s.surfMarks); s.surfMarks.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); s.surfMarks = null; }
    if (s.selBox) s.selBox.visible = !surf.length;
    const g = surfaceMarks(d, model, surf);
    if (g) { s.surfMarks = g; s.scene.add(g); }
    s.render();
  }, [surf, sel, model, optsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const applyPreset = (v: ViewPreset, which = proj) => {
    const s = st.current;
    if (!s) return;
    setPreset(v);
    const { c, R } = s.bounds;
    const dir = presetDir(v);
    const cam = which === 'persp' ? s.persp : s.ortho;
    s.camera = cam;
    s.controls.object = cam;
    const el = host.current!;
    if (which === 'persp') {
      const aspect = (el.clientWidth || 1) / (el.clientHeight || 1);
      const half = Math.min(THREE.MathUtils.degToRad(22.5), Math.atan(Math.tan(THREE.MathUtils.degToRad(22.5)) * aspect));
      cam.position.copy(c).addScaledVector(dir, (R * 0.85) / Math.sin(half));
    } else {
      cam.position.copy(c).addScaledVector(dir, R * 4);
      s.ortho.zoom = 1;
      const w = el.clientWidth || 1, h = el.clientHeight || 1;
      const r = R * 0.8 * Math.max(1, h / w);
      s.ortho.left = (-r * w) / h; s.ortho.right = (r * w) / h; s.ortho.top = r; s.ortho.bottom = -r;
      s.ortho.updateProjectionMatrix();
    }
    s.controls.target.copy(c);
    s.controls.update();
    s.render();
  };

  const stopWalk = () => { walkRef.current.on = false; setWalk(false); if (st.current) st.current.controls.enabled = true; };
  const startWalk = () => {
    const s = st.current;
    if (!s) return;
    const w = walkRef.current;
    if (walk) { stopWalk(); applyPreset(preset, proj); return; }
    setProj('persp');
    s.camera = s.persp;
    s.controls.enabled = false;
    w.on = true;
    // Start in the largest room of the active level (else the middle of the level), eyes 1.60 m above its floor.
    const lm = model.levels.find((l) => l.level.id === levelId);
    const room = lm?.rooms.filter((r) => r.net).sort((a, b) => b.area - a.area)[0];
    const c = room ? room.center : v2(s.bounds.c.x, s.bounds.c.y);
    w.z = level.elevation + 1600;
    w.pos.set(c.x, c.y, w.z);
    w.yaw = Math.PI / 2;
    w.pitch = -0.08;
    setWalk(true);
    s.updateWalk?.();
  };
  const hold = (k: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); walkRef.current.keys.add(k); },
    onPointerUp: () => walkRef.current.keys.delete(k),
    onPointerLeave: () => walkRef.current.keys.delete(k),
  });

  const selEl = sel.length === 1 ? findEl(d, sel[0]) : null;

  return (
    <div className="stage-col three-stage">
      {!compact && (
        <div className="toolbar view3d-bar" role="toolbar" aria-label="מבטים">
          <Seg value={proj} options={[{ v: 'persp', label: 'פרספקטיבה' }, { v: 'ortho', label: 'מקבילי' }]} onChange={(v) => { setProj(v); if (walk) stopWalk(); applyPreset(preset, v); }} ariaLabel="סוג הטלה" />
          <Seg value={preset} options={PRESETS.map((p) => ({ v: p.v, label: p.label }))} onChange={(v) => { if (walk) stopWalk(); applyPreset(v); }} ariaLabel="מבט" />
          <select className="input level-pick" value={levelShow} onChange={(e) => setLevelShow(e.target.value as LevelShow)} aria-label="קומות בתצוגה">
            <option value="all">כל הקומות</option>
            <option value="upto">עד הקומה הפעילה</option>
            <option value="only">הקומה הפעילה בלבד</option>
          </select>
          <Check checked={roofs} onChange={setRoofs}>גגות</Check>
          <Check checked={ceilings} onChange={setCeilings}>תקרות</Check>
          <Check checked={furniture} onChange={setFurniture}>ריהוט</Check>
          <Check checked={cut} onChange={setCut}>חתך אופקי (1.20 מ׳)</Check>
          <button className={`btn sm ${walk ? 'active' : ''}`} aria-pressed={walk} onClick={startWalk}>{Icons.walk} סיור בגובה העיניים</button>
          <Check checked={shadows} onChange={setShadows}>צללים</Check>
          <Check checked={night} onChange={setNight}>מצב לילה (תאורה)</Check>
          <select className="input level-pick" value={quality} onChange={(e) => { setQuality(e.target.value as 'basic' | 'high'); clearGroupCache(); setQKey((k) => k + 1); }} aria-label="איכות תלת־ממד">
            <option value="high">איכות גבוהה</option>
            <option value="basic">איכות בסיסית (מהיר)</option>
          </select>
          <label className="sun"><span className="small">כיוון שמש</span><input type="range" min={0} max={359} value={sun.az} aria-label="כיוון השמש" onChange={(e) => setSun({ ...sun, az: Number(e.target.value) })} /></label>
          <label className="sun"><span className="small">גובה שמש</span><input type="range" min={5} max={89} value={sun.alt} aria-label="גובה השמש" onChange={(e) => setSun({ ...sun, alt: Number(e.target.value) })} /></label>
        </div>
      )}
      <div className="three-wrap">
        <div className="three-host" ref={host} data-testid="bld-3d" />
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
        {!compact && (
          <div className="three-hint small">
            {walk ? `סיור ב${level.name}: חיצים או W/A/S/D להליכה, Q/E לפנייה, גרירה להסתכלות. גובה העיניים 1.60 מ׳ מעל הרצפה. אין התנגשות בקירות.` : 'גרירה: סיבוב · גלגלת/צביטה: זום · קליק ימני או שתי אצבעות: הזזה · לחיצה: בחירה · גרירת רהיט נבחר: הזזה'}
            {selEl && !walk && <> · נבחר: {EL_LABELS[selEl.type]}</>}
          </div>
        )}
      </div>
    </div>
  );
}

/** 5.0: the surface of a wall that a 3D hit is on: the side its face looks to, the room at that point along it. */
function surfaceFromHit(m: BuildingModel, w: BuildingData['walls'][number], hit: THREE.Intersection): SurfRef | null {
  const L = wallLength(w);
  if (L < 1) return null;
  const ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L, nx = -uy, ny = ux;
  const p = hit.point, fn = hit.face?.normal;
  const along = (p.x - w.a.x) * ux + (p.y - w.a.y) * uy;
  const across = (p.x - w.a.x) * nx + (p.y - w.a.y) * ny;
  const dn = fn ? fn.x * nx + fn.y * ny : 0;
  const side: 'L' | 'R' = dn > 0.5 ? 'L' : dn < -0.5 ? 'R' : across >= 0 ? 'L' : 'R';
  const sf = surfaceAt(m, w, side, along);
  return sf ? { wallId: w.id, side, room: sf.room } : null;
}

/** Marks of the chosen surfaces: a translucent layer just off each face part, with its outline. */
function surfaceMarks(d: BuildingData, m: BuildingModel, refs: SurfRef[]): THREE.Group | null {
  if (!refs.length) return null;
  const g = new THREE.Group();
  const fill = new THREE.MeshBasicMaterial({ color: 0xe8590c, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const edge = new THREE.LineBasicMaterial({ color: 0xe8590c });
  for (const r of refs) {
    const w = d.walls.find((x) => x.id === r.wallId);
    const wm = m.levels.flatMap((l) => l.walls).find((x) => x.w.id === r.wallId);
    if (!w || !wm) continue;
    const sf = findSurface(m, w, r);
    if (!sf) continue;
    const z0 = levelOf(d, w.levelId).elevation, z1 = z0 + wm.height;
    const L = wallLength(w);
    const ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L;
    const off = (r.side === 'L' ? 1 : -1) * (w.thickness / 2 + 12);
    const nx = -uy * off, ny = ux * off;
    for (const [s0, s1] of sf.parts) {
      const P = (s: number, z: number) => new THREE.Vector3(w.a.x + ux * s + nx, w.a.y + uy * s + ny, z);
      const a = P(s0, z0), b = P(s1, z0), c = P(s1, z1), e = P(s0, z1);
      const geo = new THREE.BufferGeometry().setFromPoints([a, b, c, a, c, e]);
      g.add(new THREE.Mesh(geo, fill));
      g.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([a, b, c, e]), edge));
    }
  }
  g.renderOrder = 3;
  return g;
}
