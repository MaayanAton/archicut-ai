// 6.1: what a project keeps of its film (BuildingData.film, SiteData.film), and what of it is understood when it is loaded.

import type { FilmData, FilmStop } from '../building/types';

/** How long the camera stays at a stop when nobody says otherwise, seconds (for a flight around: how long it takes). */
export const STAY = { goal: 3, cam: 2.5, air: 2.5, round: 24 };
/** How long all stays are, against the usual. */
export const PAUSES = { none: 0, short: 0.45, long: 1.8 };

/** What is kept of a film: only what can be understood. */
export function cleanFilm(raw: unknown): FilmData | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>, num = (x: unknown, lo: number, hi: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : undefined), out: FilmData = {};
  if (Array.isArray(r.stops)) out.stops = r.stops.slice(0, 80).flatMap((x): FilmStop[] => {
    const s = x as Partial<FilmStop> | null, k = s?.k, needs = k === 'goal' || k === 'cam';
    if (!s || (k !== 'goal' && k !== 'cam' && k !== 'air' && k !== 'round') || (needs && typeof s.id !== 'string')) return [];
    const n = num(s.n, 0, 5), stay = num(s.stay, 0, 60);
    return [{ k, ...(needs ? { id: s.id } : {}), ...(n ? { n: Math.round(n) } : {}), ...(stay !== undefined ? { stay } : {}), ...(s.join === 'melt' ? { join: 'melt' } : {}) }];
  });
  const speed = num(r.speed, 0.4, 4);
  if (speed !== undefined) out.speed = speed;
  if (r.plan === 'full') out.plan = 'full';
  if (r.pause === 'none' || r.pause === 'short' || r.pause === 'long') out.pause = r.pause;
  if (r.names === false) out.names = false;
  if (r.hours === false) out.hours = false;
  if (typeof r.title === 'string' && r.title) out.title = r.title.slice(0, 120);
  return Object.keys(out).length ? out : undefined;
}
