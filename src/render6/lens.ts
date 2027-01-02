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
  /** The lens is moved by this, as a slope. */
  private slope = 0;
  /** The projection's own middle (a picture that is made in parts has its own). */
  private middle = 0;

  override updateProjectionMatrix() {
    super.updateProjectionMatrix();
    this.middle = this.projectionMatrix.elements[9];
    this.slide();
  }
  override updateMatrixWorld(force?: boolean) { super.updateMatrixWorld(force); this.level(); }
  override updateWorldMatrix(parents: boolean, children: boolean) { super.updateWorldMatrix(parents, children); this.level(); }
  override copy(source: THREE.PerspectiveCamera, recursive?: boolean): this {
    super.copy(source, recursive);
    this.upright = source instanceof LensCamera && source.upright;
    this.slope = (source instanceof LensCamera && source.slope) || 0;
    this.updateProjectionMatrix();
    return this;
  }

  private slide() {
    const e = this.projectionMatrix.elements;
    if (!this.slope && e[9] === this.middle) return;
    e[9] = this.middle + e[5] * (this.slope || 0);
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
