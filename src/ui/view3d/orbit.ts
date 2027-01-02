// 6.1: turning the view never takes the eye under the ground. The earth has no other side: from there only treetops and
// sky are left, and whoever does not know 3D programs is lost. A camera that was put lower on purpose (a saved one) may
// stay where it is, and in parallel views one can look at a house from below as before.

import * as THREE from 'three';

/** How far the eye stays above the ground, mm. */
export const OVER = 250;

/** What is needed of OrbitControls. */
export interface Orbit { object: THREE.Object3D; target: THREE.Vector3; addEventListener(type: 'start' | 'change' | 'end', fn: () => void): void }

/** groundAt: how high the ground is at a place; null: nothing to stay above. Only for what a hand does, not for moves of the app. */
export function keepAbove(c: Orbit, groundAt: (p: THREE.Vector3) => number | null): void {
  let hand = false, from = Infinity;
  const aim = new THREE.Vector3(), least = (p: THREE.Vector3) => { const g = groundAt(p); return g === null ? -Infinity : Math.min(g + OVER, from); };
  c.addEventListener('start', () => {
    const p = c.object.position;
    hand = true; from = Infinity; aim.copy(c.target);
    if (p.z < least(p)) from = p.z;
  });
  c.addEventListener('end', () => { hand = false; });
  c.addEventListener('change', () => {
    if (!hand) return;
    const p = c.object.position, t = c.target, low = least(p), moved = aim.distanceToSquared(t) > 1e-6;
    if (p.z < low) {
      // The whole view was moved: no lower. It was turned, or taken farther away: along the same circle up to that height.
      if (moved) { t.z += low - p.z; p.z = low; } else {
        const r = p.distanceTo(t), dz = Math.max(-r, Math.min(0.98 * r, low - t.z)), k = Math.sqrt(Math.max(0, r * r - dz * dz)) / (Math.hypot(p.x - t.x, p.y - t.y) || 1);
        p.set(t.x + (p.x - t.x) * k, t.y + (p.y - t.y) * k, t.z + dz);
      }
      c.object.lookAt(t);
    }
    aim.copy(t);
  });
}
