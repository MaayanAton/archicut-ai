// 6.1: the detailed models keep to the box of their item, for every option, so the 3D view agrees with the drawings.
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('../../library/cloth', () => ({ linenNow: () => null, linenReady: () => Promise.resolve(), SIM: { duvet: { half: 800 }, single: { half: 450 } }, SIM_DROP: 262, SIM_FOLD: 1420 }));
import { furn, optOf, type FurnOptValues } from '../../building/furniture';
import { newFurniture } from '../../building/factories';
import { Builder } from './kit';
import { itemMats, matRepeat } from './mats';
import { APPLIANCES61 } from './appliances61';
import { BATH61 } from './bath61';
import { HOME61 } from './home61';
import { KITCHEN61 } from './kitchen61';
import { LIGHTS } from './lights61';

/** How far a model may stand out of its box, mm: x, y, below, above (handles, a mantel, a flush plate in the wall…). */
const OUT: Record<string, [number, number, number, number]> = {
  fireplace: [62, 1, 1, 1], headboard: [21, 1, 4, 31], 'toilet-wall': [101, 1, 1, 301], throw: [45, 22, 415, 22], toilet: [1, 1, 1, 6], cooktop: [1, 1, 1, 60], 'sofa-u': [6, 6, 1, 12], whiteboard: [1, 62, 1, 1], island: [40, 40, 1, 320], peninsula: [40, 40, 1, 320],
  'out-ground': [1, 1, 7, 3], 'out-line': [1, 1, 5, 1], 'out-spike': [3, 62, 3, 8], 'out-string': [8, 62, 3, 4],
  basin: [1, 1, 1, 260], 'basin-double': [1, 1, 1, 260], 'basin-inset': [1, 1, 175, 260], 'kitchen-sink': [5, 40, 260, 420], 'sink-double': [5, 40, 260, 420], 'desk-computer': [1, 1, 1, 420], 'towel-rail': [2, 30, 8, 8], 'bath-free': [1, 1, 1, 1],
};
const LOOSE: [number, number, number, number] = [3, 62, 3, 4], TAP: [number, number, number, number] = [40, 75, 25, 45];

const canvas = () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: (_t, k) => (k === 'canvas' ? {} : k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : k === 'getImageData' || k === 'createImageData' ? (_x: number, _y: number, w = 1, h = 1) => ({ data: new Uint8ClampedArray(w * h * 4) }) : k === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true }) });
if (typeof document === 'undefined') (globalThis as Record<string, unknown>).document = { createElement: canvas, getElementById: () => null };

function build(kind: string, opt: FurnOptValues, size?: [number, number, number]) {
  const all = { ...KITCHEN61, ...APPLIANCES61, ...BATH61, ...HOME61, ...LIGHTS }, f = { ...newFurniture('a', 'L', kind, { x: 0, y: 0 }, 0, 'new'), opt };
  if (size) [f.w, f.d, f.h] = size;
  const b = new Builder(matRepeat);
  all[kind]({ w: f.w, d: f.d, h: f.h, m: itemMats(f), b, seed: 7, opt: optOf(f), wind: false, fine: false });
  const g = b.build('a'), box = new THREE.Box3().setFromObject(g); let bad = 0, tri = 0;
  g.traverse((o) => { const p = (o as THREE.Mesh).geometry?.getAttribute('position'), n = (o as THREE.Mesh).geometry?.getAttribute('normal'); if (!p) return; tri += ((o as THREE.Mesh).geometry.index?.count ?? p.count) / 3; for (const v of p.array) if (!Number.isFinite(v)) bad++; for (const v of n.array) if (!Number.isFinite(v)) bad++; });
  return { f, box, bad, tri };
}

describe('6.1 detailed models', () => {
  const kinds = [...new Set([...Object.keys(KITCHEN61), ...Object.keys(APPLIANCES61), ...Object.keys(BATH61), ...Object.keys(HOME61), ...Object.keys(LIGHTS)])].filter((k) => furn(k).kind === k);
  it('there is one for each of these items', () => { expect(kinds.length).toBeGreaterThan(55); });
  it.each(kinds)('%s keeps to its box in every option and size', (kind) => {
    const it0 = furn(kind), opts: FurnOptValues[] = [{}]; for (const o of it0.opts ?? []) for (const c of o.choices ?? []) opts.push({ [o.key]: c.v });
    const [ox, oy, below, above] = OUT[kind] ?? (/^(tap-|faucet)/.test(kind) ? TAP : LOOSE);
    const runs: [FurnOptValues, [number, number, number] | undefined][] = [...opts.map((o): [FurnOptValues, undefined] => [o, undefined]), [{}, [it0.w * 0.8, it0.d * 0.9, it0.h * 0.95]], [{}, [it0.w * 1.3, it0.d * 1.1, it0.h * 1.05]]];
    for (const [o, size] of runs) {
      const { f, box, bad, tri } = build(kind, o, size), say = `${kind} ${JSON.stringify(o)} ${size ?? ''} ${box.min.toArray().map(Math.round)} ${box.max.toArray().map(Math.round)}`;
      expect(bad, say).toBe(0); expect(tri, say).toBeGreaterThan(10); expect(tri, say).toBeLessThan(90_000);
      const up = kind.startsWith('kitchen') && kind !== 'kitchen-tall' && kind !== 'kitchen-upper' || kind === 'counter' ? 2300 : above;
      expect(box.min.x, say).toBeGreaterThanOrEqual(-f.w / 2 - ox); expect(box.max.x, say).toBeLessThanOrEqual(f.w / 2 + ox);
      expect(box.min.y, say).toBeGreaterThanOrEqual(-f.d / 2 - oy); expect(box.max.y, say).toBeLessThanOrEqual(f.d / 2 + oy);
      expect(box.min.z, say).toBeGreaterThanOrEqual(-below); expect(box.max.z, say).toBeLessThanOrEqual(f.h + up);
    }
  });
});
