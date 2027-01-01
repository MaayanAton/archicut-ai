// 6.1: the neighbourhood around a site (site/around.ts) for its plan and its 3D view. A choice about it shows at once; while
// the plot itself is being changed it waits for a pause.

import { useEffect, useMemo, useState } from 'react';
import { siteOutside, type SiteOutside } from '../../site/around';
import type { SiteModel } from '../../site/section';
import type { SiteData } from '../../site/types';

export function useSiteOutside(id: string, d: SiteData, model: SiteModel): SiteOutside | null {
  const [paused, setPaused] = useState({ id, d, model }), still = paused.id === id ? paused : { id, d, model };
  useEffect(() => {
    if (paused.d === d && paused.model === model) return;
    const t = setTimeout(() => setPaused({ id, d, model }), paused.d.around !== d.around || paused.d.viz?.landscape !== d.viz?.landscape ? 0 : 400);
    return () => clearTimeout(t);
  }, [id, d, model, paused]);
  return useMemo(() => siteOutside(still.d, still.model), [still.d, still.model]);
}
