// Shadows of the lamps: which lamp gets which square, and when it is drawn.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { emptyBuilding } from '../../building/migrate';
import { newFurniture } from '../../building/factories';
import { buildModel } from '../../building/model';
import { lampDefs } from '../buildingScene';
import { LampShades, type ShadeLamp } from './shades';

const lamp = (key: string, x: number, near = 200): ShadeLamp => ({ key, x, y: 0, z: 2400, near });

/** A renderer that only writes down what it is told to draw. */
function paper() {
  const drawn: { x: number; near: number; things: string[]; at: number[] }[] = [];
  let rt: THREE.WebGLRenderTarget | null = null;
  const r = {
    autoClear: true, getRenderTarget: () => rt, setRenderTarget: (t: THREE.WebGLRenderTarget | null) => { rt = t; }, clear: () => { /* */ },
    render: (s: THREE.Scene, c: THREE.PerspectiveCamera) => { drawn.push({ x: c.position.x, near: c.near, things: s.children.map((o) => String((o as THREE.Mesh).geometry.name)), at: [rt!.viewport.x, rt!.viewport.y] }); },
  };
  return { r: r as unknown as THREE.WebGLRenderer, drawn };
}
function thing(name: string, x: number, o: { casts?: boolean; transparent?: boolean } = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(500, 500, 500), new THREE.MeshStandardMaterial({ transparent: !!o.transparent }));
  m.geometry.name = name; m.position.x = x; m.castShadow = o.casts ?? true; m.updateMatrixWorld(true);
  return m;
}

describe('shadows of the lamps', () => {
  it('gives squares to the most important lamps and leaves them there', () => {
    const s = new LampShades(4);
    s.want([lamp('a', 0), lamp('b', 1000), lamp('c', 2000), lamp('d', 3000), lamp('e', 4000)]);
    expect(s.left).toBe(4);
    expect(s.code('a')).toBe(0); // not drawn yet: no shadow, instead of a wrong one
    const { r, drawn } = paper();
    expect(s.draw(r, new THREE.Group(), 99)).toBe(true);
    expect(drawn).toHaveLength(4);
    expect(new Set(drawn.map((q) => q.at.join())).size).toBe(4);
    expect(Math.floor(s.code('b'))).toBe(2);
    expect((s.code('b') % 1) * 4096).toBeCloseTo(200, 3);
    expect(s.code('e')).toBe(0);
    // The camera went a little further: e is now more important than a, but a keeps its place (nothing to draw again).
    s.want([lamp('b', 1000), lamp('c', 2000), lamp('d', 3000), lamp('e', 4000), lamp('a', 0)]);
    expect(s.left).toBe(0);
    expect(s.code('a')).toBeGreaterThan(0);
    // In another room: only the lamps that are new are drawn.
    s.want([lamp('x', 9000), lamp('y', 9500), lamp('c', 2000)]);
    expect(s.left).toBe(2);
    expect(Math.floor(s.code('c'))).toBe(3);
  });

  it('draws a few at a time, and again only when things moved', () => {
    const s = new LampShades(8), { r, drawn } = paper(), g = new THREE.Group();
    s.want(['a', 'b', 'c'].map((k, i) => lamp(k, i * 1000)));
    s.draw(r, g, 2); expect(s.left).toBe(1);
    s.draw(r, g, 2); expect(s.left).toBe(0);
    expect(s.draw(r, g, 2)).toBe(false);
    expect(drawn).toHaveLength(3);
    s.touch();
    expect(s.left).toBe(3);
    expect(s.code('a')).toBeGreaterThan(0); // the old shadow stays until the new one is there
    s.want([lamp('a', 50), lamp('b', 1000), lamp('c', 2000)]);
    expect(s.code('a')).toBe(0); // this lamp itself moved
    s.forget();
    expect(s.code('b')).toBe(0);
    expect(s.picture).toBeNull();
  });

  it('only what casts a shadow and is near a lamp is drawn', () => {
    const s = new LampShades(4), { r, drawn } = paper(), g = new THREE.Group(), hidden = thing('hidden', 300);
    hidden.visible = false;
    g.add(thing('table', 0), thing('glass', 200, { casts: false, transparent: true }), thing('far', 30000), hidden);
    s.want([lamp('a', 0)]);
    s.draw(r, g, 99);
    expect(drawn[0].things).toEqual(['table']);
  });

  it('a lamp does not stand in its own light', () => {
    const d = emptyBuilding('L');
    d.furniture = [{ ...newFurniture('hang', 'L', 'pendant', { x: 0, y: 0 }), elev: 1700 }, newFurniture('stand', 'L', 'lamp-floor', { x: 0, y: 0 })];
    const [hang, stand] = lampDefs(buildModel(d), null);
    // The hanging lamp ends a little below its light; under the shade of a standing lamp its foot casts a shadow.
    expect(hang.z - hang.body!).toBeCloseTo(1700 - 8, 0);
    expect(stand.body).toBeLessThan(200);
  });
});
