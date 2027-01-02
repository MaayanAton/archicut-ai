// The 3D view of a site project. 6.0: drawn by the visualisation engine (sky, landscape around the site, sun for the
// time of day, image-based light, soft shadows, lamps at dusk), with the quality modes, the time-of-day bar, saved
// cameras and the render studio. The site's own terrain and elements are the same as in 5.0: only the look changes.

import { addStillToSheets, stillForSheet } from '../view3d/studioSheet';
import { itemSize, sheetArea } from '../../site/render/sheet';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { useStore } from '../../document/store';
import { uid } from '../../document/factory';
import type { Project } from '../../document/types';
import { type Vec2, v2 } from '../../geometry/vec';
import { Check, Seg, toast } from '../common';
import { Icons } from '../icons';
import type { SiteData, SiteElement } from '../../site/types';
import type { SavedCamera } from '../../building/types';
import type { SiteModel } from '../../site/section';
import { SITE_PLANTS } from '../../render6/plants/plants';
import { elementGroup, finalSiteObjects, groundCuts, landCuts, piecesAt, plainShape, presetDir, siteBounds, surfaceLayers, terrainGroup, type ViewPreset } from '../../site/three';
import { translateEl } from '../../site/edit';
import { baseLevel, type Prim } from '../../site/prims';
import { siteSnap } from '../../site/measures';
import { measureSnap, type SnapGeo } from '../../measure/snap';
import { snap3, type Snap3 } from '../view3d/ruler3d';
import { RulerCard, useRuler } from '../view3d/RulerCard';
import { fmtLevel } from '../../site/units';
import { lib } from '../../site/library';
import { useSiteUi } from './siteUi';
import { SiteAround } from './SiteAround';
import { useSiteOutside } from './useSiteOutside';
import type { ProRequest } from '../view3d/proStore';
import { planSiteTour, siteGoals, sitePlaces, siteStand, siteStart, siteWhere, siteWorld, START } from '../../site/tour';
import type { Goal } from '../../building/tour';
import { setBuildingLook } from '../../building/three';
import { onTextureLoaded, setTextureQuality } from '../../materials/three';
import { setSurfaceDetail } from '../../surface/store';
import { VizEngine } from '../../render6/engine';
import { onModel, setViewLook } from '../../library/store';
import { OPEN_AIR } from '../../render6/light/rooms';
import { siteLamps } from '../../render6/siteLamps';
import { QUALITY, autoStep } from '../../render6/quality';
import { Batcher } from '../../render6/batch';
import { LensCamera } from '../../render6/lens';
import { SeatOrtho } from '../../render6/seatOrtho';
import { Live } from '../../render6/live';
import { finalOutside, OutsideView } from '../../render6/outside';
import { setGroundHoles } from '../../render6/groundHoles';
import { fmtHour } from '../../render6/sun';
import { EnvPanel, Preparing, QualityPick, ViewMenu, VizHud, envOf, lightFrom, lightOf, nightHour, useQualityChoice, useVizState } from '../view3d/viz';
import { siteFilm } from '../../film/source';
import { siteAngles } from '../../photo/angles';
import { halfHeight, standOff } from '../view3d/frame';
import { keepAbove } from '../view3d/orbit';
import { useFilmHost } from '../view3d/filmHost';
import { type Pose, usePhotoHost } from '../view3d/photoHost';
import { Studio } from '../view3d/Studio';
import { moveArrow, SiteMap, WalkCard, type WalkSettings, type WalkWords } from '../view3d/WalkCard';
import { WalkControl, type WalkNews } from '../view3d/walkControl';
import { fadeOver, StepMark, walkHow, walkKeys, WalkPad } from '../view3d/walkView';
import { typing } from '../keys';

type SProject = Extract<Project, { type: 'site' }>;

interface Tween { p0: THREE.Vector3; p1: THREE.Vector3; t0: THREE.Vector3; t1: THREE.Vector3; start: number; dur: number }

interface St {
  eng: VizEngine;
  persp: LensCamera;
  ortho: SeatOrtho;
  camera: THREE.Camera;
  controls: OrbitControls;
  content: THREE.Group;
  terrain: THREE.Group | null;
  selBox: THREE.Box3Helper | null;
  render: () => void;
  /** What is done before every frame. */
  before: () => void;
  bounds: { c: THREE.Vector3; R: number; pts: THREE.Vector3[] };
  tween: Tween | null;
  /** 6.1: the elements joined by material, and what is drawn when. */
  batcher: Batcher;
  live: Live;
  /** 6.1: who walks through the site. */
  walk: WalkControl;
  /** 6.1: the neighbours of the site, the box of the site, and the height of the ground around it. */
  outside: OutsideView;
  box: THREE.Box3; ground: number;
}

const PRESETS: { v: ViewPreset; label: string }[] = [
  { v: 'iso', label: 'איזומטרי' },
  { v: 'top', label: 'מבט על' },
  { v: 'south', label: 'מדרום' },
  { v: 'north', label: 'מצפון' },
  { v: 'east', label: 'ממזרח' },
  { v: 'west', label: 'ממערב' },
];

const WORDS: WalkWords = { go: 'מעבר אל מקום', tour: 'סיור מודרך בין המקומות המעניינים', things: 'עצירה ליד ספסלים ומתקנים', speeds: [{ v: 1.4, label: 'הליכה' }, { v: 3.5, label: 'ריצה' }, { v: 8, label: 'אופניים' }] };
type PrismPrim = Extract<Prim, { t: 'prism' }>;
const NOWHERE: WalkNews = { levelId: null, roomId: null, task: null };

type Panel = null | 'env' | 'cams' | 'studio' | 'ruler';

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
  /** 6.1: measuring between two points. */
  const measuring = panel === 'ruler', { ruler, svg: rulerSvg } = useRuler(() => st.current!.camera, measuring, d.units ?? 'm', model);
  const [how, setHow] = useState<WalkSettings>({ speed: 1.4, eye: 1600, fly: false, things: true });
  const [news, setNews] = useState<WalkNews>(NOWHERE);
  const arrowRef = useRef<SVGGElement>(null);
  const fadeRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<SVGSVGElement>(null);
  const [q, chooseQ, autoMove, holdQ] = useQualityChoice();
  const qRef = useRef({ q, autoMove });
  qRef.current = { q, autoMove };
  const [qKey, setQKey] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const [viz, setViz] = useVizState(d.viz, (v) => setData((dd) => ({ ...dd, viz: v }), false), 'park');
  const vizRef = useRef(viz);
  vizRef.current = viz;
  const sel = useSiteUi((s) => s.sel);
  const dataRef = useRef(d);
  dataRef.current = d;
  const modelRef = useRef(model);
  modelRef.current = model;
  /** 6.1: the neighbourhood around the site. */
  const around = useSiteOutside(project.id, d, model), aroundRef = useRef(around);
  aroundRef.current = around;
  const [hood, setHood] = useState(false);
  /** Neighbours that stand in the way of the camera step aside, except for someone who walks (all: for a picture of everything around the camera). */
  const aside = (all = false) => { const s = st.current; s?.outside.open((photo.small ? photo.small === 'foot' : s.walk.on) || film.on || dataRef.current.around?.hide === false ? null : s.camera, s.box, s.ground, s.eng.shine, all); };
  /** Where the ground of the landscape is cut out: under the site, and for the streets around it. */
  const groundNow = () => { const s = st.current, m = modelRef.current; s?.eng.setGroundCuts([...landCuts(m), ...groundCuts(m), ...(s.outside.now?.cuts ?? [])]); };
  const lampsNow = () => { const s = st.current; s?.eng.setLamps(vizRef.current.lampsOut ? [...siteLamps(modelRef.current), ...(s.outside.now?.lamps ?? [])] : []); };
  /** 6.1: the corners and edges on the ground of the model they were made for. */
  const snapRef = useRef<{ of: SiteModel; geo: SnapGeo } | null>(null);
  /** 6.1: the view plays or records a film of the project. */
  const [filming, setFilming] = useState(false);
  /** 6.1: the photo tab is open. */
  const [shooting, setShooting] = useState(false);
  const film = useFilmHost(() => st.current, {
    source: () => siteFilm(modelRef.current, aroundRef.current),
    filming: (on) => { if (on && walk) { stopWalk(); applyPreset('iso', 'persp', false); } setFilming(on); },
    hold: holdQ,
    calm: () => { const s = st.current; return !s || (joinedFor.current === qKey && !s.batcher.pending && !s.outside.pending); },
    roots: () => { const s = st.current; return s ? [s.content, s.batcher.group, s.outside.group, ...(s.terrain ? [s.terrain] : [])] : []; },
    env: () => envOf(viz, d.north, night),
  });
  /** 6.1: what the pictures of the project need of this view. */
  const photo = usePhotoHost(() => st.current, {
    angles: () => siteAngles(siteFilm(model, around)),
    stand: (p) => stand(p),
    shooting: (on) => { setShooting(on); if (!on) walkHow(st.current?.walk, how); },
    fade: (fn) => fadeOver(fadeRef.current, fn),
    calm: () => { const s = st.current; return !s || (joinedFor.current === qKey && !s.batcher.pending && !s.outside.pending); },
    lid: () => ({ more: [], less: [] }),
    light: () => {},
    hide: () => {},
    ground: () => { const s = st.current; return s ? modelRef.current.terrain.z(v2(s.persp.position.x, s.persp.position.y)) : 0; },
  });
  /** Another field of view for the view (in the photo tab: the lens that shows as much). */
  const lens = (fov: number) => { const s = st.current; if (!s) return; if (photo.on) photo.seen(fov); else if (s.persp.fov !== fov) { s.persp.fov = fov; s.persp.updateProjectionMatrix(); } };
  const setFilm = (f: SiteData['film'], record = false) => setData((dd) => { const { film: _, ...rest } = dd; return f ? { ...rest, film: f } : rest; }, record);
  /** The film gives the view back before something else moves its camera. */
  const leaveFilm = () => { if (film.on) { film.end(); setPanel(null); } };
  const stamp = useMemo(() => ({ model, around }), [model, around]);

  // ---------- renderer, once ----------
  useEffect(() => {
    const el = host.current!;
    let eng: VizEngine;
    try {
      eng = new VizEngine();
      eng.setRooms(OPEN_AIR);
    } catch {
      setError('המכשיר לא תומך בתצוגה תלת־ממדית (WebGL). התוכנית, החתכים והגיליונות ממשיכים לעבוד.');
      return;
    }
    const canvas = eng.canvas;
    el.appendChild(canvas);
    const persp = new LensCamera(45, 1, 10, 1e7);
    persp.up.set(0, 0, 1);
    const ortho = new SeatOrtho(-1, 1, 1, -1, -1e7, 1e7);
    ortho.up.set(0, 0, 1);
    const content = new THREE.Group(), batcher = new Batcher(content), outside = new OutsideView();
    eng.scene.add(content, batcher.group, batcher.first, outside.group);
    eng.depthFirst = batcher.first;
    const plain = new THREE.Color(0xeef1f4);
    const vp = new THREE.Matrix4(), mark = new StepMark();
    const walker = new WalkControl({
      camera: persp, draw: () => live.request(), news: setNews, fade: (fn) => fadeOver(fadeRef.current, fn),
      moved: ({ feet, yaw }) => moveArrow(arrowRef.current, feet.x, feet.y, yaw),
      arrive: () => eng.arrive(),
    });
    walker.source = {
      world: () => siteWorld(modelRef.current, aroundRef.current),
      stand: (g) => (g.id === START.id ? siteStart(modelRef.current) : siteStand(modelRef.current, g)),
      tour: () => planSiteTour(modelRef.current),
      where: (p) => { const at = siteWhere(modelRef.current, p, aroundRef.current); return { levelId: null, roomId: at.id, name: at.name, z: Math.round(p.z / 50) * 50 }; },
    };
    const fitClip = () => {
      const { c, R } = s.bounds;
      const reach = Math.max(R * 2.5 + 12000, eng.groundR * 1.05 + R);
      const dist = s.camera.position.distanceTo(c);
      if (s.camera === persp) {
        persp.near = (photo.small ? photo.small === 'foot' : walker.on || film.feet) ? 40 : film.on || photo.small ? 250 : Math.max(30, Math.min(Math.max(0, dist - R) * 0.5, 2000));
        persp.far = Math.max(persp.near * 10, dist + reach);
        persp.updateProjectionMatrix();
      } else {
        ortho.near = dist - reach; ortho.far = dist + reach;
        ortho.updateProjectionMatrix();
      }
    };
    const before = () => {
      fitClip();
      if (eng.camera !== s.camera) eng.setCamera(s.camera);
      eng.plainBackground = s.camera === ortho ? plain : null;
      eng.refreshNear();
      aside();
    };
    const live = new Live(eng, {
      before,
      after() {
        mark.place(markRef.current, persp, el.clientWidth, el.clientHeight, walker.on);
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
    outside.onTown = () => { groundNow(); lampsNow(); eng.aroundShade(); eng.changed(); setHood(false); };
    outside.onShade = () => eng.aroundShade();
    eng.onWhole = () => aside(true);
    const s: St = { eng, persp, ortho, camera: persp, controls: null as unknown as OrbitControls, content, terrain: null, selBox: null, render: () => live.request(), before, bounds: { c: new THREE.Vector3(), R: 10000, pts: [] }, tween: null, batcher, live, walk: walker, outside, box: new THREE.Box3(), ground: 0 };
    st.current = s;

    // Selecting and moving elements. Registered before OrbitControls so a drag on the selection does not orbit.
    const ray = new THREE.Raycaster();
    const ndc = (ev: PointerEvent) => { const r = canvas.getBoundingClientRect(); return new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1); };
    const pick = (ev: PointerEvent): string | null => {
      ray.setFromCamera(ndc(ev), s.camera);
      const hit = ray.intersectObjects(content.children, true).find((h) => h.object.userData.id);
      return hit ? (hit.object.userData.id as string) : null;
    };
    /** 6.1: the point that the pointer means while measuring. */
    const measureAt = (ev: PointerEvent): Snap3 | null => {
      ray.setFromCamera(ndc(ev), s.camera);
      const all = s.terrain ? [...content.children, s.terrain] : content.children, of = (o: THREE.Object3D) => o.userData.id as string | undefined;
      const real = (x: THREE.Intersection) => (x.object as THREE.Mesh).isMesh && (!!of(x.object) || !content.children.includes(x.object)), h = ray.intersectObjects(all, true).find(real);
      if (!h) return null;
      const now = modelRef.current, r = canvas.getBoundingClientRect(), pointer = ray.ray.clone(), id = of(h.object), it = id ? now.items.find((x) => x.e.id === id) : undefined;
      if (it && plainShape(it.e, it.s)) {
        const seen = (p: THREE.Vector3) => {
          const v = ruler.screen(p);
          if (!v) return false;
          ray.setFromCamera(new THREE.Vector2((v.x / r.width) * 2 - 1, 1 - (v.y / r.height) * 2), s.camera);
          const f = ray.intersectObjects(all, true).find(real);
          return !f || f.distance > ray.ray.origin.distanceTo(p) - 60;
        };
        return snap3(it.s.prims.filter((p): p is PrismPrim => p.t === 'prism'), h.point, pointer, { x: ev.clientX - r.left, y: ev.clientY - r.top }, ruler.screen, seen);
      }
      const z = now.terrain.z(v2(h.point.x, h.point.y)), lies = Math.abs(h.point.z - z) < 200;
      if (it && !lies) return { p: h.point.clone(), at: 'face' };
      // On the ground: the corners and edges of what is drawn there.
      const px = s.camera === ortho ? (ortho.top - ortho.bottom) / ortho.zoom / r.height : (2 * h.distance * Math.tan(THREE.MathUtils.degToRad(persp.fov / 2))) / r.height;
      if (snapRef.current?.of !== now) snapRef.current = { of: now, geo: siteSnap(now, dataRef.current) };
      const q = measureSnap(snapRef.current.geo, v2(h.point.x, h.point.y), 12 * px);
      // (A lawn or a path is drawn a little above its ground; a pavement really is higher.)
      const lift = Math.abs(h.point.z - z) < 30 ? 0 : h.point.z - z;
      return { p: new THREE.Vector3(q.p.x, q.p.y, lift + now.terrain.z(q.p)), at: q.at === 'corner' || q.at === 'mid' ? 'corner' : q.at ? 'edge' : 'face' };
    };
    let hoverAt = 0;
    /** Where the pointer was last while it turns the head of the walker. */
    let turned: { x: number; y: number } | null = null;
    let down: { x: number; y: number; id: string | null; drag: null | { plane: THREE.Plane; start: THREE.Vector3; orig: SiteElement[]; moved: boolean } } | null = null;
    const onDown = (ev: PointerEvent) => {
      s.tween = null;
      turned = null;
      if (walker.on || ruler.on) { down = { x: ev.clientX, y: ev.clientY, id: null, drag: null }; return; }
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
      live.touch();
      if (walker.on && down && ev.buttons) {
        // (The first few pixels may still be a click.)
        if (!turned && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) < 5) return;
        const from = turned ?? down;
        walker.who.look(-(ev.clientX - from.x) * 0.0036, -(ev.clientY - from.y) * 0.0036);
        turned = { x: ev.clientX, y: ev.clientY };
        walker.show();
        return;
      }
      if (ruler.on && !ev.buttons) { const t = performance.now(); if (t - hoverAt > 30) { ruler.move(measureAt(ev), ev.shiftKey); hoverAt = performance.now(); } return; }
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
      s.controls.enabled = !walker.on;
      // 6.1: in the photo tab a click says what is sharp.
      if (click && ev.type === 'pointerup' && ev.button === 0 && !wasDrag && photo.click(ev)) { down = null; turned = null; return; }
      if (walker.on) {
        // A click on the ground: one walks there.
        if (!turned && click && ev.type === 'pointerup' && ev.button === 0) {
          ray.setFromCamera(ndc(ev), s.camera);
          const p = walker.who.world?.aims(ray.ray.origin, ray.ray.direction);
          if (p && walker.goTo(p)) { mark.set(p.x, p.y, p.z); s.render(); } else if (p) toast('אין דרך ללכת לשם. אפשר לבחור יעד מתוך "מעבר אל…".');
        }
        turned = null; down = null;
        return;
      }
      if (ruler.on) { if (click && ev.type === 'pointerup' && ev.button === 0) { ruler.move(measureAt(ev), ev.shiftKey); ruler.click(); } down = null; return; }
      if (!wasDrag && click) {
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
    keepAbove(controls, (p) => {
      if (s.camera !== s.persp) return null;
      const t = modelRef.current.terrain, q = t.domain, out = aroundRef.current;
      return out && (p.x < q.minX || p.x > q.maxX || p.y < q.minY || p.y > q.maxY) ? out.ground : t.z(v2(p.x, p.y));
    });
    s.controls = controls;

    let raf = 0, lastTick = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.1, lastTick ? (now - lastTick) / 1000 : 0);
      lastTick = now;
      walker.frame(dt, now);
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
    const freeKeys = walkKeys(walker);

    const ro = new ResizeObserver(() => resize());
    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      eng.resize(w, h);
      persp.aspect = w / h;
      persp.updateProjectionMatrix();
      const r = halfHeight(s.bounds.pts, s.bounds.c, ortho.position.clone().sub(s.controls.target).normalize(), w / h).half;
      ortho.left = (-r * w) / h; ortho.right = (r * w) / h; ortho.top = r; ortho.bottom = -r;
      ortho.updateProjectionMatrix();
      s.render();
    };
    ro.observe(el);
    resize();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      freeKeys();
      walker.end();
      controls.dispose();
      batcher.clear();
      outside.dispose();
      eng.scene.remove(content);
      eng.dispose();
      el.innerHTML = '';
      st.current = null;
      fitted.current = false;
      joinedFor.current = -1;
      lastTerrain.current = null;
    };
  }, [project.id, setData, ruler]);

  // ---------- 6.0: quality mode ----------
  useEffect(() => {
    const s = st.current;
    if (!s) return;
    setBuildingLook(true, true, q.mode === 'performance');
    setTextureQuality('high');
    setSurfaceDetail(QUALITY[q.mode].surfaces);
    setViewLook(q.mode === 'performance' ? 'low' : q.mode === 'pro' ? 'full' : 'view');
    s.batcher.clear();
    s.eng.setQuality(q.mode);
    s.live.reset();
    setQKey((k) => k + 1);
  }, [q.mode, project.id]);

  // 6.1: pictures of materials arrive by themselves: the resting view takes them in.
  useEffect(() => onTextureLoaded(() => st.current?.live.renew()), []);
  // 6.1: so do the detailed models of garden furniture, a few at a time.
  const [arrived, setArrived] = useState(0);
  useEffect(() => {
    let t = 0;
    const off = onModel(() => { if (!t) t = window.setTimeout(() => { t = 0; setArrived((k) => k + 1); }, 150); });
    return () => { off(); clearTimeout(t); };
  }, []);

  // ---------- content: rebuild what changed ----------
  const lastTerrain = useRef<unknown>(null);
  /** 6.1: the site for the professional render, at full detail, with what lies around it. */
  const finalScene: ProRequest['scene'] = async (camera, all) => {
    const s = st.current, t = s?.terrain, roots: THREE.Object3D[] = t ? [t, ...(await finalSiteObjects(model, t.userData.step as number))] : [];
    if (s && around) roots.push(...await finalOutside(around, camera, { all, hide: !s.walk.on && d.around?.hide !== false, house: s.box, ground: around.ground, sun: s.eng.shine }));
    return { roots, holes: [] };
  };
  const fitted = useRef(false);
  const joinedFor = useRef(-1);
  useEffect(() => {
    const s = st.current;
    if (!s || !qKey) return;
    let tg: ReturnType<typeof terrainGroup> | null = null;
    // 6.0 look: leafy plants (the same sizes as in the plan and the sections), swaying when the quality has wind.
    const q6 = QUALITY[q.mode], low = q.mode === 'performance';
    if (lastTerrain.current !== model.terrain || !s.terrain || s.terrain.userData.rim !== around?.ground) {
      if (s.terrain) { s.eng.scene.remove(s.terrain); s.terrain.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
      tg = terrainGroup(d, model, true, around?.ground);
      s.terrain = tg.group;
      s.terrain.userData.rim = around?.ground;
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
    const plants = model.items.filter((it) => it.e.kind in SITE_PLANTS || it.e.kind === 'hedge').length, detail = low || plants > 150 ? 0 : q.mode === 'pro' && plants < 40 ? 2 : 1;
    for (const it of model.items) {
      const green = it.s.prims.some((p) => p.role === 'foliage' || p.role === 'water');
      if (green && q6.wind) windy = true;
      const g = elementGroup(it.e.id, it.s, model.terrain, step, { kind: it.e.kind, wind: green && q6.wind, e: it.e, detail: green ? detail : 1, houses: low ? piecesAt(q.mode, it) : 1 }, layers.get(it.s));
      keep.add(g);
      if (g.parent !== s.content) s.content.add(g);
    }
    for (const c of s.content.children.slice()) if (!keep.has(c)) { s.content.remove(c); c.traverse((o) => { if (!o.userData.shared) (o as THREE.Mesh).geometry?.dispose(); }); }
    // The elements are drawn as one joined mesh per material. After a change they are drawn one by one until the
    // materials it touched are joined again, in the next pause (so dragging stays responsive).
    const fresh = joinedFor.current !== qKey;
    joinedFor.current = qKey;
    s.batcher.sync();
    if (fresh) s.batcher.work(Infinity);
    s.eng.changed();
    const b = siteBounds(model, s.terrain.userData.zMin as number);
    s.bounds = { c: b.c, R: b.R, pts: b.pts };
    // The landscape around the site meets it at the lowest point of its edge.
    const dom = model.terrain.domain;
    let edgeZ = Infinity;
    for (let i = 0; i <= 16; i++) {
      const fx = dom.minX + ((dom.maxX - dom.minX) * i) / 16, fy = dom.minY + ((dom.maxY - dom.minY) * i) / 16;
      for (const p of [v2(fx, dom.minY), v2(fx, dom.maxY), v2(dom.minX, fy), v2(dom.maxX, fy)]) edgeZ = Math.min(edgeZ, model.terrain.z(p));
    }
    if (!Number.isFinite(edgeZ)) edgeZ = model.terrain.base;
    // The landscape's near ground lies just below the site; where the site's ground is dug out (ponds, pools,
    // fountains) it is left out too, so it does not show inside the basins. Where a sunk street goes on beyond
    // the site, it opens for the street.
    setGroundHoles([]);
    groundNow();
    const box = s.box = new THREE.Box3(new THREE.Vector3(dom.minX, dom.minY, edgeZ), new THREE.Vector3(dom.maxX, dom.maxY, b.zMax));
    s.ground = around?.ground ?? edgeZ - 60;
    s.eng.setBounds(b.c, b.R, s.ground, box);
    lampsNow();
    s.eng.windy = windy;
    if (!fitted.current) { fitted.current = true; applyPreset('iso', proj, false); }
    s.walk.renew();
    s.render();
  }, [model, d, qKey, viz.lampsOut, arrived, around?.ground]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- 6.1: the neighbours around the site ----------
  useEffect(() => {
    const s = st.current;
    if (!s || !qKey) return;
    s.outside.set(around, { mode: q.mode, wind: s.eng.q.wind, key: String(qKey) });
    s.eng.setAround(s.outside.area);
    groundNow(); lampsNow();
    setHood(s.outside.coming);
    s.walk.renew();
    s.eng.changed();
    s.render();
  }, [around, qKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- 6.0: environment ----------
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
      s.eng.scene.add(s.selBox);
    }
    s.render();
  }, [sel, model]);

  /** 6.1: the view is moved by its own buttons: it no longer stands at an angle of the photo tab. */
  const freely = () => { photo.leave(); called.current = null; };
  /** What the view was called before the first angle was chosen: it gets that name back with its camera. */
  const called = useRef<typeof preset | null>(null);
  /** 6.1: the camera of the photo tab stands there, at once. */
  const stand = (p: Pose) => {
    const s = st.current;
    if (!s) return;
    const pos = new THREE.Vector3(...p.eye), target = new THREE.Vector3(...p.target);
    if (p.open === 'view') { setPreset(called.current ?? 'cam'); called.current = null; } else { called.current ??= preset; setPreset('cam'); }
    if (p.foot) { startWalk({ pos, target }); return; }
    if (s.walk.on) stopWalk();
    setProj(p.flat ? 'ortho' : 'persp');
    s.camera = p.flat ? s.ortho : s.persp;
    s.controls.object = s.camera as THREE.PerspectiveCamera;
    moveTo(pos, target, false);
  };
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
    leaveFilm(); freely();
    setPreset(v);
    const { c, R, pts } = s.bounds;
    const dir = presetDir(v);
    const cam = which === 'persp' ? s.persp : s.ortho;
    const switched = s.camera !== cam;
    s.camera = cam;
    s.controls.object = cam;
    const el = host.current!;
    if (which === 'persp') {
      lens(45);
      // The site is whole in the picture, on a phone held upright too.
      const { eye, target } = standOff(pts, c, dir, 45, (el.clientWidth || 1) / (el.clientHeight || 1));
      moveTo(eye, target, smooth && !switched);
    } else {
      s.ortho.zoom = 1;
      const w = el.clientWidth || 1, h = el.clientHeight || 1;
      const { half: r, target } = halfHeight(pts, c, dir, w / h);
      s.ortho.left = (-r * w) / h; s.ortho.right = (r * w) / h; s.ortho.top = r; s.ortho.bottom = -r;
      s.ortho.updateProjectionMatrix();
      moveTo(target.clone().addScaledVector(dir, R * 4), target, false);
    }
  };

  /** 6.1: the site and the street before it, from above at an angle (side: where the street passes, degrees in the plan). */
  const seeAround = (side: number) => {
    const s = st.current;
    if (!s || walk || s.camera !== s.persp) return;
    const a = THREE.MathUtils.degToRad(side - 41), dir = new THREE.Vector3(Math.cos(a), Math.sin(a), 0.57).normalize(), { c, R } = s.bounds;
    lens(45);
    moveTo(c.clone().addScaledVector(dir, R * 2.2 + 30000), c, true);
    setPreset('cam');
  };

  const stopWalk = () => { const s = st.current; s?.walk.end(); if (s) s.controls.enabled = true; setWalk(false); setNews(NOWHERE); };
  const startWalk = (at?: { pos: THREE.Vector3; target: THREE.Vector3 }) => {
    const s = st.current;
    if (!s) return;
    leaveFilm();
    if (!at) freely();
    if (walk && !at) { stopWalk(); applyPreset(preset === 'cam' ? 'iso' : preset, 'persp'); return; }
    setProj('persp');
    s.tween = null;
    s.camera = s.persp;
    s.controls.object = s.persp;
    s.controls.enabled = false;
    lens(60);
    if (panel === 'ruler') setPanel(null);
    s.walk.begin(at ?? [START]);
    setWalk(true);
    // The keys are the walk's now, not those of the button that began it.
    (document.activeElement as HTMLElement | null)?.blur();
  };
  // 6.1: the map is there now: its arrow too.
  useEffect(() => { if (walk) st.current?.walk.show(); }, [walk, model]);
  useEffect(() => walkHow(st.current?.walk, how), [how, project.id]);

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
      if (typing(e) || document.querySelector('.overlay')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const w = st.current?.walk;
      if (e.code === 'KeyM') { if (w?.on) stopWalk(); setPanel(panel === 'ruler' ? null : 'ruler'); return; }
      if (e.code === 'Escape' && ruler.on) { if (!ruler.cancel()) setPanel(null); return; }
      if (e.code === 'Escape' && w?.on) { if (w.task) w.stop(); else startWalk(); return; }
      if (e.code === 'KeyT' && !w?.on) { setProj('persp'); applyPreset('top', 'persp'); }
      if (e.code === 'KeyF' && !w?.on) focusSelection();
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
    const tg = s.walk.on ? p.clone().addScaledVector(s.persp.aim(), 3000) : s.controls.target.clone();
    const r = (x: number) => Math.round(x);
    let n = cams.length + 1;
    while (cams.some((c) => c.name === `מבט ${n}`)) n++;
    const cam: SavedCamera = { id: uid(), name: `מבט ${n}`, pos: [r(p.x), r(p.y), r(p.z)], target: [r(tg.x), r(tg.y), r(tg.z)], fov: Math.round(s.persp.fov), ...lightOf(viz, night), ...(s.walk.on ? { eye: true } : {}) };
    setData((dd) => ({ ...dd, cameras: [...(dd.cameras ?? []), cam] }));
    toast(`המבט נשמר בשם "${cam.name}"`);
  };
  const setCams = (fn: (c: SavedCamera[]) => SavedCamera[], record = true) => setData((dd) => ({ ...dd, cameras: fn(dd.cameras ?? []) }), record);
  /** The light that a view was saved in. */
  const goLight = (c: SavedCamera) => { const light = lightFrom(c, viz); if (Object.keys(light).length) setViz(light); setNight(!!c.night); };
  const goCam = (c: SavedCamera) => {
    const s = st.current;
    if (!s) return;
    const pos = new THREE.Vector3(...c.pos), target = new THREE.Vector3(...c.target);
    goLight(c);
    if (c.eye) { startWalk({ pos, target }); lens(c.fov); setPreset('cam'); return; }
    if (walk) stopWalk();
    setProj('persp');
    const switched = s.camera !== s.persp;
    s.camera = s.persp;
    s.controls.object = s.persp;
    lens(c.fov);
    moveTo(pos, target, !switched);
    setPreset('cam');
  };
  // 6.1: where one can walk to, and the map of the site.
  const places = useMemo(() => (walk ? sitePlaces(model) : []), [walk, model]);
  const spots = useMemo(() => (walk ? siteGoals(model).flatMap((l) => l.list) : []), [walk, model]);
  const lots = useMemo(() => d.elements.flatMap((e) => (e.kind === 'lot' && e.geom.type === 'area' ? [e.geom.pts] : [])), [d.elements]);
  const goTo = (g: Goal) => { if (!st.current?.walk.go(g)) toast('אין כרגע מקום לעמוד בו שם.'); };
  const goThere = (p: Vec2) => { const w = st.current?.walk; if (w?.who.world && !w.goTo({ x: p.x, y: p.y, z: w.who.world.below(p.x, p.y, model.terrain.z(p) + 500) })) toast('אין דרך ללכת לשם.'); };

  const selEl = sel.length === 1 ? d.elements.find((e) => e.id === sel[0]) : null;
  const waterView = ['sea', 'beach', 'med', 'sunset-sea', 'lake', 'river'].includes(viz.landscape);

  return (
    <div className="stage-col three-stage v6">
      {!compact && (
        <div className="toolbar view3d-bar" role="toolbar" aria-label="מבטים">
          <Seg value={(walk ? 'cam' : preset) as ViewPreset} options={PRESETS.map((p) => ({ v: p.v, label: p.label }))} onChange={(v) => { if (walk) stopWalk(); applyPreset(v); }} ariaLabel="מבט" />
          <button className={`btn sm ${walk ? 'active' : ''}`} aria-pressed={walk} aria-label="סיור בגובה העיניים" title="הליכה בגובה העיניים" onClick={() => startWalk()}>{Icons.walk} סיור</button>
          <ViewMenu>
            <Check checked={shadows} onChange={setShadows}>צללים</Check>
            <div className="env-row two"><span>הטלה</span><Seg value={proj} options={[{ v: 'persp', label: 'פרספקטיבה' }, { v: 'ortho', label: 'מקבילי' }]} onChange={(v) => { setProj(v); if (walk) stopWalk(); applyPreset(preset === 'cam' ? 'iso' : preset, v); }} ariaLabel="סוג הטלה" /></div>
            <QualityPick choice={q.choice} mode={q.mode} onChange={chooseQ} />
          </ViewMenu>
          <button className={`btn sm ${panel === 'env' ? 'active' : ''}`} aria-pressed={panel === 'env'} onClick={() => setPanel(panel === 'env' ? null : 'env')}>{Icons.sun} סביבה ותאורה</button>
          <button className={`btn sm ${measuring ? 'active' : ''}`} aria-pressed={measuring} onClick={() => { if (walk) stopWalk(); setPanel(measuring ? null : 'ruler'); }} title="מדידת מרחק וגובה בין שתי נקודות (M)">{Icons.ruler} מדידה</button>
          <button className={`btn sm ${panel === 'cams' ? 'active' : ''}`} aria-pressed={panel === 'cams'} onClick={() => setPanel(panel === 'cams' ? null : 'cams')}>{Icons.camera} מצלמות{cams.length ? ` (${cams.length})` : ''}</button>
          <button className={`btn sm primary ${panel === 'studio' ? 'active' : ''}`} aria-pressed={panel === 'studio'} onClick={() => setPanel(panel === 'studio' ? null : 'studio')}>{Icons.photo} סטודיו להדמיה</button>
        </div>
      )}
      <div className="three-wrap">
        <div className="three-host" ref={host} data-testid="site-3d" />
        <svg className="ruler3d" ref={rulerSvg} data-testid="ruler-3d" aria-hidden />
        {(waiting || hood) && <Preparing hood={hood} />}
        {error && <div className="notice warn" style={{ margin: 16, position: 'relative' }}>{Icons.warn}<span>{error}</span></div>}
        {walk && !shooting && <WalkPad walk={() => st.current?.walk} fly={how.fly} />}
        {walk && <svg className="walk-mark" ref={markRef} aria-hidden="true" style={{ display: 'none' }}><polygon /></svg>}
        {walk && !compact && !shooting && (
          <WalkCard
            words={WORDS} place={{ title: news.name ?? 'בשטח', sub: news.z === undefined ? '' : `מפלס ${fmtLevel(news.z)}` }}
            goals={places} task={news.task} settings={how} set={(x) => setHow((h) => ({ ...h, ...x }))}
            map={<SiteMap model={model} lots={lots} box={siteWorld(model).bounds} near={around?.around.model} arrow={arrowRef} spots={spots} here={news.roomId} onGo={goTo} onPlace={goThere} />}
            onGo={goTo}
            onTour={() => { if (!st.current?.walk.startTour()) toast('אין עדיין לאן לסייר. אפשר ללכת בחופשיות בעזרת החיצים.'); }}
            onPause={() => st.current?.walk.pause()} onSkip={(by) => st.current?.walk.skip(by)} onStop={() => st.current?.walk.stop()} onClose={() => startWalk()}
          />
        )}
        <div className="walk-fade" ref={fadeRef} aria-hidden="true" />
        {!compact && !error && !filming && <VizHud s={viz} set={setViz} night={night} setNight={setNight} />}
        {!compact && panel === 'env' && <EnvPanel s={viz} set={setViz} night={night} setNight={setNight} site north={d.north ?? 0} waterView={waterView} onClose={() => setPanel(null)} first={<SiteAround d={d} model={model} setData={setData} onSee={seeAround} />} />}
        {!compact && measuring && <RulerCard ruler={ruler} d={d} setData={setData} kept='"מדידות" בתוכנית ובחתכים.' onClose={() => setPanel(null)} />}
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
          <Studio onClose={() => setPanel(null)} film={{ host: film, name: project.name, film: d.film, cams, setFilm, stamp, eye: how.eye, night: nightHour(viz) }} photo={{ eng: st.current.eng, name: project.name, viz, setViz, redraw: () => st.current?.render(), scene: finalScene, host: photo, cams, setCams, light: () => lightOf(viz, night), goLight, stamp, onToSheet: async (url) => { const img = await stillForSheet(url); let to = ''; setData((dd) => { const r = addStillToSheets(dd.sheets, img, 'הדמיה', uid, (s) => ({ area: sheetArea(s), taken: s.items.map((it) => ({ x: it.x, y: it.y, ...itemSize(dd, modelRef.current, it) })) })); to = r.sheet.name; return { ...dd, sheets: r.sheets }; }); toast(`התמונה נוספה לגיליון "${to}". אפשר להזיז ולשנות את גודלה בלשונית הגיליונות.`); } }} />
        )}
        {!compact && walk && !shooting && <div className="three-hint small top walk-tip" key="tip">לחיצה על הקרקע: הולכים לשם<span className="keys"> · חיצים או W/A/S/D: הליכה</span> · גרירה: מבט מסביב · גובה העיניים {(how.eye / 1000).toFixed(2)} מ׳{how.fly ? ' · R/F: למעלה ולמטה' : ''}<span className="keys"> · Esc: סיום</span></div>}
        {(compact || (!walk && !filming && !shooting)) && (
          <div className={`three-hint small ${compact ? '' : 'top'}`} key="hint">
            {`גרירה: סיבוב · גלגלת/צביטה: זום · קליק ימני או שתי אצבעות: הזזה · לחיצה: בחירה · גרירת אלמנט נבחר: הזזה${compact ? '' : ' · M: מדידה · T: מבט על · F: התקרבות לנבחר'}`}
            {selEl && <> · נבחר: {selEl.name || lib(selEl.kind).label} ({fmtLevel(baseLevel(selEl, model.terrain))})</>}
          </div>
        )}
      </div>
    </div>
  );
}
