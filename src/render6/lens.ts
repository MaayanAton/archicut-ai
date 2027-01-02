// 6.1: the camera of the photo mode. A building is photographed with upright lines that stay upright: the camera is held
// level, and the lens is moved up or down until the picture shows what it should (what architects do with a shift lens).
// Here the camera is turned freely as always; when `upright` is set it takes the picture level, with the same middle.

import * as THREE from 'three';

/** Up to here the lens does all of it; from there on less and less, and a view from high above is a plain one. */
const FULL = 28, NONE = 46;
/** How much of the tilt of a view (radians) the lens takes over. */
export function shiftOf(pitch: number): number {
  const a = Math.abs(THREE.MathUtils.radToDeg(pitch)), t = Math.min(1, Math.max(0, (a - FULL) / (NONE - FULL)));
  return pitch * (1 - t * t * (3 - 2 * t));
}

export class LensCamera extends THREE.PerspectiveCamera {
  /** Upright lines stay upright. */
  upright = false;
  /** Where the middle of the picture falls in the view, −1 to 1 to the right and up (a film's frame beside a panel). */
  readonly seat = { x: 0, y: 0 };
  /** The lens is moved by this, as a slope. */
  private slope = 0;
  /** The projection's own middle (a picture that is made in parts has its own). */
  private middle = 0; private across = 0;

  /** Where it is turned to. (getWorldDirection() tells how it is held: level, when upright lines stay upright.) */
  aim(): THREE.Vector3 { return new THREE.Vector3(0, 0, -1).applyQuaternion(this.quaternion); }

  override updateProjectionMatrix() {
    super.updateProjectionMatrix();
    this.across = this.projectionMatrix.elements[8]; this.middle = this.projectionMatrix.elements[9];
    this.slide();
  }
  override updateMatrixWorld(force?: boolean) { super.updateMatrixWorld(force); this.level(); }
  override updateWorldMatrix(parents: boolean, children: boolean) { super.updateWorldMatrix(parents, children); this.level(); }
  override copy(source: THREE.PerspectiveCamera, recursive?: boolean): this {
    super.copy(source, recursive);
    this.upright = source instanceof LensCamera && source.upright;
    this.slope = (source instanceof LensCamera && source.slope) || 0;
    this.seat.x = (source instanceof LensCamera && source.seat.x) || 0; this.seat.y = (source instanceof LensCamera && source.seat.y) || 0;
    this.updateProjectionMatrix();
    return this;
  }

  private slide() {
    // (three.js asks for a projection while the camera is being made, before it has a seat.)
    const e = this.projectionMatrix.elements, { x, y } = this.seat ?? { x: 0, y: 0 };
    if (!this.slope && !x && !y && e[9] === this.middle && e[8] === this.across) return;
    // (A part of a picture has its share of the move, as of everything: e[5] and e[0] hold how large it is made.)
    const tall = Math.tan(THREE.MathUtils.degToRad(this.fov / 2));
    e[8] = this.across - e[0] * tall * this.aspect * x;
    e[9] = this.middle + e[5] * (this.slope - tall * y);
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }

  private level() {
    const e = this.matrixWorld.elements, x = -e[8], y = -e[9], h = Math.hypot(x, y);
    let slope = 0;
    if (this.upright && h > 1e-4) {
      const pitch = Math.atan2(-e[10], h), by = shiftOf(pitch), left = pitch - by;
      if (by) {
        // The same direction in plan, tilted only by what the lens does not take over.
        const c = Math.cos(left), s = Math.sin(left), fx = x / h, fy = y / h;
        e[0] = fy; e[1] = -fx; e[2] = 0;
        e[4] = -fx * s; e[5] = -fy * s; e[6] = c;
        e[8] = -fx * c; e[9] = -fy * c; e[10] = -s;
        this.matrixWorldInverse.copy(this.matrixWorld).invert();
        slope = Math.tan(by);
      }
    }
    if (slope !== this.slope) { this.slope = slope; this.slide(); }
  }
}

/** The lens of a small film camera (36 mm wide film) that sees as much along the long side of the picture. fov: vertical, degrees. */
export function lensMm(fov: number, aspect: number): number { return 18 / (Math.tan(THREE.MathUtils.degToRad(fov / 2)) * Math.max(1, aspect)); }
/** The vertical field of view of such a lens, degrees. */
export function fovOfLens(mm: number, aspect: number): number { return 2 * THREE.MathUtils.radToDeg(Math.atan(18 / mm / Math.max(1, aspect))); }
