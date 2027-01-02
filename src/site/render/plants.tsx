// 6.1: plants as they stand in a plan: a crown with an edge of leaves, its sunny side and its shadow, palms with their
// fronds, needles, flowers and grasses. The size is the size of the plant; only the edge is drawn by hand, and the same
// plant always gets the same one. Used for the plants of a site and for those of a house.

import type { ReactNode } from 'react';
import type { ViewCtx } from '../../drawing/viewport';
import type { Vec2 } from '../../geometry/vec';
import { darker, tone } from './tone';

type Look = 'tree' | 'open' | 'needles' | 'column' | 'palm' | 'shrub' | 'clipped' | 'bloom' | 'tuft' | 'spikes';
const LOOKS: Record<string, Look> = {
  'tree-conifer': 'needles', 'tree-pine': 'needles', 'tree-columnar': 'column', 'tree-cypress': 'column', palm: 'palm', 'tree-palm': 'palm', 'tree-olive': 'open', 'tree-jacaranda': 'open', 'tree-willow': 'open',
  flowers: 'bloom', 'flower-group': 'bloom', 'shrub-lavender': 'bloom', 'shrub-oleander': 'bloom', 'shrub-bougainvillea': 'bloom', 'shrub-boxwood': 'clipped', 'shrub-topiary': 'clipped', 'shrub-ball': 'clipped', 'shrub-cone': 'clipped',
  'grass-ornamental': 'tuft', bamboo: 'tuft', agave: 'spikes', cactus: 'clipped',
};
/** Colours of flowers that differ from the colour of the plant itself. */
const PETALS: Record<string, string> = { 'shrub-oleander': '#e79ab8', 'shrub-bougainvillea': '#e36fa8', flowers: '#e0708c', 'flower-group': '#ffd9e6', 'shrub-lavender': '#cbbdf0' };

const n1 = (v: number) => v.toFixed(1);
const at = (x: number, y: number, r: number, a: number) => `${n1(x + r * Math.cos(a))} ${n1(y + r * Math.sin(a))}`;

/** A closed edge of n round leaves inside a circle with radius r. */
function leafy(x: number, y: number, r: number, n: number, turn: number, rnd: () => number): string {
  const steps = Array.from({ length: n }, () => 0.78 + 0.44 * rnd()), all = steps.reduce((a, b) => a + b, 0), rs = steps.map(() => 0.95 + 0.05 * rnd());
  let a = turn, d = '';
  for (let i = 0; i <= n; i++) {
    const k = i % n, step = (steps[k] / all) * 2 * Math.PI, chord = 2 * Math.sin(step / 2), q = (r * rs[k]) / (1 + 0.27 * chord);
    d += i ? `A${n1(q * chord * 0.57)} ${n1(q * chord * 0.57)} 0 0 1 ${at(x, y, q, a)}` : `M${at(x, y, q, a)}`;
    a += step;
  }
  return `${d}Z`;
}
/** Thin leaves from the middle to a circle with radius r. */
function fronds(x: number, y: number, r: number, n: number, wide: number, turn: number, rnd: () => number): string {
  let d = '';
  for (let i = 0; i < n; i++) {
    const a = turn + ((i + 0.3 * (rnd() - 0.5)) / n) * 2 * Math.PI, l = r * (0.84 + 0.16 * rnd());
    d += `M${n1(x)} ${n1(y)}Q${at(x, y, l * 0.55, a - wide)} ${at(x, y, l, a)}Q${at(x, y, l * 0.55, a + wide)} ${n1(x)} ${n1(y)}Z`;
  }
  return d;
}
const rays = (x: number, y: number, r0: number, r1: number, n: number, turn: number, rnd: () => number) => Array.from({ length: n }, (_, i) => { const a = turn + ((i + 0.35 * (rnd() - 0.5)) / n) * 2 * Math.PI; return `M${at(x, y, r0, a)}L${at(x, y, r0 + (r1 - r0) * (0.7 + 0.3 * rnd()), a)}`; }).join('');

/**
 * p: where it stands, r: radius of its crown (mm), trunk: thickness of its trunk. seed: chooses the edge (the same for
 * the same plant wherever it is moved). line: another colour of its lines (chosen, demolished).
 */
export function plantMark(kind: string, p: Vec2, r: number, color: string, ctx: ViewCtx, { trunk = 0, seed = 1, line = darker(color, ctx.bw) }: { trunk?: number; seed?: number; line?: string } = {}): ReactNode {
  const { bw, pu } = ctx, c = ctx.T(p), R = r * ctx.k, look = LOOKS[kind] ?? (kind.startsWith('tree') ? 'tree' : 'shrub'), big = look === 'tree' || look === 'open' || look === 'needles' || look === 'column' || look === 'palm';
  const fill = tone(color, bw, 0.4), w = 0.13 * pu, dot = <circle cx={c.x} cy={c.y} r={Math.max((trunk / 2) * ctx.k, 0.32 * pu)} fill={line} />;
  // On paper it would be a blot.
  if (R < 0.9 * pu) return <circle cx={c.x} cy={c.y} r={R} fill={fill} stroke={line} strokeWidth={w} />;
  let s = (Math.imul(seed | 0, 0x9e3779b1) ^ 0x5bd1e995) >>> 0;
  const rnd = () => { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; };
  // A bigger plant has more leaves along its edge, not bigger ones.
  const turn = rnd() * 6.28, many = (least: number, each: number) => Math.round(Math.max(least, Math.min(26, (r * 2) / each))), edge = { stroke: line, strokeWidth: w * (big ? 1.25 : 1), strokeLinejoin: 'round' as const };
  const shade = big && !bw && R > 2 * pu && <circle cx={c.x + R * 0.1} cy={c.y + R * 0.12} r={R * (look === 'palm' ? 0.8 : 0.97)} fill="#1c2a1a" fillOpacity={look === 'palm' ? 0.07 : 0.13} />;
  /** The side towards the light (upper left). */
  const sun = (k: number, n: number) => <path d={leafy(c.x - R * 0.13, c.y - R * 0.14, R * k, n, turn + 1, rnd)} fill={tone(color, bw, bw ? 0.9 : 0.62)} fillOpacity={0.75} />;
  switch (look) {
    case 'palm': return <g>{shade}<path d={fronds(c.x, c.y, R, R > 5 * pu ? 15 : 11, 0.17, turn, rnd)} fill={tone(color, bw, 0.25)} stroke={line} strokeWidth={w * 0.8} strokeLinejoin="round" />{dot}</g>;
    case 'needles': {
      const n = 22, star = Array.from({ length: n * 2 }, (_, i) => at(c.x, c.y, R * (i % 2 ? 0.86 : 0.95 + 0.05 * rnd()), turn + (i / (2 * n)) * 2 * Math.PI)).join('L');
      return <g>{shade}<path d={`M${star}Z`} fill={fill} fillOpacity={0.85} {...edge} /><path d={rays(c.x, c.y, R * 0.1, R * 0.86, 14, turn, rnd)} fill="none" stroke={line} strokeWidth={w * 0.8} />{dot}</g>;
    }
    case 'column': return <g>{shade}<path d={leafy(c.x, c.y, R, 9, turn, rnd)} fill={fill} {...edge} /><path d={leafy(c.x, c.y, R * 0.6, 7, turn, rnd)} fill={tone(color, bw, 0.2)} stroke={line} strokeWidth={w * 0.7} />{dot}</g>;
    case 'open': return <g>{shade}<path d={leafy(c.x, c.y, R, many(13, 420), turn, rnd)} fill={fill} fillOpacity={0.8} {...edge} />{sun(0.58, many(9, 700))}<path d={rays(c.x, c.y, 0, R * 0.7, 6, turn, rnd)} fill="none" stroke={line} strokeWidth={w} strokeOpacity={0.8} />{dot}</g>;
    case 'tree': return <g>{shade}<path d={leafy(c.x, c.y, R, many(12, 470), turn, rnd)} fill={fill} fillOpacity={0.85} {...edge} />{sun(0.64, many(9, 700))}<path d={rays(c.x, c.y, 0, R * 0.42, 5, turn, rnd)} fill="none" stroke={line} strokeWidth={w * 0.8} strokeOpacity={0.6} />{dot}</g>;
    case 'clipped': return <g><circle cx={c.x} cy={c.y} r={R} fill={fill} {...edge} />{R > 1.6 * pu && <circle cx={c.x - R * 0.14} cy={c.y - R * 0.14} r={R * 0.58} fill={tone(color, bw, bw ? 0.9 : 0.6)} fillOpacity={0.8} />}</g>;
    case 'tuft': return <g><circle cx={c.x} cy={c.y} r={R * 0.72} fill={fill} fillOpacity={0.55} /><path d={rays(c.x, c.y, R * 0.08, R, 16, turn, rnd)} fill="none" stroke={line} strokeWidth={w} /></g>;
    case 'spikes': return <path d={fronds(c.x, c.y, R, 10, 0.24, turn, rnd)} fill={fill} {...edge} />;
    default: {
      // Flowers among the leaves.
      const petals = look === 'bloom' && R > 1.3 * pu ? Array.from({ length: 7 }, (_, i) => { const a = turn + i * 2.4, l = R * (i ? 0.3 + 0.07 * i : 0), q = R * 0.13; return `M${n1(c.x + l * Math.cos(a) - q)} ${n1(c.y + l * Math.sin(a))}a${n1(q)} ${n1(q)} 0 1 0 ${n1(2 * q)} 0a${n1(q)} ${n1(q)} 0 1 0 ${n1(-2 * q)} 0Z`; }).join('') : '';
      return <g><path d={leafy(c.x, c.y, R, R > 2.2 * pu ? many(9, 190) : 7, turn, rnd)} fill={fill} {...edge} />{petals ? <path d={petals} fill={bw ? '#fff' : PETALS[kind] ?? tone(color, false, 0.7)} stroke={line} strokeWidth={w * 0.5} /> : R > 1.6 * pu && sun(0.5, 6)}</g>;
    }
  }
}

/** A number for the edge of a plant, from its name. */
export function plantSeed(id: string): number { let h = 7; for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) | 0; return h; }
