// 6.1: the settings of the surroundings of a house: what is usual, their names, and reading them back.

import { type AroundKind, AROUND_KINDS } from '../town/around';
import { type GardenLook, GARDEN_LOOKS } from '../town/ownStyles';
import type { AroundSettings, BuildingData } from './types';

export const AROUND_USUAL: AroundSettings = { on: true, kind: 'villas', size: 2, side: -90, seed: 1, garden: true };

/** Is there anything around the house? */
export const hasOutside = (d: BuildingData) => !!d.around?.on || !!d.around?.garden || !!d.yard?.length;
/** Settings of a project that has none: nothing is switched on. */
export const AROUND_NONE: AroundSettings = { ...AROUND_USUAL, on: false, garden: false };
/** The project with some of the settings changed. */
export const withAround = (d: BuildingData, p: Partial<AroundSettings>): BuildingData => ({ ...d, around: { ...AROUND_NONE, ...d.around, ...p } });

export const AROUND_LABELS: Record<AroundKind, { label: string; hint: string }> = {
  villas: { label: 'שכונת וילות', hint: 'בתים צמודי קרקע עם גינות, חומות וגדרות חיות.' },
  stone: { label: 'בתי אבן', hint: 'בתי אבן עם קשתות ורעפים, זיתים וברושים.' },
  rows: { label: 'בתים טוריים', hint: 'בתים צמודים זה לזה, חניה לכל בית.' },
  flats: { label: 'בנייני דירות', hint: 'בניינים של ארבע עד שמונה קומות עם מרפסות.' },
  village: { label: 'יישוב כפרי', hint: 'חלקות גדולות, בתים חד־קומתיים ומטעים.' },
  city: { label: 'רחוב עירוני', hint: 'רחוב רחב עם חנויות, בניינים ומגדלים.' },
};
export const GARDEN_LABELS: Record<GardenLook | 'plain', { label: string; hint: string }> = {
  plain: { label: 'פשוטה', hint: 'מדשאה, שביל ועצים, בסגנון של השכונה.' },
  modern: { label: 'מודרנית', hint: 'שביל לוחות, דק עם ריהוט, פינת אש, קיר מים ועשבי נוי.' },
  med: { label: 'ים־תיכונית', hint: 'עצי זית, לבנדר וברושים, פרגולה, מזרקה וכדי חרס.' },
  flowers: { label: 'פורחת', hint: 'ערוגות צבעוניות, שביל מתפתל, נדנדה וספסל סביב עץ.' },
  dry: { label: 'חסכונית במים', hint: 'חצץ במקום דשא, סלעים, אגבות וצמחים שמסתפקים במעט מים.' },
  family: { label: 'משפחתית', hint: 'מגרש משחקים, גינת ירק, עצי פרי ושולחן לארוחות בחוץ.' },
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
  const size = Math.round(num('size', U.size)), look = GARDEN_LOOKS.find((k) => k === r.look), turn = Math.max(0, Math.min(1e6, Math.round(num('turn', 0))));
  return {
    on: r.on === true, garden: r.garden === true, kind: AROUND_KINDS.find((k) => k === r.kind) ?? U.kind, size: size <= 1 ? 1 : size >= 3 ? 3 : 2,
    side: ((((num('side', U.side) + 180) % 360) + 360) % 360) - 180, seed: Math.max(0, Math.min(1e6, Math.round(num('seed', U.seed)))),
    ...(look ? { look } : {}), ...(turn ? { turn } : {}),
    ...(r.plan === false ? { plan: false } : {}), ...(r.views === false ? { views: false } : {}), ...(r.hide === false ? { hide: false } : {}),
  };
}
