// 6.1: a parallel camera whose picture can sit beside the middle of the view (see LensCamera).

import * as THREE from 'three';

export class SeatOrtho extends THREE.OrthographicCamera {
  /** Where the middle of the picture falls in the view, −1 to 1 to the right and up. */
  readonly seat = { x: 0, y: 0 };
  override updateProjectionMatrix() {
    super.updateProjectionMatrix();
    // (three.js asks for a projection while the camera is being made, before it has a seat.)
    const { x, y } = this.seat ?? { x: 0, y: 0 }, e = this.projectionMatrix.elements;
    if (!x && !y) return;
    e[12] += x; e[13] += y;
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }
  override copy(source: THREE.OrthographicCamera, recursive?: boolean): this {
    super.copy(source, recursive);
    this.seat.x = source instanceof SeatOrtho ? source.seat.x : 0; this.seat.y = source instanceof SeatOrtho ? source.seat.y : 0;
    this.updateProjectionMatrix();
    return this;
  }
}
