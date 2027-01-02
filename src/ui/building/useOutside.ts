// 6.1: what lies around the house that is being worked on (building/outside.ts), for the plan, the 3D view and the
// drawings. It follows the house and what is drawn in its garden when editing pauses, and a choice about the
// surroundings at once.

import { useEffect, useMemo, useState } from 'react';
import type { BuildingModel } from '../../building/model';
import { type Outside, outsideOf } from '../../building/outside';
import type { BuildingData } from '../../building/types';

/** id: of the project. Null: nothing was asked for. (always: then only the plot, for drawing in it.) */
export function useOutside(id: string, d: BuildingData, model: BuildingModel, always?: false): Outside | null;
export function useOutside(id: string, d: BuildingData, model: BuildingModel, always: true): Outside;
export function useOutside(id: string, d: BuildingData, model: BuildingModel, always = false): Outside | null {
  const [paused, setPaused] = useState({ id, d, model }), still = paused.id === id ? paused : { id, d, model };
  useEffect(() => {
    if (paused.d === d && paused.model === model) return;
    const t = setTimeout(() => setPaused({ id, d, model }), paused.d.around !== d.around ? 0 : 400);
    return () => clearTimeout(t);
  }, [id, d, model, paused]);
  return useMemo(() => outsideOf(still.d, still.model, always), [still.d, still.model, always]);
}
