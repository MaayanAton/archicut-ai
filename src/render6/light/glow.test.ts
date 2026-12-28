import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { newFurniture, newRoom, newWall } from '../../building/factories';
import { emptyBuilding } from '../../building/migrate';
import { buildModel } from '../../building/model';
import { darkLamps, lampDefs, solidObject } from '../buildingScene';
import { GLOW } from '../wind';
import { withLight } from './attach';
import { isLampGlow, lampGlow, setGlow, toneTint } from './glow';
import { ROOM, rooms } from './roomShader';

describe('6.1: strength and tone of all lamps', () => {
  it('the tone changes the colour, not the brightness', () => {
    const lum = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    for (const t of [-1, -0.4, 0, 0.5, 1]) expect(lum(toneTint(t))).toBeCloseTo(1, 6);
    expect(toneTint(0)).toEqual([1, 1, 1]);
    const ratio = (t: number) => toneTint(t)[0] / toneTint(t)[2];
    expect(ratio(-1)).toBeGreaterThan(2);
    expect(ratio(1)).toBeLessThan(0.5);
  });

  it('a program made without the light of rooms leaves its pictures to the ones made with it', () => {
    // three.js keeps one list of values per material, the one of the program that was made last.
    const made = (on: boolean) => { const sh = { uniforms: {} as Record<string, THREE.IUniform>, fragmentShader: 'void main() {}' }; rooms.on = on; try { withLight(sh); } finally { rooms.on = false; } return sh; };
    const without = made(false), withRooms = made(true);
    for (const k of Object.keys(ROOM) as (keyof typeof ROOM)[]) { expect(without.uniforms[k]).toBe(ROOM[k]); expect(withRooms.uniforms[k]).toBe(ROOM[k]); }
    expect(without.uniforms.uGlow).toBe(GLOW);
    expect([without, withRooms].map((x) => x.fragmentShader.includes('ROOM_LIGHT'))).toEqual([false, true]);
  });

  it('shades glow with their lamps', () => {
    setGlow(1, 1.5, [1, 1, 1]);
    expect(GLOW.value[0]).toBeCloseTo(1.5);
    setGlow(0, 1, [1, 1, 1]);
    expect(GLOW.value[0]).toBeLessThan(0.15);
    setGlow(1, 1, [1, 1, 1]);
    const m = new THREE.MeshStandardMaterial();
    expect(isLampGlow(m)).toBe(false);
    expect(isLampGlow(lampGlow(m))).toBe(true);
    // three.js needs its own marks to stay.
    expect(m.defines!.STANDARD).toBe('');
  });

  it('lamps inside and outside are switched apart, and fire burns on', () => {
    const d = emptyBuilding('L');
    const at = (x: number, y: number) => ({ x, y });
    const c = [at(0, 0), at(5000, 0), at(5000, 4000), at(0, 4000)];
    d.walls = c.map((a, i) => newWall(`w${i}`, 'L', a, c[(i + 1) % 4], { thickness: 200 }));
    d.rooms = [newRoom('r', 'L', 'סלון', at(2500, 2000))];
    d.furniture = [newFurniture('in', 'L', 'chandelier', at(2500, 2000)), newFurniture('out', 'L', 'sconce', at(2500, -400)), newFurniture('fire', 'L', 'fireplace', at(2500, 3600))];
    const m = buildModel(d);
    expect(darkLamps(m, true, true).size).toBe(0);
    expect([...darkLamps(m, false, true)]).toEqual(['in']);
    expect([...darkLamps(m, true, false)]).toEqual(['out']);
    const dark = darkLamps(m, false, false);
    expect(lampDefs(m, null, dark).map((l) => l.id)).toEqual(['fire']);
    expect(lampDefs(m, null)).toHaveLength(3);
    // The lamp that is off is shown unlit, also in the simple look.
    for (const detail of [true, false]) {
      const s = m.solids.find((x) => x.id === 'in')!, o = { detail, wind: false, texKey: 't' };
      const lit = (g: THREE.Object3D) => { let n = 0; g.traverse((x) => { n += [(x as THREE.Mesh).material ?? []].flat().filter(isLampGlow).length; }); return n; };
      expect(lit(solidObject(d, s, o))).toBeGreaterThan(0);
      expect(lit(solidObject(d, s, { ...o, dark }))).toBe(0);
    }
  });
});
