// 6.1: what the measuring panels and drawings need from a project, so that houses, gardens and sites are measured with the
// same tools.

import type { MeasureView } from '../../building/types';
import type { Change, Looked, Measure, MeasureKind } from '../../measure/model';
import type { Units } from '../../site/units';

/** A project, or a part of one, that keeps measurements. */
export interface Measured { measures?: Measure[]; units?: Units; measureView?: MeasureView }
export type SetMeasured<D> = (fn: (d: D) => D, record?: boolean) => void;

export const setMeasureView = <D extends Measured>(d: D, patch: MeasureView): D => {
  const v = Object.fromEntries(Object.entries({ ...d.measureView, ...patch }).filter(([, on]) => on));
  const { measureView: _old, ...rest } = d;
  return (Object.keys(v).length ? { ...rest, measureView: v } : rest) as D;
};
export const setUnits = <D extends Measured>(d: D, u: Units): D => { const { units: _old, ...rest } = d; return (u === 'cm' ? { ...rest, units: u } : rest) as D; };
/** One measurement with some fields changed (undefined: without the field). */
export const patchMeasure = <D extends Measured>(d: D, id: string, patch: Partial<Measure>): D => ({
  ...d, measures: d.measures?.map((x) => (x.id !== id ? x : (Object.fromEntries(Object.entries({ ...x, ...patch }).filter(([, v]) => v !== undefined)) as unknown as Measure))),
});
/** A measurement that is being dragged, in the place of what it was. */
export const putMeasure = <D extends Measured>(d: D, m: Measure): D => ({ ...d, measures: d.measures?.map((x) => (x.id === m.id ? m : x)) });
/** With a new measurement, which is always seen: hidden dimensions are shown again. */
export const addMeasure = <D extends Measured>(d: D, m: Measure): D => ({ ...setMeasureView(d, { hide: false }), measures: [...(d.measures ?? []), m] });

/** What an exact number changes at one end of a distance. set: an error in words, or null when it is done. */
export interface EndChange { id: string; label: string; note: string; set: (mm: number) => string | null }
export const endChange = <D>(c: Change<D> | null, done: (d: D) => void): EndChange | null => c && { id: c.id, label: c.label, note: c.note, set: (mm) => { const r = c.apply(mm); if (typeof r === 'string') return r; done(r); return null; } };

export interface MeasureHost {
  projectId: string;
  units: Units;
  setUnits: (u: Units) => void;
  hide: boolean;
  setHide: (on: boolean) => void;
  /** The measuring tool that is in use. */
  kind: MeasureKind | null;
  setKind: (k: MeasureKind) => void;
  done: () => void;
  sel: string[];
  select: (id: string) => void;
  patch: (id: string, p: Partial<Measure>, record?: boolean) => void;
  remove: (id: string) => void;
  look: (m: Measure) => Looked | null;
}
