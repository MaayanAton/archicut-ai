// 6.1: the light of the rooms for one 3D view: asks for it when the building, the hour or the lamps change (baker.ts),
// puts it into pictures for the graphics card (roomShader.ts), and knows how bright the room around the camera is.

import * as THREE from 'three';
import type { BSolid } from '../../building/model';
import { linAt } from '../../site/prims';
import { packLamps } from '../../tracer/core';
import { toHalfSigned } from '../../tracer/half';
import { fieldOf, LAMPS } from './field';
import { envPicture, insideOf, lampsOf, portalsOf, sunOf } from '../../tracer/input';
import type { LitLamp, VizEngine } from '../engine';
import { coneOf, DOWN, lampI } from '../engine';
import { RoomPicture, type Seen, type DrawSide } from './around';
import { bakeShape, type BakeShape, type Ground } from './bakeScene';
import { Baker, SH, type BakePort, type RoomsLight } from './baker';
import BakeWorker from './bakeWorker?worker&inline';
import { lookout, thingsOf } from './lookout';
import { EMPTY, FAR_IN, HEAD, LEVELS, PER_LAMP, ROOM } from './roomShader';
import { LampShades, ROW, type ShadeLamp } from './shades';
import { pause } from '../breath';
import { type Hung, PER_SHEET, SHEETS, sheetsOf } from './cloth';
import { findSpaces, flatTops, floorOf, spaceAt, type SpaceLevel, type SpaceMap } from './spaces';

/** What the view shows of the building. */
export interface RoomsSource {
  solids: BSolid[];
  levels: SpaceLevel[];
  ground: Omit<Ground, 'color'>;
  /** Items that are lamps, lit or not. */
  lamps: Set<string>;
  /** Is it a curtain (cloth that lets some light through)? And where it hangs. */
  soft: (id: string) => boolean;
  hung?: (id: string) => Hung | undefined;
  /** The building this is a view of, and what of it the light is worked out from: the light of a view that was shown before is there at once. */
  of?: object; as?: string;
  /** What of it is drawn, when the light knows more of it than that (ceilings that are hidden under their roof). */
  drawn?: string;
}
/** A light that was worked out. */
interface Kept { of: object; as: string; key: string; light: RoomsLight; ids: Map<string, number>; shell: THREE.BufferGeometry; seen: Seen | null }

type Shining = LitLamp & { k: number };

/** A project without rooms (a site): only its lamps shine, all of them at the same time. */
export const OPEN_AIR: RoomsSource = { solids: [], levels: [], ground: { z: 0, x0: 0, y0: 0, x1: 0, y1: 0, below: false, holes: [] }, lamps: new Set(), soft: () => false };

const threads = () => Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 2));
/** Most lamps that light one room; width of the picture of the sky, px; pause after an edit and between two moves of the sun, ms. */
const MOST = 32, SKY = 128, REST = 350, STEP = 150;
/** Width of the table of the lamps (roomShader.ts): a row for what is outside, one for each room, then the lamps outside and their squares. */
const SHEET_AT = HEAD + MOST * PER_LAMP, WIDE = SHEET_AT + SHEETS * PER_SHEET;
const table = (rows: number) => new THREE.DataTexture(new Float32Array(WIDE * rows * 4), WIDE, rows, THREE.RGBAFormat, THREE.FloatType);
/** A room with less light than this at night is dark. */
const DARK = 0.03;
/** Where each of the numbers of a point is in the picture of the light: block × 4 + channel (roomShader.ts, roomGrid). */
const PACK = [0, 1, 2, 3, 12, 13, 4, 5, 6, 7, 14, 15, 8, 9, 10, 11, 16, 17];
/** How much smaller the shell is than the walls, mm. */
const INSET = 30;
/** Nothing is enclosed: the lamps still shine. */
const NOWHERE: SpaceMap = { x: 0, y: 0, cell: 1e9, w: 1, h: 1, levels: [], id: new Uint16Array(0), other: new Uint16Array(0), share: new Uint16Array(0), from: new Int32Array(0), spaces: [] };
const EMPTY_LIGHT: RoomsLight = { map: NOWHERE, tops: new Float32Array(0), grids: [], sh: new Float32Array(0) };

export class Rooms {
  private eng: VizEngine;
  private baker: Baker;
  private source: RoomsSource | null = null;
  private ids = new Map<string, number>();
  /** The light of other views of the same building (the open house, while one walks or films in the closed one). */
  private kept: Kept[] = [];
  /** The threads do not hold the rooms that are shown. */
  private apart = false;
  /** The rooms that are being worked out, and the light that is shown (with its own rooms: the last one stays until the next is here). */
  private map: SpaceMap | null = null;
  private light: RoomsLight | null = null;
  /** Average light (red, green, blue) in each room: of the grid, and of the room's own lamps. */
  private mean = new Float32Array(3); private direct = new Float32Array(3);
  private lamps: Shining[] = []; private lampKey = '';
  private eye = new THREE.Vector3();
  private near = 0;
  private texMap: THREE.DataArrayTexture | null = null;
  private texTab: THREE.DataTexture | null = null;
  private texSH: THREE.Data3DTexture | null = null;
  private place: { x: number; y: number }[] = [];
  /** Shadows of the lamps (null: this level has none), where each lamp stands in the table, and where the camera was when they were chosen. */
  private shades: LampShades | null = null;
  private stands: { lamp: ShadeLamp; room: number; at: number }[] = [];
  private from = new THREE.Vector3(); private fromRoom = -1;
  private deep = 1;
  /** What shiny things in the camera's room mirror. */
  private picture: RoomPicture | null = null;
  private due: 'all' | 'light' | null = null; private timer: ReturnType<typeof setTimeout> | undefined; private lit = 0; private lightKey = '';
  private told: ReturnType<typeof setTimeout> | undefined;
  /**
   * Walls, floors and roofs a little smaller than they are, for the shadow of the sun alone (nothing of them is seen).
   * The shadow picture is not exact to the millimetre: without them a thin line of sun came in where a wall meets the
   * floor or the ceiling, and in a dim room that is a bright line.
   */
  readonly shell = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
  /** New light is here: the view should be drawn again. */
  onChange: (() => void) | null = null;
  onFail: ((message: string) => void) | null = null;

  constructor(eng: VizEngine) {
    this.eng = eng;
    this.shell.castShadow = true; this.shell.frustumCulled = false; this.shell.visible = false; this.shell.raycast = () => {}; this.shell.name = 'shell'; this.shell.userData.sunOnly = true;
    this.baker = new Baker(() => new BakeWorker() as unknown as BakePort, threads());
    this.baker.onLight = (l, pass) => this.take(l, pass);
    this.baker.onFail = (m) => { this.drop(); this.onFail?.(m); };
  }

  /** Is better light still on its way? */
  get busy() { return this.due !== null || this.baker.busy || this.told !== undefined; }
  get times() { return this.baker.times; }
  /** How often the light was worked out from the beginning. */
  baked = 0;

  /** Resolves when the light does not get better any more, or after ms. */
  async settled(ms: number) { for (const end = performance.now() + ms; this.busy && performance.now() < end;) await pause(40); }

  // ------------------------------------------------------------ what is asked for, and when

  /** Other things are shown: the light follows a moment after the last change (at once when there is none yet). */
  setSource(s: RoomsSource | null) {
    // (Another level of quality shows the same building: its light is there already, or on its way.)
    if (s && s === this.source && (this.light || this.busy)) return;
    this.keep();
    const was = this.source, look = (x: RoomsSource) => x.drawn ?? x.as;
    // (What shiny things mirror in the open house is far too bright for the closed one.)
    if (s && was && look(s) !== look(was)) this.picture?.forget();
    this.source = s;
    // (The same rooms, and only other parts of them are drawn: their light is there too.)
    if (s?.of && s.as !== undefined && was?.of === s.of && was.as === s.as && (this.light || this.busy)) return;
    this.kept = this.kept.filter((k) => k.of === s?.of || void (k.shell === this.shell.geometry || k.shell.dispose()));
    if (!s) { clearTimeout(this.timer); this.due = null; this.baker.stop(); this.drop(); return; }
    const k = this.kept.find((x) => x.as === s.as);
    if (k) {
      clearTimeout(this.timer); clearTimeout(this.told); this.due = null; this.told = undefined;
      this.baker.stop(); this.apart = true;
      this.map = k.light.map; this.ids = k.ids; this.lightKey = k.key;
      this.shape(k.shell);
      this.take(k.light, 0);
      if (this.stateKey() === k.key) { this.picture?.again(k.seen); return; }
    }
    this.due = 'all';
    this.wait(this.light ? REST : 0);
  }

  /** Keeps a finished light, in case the same is shown again. */
  private keep() {
    const { source: s, light: l } = this;
    // (Whether the sun or the lamps are others by now is asked when it comes back.)
    if (!s?.of || s.as === undefined || !l || l.map !== this.map || this.due === 'all' || this.baker.busy || this.told !== undefined) return;
    this.kept = [{ of: s.of, as: s.as, key: this.lightKey, light: l, ids: this.ids, shell: this.shell.geometry, seen: this.picture?.seen ?? null }, ...this.kept.filter((k) => k.as !== s.as)].slice(0, 3);
  }

  /** The sun, the sky or the lamps may have changed. */
  relight() {
    if (!this.source || this.due) return;
    this.due = 'light';
    this.wait(Math.max(0, STEP - (performance.now() - this.lit)));
  }

  private wait(ms: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      // The light of the sky is read from its picture: not before the graphics card can draw it.
      if (!this.eng.skyThere) { this.wait(50); return; }
      const what = this.due;
      this.due = null;
      if (what === 'all') this.bake(); else this.again();
      this.lit = performance.now();
    }, ms);
  }

  private bake() {
    const s = this.source!, map = findSpaces(s.levels.slice(0, LEVELS)), g = this.eng.groundColor;
    this.apart = false;
    this.baked++;
    this.map = map?.spaces.length ? map : null;
    this.lightKey = this.stateKey();
    if (!this.map) { this.baker.stop(); this.shell.visible = false; this.take(EMPTY_LIGHT, 0); return; }
    const { shape, ids } = bakeShape(s.solids, { ground: { ...s.ground, color: [g.r, g.g, g.b] }, lamps: s.lamps, soft: s.soft });
    this.ids = ids;
    this.closeUp(shape);
    // Where the light changes quickly from the floor to the ceiling: rooms with a lowered part of the ceiling.
    const own = this.map, plain = flatTops(own), uneven = new Set(s.solids.flatMap((x) => { const p = x.hang && x.prims[0]; return p && p.t === 'prism' ? [spaceAt(own, plain, p.poly[0].x, p.poly[0].y, linAt(p.z0, p.poly[0]))] : []; }));
    this.baker.setBuilding(own, shape, portalsOf(this.eng), insideOf(this.eng), this.lightNow(), this.near, uneven, s.hung ? sheetsOf(s.solids, s.hung) : []);
  }

  private closeUp({ pos, tobj, objFlag }: BakeShape) {
    const out: number[] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), u = new THREE.Vector3();
    for (let t = 0; t < tobj.length; t++) if ((objFlag[tobj[t]] & 10) === 2) {
      a.fromArray(pos, t * 9); b.fromArray(pos, t * 9 + 3); c.fromArray(pos, t * 9 + 6);
      n.subVectors(b, a).cross(u.subVectors(c, a)).normalize().multiplyScalar(-INSET);
      for (const p of [a, b, c]) { p.add(n); out.push(p.x, p.y, p.z); }
    }
    this.shape(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(out, 3)));
  }
  private shape(g: THREE.BufferGeometry) {
    const old = this.shell.geometry;
    if (old !== g && !this.kept.some((k) => k.shell === old)) old.dispose();
    this.shell.geometry = g;
    this.shell.visible = g.getAttribute('position').count > 0;
    this.eng.touchShadows();
  }

  private again() {
    const key = this.stateKey();
    if (!this.map || key === this.lightKey) return;
    if (this.apart) { this.bake(); return; }
    this.lightKey = key;
    this.baker.setLight(this.lightNow(), this.near);
  }

  /** Everything that the light depends on, besides the building. */
  private stateKey() {
    const e = this.eng, { landscape, viewDir, clouds, cloudKind, skyPower } = e.env, s = sunOf(e);
    return JSON.stringify([landscape, viewDir, clouds, cloudKind, skyPower, e.night, e.cloudsHere, s.dir.map((v) => Math.round(v * 2000)), s.e.map((v) => Math.round(v * 1000)), e.shining.map((l) => [l.id, l.x, l.y, l.z, l.type, l.half, l.dir, l.cone, l.rgb.map((c) => Math.round(c * l.k * 500))])]);
  }

  private lightNow() {
    const m = this.map!, tops = this.light?.map === m ? this.light.tops : flatTops(m);
    const lamps = packLamps(lampsOf(this.eng).map((l) => ({ ...l, obj: (l.id && this.ids.get(l.id)) || -1, space: spaceAt(m, tops, l.p[0], l.p[1], l.p[2] - 70) })));
    return { lamps, env: envPicture(this.eng, SKY), sun: sunOf(this.eng) };
  }

  // ------------------------------------------------------------ where the camera is

  /** Average light in the room of a point, red, green and blue (null: it is outside). The room of the camera is worked out first. */
  around(p: THREE.Vector3): [number, number, number] | null {
    const l = this.light, id = l ? spaceAt(l.map, l.tops, p.x, p.y, p.z) : 0;
    this.near = id;
    if (this.shades && (id !== this.fromRoom || p.distanceToSquared(this.from) > 4e6)) this.choose(p);
    return id ? this.lightIn(id) : null;
  }

  /** Is the light of the rooms worked out? */
  get known() { return !!this.light; }
  private lightIn(id: number): [number, number, number] { const c = (k: number) => this.mean[id * 3 + k] + this.direct[id * 3 + k]; return [c(0), c(1), c(2)]; }

  /** The same for any point, without going there (undefined: the light is not worked out yet, or what there is belongs to what was shown before). */
  lightAt(p: THREE.Vector3): [number, number, number] | null | undefined {
    const l = this.light, id = l ? spaceAt(l.map, l.tops, p.x, p.y, p.z) : 0;
    return !l || this.due === 'all' || l.map !== this.map ? undefined : id ? this.lightIn(id) : null;
  }
  /** The light with which a point is drawn now, also when it is still that of before a change. */
  shownAt(p: THREE.Vector3): [number, number, number] | null {
    const l = this.light, id = l ? spaceAt(l.map, l.tops, p.x, p.y, p.z) : 0;
    return id ? this.lightIn(id) : null;
  }

  // ------------------------------------------------------------ pictures for the graphics card

  private take(l: RoomsLight, pass: number) {
    const fresh = l !== this.light;
    this.light = l;
    this.mean = new Float32Array(l.map.spaces.length * 3 + 3);
    for (const g of l.grids) if (!g.sheet) { const n = g.n[0] * g.n[1] * g.n[2]; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const f = (g.at + i) * SH + k * 6; this.mean[g.space * 3 + k] += (l.sh[f] + l.sh[f + 1] + l.sh[f + 2]) / 3 / n; } }
    if (fresh) { this.arrange(l); this.picture?.renumber(([x, y, z]) => spaceAt(l.map, l.tops, x, y, z)); }
    this.picture?.stale();
    this.writeLight(l);
    this.writeFill();
    // Many small improvements within a moment are shown together.
    if (pass === 0) { clearTimeout(this.told); this.told = undefined; this.onChange?.(); } else this.told ??= setTimeout(() => { this.told = undefined; this.onChange?.(); }, 250);
  }

  /** The map of the spaces, and where the points of every space are in the picture of the light. */
  private arrange(l: RoomsLight) {
    const { map: m, tops, grids } = l, N = m.w * m.h, L = Math.max(1, m.levels.length), px = new Uint16Array(N * L * 4);
    for (let i = 0; i < m.id.length; i++) if (m.id[i]) {
      px[i * 4] = m.id[i]; px[i * 4 + 1] = Math.max(0, Math.min(65535, tops[i] - m.levels[Math.floor(i / N)].z)); px[i * 4 + 2] = m.other[i]; px[i * 4 + 3] = m.share[i];
    }
    for (const t of [this.texMap, this.texSH, this.texTab]) t?.dispose();
    const t = this.texMap = new THREE.DataArrayTexture(px, m.w, m.h, L);
    t.format = THREE.RGBAIntegerFormat; t.type = THREE.UnsignedShortType; t.internalFormat = 'RGBA16UI';
    t.minFilter = t.magFilter = THREE.NearestFilter; t.unpackAlignment = 1; t.needsUpdate = true;
    // Shelves: one row of rooms after the other, all of them on the floor of the picture.
    const order = grids.map((_, i) => i).sort((a, b) => grids[b].n[1] - grids[a].n[1]);
    let W = 32; while (W < 512 && W * W < grids.reduce((s, g) => s + g.n[0] * g.n[1], 0) * 1.4) W *= 2;
    W = Math.max(W, ...grids.map((g) => g.n[0]));
    let x = 0, y = 0, row = 0;
    this.place = [];
    for (const i of order) { const [nx, ny] = grids[i].n; if (x + nx > W) { x = 0; y += row; row = 0; } this.place[i] = { x, y }; x += nx; row = Math.max(row, ny); }
    this.deep = Math.max(1, ...grids.map((g) => g.n[2]));
    const H = Math.max(1, y + row), s = this.texSH = new THREE.Data3DTexture(new Uint16Array(W * H * this.deep * 5 * 4), W, H, this.deep * 5);
    s.format = THREE.RGBAFormat; s.type = THREE.HalfFloatType; s.minFilter = s.magFilter = THREE.LinearFilter; s.unpackAlignment = 1;
    const w = WIDE, tab = this.texTab = table(m.spaces.length + 1);
    const d = tab.image.data as unknown as Float32Array;
    grids.forEach((g, i) => { if (!g.sheet) d.set([...g.o, 0, 1 / g.step[0], 1 / g.step[1], 1 / g.step[2], 0, this.place[i].x, this.place[i].y, g.n[0], g.n[1], g.n[2], this.deep, 0, 0], g.space * w * 4); });
    // (The curtains of a room stand behind its lamps: roomShader.ts, roomCloth.)
    grids.forEach((g, i) => {
      if (!g.sheet) return;
      const s = g.sheet, o = g.space * w * 4, k = d[o + 15]++;
      d.set([s.x, s.y, s.ux, s.uy, s.z, s.w, s.h, s.deep, this.place[i].x, this.place[i].y, g.n[0], g.n[1]], o + (SHEET_AT + k * PER_SHEET) * 4);
    });
    this.lampKey = '';
    this.writeLamps();
  }

  private writeLight(l: RoomsLight) {
    const t = this.texSH!, { width: W, height: H } = t.image, px = t.image.data as unknown as Uint16Array;
    l.grids.forEach((g, i) => {
      const [nx, ny, nz] = g.n, { x, y } = this.place[i];
      for (let c = 0; c < nz; c++) for (let b = 0; b < ny; b++) for (let a = 0; a < nx; a++) {
        const from = (g.at + (c * ny + b) * nx + a) * SH;
        for (let k = 0; k < SH; k++) px[(((c + (PACK[k] >> 2) * this.deep) * H + y + b) * W + x + a) * 4 + (PACK[k] & 3)] = toHalfSigned(l.sh[from + k]);
      }
    });
    t.needsUpdate = true;
  }

  /** The lamps as they shine now: each lights its own space. near: only the nearest to here count when there are too many outside. */
  setLamps(list: Shining[], near: THREE.Vector3) {
    this.lamps = list;
    this.eye.copy(near);
    this.writeLamps();
  }

  private writeLamps() {
    const l = this.light;
    if (!l || !this.texTab) return;
    const by = new Map<number, Shining[]>(), top = (q: Shining) => Math.max(...q.rgb) * q.k;
    for (const q of this.lamps) { const id = spaceAt(l.map, l.tops, q.x, q.y, q.z - 70), have = by.get(id); if (have) have.push(q); else by.set(id, [q]); }
    const far = (q: Shining) => (q.x - this.eye.x) ** 2 + (q.y - this.eye.y) ** 2 + (q.z - this.eye.z) ** 2;
    for (const [id, own] of by) if (own.length > (id ? MOST : LAMPS)) by.set(id, id ? own.sort((a, b) => top(b) - top(a)).slice(0, MOST) : own.sort((a, b) => far(a) - far(b)).slice(0, LAMPS));
    const key = JSON.stringify([...by]);
    if (key === this.lampKey) return;
    this.lampKey = key;
    this.stands = [];
    this.picture?.stale();
    this.direct = new Float32Array(l.map.spaces.length * 3 + 3);
    // Outside, every square of the plan knows its lamps (field.ts). They have rows of their own behind those of the rooms.
    const out = by.get(0) ?? [], from = l.map.spaces.length + 1, rows = Math.ceil(out.length / MOST), field = fieldOf(out.map((q) => ({ x: q.x, y: q.y, rgb: q.rgb.map((c) => c * lampI(q)), half: q.type === 'strip' ? q.half : undefined })));
    this.roomy(from + rows + (field ? Math.ceil((field.w * field.h) / WIDE) : 0));
    const t = this.texTab;
    const w = t.image.width, d = t.image.data as unknown as Float32Array;
    for (let id = 0; id <= l.map.spaces.length; id++) {
      const own = by.get(id) ?? [], o = id * w * 4, g = l.grids.find((x) => x.space === id);
      if (id) d[o + 7] = own.length;
      else d.set(field ? [field.x, field.y, 1 / field.cell, field.w, field.h, from, from + rows, own.length] : [0, 0, 0, 0, 0, 0, 0, 0], 0);
      own.forEach((q, i) => {
        const strip = q.type === 'strip' && q.half, I = lampI(q), rgb = q.rgb.map((c) => c * I);
        const at = (id ? o : (from + Math.floor(i / MOST)) * w * 4) + (HEAD + (i % MOST) * PER_LAMP) * 4;
        // (Which way: roomShader.ts, roomLamp.)
        const s = q.within ? Math.min(0.98, q.within / FAR_IN) : 1;
        if (strip) d.set([q.x, q.y, q.z, q.dir ? 3 + 0.9 * q.dir[2] * s : 2, ...rgb, (q.dir?.[0] ?? 0) * s, ...q.half!, ((q.dir?.[1] ?? 0) * s) / 2], at);
        else if (q.type === 'spot') d.set([q.x, q.y, q.z, 1 + 0.8 * coneOf(q.cone)[0], ...rgb, q.range ?? 0, ...(q.dir ?? DOWN), 0], at);
        else d.set([q.x, q.y, q.z, 0, ...rgb, q.range ?? 0, 0, 0, 0, 0], at);
        // (Fires shine to the front, lamps in a tub through the water, strips are too long for clear shadows, and the pictures of the shadows look straight down.)
        if (id && !strip && !q.fire && !q.range && !(q.dir && q.dir[2] > -0.98)) this.stands.push({ lamp: { key: q.id ?? `${q.x}|${q.y}|${q.z}`, x: q.x, y: q.y, z: q.z, near: Math.max(40, q.body ?? 200) }, room: id, at: at + 11 });
        if (g && !q.within) { const r = reach(q, g); rgb.forEach((c, k) => { this.direct[id * 3 + k] += c * r; }); }
      });
    }
    if (field) d.set(field.cells, (from + rows) * w * 4);
    t.needsUpdate = true;
    this.writeFill();
    this.choose(this.eye);
  }

  /** The table gets at least so many rows; what is in it stays. */
  private roomy(rows: number) {
    const t = this.texTab!;
    if (t.image.height >= rows) return;
    this.texTab = table(rows + 8);
    (this.texTab.image.data as unknown as Float32Array).set(t.image.data as unknown as Float32Array);
    t.dispose();
  }

  /** How much of the faint light at night a room needs: a lit one nothing at all. */
  private writeFill() {
    const t = this.texTab, l = this.light;
    if (!t || !l) return;
    const w = t.image.width * 4, d = t.image.data as unknown as Float32Array, c = (id: number, k: number) => this.mean[id * 3 + k] + this.direct[id * 3 + k];
    for (let id = 1; id <= l.map.spaces.length; id++) d[id * w + 14] = Math.max(0, 1 - (0.2126 * c(id, 0) + 0.7152 * c(id, 1) + 0.0722 * c(id, 2)) / DARK);
    t.needsUpdate = true;
  }

  // ------------------------------------------------------------ shadows of the lamps

  /** How many lamps have shadows (0: none). */
  setShades(count: number) {
    if (count === (this.shades?.count ?? 0)) return;
    this.shades?.dispose();
    this.shades = count ? new LampShades(count) : null;
    this.choose(this.from);
  }

  /** Things moved: the shadows of the lamps do too. */
  touch() { this.shades?.touch(); this.picture?.stale(); }

  /** The graphics card was reset. */
  restored() { this.shades?.forget(); this.picture?.forget(); this.tellShades(); }

  // ------------------------------------------------------------ what shiny things mirror

  /** How large the picture of the room is (0: none). */
  setPicture(size: number) {
    if (size === (this.picture?.size ?? 0)) return;
    this.picture?.dispose();
    this.picture = size ? new RoomPicture(size) : null;
  }
  /** Something in the rooms looks different now (a surface came, the sky changed). */
  dull() { this.picture?.stale(); }
  /** Is there something to draw? Better light that is still on its way is waited for, unless there is no picture of this room at all. */
  get pictureLeft(): boolean { const p = this.picture; return !!p && !!this.light && p.wants(this.near) && (p.room !== this.near || !this.busy); }
  /** Draws one side of the picture of the camera's room; true: it is complete. */
  drawPicture(draw: DrawSide): boolean {
    const l = this.light!;
    return this.picture!.step(this.near, () => lookout(l.map, l.tops, this.near, thingsOf(this.source?.solids ?? [])), draw);
  }

  /** Are shadows of lamps still to be drawn? */
  get shadesLeft() { return this.shades?.left ?? 0; }

  /** The lamps of the camera's room come first, then the nearest others. */
  private choose(p: THREE.Vector3) {
    this.from.copy(p); this.fromRoom = this.near;
    const far = (s: ShadeLamp) => Math.hypot(s.x - p.x, s.y - p.y, s.z - p.z);
    this.shades?.want(this.stands.slice().sort((a, b) => Number(b.room === this.near) - Number(a.room === this.near) || far(a.lamp) - far(b.lamp)).map((s) => s.lamp));
    this.tellShades();
  }

  private tellShades() {
    const t = this.texTab, d = t?.image.data as unknown as Float32Array;
    if (!t) return;
    for (const s of this.stands) { const c = this.shades?.code(s.lamp.key) ?? 0; if (Math.abs(d[s.at] - c) > 1e-6) { d[s.at] = c; t.needsUpdate = true; } }
  }

  /** Draws what is missing of the lamps' shadows, for at most so many lamps. */
  drawShades(r: THREE.WebGLRenderer, scene: THREE.Object3D, most: number) { if (this.shades?.draw(r, scene, most)) this.tellShades(); }

  private drop() {
    this.light = null; this.map = null; this.lampKey = ''; this.stands = [];
    clearTimeout(this.told); this.told = undefined;
    for (const t of [this.texMap, this.texTab, this.texSH]) t?.dispose();
    this.texMap = null; this.texTab = null; this.texSH = null;
  }

  /** Runs `draw` with this light in the materials. outside: how much of the light outside is shown; fill: how much of the faint light at night reaches the rooms; mirror: shiny things mirror their room. */
  during(draw: () => void, outside: number, fill: number, mirror = true) {
    const l = this.light, U = ROOM;
    if (!l) { draw(); return; }
    U.uRoomMap.value = this.texMap!; U.uRoomTab.value = this.texTab!; U.uRoomSH.value = this.texSH!;
    U.uRoomAt.value.set(l.map.x, l.map.y, 1 / l.map.cell, l.map.levels.length + 1);
    U.uRoomSize.value.set(l.map.w, l.map.h, outside, fill);
    if (this.shades) { U.uShade.value = this.shades.picture; U.uShadeAt.value.set(1 / ROW, ROW / this.shades.count); }
    l.map.levels.forEach((q, i) => U.uRoomZ.value[i].set(floorOf(l.map, i), q.z));
    if (mirror) this.picture?.show();
    try { draw(); } finally { RoomPicture.hide(); U.uRoomAt.value.w = 0; U.uRoomMap.value = EMPTY.map; U.uRoomTab.value = EMPTY.tab; U.uRoomSH.value = EMPTY.sh; U.uShade.value = null; }
  }

  dispose() { clearTimeout(this.timer); this.due = null; this.baker.stop(); this.drop(); this.setShades(0); this.setPicture(0); for (const k of this.kept) k.shell.dispose(); this.kept = []; this.shell.geometry.dispose(); this.shell.material.dispose(); this.onChange = this.onFail = null; }
}

/** The average light that a lamp of strength 1 gives to its room (as the mean of all directions). */
function reach(q: Shining, g: RoomsLight['grids'][number]): number {
  let sum = 0, n = 0;
  for (let c = 0; c < g.n[2]; c++) for (let b = 0; b < g.n[1]; b++) for (let a = 0; a < g.n[0]; a++) {
    const x = g.o[0] + a * g.step[0] - q.x, y = g.o[1] + b * g.step[1] - q.y, z = g.o[2] + c * g.step[2] - q.z, d2 = x * x + y * y + z * z;
    n++;
    const way = q.type === 'spot' ? q.dir ?? DOWN : q.dir, along = way ? (x * way[0] + y * way[1] + z * way[2]) / Math.sqrt(d2) : 1;
    if (q.type === 'spot' && along < coneOf(q.cone)[0]) continue;
    // (Right at the lamp it is far brighter; a room is not judged by that.)
    if (!q.range || d2 < q.range * q.range) sum += (q.type === 'strip' && way ? 4 * Math.max(0, along) : 1) / Math.max(d2, 3.6e5);
  }
  return sum / Math.max(1, n) / (4 * Math.PI);
}
