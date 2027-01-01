// Synchronised 3D view of the building: built from the same model as the plan, sections and tables.
// Selecting here selects in the plan; dragging a selected piece of furniture (or a column / stair) moves it in the plan too.
// 6.0: drawn by the visualisation engine (sky, landscape, sun for the time of day, image-based light, soft shadows,
// window light, lamps, ambient occlusion, detailed furniture), with saved cameras, a dollhouse view with room labels,
// a walkthrough that stops at walls, and the render studio. Every quality mode shows the same model: only the look
// changes, never sizes or positions.

import { addStillToSheets, stillForSheet } from '../view3d/studioSheet';
import { bItemSizeFor, bSheetArea } from '../../building/render/sheet';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { useStore } from '../../document/store';
import { uid } from '../../document/factory';
import type { Project } from '../../document/types';
import { type Vec2, v2 } from '../../geometry/vec';
import { Check, Seg, toast } from '../common';
import { Icons } from '../icons';
import type { BuildingModel } from '../../building/model';
import { levelOf, sortedLevels } from '../../building/model';
import { findEl, translateIds } from '../../building/edit';
import { presetDir, setBuildingLook, solidsBounds, visibleSolids, type ViewPreset } from '../../building/three';
import { onTextureLoaded, setCustomImages, setTextureQuality } from '../../materials/three';
import { setSurfaceDetail } from '../../surface/store';
import type { BuildingData, SavedCamera } from '../../building/types';
import { EL_LABELS } from '../../building/edit';
import { AroundFields } from './Around61';
import { useBldUi } from './bldUi';
import { useOutside } from './useOutside';
import { hintBelow, type SetB } from './PlanEditor';
import { findSurface, surfaceAt, toggleSurf, type SurfRef } from '../../building/surfaces';
import { openingDef, wallLength } from '../../building/openings';
import { type LampDef, VizEngine } from '../../render6/engine';
import { QUALITY, autoStep } from '../../render6/quality';
import { Batcher } from '../../render6/batch';
import { Live } from '../../render6/live';
import { finalOutside, OutsideView } from '../../render6/outside';
import { siteLamps } from '../../render6/siteLamps';
import { designsIn } from '../../site/homeItems';
import { landCuts } from '../../site/three';
import type { Outside } from '../../building/outside';
import { holesOf, setGroundHoles } from '../../render6/groundHoles';
import { darkLamps, finalObjects, interiorAt, lampDefs, modelsIn, roomLabels, roomsSource, solidObject, windowLights, type SceneOpts } from '../../render6/buildingScene';
import { EnvPanel, Preparing, QualityPick, ViewMenu, VizHud, envOf, lightFrom, lightOf, useQualityChoice, useVizState } from '../view3d/viz';
import type { ProRequest } from '../view3d/proStore';
import { Studio, type PathDriver } from '../view3d/Studio';
import { dropFinal, tidyDesigns } from '../../render6/models/design';
import { modelsLeft, onModel, retryModels, setViewLook } from '../../library/store';
import { fmtHour } from '../../render6/sun';
import { UnitsToggle, Values } from '../measure/MeasurePanel';
import { fmtLenU } from '../../site/units';
import { Ruler3D, snap3, spanSizes } from './ruler3d';
import { WalkControl, type WalkNews } from '../view3d/walkControl';
import type { Move } from '../../building/walker';
import { keepKeys, moveArrow, WalkCard, WalkMap, type WalkSettings } from '../view3d/WalkCard';
import { WalkDoors } from '../../render6/walkDoors';
import { whereAt } from '../../building/walk';
import { houseWorld, onPlot } from '../../building/walkOut';
import { sidewalkAt } from '../../site/streets';
import { type Goal, goals, planTour, standAt } from '../../building/tour';

type BProject = Extract<Project, { type: 'building' }>;

interface Tween { p0: THREE.Vector3; p1: THREE.Vector3; t0: THREE.Vector3; t1: THREE.Vector3; start: number; dur: number }

interface St {
  eng: VizEngine;
  persp: THREE.PerspectiveCamera;
  ortho: THREE.OrthographicCamera;
  camera: THREE.Camera;
  controls: OrbitControls;
  content: THREE.Group;
  selBox: THREE.Box3Helper | null;
  /** 5.0: highlight of the chosen wall surfaces. */
  surfMarks: THREE.Group | null;
  render: () => void;
  bounds: { c: THREE.Vector3; R: number };
  /** 6.1: who walks through the house, and the doors that open on the way. */
  walk: WalkControl;
  doors: WalkDoors;
  tween: Tween | null;
  /** 6.1: the elements joined by material, and what is drawn when. */
  batcher: Batcher;
  live: Live;
  /** 6.1: the neighbours and the garden around the house. */
  outside: OutsideView;
  /** The box of the house, and its own lamps. */
  box: THREE.Box3;
  lamps: LampDef[];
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

type Panel = null | 'env' | 'cams' | 'studio' | 'ruler';

export function Building3D({ project, model, setData, levelId, compact = false }: { project: BProject; model: BuildingModel; setData: SetB; levelId: string; compact?: boolean }) {
  const d = project.data;
  const host = useRef<HTMLDivElement>(null);
  const tagsRef = useRef<HTMLDivElement>(null);
  const rulerSvg = useRef<SVGSVGElement>(null);
  const [, rulerChanged] = useState(0);
  /** 6.1: measuring between two points of the model. */
  const [ruler] = useState(() => new Ruler3D(() => rulerSvg.current, () => st.current!.camera, () => rulerChanged((x) => x + 1)));
  const st = useRef<St | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [proj, setProj] = useState<'persp' | 'ortho'>('persp');
  const [preset, setPreset] = useState<ViewPreset | 'doll' | 'cam'>('iso');
  const [shadows, setShadows] = useState(true);
  const [walk, setWalk] = useState(false);
  const [levelShow, setLevelShow] = useState<LevelShow>('all');
  const [roofs, setRoofs] = useState(true);
  const [ceilings, setCeilings] = useState(false);
  const [furniture, setFurniture] = useState(true);
  const [cut, setCut] = useState(false);
  const [night, setNight] = useState(false);
  const [labels, setLabels] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [how, setHow] = useState<WalkSettings>({ speed: 1.4, eye: 1600, fly: false, things: true });
  const [news, setNews] = useState<WalkNews>({ levelId: null, roomId: null, task: null });
  const arrowRef = useRef<SVGGElement>(null);
  const fadeRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<SVGSVGElement>(null);
  const [q, chooseQ, autoMove] = useQualityChoice();
  const qRef = useRef({ q, autoMove });
  qRef.current = { q, autoMove };
  const [qKey, setQKey] = useState(0);
  const [waiting, setWaiting] = useState(false);
  /** 6.1: the neighbours are being built. */
  const [hood, setHood] = useState(false);
  const [viz, setViz] = useVizState(d.viz, (v) => setData((dd) => ({ ...dd, viz: v }), false));
  const vizRef = useRef(viz);
  vizRef.current = viz;
  const sel = useBldUi((s) => s.sel);
  const dataRef = useRef(d);
  dataRef.current = d;
  const levelRef = useRef(levelId);
  levelRef.current = levelId;
  const modelRef = useRef(model);
  modelRef.current = model;
  /** The first content of a new 3D view frames the camera (also after the view is set up again). */
  const fitted = useRef(false);
  const joinedFor = useRef(-1);
  /** What the elements of the view are made with (for the doors that move while one walks). */
  const madeRef = useRef<SceneOpts>({ detail: true, wind: false, texKey: '' });
  const tagList = useRef<ReturnType<typeof roomLabels>>([]);
  const saved = useRef<{ cam: THREE.Camera; pos: THREE.Vector3; q: THREE.Quaternion; fov: number; target: THREE.Vector3 } | null>(null);

  const level = levelOf(d, levelId);
  const sorted = sortedLevels(d);
  const shownLevels = levelShow === 'all' || walk ? null : new Set(sorted.filter((l) => (levelShow === 'only' ? l.id === levelId : l.elevation <= level.elevation + 1)).map((l) => l.id));
  // With a horizontal cut, the levels above the active one are hidden (their floors would cover the cut).
  const cutNow = cut && !walk;
  const levelsForView = cutNow ? new Set(sorted.filter((l) => l.elevation <= level.elevation + 1 && (levelShow !== 'only' || l.id === levelId)).map((l) => l.id)) : shownLevels;
  // 6.0: at eye level the rooms are closed (ceilings and roofs on), as they are in reality. 6.1: and all floors are there.
  const opts = { levels: levelsForView, roofs: (roofs || walk) && !cutNow, ceilings: (ceilings || walk) && !cutNow, furniture, cutZ: cutNow ? level.elevation + 1200 : undefined };

  // ---------- 6.1: what the engine knows of the house and of what lies outside ----------
  /** The size of the project; the garden has clear shadows too. */
  const frameNow = () => {
    const s = st.current;
    if (!s) return;
    const all = s.outside.yard && s.box.clone().union(s.outside.yard);
    s.eng.setBounds(s.bounds.c, s.bounds.R, dataRef.current.groundLevel, s.box, all ? { c: all.getCenter(new THREE.Vector3()), R: all.getSize(new THREE.Vector3()).length() / 2 } : undefined);
  };
  /** Where the ground is cut out: for streets and for what is sunk into the garden. */
  /** Neighbours that stand in the way of the camera step aside, except for someone who walks there (all: for a picture of everything around the camera). */
  const aside = (all = false) => { const s = st.current; s?.outside.open(s.walk.on || dataRef.current.around?.hide === false ? null : s.camera, s.box, dataRef.current.groundLevel, all); };
  const groundNow = () => { const s = st.current, own = aroundRef.current?.own; s?.eng.setGroundCuts([...(s.outside.now?.cuts ?? []), ...(own ? landCuts(own) : [])]); };
  const lampsNow = () => {
    const s = st.current, own = aroundRef.current?.own;
    if (s) s.eng.setLamps([...s.lamps, ...(vizRef.current.lampsOut ? [...(s.outside.now?.lamps ?? []), ...(own ? siteLamps(own) : [])] : [])]);
  };

  // ---------- renderer, once ----------
  useEffect(() => {
    const el = host.current!;
    let eng: VizEngine;
    try {
      eng = new VizEngine();
    } catch {
      setError('המכשיר לא תומך בתצוגה תלת־ממדית (WebGL). התוכנית, החתכים, הטבלאות והגיליונות ממשיכים לעבוד.');
      return;
    }
    const canvas = eng.canvas;
    el.appendChild(canvas);
    const persp = new THREE.PerspectiveCamera(45, 1, 10, 1e7);
    persp.up.set(0, 0, 1);
    const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -1e7, 1e7);
    ortho.up.set(0, 0, 1);
    const content = new THREE.Group(), batcher = new Batcher(content), doors = new WalkDoors(batcher, content);
    const outside = new OutsideView();
    eng.scene.add(content, batcher.group, batcher.first, doors.group, outside.group);
    eng.depthFirst = batcher.first;
    // 5.0: the depth range follows the camera (a fixed 10 mm .. 10 km range made thin parts such as a sink or a
    // tap flicker and vanish into the worktop when seen from a few metres away). 6.0: it reaches the edge of the
    // near landscape ground (the far layer has its own range).
    const fitClip = () => {
      const { c, R } = s.bounds;
      const reach = Math.max(R * 2.5 + 12000, eng.groundR * 1.05 + R);
      const cam = s.camera;
      const dist = cam.position.distanceTo(c);
      if (cam === persp) {
        const groundZ = (dataRef.current.groundLevel ?? 0) - 30;
        const dn = Math.min(Math.max(0, dist - R), Math.abs(cam.position.z - groundZ));
        const dT = s.walk.on ? 0 : cam.position.distanceTo(s.controls.target);
        persp.near = s.walk.on ? 25 : dn > 0 ? Math.max(10, dn * 0.7) : Math.max(10, Math.min(dT / 60, 150));
        persp.far = Math.max(persp.near * 10, dist + reach);
        persp.updateProjectionMatrix();
      } else {
        ortho.near = dist - reach; ortho.far = dist + reach;
        ortho.updateProjectionMatrix();
      }
    };
    const plain = new THREE.Color(0xeef1f4), vp = new THREE.Matrix4();
    const live = new Live(eng, {
      before() {
        fitClip();
        if (eng.camera !== s.camera) eng.setCamera(s.camera);
        eng.plainBackground = s.camera === ortho ? plain : null;
        eng.interior = s.camera === persp ? interiorAt(modelRef.current, persp.position) : 0;
        eng.refreshNear();
        aside();
      },
      after() {
        placeTags();
        placeMark();
        if (ruler.on) ruler.draw();
        // Where the picture was taken from, for the browser tests: the view-projection matrix.
        canvas.dataset.around = outside.coming ? 'coming' : outside.now ? 'here' : '';
        canvas.dataset.aside = String(outside.left);
        canvas.dataset.vp = vp.multiplyMatrices(s.camera.projectionMatrix, s.camera.matrixWorldInverse).elements.map((v) => v.toPrecision(9)).join(' ');
      },
      idle(ms) {
        if (!batcher.pending && !outside.pending) return null;
        // (The view rests: new neighbours, which someone waits for, may take most of the time.)
        if (batcher.pending) batcher.work(ms); else outside.work(outside.coming ? ms * 4 : ms);
        return batcher.pending || outside.pending ? 'more' : 'done';
      },
      level(dir) {
        const { q: now, autoMove: move } = qRef.current, to = now.choice === 'auto' ? autoStep(project.id, now.mode, dir) : null;
        if (to) move(to);
      },
      waiting: setWaiting,
    });
    eng.onChange = () => live.renew();
    eng.onRestored = () => { batcher.clear(); batcher.sync(); batcher.work(Infinity); outside.restored(); live.reset(); };
    outside.ahead = (o) => eng.ahead(o);
    outside.onTown = () => { groundNow(); lampsNow(); eng.changed(); setHood(false); };
    eng.onWhole = () => aside(true);
    const walker = new WalkControl({
      camera: persp, draw: () => live.request(), news: setNews, fade,
      moved: ({ feet, yaw }) => moveArrow(arrowRef.current, feet.x, feet.y, yaw),
      arrive: () => eng.arrive(),
      doors: (dt, world, ahead) => { const c = doors.frame(dt, dataRef.current, modelRef.current, world.doors, ahead, madeRef.current); canvas.dataset.doors = String(doors.open); return c; },
    });
    walker.source = {
      world: () => houseWorld(dataRef.current, modelRef.current, aroundRef.current),
      stand: (g) => standAt(dataRef.current, modelRef.current, houseWorld(dataRef.current, modelRef.current, aroundRef.current), g, 0, aroundRef.current),
      tour: () => planTour(dataRef.current, modelRef.current, houseWorld(dataRef.current, modelRef.current, aroundRef.current), aroundRef.current),
      where: (p) => {
        const at = whereAt(modelRef.current, p), o = aroundRef.current;
        return at.levelId || !o ? at : { ...at, spot: onPlot(o, p) ? 'garden' : p.z < dataRef.current.groundLevel - 90 || (o.around?.model.terrain.streets && sidewalkAt(o.around.model.terrain.streets, v2(p.x, p.y))) ? 'street' : 'around' };
      },
    };
    const s: St = { eng, persp, ortho, camera: persp, controls: null as unknown as OrbitControls, content, selBox: null, surfMarks: null, render: () => live.request(), bounds: { c: new THREE.Vector3(), R: 10000 }, walk: walker, doors, tween: null, batcher, live, outside, box: new THREE.Box3(), lamps: [] };
    st.current = s;

    // Room names and areas over the dollhouse view.
    const placeTags = () => {
      const box = tagsRef.current;
      if (!box) return;
      const kids = box.children as HTMLCollectionOf<HTMLElement>;
      const w = el.clientWidth, h = el.clientHeight;
      const v = new THREE.Vector3();
      for (let i = 0; i < kids.length; i++) {
        const t = tagList.current[i];
        if (!t) { kids[i].style.display = 'none'; continue; }
        v.copy(t.p).project(s.camera);
        const vis = v.z > -1 && v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
        kids[i].style.display = vis ? '' : 'none';
        if (vis) kids[i].style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -50%)`;
      }
    };

    // 6.1: a ring on the floor shows for a moment where one walks to.
    let mark: { p: THREE.Vector3; at: number } | null = null;
    const placeMark = () => {
      const box = markRef.current;
      if (!box) return;
      const old = !mark || !walker.on || performance.now() - mark.at > 900;
      box.style.display = old ? 'none' : '';
      if (old || !mark) { mark = null; return; }
      const v = new THREE.Vector3(), w = el.clientWidth, h = el.clientHeight, pts: string[] = [];
      for (let i = 0; i < 28; i++) {
        v.set(mark.p.x + 240 * Math.cos((i * Math.PI) / 14), mark.p.y + 240 * Math.sin((i * Math.PI) / 14), mark.p.z + 15).project(persp);
        if (v.z > 1) { box.style.display = 'none'; return; }
        pts.push(`${(((v.x + 1) / 2) * w).toFixed(1)},${(((1 - v.y) / 2) * h).toFixed(1)}`);
      }
      box.firstElementChild!.setAttribute('points', pts.join(' '));
    };

    const ray = new THREE.Raycaster();
    const ndc = (ev: PointerEvent) => { const r = canvas.getBoundingClientRect(); return new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1); };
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
    /** 6.1: the point meant by the pointer while measuring. */
    const measureAt = (ev: PointerEvent) => {
      ray.setFromCamera(ndc(ev), s.camera);
      const h = ray.intersectObjects(content.children, true).find((x) => x.object.userData.id);
      if (!h) return null;
      const so = modelRef.current.solids.find((x) => x.id === h.object.userData.id), r = canvas.getBoundingClientRect();
      if (!so || so.type === 'furniture') return { p: h.point.clone(), at: 'face' as const };
      const pointer = ray.ray.clone(), eye = new THREE.Vector3();
      const seen = (p: THREE.Vector3) => {
        const v = ruler.screen(p);
        if (!v) return false;
        ray.setFromCamera(new THREE.Vector2((v.x / r.width) * 2 - 1, 1 - (v.y / r.height) * 2), s.camera);
        const f = ray.intersectObjects(content.children, true).find((x) => x.object.userData.id);
        return !f || f.distance > eye.copy(ray.ray.origin).distanceTo(p) - 40;
      };
      return snap3(so.view ?? so.prims, h.point, pointer, { x: ev.clientX - r.left, y: ev.clientY - r.top }, ruler.screen, seen);
    };
    /** 6.1: the place on the floor that a click means: a door leads through it, in front of a wall or a piece of furniture one stops. */
    const placeAt = (ev: PointerEvent) => {
      ray.setFromCamera(ndc(ev), s.camera);
      const { origin: o, direction: dir } = ray.ray, flat = Math.hypot(dir.x, dir.y) || 1, w = walker.who.world!;
      const hit = ray.intersectObjects(content.children, true).find((x) => x.object.userData.id || x.object.parent?.userData.id);
      const ground = dataRef.current.groundLevel, down = dir.z < -0.002 ? (ground - o.z) / dir.z : Infinity, [x0, y0, x1, y1] = w.bounds;
      // A neighbour's house, a hedge, a car: one stops in front of it.
      const met = w.meets(o, dir, Math.min(hit?.distance ?? Infinity, down));
      if (met < Infinity) { const s = Math.max(0, met - 650 / flat), x = o.x + dir.x * s, y = o.y + dir.y * s; return { x, y, z: w.below(x, y, ground + 400) }; }
      if (!hit || hit.distance > down) {
        if (!Number.isFinite(down)) return null;
        return { x: Math.max(x0 + 500, Math.min(x1 - 500, o.x + dir.x * down)), y: Math.max(y0 + 500, Math.min(y1 - 500, o.y + dir.y * down)), z: ground };
      }
      const id = (hit.object.userData.id ?? hit.object.parent?.userData.id) as string, p = hit.point, so = modelRef.current.solids.find((x) => x.id === id);
      const om = so?.type === 'opening' ? modelRef.current.levels.flatMap((l) => l.walls).flatMap((x) => x.openings).find((x) => x.o.id === id) : undefined;
      if (om && om.o.sill < 150 && (openingDef(om.o.kind).door || om.o.kind === 'vitrine')) {
        const mid = (om.s0 + om.s1) / 2, c = v2(om.wall.a.x + om.u.x * mid, om.wall.a.y + om.u.y * mid), side = (o.x - c.x) * om.n.x + (o.y - c.y) * om.n.y > 0 ? -1 : 1, far = om.wall.thickness / 2 + 900;
        const z = modelRef.current.levels.find((l) => l.level.id === so!.levelId)?.level.elevation ?? p.z;
        return { x: c.x + om.n.x * side * far, y: c.y + om.n.y * side * far, z };
      }
      const up = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).z : 0, back = up > 0.6 && so?.type !== 'furniture' ? 0 : 650;
      const x = p.x - (dir.x / flat) * back, y = p.y - (dir.y / flat) * back;
      return { x, y, z: back ? w.below(x, y, Math.max(p.z, walker.who.feet.z) + 150) : p.z };
    };
    let hoverAt = 0;
    /** A second click at the same spot selects the next element under it (the floor under a rug, a wall behind a lamp). */
    let lastClick: { x: number; y: number } | null = null;
    /** Where the pointer was last while it turns the head of the walker. */
    let turned: { x: number; y: number } | null = null;
    let down: { x: number; y: number; id: string | null; ids: string[]; hits: THREE.Intersection[]; drag: null | { plane: THREE.Plane; start: THREE.Vector3; orig: BuildingData; ids: string[]; moved: boolean } } | null = null;
    const onDown = (ev: PointerEvent) => {
      s.tween = null;
      if (walker.on || ruler.on) { down = { x: ev.clientX, y: ev.clientY, id: null, ids: [], hits: [], drag: null }; return; }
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
          canvas.setPointerCapture(ev.pointerId);
        }
      }
    };
    const onMove = (ev: PointerEvent) => {
      live.touch();
      if (ruler.on && !ev.buttons) { const t = performance.now(); if (t - hoverAt > 30) { ruler.move(measureAt(ev), ev.shiftKey); hoverAt = performance.now(); } return; }
      if (walker.on && down && ev.buttons) {
        // (The first few pixels may still be a click.)
        if (!turned && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) < 5) return;
        const from = turned ?? down;
        walker.who.look(-(ev.clientX - from.x) * 0.0036, -(ev.clientY - from.y) * 0.0036);
        turned = { x: ev.clientX, y: ev.clientY };
        walker.show();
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
      s.controls.enabled = !walker.on;
      if (ruler.on) { if (click && ev.type === 'pointerup' && ev.button === 0) { ruler.move(measureAt(ev), ev.shiftKey); ruler.click(); } down = null; return; }
      if (walker.on) {
        if (!turned && click && ev.type === 'pointerup' && ev.button === 0) {
          const p = placeAt(ev);
          if (p && walker.goTo(p)) { mark = { p: new THREE.Vector3(p.x, p.y, p.z), at: performance.now() }; s.render(); } else if (p) toast('אין דרך ללכת לשם. אפשר לבחור יעד מתוך "מעבר אל…".');
        }
        turned = null; down = null;
        return;
      }
      if (!wasDrag && click) {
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

    let raf = 0, lastTick = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.1, lastTick ? (now - lastTick) / 1000 : 0);
      lastTick = now;
      walker.frame(dt, now);
      // Smooth camera moves (presets, saved cameras, the dollhouse view).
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
    const keyMap: Record<string, Move> = { ArrowUp: 'f', KeyW: 'f', ArrowDown: 'b', KeyS: 'b', KeyA: 'l', KeyD: 'r', ArrowLeft: 'tl', ArrowRight: 'tr', KeyQ: 'tl', KeyE: 'tr', KeyR: 'u', PageUp: 'u', KeyF: 'd', PageDown: 'd', ShiftLeft: 'run', ShiftRight: 'run' };
    const kd = (e: KeyboardEvent) => {
      if (!walker.on || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLInputElement | null, tag = t?.tagName, range = tag === 'INPUT' && t!.type === 'range';
      // A slider keeps the arrows, a text field all keys.
      if (tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && !range && t!.type !== 'checkbox') || (range && !e.code.startsWith('Key'))) return;
      if (e.code === 'Space' && tag !== 'BUTTON' && tag !== 'INPUT' && tag !== 'SUMMARY' && walker.task?.kind === 'tour') { walker.pause(); e.preventDefault(); e.stopPropagation(); return; }
      const k = keyMap[e.code];
      if (!k) return;
      if (k !== 'run' && walker.who.path) walker.stop();
      walker.who.keys.add(k); e.preventDefault(); e.stopPropagation();
    };
    const ku = (e: KeyboardEvent) => { const k = keyMap[e.code]; if (k) walker.who.keys.delete(k); };
    // Keys that are held while the window loses the focus are let go.
    const quiet = () => walker.who.keys.clear();
    window.addEventListener('blur', quiet);
    window.addEventListener('keydown', kd, true);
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
      window.removeEventListener('keydown', kd, true);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('blur', quiet);
      walker.end(); doors.reset();
      controls.dispose();
      batcher.clear();
      outside.dispose();
      eng.scene.remove(content);
      eng.dispose();
      el.innerHTML = '';
      st.current = null;
      fitted.current = false;
      joinedFor.current = -1;
    };
  }, [project.id, setData, ruler]);

  // ---------- 6.1: measuring ----------
  const units = d.units ?? 'm', measuring = panel === 'ruler';
  useEffect(() => { ruler.on = measuring; ruler.units = units; if (measuring) ruler.draw(); else ruler.clear(); }, [measuring, units, ruler]);
  // The numbers belong to the model as it was measured: when it changes, measuring starts again.
  useEffect(() => { ruler.clear(); }, [model, ruler]);
  const span = measuring ? ruler.current : null, sizes = span && spanSizes(span);

  // ---------- 4.0: custom images ----------
  useEffect(() => { setCustomImages(d.images); }, [d.images]);
  // Pictures of materials arrive by themselves, one after the other: that is no movement, the resting view takes them in.
  useEffect(() => onTextureLoaded(() => st.current?.live.renew()), []);
  // 6.1: the models of the furniture come one by one; the view takes in those that have arrived a few times a second.
  const [arrived, setArrived] = useState(0);
  const [left, setLeft] = useState({ coming: 0, failed: 0 });
  useEffect(() => {
    let t = 0;
    const more = () => { if (!t) t = window.setTimeout(() => { t = 0; setArrived((k) => k + 1); }, 150); };
    const off = onModel(more), online = () => { retryModels(); more(); };
    window.addEventListener('online', online);
    return () => { off(); clearTimeout(t); window.removeEventListener('online', online); };
  }, []);

  // ---------- 6.0: quality mode (the look of materials follows it; the automatic mode watches the frame rate) ----------
  useEffect(() => {
    const s = st.current;
    if (!s) return;
    // 6.1: the lowest level shows the same materials as the others, only without their relief.
    setBuildingLook(true, true, q.mode === 'performance');
    setTextureQuality('high');
    setSurfaceDetail(QUALITY[q.mode].surfaces);
    setViewLook(q.mode === 'performance' ? 'low' : q.mode === 'pro' ? 'full' : 'view');
    s.batcher.clear();
    s.eng.setQuality(q.mode);
    s.live.reset();
    setQKey((k) => k + 1);
  }, [q.mode, project.id]);

  // ---------- content ----------
  const optsKey = `${[...(opts.levels ?? [])].join(',')}|${opts.roofs}|${opts.ceilings}|${opts.furniture}|${opts.cutZ}|${qKey}`;
  // 6.1: lamps that are off because all lamps inside, or all outside, are switched off.
  const dark = useMemo(() => darkLamps(model, viz.lampsIn, viz.lampsOut), [model, viz.lampsIn, viz.lampsOut]);
  useEffect(() => {
    const s = st.current;
    if (!s || !qKey) return;
    const solids = visibleSolids(model, opts);
    const q6 = s.eng.q;
    const so = (madeRef.current = { detail: q6.detail, wind: q6.wind, texKey: String(q6.texPx), cutZ: opts.cutZ, dark });
    s.doors.clear();
    s.walk.renew();
    const keep = new Set<THREE.Object3D>();
    for (const x of solids) {
      const g = solidObject(d, x, so);
      keep.add(g);
      if (g.parent !== s.content) s.content.add(g);
    }
    for (const c of s.content.children.slice()) if (!keep.has(c)) s.content.remove(c);
    // 6.1: a new view (or another quality) is joined by material at once; after an edit this is done in the next pause.
    const fresh = joinedFor.current !== qKey;
    joinedFor.current = qKey;
    s.batcher.sync();
    if (fresh) s.batcher.work(Infinity);
    s.eng.changed();
    // Curtains that move gently in the wind keep the view redrawing (balanced quality and above).
    let windy = false;
    if (so.wind) s.content.traverse((o) => { const u = ((o as THREE.Mesh).material as THREE.Material | undefined)?.userData; if (!windy && (u?.cloth || u?.moving)) windy = true; });
    s.eng.windy = windy;
    const all = visibleSolids(model, { levels: null, roofs: true, ceilings: true, furniture: true });
    const b = solidsBounds(all.length ? all : solids);
    const boundsChanged = !fitted.current || b.c.distanceTo(s.bounds.c) > 500 || Math.abs(b.R - s.bounds.R) > 500;
    s.bounds = { c: b.c, R: b.R };
    setGroundHoles(holesOf(d));
    s.box = b.box;
    frameNow();
    s.eng.setWindows(windowLights(model, opts.levels));
    s.lamps = lampDefs(model, opts.levels, dark);
    lampsNow();
    s.eng.setRooms(roomsSource(d, model, solids, opts.levels));
    tagList.current = roomLabels(model, opts.levels);
    if (!fitted.current || boundsChanged) { if (!fitted.current) { fitted.current = true; applyPreset('iso', proj, false); } }
    s.render();
    const used = modelsIn(d, all), garden = designsIn(aroundRef.current?.own), now = modelsLeft([...modelsIn(d, solids), ...garden]);
    for (const id of garden) used.add(id);
    tidyDesigns(used);
    setLeft((o) => (o.coming === now.coming && o.failed === now.failed ? o : now));
  }, [model, optsKey, d.groundLevel, arrived, dark]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- 6.1: the neighbours and the garden around the house ----------
  const around = useOutside(project.id, d, model);
  const aroundRef = useRef<Outside | null>(around);
  aroundRef.current = around;
  useEffect(() => {
    const s = st.current;
    if (!s || !qKey) return;
    s.outside.set(around, { mode: q.mode, wind: s.eng.q.wind, key: String(qKey) });
    s.eng.setAround(s.outside.area);
    frameNow(); groundNow(); lampsNow();
    setHood(s.outside.coming);
    s.walk.renew();
    s.eng.changed();
    s.render();
  }, [around, qKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { lampsNow(); st.current?.render(); }, [viz.lampsOut]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const s = st.current; if (s && arrived && s.outside.arrived()) { s.eng.changed(); s.render(); } }, [arrived]);
  /** What the professional render draws: the house as the view shows it, and what lies around it. */
  const finalScene: ProRequest['scene'] = async (camera, all) => {
    const s = st.current, roots = await finalObjects(d, visibleSolids(model, opts), opts.cutZ, dark);
    if (s && around) roots.push(...await finalOutside(around, camera, { all, hide: !s.walk.on && d.around?.hide !== false, house: s.box, ground: d.groundLevel }));
    return { roots, holes: holesOf(d), done: dropFinal };
  };

  // ---------- 6.0: environment: landscape, time of day, colour ----------
  useEffect(() => {
    const s = st.current;
    if (!s) return;
    s.eng.setEnv(envOf(viz, d.north ?? 0, night));
    s.eng.setLampsDay(viz.lampsDay, viz.lampPower, viz.lampTone);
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
      s.selBox.userData.mark = true;
      s.eng.scene.add(s.selBox);
    }
    s.render();
  }, [sel, model, optsKey]);

  // 5.0: the chosen wall surfaces, clearly marked: a light orange layer on the face with a bold outline.
  const surf = useBldUi((s) => s.surf);
  useEffect(() => {
    const s = st.current;
    if (!s) return;
    if (s.surfMarks) { s.eng.scene.remove(s.surfMarks); s.surfMarks.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); s.surfMarks = null; }
    if (s.selBox) s.selBox.visible = !surf.length;
    const g = surfaceMarks(d, model, surf);
    if (g) { s.surfMarks = g; g.userData.mark = true; s.eng.scene.add(g); }
    s.render();
  }, [surf, sel, model, optsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Room labels (dollhouse view).
  const tags = useMemo(() => (labels && !walk ? roomLabels(model, opts.levels) : []), [model, labels, walk, optsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { tagList.current = tags; st.current?.render(); }, [tags]);

  /** Moves the camera smoothly (or at once) to a position looking at a target. */
  const moveTo = (pos: THREE.Vector3, target: THREE.Vector3, smooth: boolean) => {
    const s = st.current;
    if (!s) return;
    if (smooth && s.camera === s.persp) {
      s.tween = { p0: s.camera.position.clone(), p1: pos.clone(), t0: s.controls.target.clone(), t1: target.clone(), start: performance.now(), dur: 650 };
    } else {
      s.tween = null;
      s.camera.position.copy(pos);
      s.controls.target.copy(target);
      s.controls.update();
    }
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

  /** 6.1: the house and the street before it, from above at an angle (side: where the street passes, degrees in the plan). */
  const seeAround = (side: number) => {
    const s = st.current;
    if (!s || walk || s.camera !== s.persp) return;
    const a = THREE.MathUtils.degToRad(side - 41), dir = new THREE.Vector3(Math.cos(a), Math.sin(a), 0.57).normalize(), { c, R } = s.bounds;
    if (s.persp.fov !== 45) { s.persp.fov = 45; s.persp.updateProjectionMatrix(); }
    moveTo(c.clone().addScaledVector(dir, R * 2.2 + 30000), c, true);
    setPreset('cam');
  };

  /** 6.1: the garden of the house and the house behind it, from above, from the side away from the street. */
  const seeGarden = () => {
    const s = st.current;
    if (!s || walk || s.camera !== s.persp) return;
    const lot = aroundRef.current?.lot ?? [], { c, R } = s.bounds, xs = lot.map((p) => p.x), ys = lot.map((p) => p.y);
    const [x0, x1, y0, y1] = lot.length ? [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] : [c.x - R, c.x + R, c.y - R, c.y + R], r = Math.hypot(x1 - x0, y1 - y0) / 2;
    const side = THREE.MathUtils.degToRad((dataRef.current.around?.side ?? -90) + 180), a = side + 0.62, dir = new THREE.Vector3(Math.cos(a), Math.sin(a), 0.6).normalize();
    // (A little towards the garden from the middle of the plot.)
    const at = new THREE.Vector3((x0 + x1) / 2 + Math.cos(side) * r * 0.16, (y0 + y1) / 2 + Math.sin(side) * r * 0.16, dataRef.current.groundLevel);
    if (s.persp.fov !== 45) { s.persp.fov = 45; s.persp.updateProjectionMatrix(); }
    moveTo(at.clone().addScaledVector(dir, r * 2.05), at, true);
    setPreset('cam');
  };

  /** 6.0: the dollhouse view: no roof and no ceilings, seen from above at an angle, with room names and areas. */
  const dollhouse = () => {
    const s = st.current;
    if (!s) return;
    if (walk) stopWalk();
    setRoofs(false); setCeilings(false); setCut(false); setLabels(true);
    setProj('persp');
    const { c, R } = s.bounds;
    const switched = s.camera !== s.persp;
    s.camera = s.persp;
    s.controls.object = s.persp;
    const dir = new THREE.Vector3(-0.55, -0.75, 1.15).normalize();
    const lvl = levelOf(dataRef.current, levelRef.current);
    const t = new THREE.Vector3(c.x, c.y, lvl.elevation + 600);
    moveTo(t.clone().addScaledVector(dir, R * 2.1), t, !switched);
    setPreset('doll');
  };

  const stopWalk = () => {
    const s = st.current;
    s?.walk.end();
    s?.doors.reset();
    if (s) s.controls.enabled = true;
    setWalk(false); setNews({ levelId: null, roomId: null, task: null });
  };
  const startWalk = (at?: { pos: THREE.Vector3; target: THREE.Vector3 }) => {
    const s = st.current;
    if (!s) return;
    if (walk && !at) { stopWalk(); applyPreset(preset === 'doll' || preset === 'cam' ? 'iso' : preset, 'persp'); return; }
    setProj('persp');
    s.tween = null;
    s.camera = s.persp;
    s.controls.object = s.persp;
    s.controls.enabled = false;
    if (s.persp.fov !== 60) { s.persp.fov = 60; s.persp.updateProjectionMatrix(); }
    if (panel === 'ruler') setPanel(null);
    // Start in the largest room of the active level, where it is seen best; without rooms, in front of the house.
    const all = goals(d, model, around);
    s.walk.begin(at ?? [...all.filter((l) => l.levelId === levelId), ...all.filter((l) => l.levelId !== levelId)].flatMap((l) => l.list));
    setWalk(true);
    // The keys are the walk's now, not those of the button that began it.
    (document.activeElement as HTMLElement | null)?.blur();
    setLabels(false);
  };
  // 6.1: the map is there now: its arrow too.
  useEffect(() => { if (walk) st.current?.walk.show(); }, [walk, model]);
  // How one walks.
  useEffect(() => {
    const who = st.current?.walk.who;
    if (!who) return;
    who.speed = how.speed * 1000; who.things = how.things;
    who.grow(how.eye);
    if (how.fly !== who.fly) { if (how.fly) { st.current!.walk.stop(); who.fly = true; } else who.land(); }
  }, [how, project.id]);
  const hold = (k: Move) => {
    const go = () => { const w = st.current?.walk; if (!w) return; if (w.who.path) w.stop(); w.who.keys.add(k); }, stop = () => st.current?.walk.who.keys.delete(k);
    return { onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); go(); }, onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop, onContextMenu: (e: React.MouseEvent) => e.preventDefault() };
  };
  /** Darkens the picture for a moment: a jump from one place to another is not seen. */
  function fade(fn: () => void) {
    const el = fadeRef.current;
    if (!el) { fn(); return; }
    el.classList.add('on');
    window.setTimeout(() => { fn(); window.setTimeout(() => el.classList.remove('on'), 60); }, 190);
  }

  // 6.0: keyboard: T = top view, Esc leaves the walkthrough (only in the full 3D tab).
  useEffect(() => {
    if (compact) return;
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLInputElement;
      // (Esc has no meaning of its own on a slider, a tick or a list.)
      if (t && (t.tagName === 'TEXTAREA' || ((t.tagName === 'INPUT' || t.tagName === 'SELECT') && (e.code !== 'Escape' || (t.tagName === 'INPUT' && !/checkbox|range|radio/.test(t.type))))) || document.querySelector('.overlay')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'KeyM') { setPanel(panel === 'ruler' ? null : 'ruler'); return; }
      if (e.code === 'Escape' && ruler.on) { if (!ruler.cancel()) setPanel(null); return; }
      const w = st.current?.walk;
      if (e.code === 'Escape' && w?.on) { if (w.task) w.stop(); else stopWalk(); return; }
      if (e.code === 'KeyT' && !w?.on) { setProj('persp'); applyPreset('top', 'persp'); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  // ---------- saved cameras ----------
  const cams = d.cameras ?? [];
  const currentView = (): Omit<SavedCamera, 'id' | 'name'> | null => {
    const s = st.current;
    if (!s || s.camera !== s.persp) return null;
    const p = s.persp.position;
    const tg = s.walk.on ? p.clone().add(s.persp.getWorldDirection(new THREE.Vector3()).multiplyScalar(3000)) : s.controls.target.clone();
    const r = (x: number) => Math.round(x);
    return { pos: [r(p.x), r(p.y), r(p.z)], target: [r(tg.x), r(tg.y), r(tg.z)], fov: Math.round(s.persp.fov), ...lightOf(viz, night), ...(s.walk.on ? { eye: true } : {}) };
  };
  const saveCam = () => {
    const v = currentView();
    if (!v) { toast('אפשר לשמור מבט בפרספקטיבה בלבד.'); return; }
    let n = cams.length + 1;
    while (cams.some((c) => c.name === `מבט ${n}`)) n++;
    setData((dd) => ({ ...dd, cameras: [...(dd.cameras ?? []), { id: uid(), name: `מבט ${n}`, ...v }] }));
    toast(`המבט נשמר בשם "מבט ${n}"`);
  };
  const goCam = (c: SavedCamera) => {
    const s = st.current;
    if (!s) return;
    const pos = new THREE.Vector3(...c.pos), target = new THREE.Vector3(...c.target);
    const light = lightFrom(c, viz);
    if ('hour' in light) setViz(light);
    setNight(!!c.night);
    if (c.eye) { startWalk({ pos, target }); if (s.persp.fov !== c.fov) { s.persp.fov = c.fov; s.persp.updateProjectionMatrix(); } setPreset('cam'); return; }
    if (walk) stopWalk();
    // A view without the roof is kept as it was saved (dollhouse).
    if (/ללא גג/.test(c.name)) { setRoofs(false); setCeilings(false); }
    setProj('persp');
    const switched = s.camera !== s.persp;
    s.camera = s.persp;
    s.controls.object = s.persp;
    if (s.persp.fov !== c.fov) { s.persp.fov = c.fov; s.persp.updateProjectionMatrix(); }
    moveTo(pos, target, !switched);
    setPreset('cam');
  };

  /** The studio's camera path drives the perspective camera and gives the view back as it was. */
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
      p.near = 40; p.far = 4e5;
    },
    set(pos, target, fov) {
      const p = st.current?.persp;
      if (!p) return;
      p.position.copy(pos);
      p.up.set(0, 0, 1);
      p.lookAt(target);
      p.fov = fov;
      p.updateMatrixWorld();
      st.current!.eng.interior = interiorAt(modelRef.current, pos);
    },
    end() {
      const s = st.current, sv = saved.current;
      if (!s || !sv) return;
      s.camera = sv.cam;
      s.persp.position.copy(sv.pos); s.persp.quaternion.copy(sv.q); s.persp.fov = sv.fov; s.persp.updateProjectionMatrix();
      s.controls.target.copy(sv.target);
      if (!s.walk.on) s.controls.update(); else s.walk.show();
      saved.current = null;
      s.render();
    },
  };

  // 6.1: where one can walk to, and the name of the place where one is.
  const places = useMemo(() => (walk ? goals(d, model, around) : []), [walk, model, around]); // eslint-disable-line react-hooks/exhaustive-deps
  const placeName = news.roomId ? d.rooms.find((r) => r.id === news.roomId)?.name || 'חדר' : news.levelId ? levelOf(d, news.levelId).name : news.spot === 'garden' ? 'בגינה' : news.spot === 'street' ? 'ברחוב' : news.spot === 'around' ? 'בשכונה' : 'בחוץ';
  const goTo = (g: Goal) => { if (!st.current?.walk.go(g)) toast('אין כרגע מקום לעמוד בו שם.'); };
  // 6.1: outside, the map shows the garden and the street, and one walks to where it is clicked.
  const mapAround = useMemo(() => around && { lot: around.lot, models: [around.around?.model, around.own].flatMap((x) => x ?? []), by: around.around ? 9000 : 2500 }, [around]);
  const goThere = (p: Vec2) => { const w = st.current?.walk; if (w?.who.world && !w.goTo({ x: p.x, y: p.y, z: w.who.world.below(p.x, p.y, d.groundLevel + 500) })) toast('אין דרך ללכת לשם.'); };

  const selEl = sel.length === 1 ? findEl(d, sel[0]) : null;
  const waterView = ['sea', 'beach', 'med', 'sunset-sea', 'lake', 'river'].includes(viz.landscape);

  return (
    <div className="stage-col three-stage v6">
      {!compact && (
        <div className="toolbar view3d-bar" role="toolbar" aria-label="מבטים">
          <Seg value={preset as ViewPreset} options={PRESETS.map((p) => ({ v: p.v, label: p.label }))} onChange={(v) => { if (walk) stopWalk(); applyPreset(v); }} ariaLabel="מבט" />
          <button className={`btn sm ${preset === 'doll' ? 'active' : ''}`} aria-pressed={preset === 'doll'} onClick={dollhouse} title="מבט מלמעלה בלי גג ותקרות, עם שמות החדרים ושטחם">{Icons.dollhouse} בית בובות</button>
          <button className={`btn sm ${walk ? 'active' : ''}`} aria-pressed={walk} aria-label="סיור בגובה העיניים" title="הליכה בגובה העיניים" onClick={() => startWalk()}>{Icons.walk} סיור</button>
          <ViewMenu>
            <label className="env-row two"><span>קומות</span>
              <select className="input" value={levelShow} onChange={(e) => setLevelShow(e.target.value as LevelShow)} aria-label="קומות בתצוגה">
                <option value="all">כל הקומות</option>
                <option value="upto">עד הקומה הפעילה</option>
                <option value="only">הקומה הפעילה בלבד</option>
              </select>
            </label>
            <div className="check-grid">
              <Check checked={roofs} onChange={setRoofs}>גגות</Check>
              <Check checked={ceilings} onChange={setCeilings}>תקרות</Check>
              <Check checked={furniture} onChange={setFurniture}>ריהוט</Check>
              <Check checked={labels} onChange={setLabels}>שמות חדרים</Check>
              <Check checked={shadows} onChange={setShadows}>צללים</Check>
              <Check checked={cut} onChange={setCut}>חתך אופקי (1.20 מ׳)</Check>
            </div>
            <div className="env-row two"><span>הטלה</span><Seg value={proj} options={[{ v: 'persp', label: 'פרספקטיבה' }, { v: 'ortho', label: 'מקבילי' }]} onChange={(v) => { setProj(v); if (walk) stopWalk(); applyPreset(preset === 'doll' || preset === 'cam' ? 'iso' : preset, v); }} ariaLabel="סוג הטלה" /></div>
            <QualityPick choice={q.choice} mode={q.mode} onChange={chooseQ} />
          </ViewMenu>
          <button className={`btn sm ${panel === 'env' ? 'active' : ''}`} aria-pressed={panel === 'env'} onClick={() => setPanel(panel === 'env' ? null : 'env')}>{Icons.sun} סביבה ותאורה</button>
          <button className={`btn sm ${measuring ? 'active' : ''}`} aria-pressed={measuring} onClick={() => setPanel(measuring ? null : 'ruler')} title="מדידת מרחק וגובה בין שתי נקודות (M)">{Icons.ruler} מדידה</button>
          <button className={`btn sm ${panel === 'cams' ? 'active' : ''}`} aria-pressed={panel === 'cams'} onClick={() => setPanel(panel === 'cams' ? null : 'cams')}>{Icons.camera} מצלמות{cams.length ? ` (${cams.length})` : ''}</button>
          <button className={`btn sm primary ${panel === 'studio' ? 'active' : ''}`} aria-pressed={panel === 'studio'} onClick={() => setPanel(panel === 'studio' ? null : 'studio')}>{Icons.photo} סטודיו להדמיה</button>
        </div>
      )}
      <div className="three-wrap">
        <div className="three-host" ref={host} data-testid="bld-3d" data-models={left.coming} />
        <div className="room-tags" ref={tagsRef} aria-hidden={!tags.length}>
          {tags.map((t) => <div key={t.id} className="room-tag"><b>{t.name || 'חדר'}</b><span>{t.area.toFixed(1)} מ״ר</span></div>)}
        </div>
        <svg className="ruler3d" ref={rulerSvg} data-testid="ruler-3d" aria-hidden />
        {(waiting || hood) && <Preparing hood={hood} />}
        {!waiting && !hood && left.coming > 0 && <div className="models-wait" role="status"><i aria-hidden="true" />מביא את הרהיטים המפורטים…</div>}
        {!waiting && !hood && !left.coming && left.failed > 0 && <div className="models-wait" role="status">אין חיבור לרשת: חלק מהרהיטים מוצגים בצורה פשוטה.</div>}
        {error && <div className="notice warn" style={{ margin: 16, position: 'relative' }}>{Icons.warn}<span>{error}</span></div>}
        {walk && (
          <div className="walk-pad" aria-label="שליטה בסיור" onMouseDown={keepKeys}>
            <button className="btn icon" aria-label="פנייה שמאלה" {...hold('tl')}>↶</button>
            <button className="btn icon" aria-label="קדימה" {...hold('f')}>▲</button>
            <button className="btn icon" aria-label="פנייה ימינה" {...hold('tr')}>↷</button>
            <button className="btn icon" aria-label="צעד שמאלה" {...hold('l')}>◀</button>
            <button className="btn icon" aria-label="אחורה" {...hold('b')}>▼</button>
            <button className="btn icon" aria-label="צעד ימינה" {...hold('r')}>▶</button>
            {how.fly && <><button className="btn icon" aria-label="למעלה" {...hold('u')}>⤒</button><span /><button className="btn icon" aria-label="למטה" {...hold('d')}>⤓</button></>}
          </div>
        )}
        {walk && <svg className="walk-mark" ref={markRef} aria-hidden="true" style={{ display: 'none' }}><polygon /></svg>}
        {walk && !compact && (
          <WalkCard
            place={{ title: placeName, sub: news.roomId && news.levelId ? levelOf(d, news.levelId).name : '' }}
            goals={places} task={news.task} settings={how} set={(x) => setHow((h) => ({ ...h, ...x }))}
            map={<WalkMap m={model} here={news} arrow={arrowRef} onGo={goTo} around={mapAround} onPlace={goThere} />}
            onGo={goTo}
            onTour={() => { if (!st.current?.walk.startTour()) toast('אין עדיין חדרים לסיור. סיירו בחופשיות בעזרת החיצים.'); }}
            onPause={() => st.current?.walk.pause()} onSkip={(by) => st.current?.walk.skip(by)} onStop={() => st.current?.walk.stop()} onClose={() => startWalk()}
          />
        )}
        <div className="walk-fade" ref={fadeRef} aria-hidden="true" />
        {!compact && !error && <VizHud s={viz} set={setViz} night={night} setNight={setNight} />}
        {!compact && panel === 'env' && <EnvPanel s={viz} set={setViz} night={night} setNight={setNight} north={d.north ?? 0} waterView={waterView} onClose={() => setPanel(null)} first={<AroundFields project={project} model={model} setData={setData} onSee={seeAround} onSeeGarden={seeGarden} onDraw={() => useBldUi.setState({ tab: 'yard', tool: { t: 'select' } })} />} />}
        {!compact && measuring && (
          <div className="env-panel ruler-card" role="dialog" aria-label="מדידה בתלת־ממד" data-testid="ruler-card">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong>מדידה בתלת־ממד</strong>
              <button className="btn ghost icon sm" onClick={() => setPanel(null)} aria-label="סיום המדידה">{Icons.close}</button>
            </div>
            <div className="measure-step" role="status"><b>{ruler.start ? 2 : 1}/2</b><span>{ruler.start ? 'לחצי על הנקודה השנייה. עם Shift: ישר למעלה או למטה.' : 'לחצי על נקודה במודל. הסמן נצמד לפינות ולקצוות.'}</span></div>
            {sizes && <Values testId="ruler-values" list={[{ label: 'מרחק', text: fmtLenU(sizes.length, units) }, { label: 'מרחק אופקי', text: fmtLenU(sizes.flat, units) }, { label: 'הפרש גובה', text: fmtLenU(sizes.rise, units) }]} />}
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <UnitsToggle d={d} setData={setData} />
              <button className="btn sm" disabled={!ruler.spans.length && !ruler.start} onClick={() => ruler.clear()}>ניקוי</button>
            </div>
            <span className="small muted">המדידות כאן הן לבדיקה ואינן נשמרות. מידות שנשמרות ומודפסות: "מדידות" בתוכנית, בחתכים ובחזיתות.</span>
          </div>
        )}
        {!compact && panel === 'cams' && (
          <div className="env-panel cams-panel" role="dialog" aria-label="מצלמות שמורות">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong>מצלמות שמורות</strong>
              <button className="btn ghost icon sm" onClick={() => setPanel(null)} aria-label="סגירת המצלמות">{Icons.close}</button>
            </div>
            <button className="btn sm primary" onClick={saveCam}>{Icons.plus} שמירת המבט הנוכחי</button>
            {!cams.length && <p className="small muted">עדיין אין מבטים שמורים. כוונו את המבט ולחצו "שמירת המבט הנוכחי". מבט שנשמר בסיור ייפתח בגובה העיניים.</p>}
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
          <Studio eng={st.current.eng} name={project.name} viz={viz} setViz={setViz} onClose={() => setPanel(null)} redraw={() => st.current?.render()} cams={cams} driver={driver} scene={finalScene} onToSheet={async (url) => { const img = await stillForSheet(url); let to = ''; setData((dd) => { const r = addStillToSheets(dd.sheets, img, 'הדמיה', uid, (s) => ({ area: bSheetArea(s), taken: s.items.map((it) => ({ x: it.x, y: it.y, ...bItemSizeFor(dd, it) })) })); to = r.sheet.name; return { ...dd, sheets: r.sheets }; }); toast(`התמונה נוספה לגיליון "${to}". אפשר להזיז ולשנות את גודלה בלשונית הגיליונות.`); }} />
        )}
        {!compact && walk && <div className="three-hint small top walk-tip" key="tip">לחיצה על הרצפה: הולכים לשם<span className="keys"> · חיצים או W/A/S/D: הליכה</span> · גרירה: מבט מסביב{how.fly ? ' · R/F: למעלה ולמטה' : ''}<span className="keys"> · Esc: סיום</span></div>}
        {!compact && !walk && (
          <div className="three-hint small top" key="hint">
            גרירה: סיבוב · גלגלת/צביטה: זום · קליק ימני או שתי אצבעות: הזזה · לחיצה: בחירה · גרירת רהיט נבחר: הזזה · T: מבט על
            {selEl && <> · נבחר: {EL_LABELS[selEl.type]}</>}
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
  const fill = new THREE.MeshBasicMaterial({ color: 0xe8590c, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false });
  const edge = new THREE.LineBasicMaterial({ color: 0xe8590c, toneMapped: false });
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
