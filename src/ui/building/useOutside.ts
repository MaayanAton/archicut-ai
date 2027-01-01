// 6.1: what lies around the house that is being worked on (building/outside.ts), for the plan, the 3D view and the
// drawings. It follows the house when editing pauses, and a choice about the surroundings themselves at once.

import { useEffect, useMemo, useState } from 'react';
import type { BuildingModel } from '../../building/model';
import { type Outside, outsideOf } from '../../building/outside';
import type { BuildingData } from '../../building/types';

/** id: of the project. Null: nothing was asked for. */
export function useOutside(id: string, d: BuildingData, model: BuildingModel): Outside | null {
  const [paused, setPaused] = useState({ id, d, model }), still = paused.id === id ? paused : { id, d, model };
  useEffect(() => {
    if (paused.d === d && paused.model === model) return;
    const t = setTimeout(() => setPaused({ id, d, model }), paused.d.around !== d.around || paused.d.yard !== d.yard ? 0 : 400);
    return () => clearTimeout(t);
  }, [id, d, model, paused]);
  return useMemo(() => outsideOf(still.d, still.model), [still.d, still.model]);
}
