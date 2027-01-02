// 6.1: help with stairs: the types to choose from, ready-made looks, sizes that are comfortable to walk, and a stair that
// goes on where another one ends.

import { type Vec2 } from '../geometry/vec';
import { rotatePt } from '../site/poly';
import { richFinish } from '../materials/finish';
import { normDeg } from './edit';
import { newStairRail } from './railings';
import { goingOf, platformOf, radiusOf, ROUND, stairGeom, sweepOf, treadOf } from './stairs';
import type { BuildingData, Level, Stair, StairForm, StairShape } from './types';

export type StairType = StairShape | StairForm;
export const STAIR_TYPES: { id: StairType; label: string }[] = [
  { id: 'straight', label: 'ישרות' }, { id: 'L', label: 'בצורת L' }, { id: 'U', label: 'בצורת U' }, { id: 'curved', label: 'מעוגלות' }, { id: 'spiral', label: 'לולייניות' },
];
export const typeOf = (s: Stair): StairType => s.form ?? s.shape;

export interface StairLook { id: string; label: string; look(): Pick<Stair, 'build' | 'closed' | 'treadFin' | 'bodyFin' | 'rail'> }
/** Complete looks: how the stair is built, its materials and its railing. */
export const STAIR_LOOKS: StairLook[] = [
  { id: 'classic', label: 'עץ וברזל', look: () => ({ build: 'solid', closed: undefined, treadFin: richFinish('fw-oak'), bodyFin: richFinish('plaster', '#f4f1ea'), rail: newStairRail('bars') }) },
  { id: 'float', label: 'מרחפות וזכוכית', look: () => ({ build: 'float', closed: undefined, treadFin: richFinish('fw-oak-light'), bodyFin: richFinish('steel-black'), rail: newStairRail('glass') }) },
  { id: 'mono', label: 'קורת פלדה וכבלים', look: () => ({ build: 'mono', closed: undefined, treadFin: richFinish('fw-walnut'), bodyFin: richFinish('steel-black'), rail: newStairRail('cables') }) },
  { id: 'marble', label: 'שיש ופליז', look: () => ({ build: 'solid', closed: true, treadFin: richFinish('marble-white'), bodyFin: richFinish('plaster', '#f7f5f0'), rail: { ...newStairRail('glass'), gripFin: richFinish('brass'), metalFin: richFinish('brass') } }) },
  { id: 'concrete', label: 'בטון חשוף', look: () => ({ build: 'solid', closed: undefined, treadFin: richFinish('concrete-polished'), bodyFin: richFinish('concrete-exposed'), rail: { ...newStairRail('slats'), gripFin: richFinish('steel-black') } }) },
  { id: 'beams', label: 'קורות צד לבנות', look: () => ({ build: 'sides', closed: undefined, treadFin: richFinish('fw-ash'), bodyFin: richFinish('fw-painted-white'), rail: { ...newStairRail('bars'), gripFin: richFinish('fw-ash'), metalFin: richFinish('fw-painted-white') } }) },
];
/** Has the stair exactly this look? */
export const hasLook = (s: Stair, l: StairLook) => { const x = l.look(), now = (k: keyof ReturnType<StairLook['look']>) => JSON.stringify(s[k] ?? null) === JSON.stringify(x[k] ?? null); return now('build') && now('closed') && now('treadFin') && now('bodyFin') && now('rail'); };

const up5 = (x: number, by = 5) => by * Math.round(x / by);

/** Sizes that are comfortable to walk, for the height the stair has to climb: steps up to 17.5 cm high (a spiral stair: 19 cm). */
export function comfortable(s: Stair): Partial<Stair> {
  const spiral = s.form === 'spiral', least = !s.form && s.shape !== 'straight' ? 4 : 2, risers = Math.max(least, Math.ceil(s.rise / (spiral ? 190 : 175) - 1e-6)), r = s.rise / risers, going = Math.max(260, Math.min(320, up5(625 - 2 * r)));
  if (!s.form) return { risers, going, ...(s.shape === 'U' && s.landing < s.width ? { landing: s.width } : {}) };
  if (!spiral) return { risers, sweep: sweepOf(s), radius: Math.max(300, up5((going * (risers - 1) * 180) / Math.PI / sweepOf(s) - s.width / 2, 50)) };
  // A spiral stair turns as far as its steps need, but one must be able to stand under the next turn.
  const free = { ...s, risers }, full = (goingOf({ ...free, sweep: 360 }) / 360) * 1, need = 245 / full, most = (360 * (risers - 1) * r) / (2050 + treadOf(s));
  return { risers, radius: radiusOf(s), sweep: Math.max(270, Math.min(Math.max(360, Math.floor(most / 15) * 15), 450, up5(need, 15))) };
}

/** Another type of stair at the same place, with sizes that suit it. */
export function withType(s: Stair, type: StairType): Partial<Stair> {
  if (type === typeOf(s)) return {};
  const wide = s.form === 'spiral' && s.width < 900 ? { width: 1000 } : {};
  if (type !== 'curved' && type !== 'spiral') return { form: undefined, sweep: undefined, radius: undefined, shape: type, ...wide, ...(s.form ? comfortable({ ...s, ...wide, form: undefined, shape: type }) : {}) };
  const next: Partial<Stair> = { form: type, ...(type === 'spiral' ? { sweep: ROUND.spiral.sweep, radius: ROUND.spiral.radius, width: Math.min(s.width, 1000) === 1000 ? ROUND.spiral.width : s.width } : { sweep: ROUND.curved.sweep, radius: ROUND.curved.radius, ...wide }) };
  return { ...next, ...comfortable({ ...s, ...next }) };
}

/** The level a stair leads to, when there is one at its height. */
export const levelAbove = (d: BuildingData, s: Stair): Level | null => { const z = (d.levels.find((l) => l.id === s.levelId)?.elevation ?? 0) + s.rise; return d.levels.find((l) => l.id !== s.levelId && Math.abs(l.elevation - z) < 30) ?? null; };

/** The stair that goes on from the level this one leads to, up to the next level; null when there is none, or it is there already. */
export function continued(d: BuildingData, s: Stair, id: string): Stair | null {
  const at = levelAbove(d, s), next = at && [...d.levels].sort((a, b) => a.elevation - b.elevation).find((l) => l.elevation > at.elevation + 1000);
  if (!at || !next) return null;
  const g = stairGeom(s), rise = next.elevation - at.elevation, risers = Math.max(2, Math.round(rise / g.riser));
  // Stairs lie over each other; one that turns all the way goes on behind its platform.
  const turn = platformOf(s) * (s.turn === 'left' ? 1 : -1), p: Vec2 = turn && g.centre ? rotatePt(s.p, turn, g.centre) : s.p;
  if (d.stairs.some((x) => x.levelId === at.id && Math.hypot(x.p.x - p.x, x.p.y - p.y) < 400)) return null;
  // The same steps: a curved stair turns as much further as it has more of them.
  return { ...structuredClone(s), id, levelId: at.id, p, rot: normDeg(s.rot + turn), rise, risers, ...(s.form ? { sweep: Math.round((sweepOf(s) / (s.risers - 1)) * (risers - 1)) } : {}) };
}
