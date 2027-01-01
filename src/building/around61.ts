// 6.1: the settings of the surroundings of a house: what is usual, their names, and reading them back.

import { type AroundKind, AROUND_KINDS } from '../town/around';
import type { AroundSettings } from './types';

export const AROUND_USUAL: AroundSettings = { on: true, kind: 'villas', size: 2, side: -90, seed: 1, garden: true };

export const AROUND_LABELS: Record<AroundKind, { label: string; hint: string }> = {
  villas: { label: 'שכונת וילות', hint: 'בתים צמודי קרקע עם גינות, חומות וגדרות חיות.' },
  stone: { label: 'בתי אבן', hint: 'בתי אבן עם קשתות ורעפים, זיתים וברושים.' },
  rows: { label: 'בתים טוריים', hint: 'בתים צמודים זה לזה, חניה לכל בית.' },
  flats: { label: 'בנייני דירות', hint: 'בניינים של ארבע עד שמונה קומות עם מרפסות.' },
  village: { label: 'יישוב כפרי', hint: 'חלקות גדולות, בתים חד־קומתיים ומטעים.' },
  city: { label: 'רחוב עירוני', hint: 'רחוב רחב עם חנויות, בניינים ומגדלים.' },
};
export const AROUND_SIZES: { v: 1 | 2 | 3; label: string; hint: string }[] = [
  { v: 1, label: 'הרחוב שלנו', hint: 'הרחוב שלפני הבית, עם בתים משני צדיו.' },
  { v: 2, label: 'רחובות מסביב', hint: 'רחובות סביב כל הבלוק, גינות ציבוריות בפינות.' },
  { v: 3, label: 'שכונה שלמה', hint: 'בלוק ארוך יותר ובתים גם לאורך הרחובות שמובילים אליו. הכבד מכולם למחשב.' },
];

/** The settings as they were saved, or null when they cannot be read. */
export function cleanAround(raw: unknown): AroundSettings | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>, U = AROUND_USUAL, num = (k: string, d: number) => (typeof r[k] === 'number' && Number.isFinite(r[k]) ? r[k] : d);
  const size = Math.round(num('size', U.size));
  return {
    on: r.on === true, garden: r.garden === true, kind: AROUND_KINDS.find((k) => k === r.kind) ?? U.kind, size: size <= 1 ? 1 : size >= 3 ? 3 : 2,
    side: ((((num('side', U.side) + 180) % 360) + 360) % 360) - 180, seed: Math.max(0, Math.min(1e6, Math.round(num('seed', U.seed)))),
    ...(r.plan === false ? { plan: false } : {}), ...(r.views === false ? { views: false } : {}), ...(r.hide === false ? { hide: false } : {}),
  };
}
