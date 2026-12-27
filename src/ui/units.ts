// 6.1: the unit of the open project (metres or centimetres), for every length field in the interface.

import { useLayoutEffect } from 'react';
import { create } from 'zustand';
import type { Units } from '../site/units';

export const useUnits = create<{ units: Units }>(() => ({ units: 'm' }));

/** Called by a project's workspace: its fields follow the project's unit, and go back to metres when it closes. */
export function useProjectUnits(units: Units | undefined) {
  useLayoutEffect(() => {
    useUnits.setState({ units: units ?? 'm' });
    return () => useUnits.setState({ units: 'm' });
  }, [units]);
}
