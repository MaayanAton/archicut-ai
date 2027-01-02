import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { keepAbove, OVER } from './orbit';

class Hand extends THREE.EventDispatcher<{ start: object; change: object; end: object }> {
  object = new THREE.PerspectiveCamera(); target = new THREE.Vector3(0, 0, 3000);
  /** One move of the hand: the camera, and maybe what it looks at, go somewhere else. */
  move(pos: [number, number, number], target?: [number, number, number]) { this.dispatchEvent({ type: 'start' }); this.go(pos, target); this.dispatchEvent({ type: 'end' }); }
  go(pos: [number, number, number], target?: [number, number, number]) { this.object.position.set(...pos); if (target) this.target.set(...target); this.dispatchEvent({ type: 'change' }); }
}
const made = (ground: (p: THREE.Vector3) => number | null = () => 0) => { const h = new Hand(); h.object.up.set(0, 0, 1); h.object.position.set(12000, 0, 9000); keepAbove(h, ground); return h; };

describe('the eye stays above the ground', () => {
  it('turned too far it stops a little above it, as far from the house as before', () => {
    const h = made(), r = Math.hypot(12000, 6000);
    h.move([8000, 9000, 3000 - Math.sqrt(r * r - 8000 ** 2 - 9000 ** 2)]);
    expect(h.object.position.z).toBeCloseTo(OVER, 3);
    expect(h.object.position.distanceTo(h.target)).toBeCloseTo(r, 2);
    // Still on the same side, and looking at the same place.
    expect(Math.atan2(h.object.position.y, h.object.position.x)).toBeCloseTo(Math.atan2(9000, 8000), 6);
    const d = h.object.getWorldDirection(new THREE.Vector3()), to = h.target.clone().sub(h.object.position).normalize();
    expect(d.dot(to)).toBeCloseTo(1, 6);
  });
  it('a view that is low but above the ground is left alone', () => {
    const h = made(); h.move([12000, 0, 400]);
    expect(h.object.position.toArray()).toEqual([12000, 0, 400]);
  });
  it('moved down as a whole it stops with its direction', () => {
    const h = made(); h.move([12000, 0, 2000], [0, 0, -4000]);
    expect(h.object.position.z).toBe(2000);
    h.move([12000, 0, -5000], [0, 0, -11000]);
    expect(h.object.position.z).toBe(OVER); expect(h.target.z).toBe(-6000 + OVER);
  });
  it('on a hill it stays above the hill, and a place to look at under the ground does no harm', () => {
    const h = made((p) => (p.x > 5000 ? 2000 : 0));
    h.move([12000, 0, 1500]); expect(h.object.position.z).toBeCloseTo(2000 + OVER, 3);
    h.target.set(0, 0, -9000); h.move([1000, 0, -8800]);
    for (const v of [...h.object.position.toArray(), ...h.object.quaternion.toArray()]) expect(Number.isFinite(v)).toBe(true);
  });
  it('a camera that was put lower on purpose is not lifted, and goes no lower', () => {
    const h = made(); h.go([5000, 0, -1400], [0, 0, -1400]); expect(h.object.position.z).toBe(-1400);
    h.move([5200, 0, -1300]); expect(h.object.position.z).toBe(-1300);
    h.dispatchEvent({ type: 'start' }); h.go([4900, 0, -2400]); expect(h.object.position.z).toBeCloseTo(-1300, 3);
    h.go([4900, 0, 3000]); expect(h.object.position.z).toBe(3000); h.dispatchEvent({ type: 'end' });
    h.move([4900, 0, -500]); expect(h.object.position.z).toBeCloseTo(OVER, 3);
  });
  it('parallel views and moves of the app itself are free', () => {
    const free = made(() => null); free.move([5000, 0, -8000]); expect(free.object.position.z).toBe(-8000);
    const h = made(); h.go([5000, 0, -8000]); expect(h.object.position.z).toBe(-8000);
  });
});
