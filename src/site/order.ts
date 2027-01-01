// The stacking order of the site's elements, one table for the plan and the 3D view: what covers what in the plan is
// also what lies on top on the ground in 3D (a path over a lawn, never the other way round).

import type { SiteElement } from './types';
import { lib } from './library';
import { isZoning } from './urbanLib';

const ORDER: Record<string, number> = {
  zone: 0, terrace: 1, lawn: 2, planting: 2, gravel: 3, plaza: 3, seating: 3, sport: 3, path: 4, pond: 5, bed: 6, deck: 6,
  building: 7, wall: 8, fence: 8, hedge: 8, lot: 20, dim: 30, text: 31,
  parking: 3.5, road: 4, 'street-shared': 4, roundabout: 4, 'curb-ramp': 4.4, crosswalk: 4.5, 'parking-space': 4.5, massing: 7,
};

export const orderOf = (e: SiteElement) => ORDER[e.kind] ?? (e.kind.startsWith('ground-') ? 4.6 : e.kind.startsWith('house-') ? 7 : e.kind.startsWith('car-') ? 6.5 : isZoning(e.kind) ? 0 : lib(e.kind).category === 'plants' ? 15 : 10);
