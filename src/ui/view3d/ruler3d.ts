// 6.1: measuring between two points in the 3D view. The pointer is drawn to real corners and edges of the building (not
// to the seams between the pieces a wall is built of); on furniture and curved surfaces it measures the surface itself.
// The lines are drawn over the picture, so moving the pointer does not draw the 3D view again.

import * as THREE from 'three';
import type { BPrim } from '../../building/model';
import { MEASURE_COLOR } from '../../measure/render';
import { pointInPoly } from '../../site/poly';
import { linAt } from '../../site/prims';
import { dimText, type Units } from '../../site/units';
import { v2 } from '../../geometry/vec';

export type At3 = 'corner' | 'edge' | 'face';
export interface Snap3 { p: THREE.Vector3; at: At3 }
export interface Span3 { a: THREE.Vector3; b: THREE.Vector3 }

/** A piece with real corners (or a round one, which only fills space). */
export type Solid3 = Pick<Extract<BPrim, { t: 'prism' }>, 't' | 'poly' | 'holes' | 'z0' | 'z1' | 'smooth'> | Pick<Extract<BPrim, { t: 'cyl' }>, 't' | 'c' | 'r' | 'z0' | 'z1'>;

type Px = { x: number; y: number };
const E = 6;

/** Is a point inside one of the pieces? */
function solidAt(prims: Solid3[], x: number, y: number, z: number): boolean {
  const q = v2(x, y);
  return prims.some((p) => (p.t === 'prism'
    ? z > linAt(p.z0, q) && z < linAt(p.z1, q) && pointInPoly(q, p.poly) && !(p.holes ?? []).some((h) => pointInPoly(q, h))
    : z > p.z0 && z < p.z1 && Math.hypot(x - p.c.x, y - p.c.y) < p.r));
}

/**
 * The point meant by the pointer near a hit on a solid: a corner, an edge or the surface itself.
 * screen: where a point is on the screen, or null when it is behind the camera. seen: nothing stands in front of it.
 */
export function snap3(prims: Solid3[], hit: THREE.Vector3, ray: THREE.Ray, at: Px, screen: (p: THREE.Vector3) => Px | null, seen: (p: THREE.Vector3) => boolean, tol = 12): Snap3 {
  const corners: { p: THREE.Vector3; d: number }[] = [], edges: { p: THREE.Vector3; d: number }[] = [];
  const far = (p: THREE.Vector3) => { const s = screen(p); return s ? Math.hypot(s.x - at.x, s.y - at.y) : Infinity; };
  const q = new THREE.Vector3();
  for (const pr of prims) {
    if (pr.t !== 'prism' || pr.smooth) continue;
    const level = !pr.z0.cx && !pr.z0.cy && !pr.z1.cx && !pr.z1.cy;
    for (const ring of [pr.poly, ...(pr.holes ?? [])]) {
      const n = ring.length;
      for (let i = 0; i < n; i++) {
        const a = ring[i], b = ring[(i + 1) % n], c = ring[(i + n - 1) % n], L = Math.hypot(b.x - a.x, b.y - a.y), K = Math.hypot(c.x - a.x, c.y - a.y);
        if (L < 1 || K < 1) continue;
        // Directions along the two edges that meet at this corner.
        const ux = ((b.x - a.x) / L) * E, uy = ((b.y - a.y) / L) * E, wx = ((c.x - a.x) / K) * E, wy = ((c.y - a.y) / K) * E;
        const lo = linAt(pr.z0, a), hi = linAt(pr.z1, a), A = new THREE.Vector3(a.x, a.y, lo), B = new THREE.Vector3(a.x, a.y, hi);
        for (const p of [A, B]) {
          const d = far(p);
          if (d > tol) continue;
          // How much of the space around it is solid: an odd number of the eight parts is a corner; even is an edge or a face.
          let k = 0;
          if (level) for (const s of [1, -1]) for (const t of [1, -1]) for (const z of [E, -E]) if (solidAt(prims, p.x + s * ux + t * wx, p.y + s * uy + t * wy, p.z + z)) k++;
          if (!level || k % 2) corners.push({ p, d });
        }
        const add = (p0: THREE.Vector3, p1: THREE.Vector3, real: (p: THREE.Vector3) => boolean) => {
          ray.distanceSqToSegment(p0, p1, undefined, q);
          const d = far(q);
          if (d < tol * 0.8 && real(q)) edges.push({ p: q.clone(), d });
        };
        const four = (p: THREE.Vector3, ax: number, ay: number, bx: number, by: number, bz: number) => { let k = 0; for (const s of [1, -1]) for (const t of [1, -1]) if (solidAt(prims, p.x + s * ax + t * bx, p.y + s * ay + t * by, p.z + t * bz)) k++; return k % 2 === 1; };
        const upright = level ? (p: THREE.Vector3) => four(p, ux, uy, wx, wy, 0) : () => true, flat = level ? (p: THREE.Vector3) => four(p, -uy, ux, 0, 0, E) : () => true;
        if (hi - lo > 1) add(A, B, upright);
        add(A, new THREE.Vector3(b.x, b.y, linAt(pr.z0, b)), flat);
        add(B, new THREE.Vector3(b.x, b.y, linAt(pr.z1, b)), flat);
      }
    }
  }
  for (const [list, name] of [[corners, 'corner'], [edges, 'edge']] as const) {
    list.sort((x, y) => x.d - y.d);
    for (const c of list.slice(0, 6)) if (seen(c.p)) return { p: c.p, at: name };
  }
  return { p: hit.clone(), at: 'face' };
}

/** The three numbers of a line in space. */
export const spanSizes = (s: Span3) => ({ length: s.a.distanceTo(s.b), flat: Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y), rise: Math.abs(s.b.z - s.a.z) });

/** The measuring tool of the 3D view: its lines, the point under the pointer, and their drawing over the picture. */
export class Ruler3D {
  on = false;
  units: Units = 'm';
  spans: Span3[] = [];
  start: THREE.Vector3 | null = null;
  hover: Snap3 | null = null;
  private svg: () => SVGSVGElement | null;
  private camera: () => THREE.Camera;
  private changed: () => void;
  constructor(svg: () => SVGSVGElement | null, camera: () => THREE.Camera, changed: () => void) { this.svg = svg; this.camera = camera; this.changed = changed; }

  /** Where a point is on the picture, or null behind the camera. */
  screen = (p: THREE.Vector3): Px | null => {
    const el = this.svg(), cam = this.camera(), v = p.clone().applyMatrix4(cam.matrixWorldInverse);
    if (!el || ((cam as THREE.PerspectiveCamera).isPerspectiveCamera && v.z > -1)) return null;
    v.applyMatrix4(cam.projectionMatrix);
    return { x: ((v.x + 1) / 2) * el.clientWidth, y: ((1 - v.y) / 2) * el.clientHeight };
  };

  move(s: Snap3 | null, upright: boolean) {
    // Shift: straight up or down from the first point.
    if (s && upright && this.start) s = { p: new THREE.Vector3(this.start.x, this.start.y, s.p.z), at: 'edge' };
    this.hover = s;
    this.draw();
    if (this.start) this.changed();
  }
  click() {
    if (!this.hover) return;
    if (!this.start) this.start = this.hover.p.clone();
    else if (this.start.distanceTo(this.hover.p) > 1) { this.spans.push({ a: this.start, b: this.hover.p.clone() }); this.start = null; }
    this.draw();
    this.changed();
  }
  /** Lets go of the first point. Returns false when there was none. */
  cancel(): boolean { if (!this.start) return false; this.start = null; this.draw(); this.changed(); return true; }
  clear() { this.spans = []; this.start = null; this.hover = null; this.draw(); this.changed(); }
  /** The line being measured, or the last one. */
  get current(): Span3 | null { return this.start && this.hover ? { a: this.start, b: this.hover.p } : this.spans[this.spans.length - 1] ?? null; }

  draw() {
    const el = this.svg();
    if (!el) return;
    if (!this.on) { if (el.childNodes.length) el.innerHTML = ''; return; }
    const out: string[] = [], n = (v: number) => v.toFixed(1);
    const text = (p: Px, t: string, size: number, color: string) => `<text x="${n(p.x)}" y="${n(p.y)}" font-size="${size}" fill="${color}">${t}</text>`;
    const line = (a: Px, b: Px, cls: string, color: string) => `<line x1="${n(a.x)}" y1="${n(a.y)}" x2="${n(b.x)}" y2="${n(b.y)}" class="${cls}" stroke="${color}"/>`;
    const mid = (a: Px, b: Px, up = 0): Px => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - up });
    const show = (s: Span3, live: boolean) => {
      const a = this.screen(s.a), b = this.screen(s.b), z = spanSizes(s), col = live ? '#e8590c' : MEASURE_COLOR;
      if (!a || !b || z.length < 1) return;
      // A slanted line also shows how far it goes and how high it climbs.
      if (z.flat > 30 && z.rise > 30) {
        const c = this.screen(new THREE.Vector3(s.b.x, s.b.y, s.a.z));
        if (c) out.push(line(a, c, 'part', col), line(c, b, 'part', col), text(mid(a, c, -14), dimText(z.flat, this.units), 11, col), text(mid(c, b), dimText(z.rise, this.units), 11, col));
      }
      out.push(line(a, b, 'back', '#fff'), line(a, b, 'main', col), `<circle cx="${n(a.x)}" cy="${n(a.y)}" r="3.5" fill="${col}"/><circle cx="${n(b.x)}" cy="${n(b.y)}" r="3.5" fill="${col}"/>`, text(mid(a, b, 8), dimText(z.length, this.units), 14, col));
    };
    for (const s of this.spans) show(s, false);
    if (this.start && this.hover) show({ a: this.start, b: this.hover.p }, true);
    const h = this.hover && this.screen(this.hover.p);
    if (h) out.push(this.hover!.at === 'corner' ? `<rect data-snap="corner" x="${n(h.x - 6)}" y="${n(h.y - 6)}" width="12" height="12" class="snap"/>` : `<circle data-snap="${this.hover!.at}" cx="${n(h.x)}" cy="${n(h.y)}" r="${this.hover!.at === 'edge' ? 5 : 3}" class="snap"/>`);
    el.innerHTML = out.join('');
  }
}
