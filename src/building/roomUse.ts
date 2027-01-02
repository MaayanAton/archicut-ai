// 6.0: what a room is used for, guessed from its name (the user can always choose another use). Used by the style
// engine (wet rooms get tiles, bedrooms an accent wall behind the bed) and by automatic furnishing.

export type RoomUse = 'living' | 'kitchen' | 'dining' | 'bedroom' | 'kids' | 'office' | 'bath' | 'wc' | 'balcony' | 'garden' | 'hall' | 'other';

export const ROOM_USES: { id: RoomUse; label: string }[] = [
  { id: 'living', label: 'סלון' },
  { id: 'kitchen', label: 'מטבח' },
  { id: 'dining', label: 'פינת אוכל' },
  { id: 'bedroom', label: 'חדר שינה' },
  { id: 'kids', label: 'חדר ילדים' },
  { id: 'office', label: 'חדר עבודה' },
  { id: 'bath', label: 'חדר רחצה' },
  { id: 'wc', label: 'שירותים' },
  { id: 'balcony', label: 'מרפסת' },
  { id: 'garden', label: 'גינה / חצר' },
  { id: 'hall', label: 'מבואה / מסדרון' },
  { id: 'other', label: 'אחר (ללא ריהוט אוטומטי)' },
];

export const roomUseLabel = (u: RoomUse) => ROOM_USES.find((x) => x.id === u)?.label ?? u;

const RULES: [RoomUse, RegExp][] = [
  ['kids', /ילד|ילדה|נוער|תינוק|kids?\b/i],
  ['bath', /רחצה|אמבט|מקלחת|bath/i],
  ['wc', /שירות|שרות|wc\b|toilet/i],
  ['bedroom', /שינה|הורים|מאסטר|bed/i],
  ['living', /סלון|מגורים|טרקלין|living/i],
  ['kitchen', /מטבח|kitchen/i],
  ['dining', /אוכל|dining/i],
  ['office', /עבודה|משרד|סטודיו|ספרי|office|study/i],
  ['balcony', /מרפסת|balcony|terrace/i],
  ['garden', /גינה|חצר|garden|yard/i],
  ['hall', /מבואה|כניסה|מסדרון|פרוזדור|hall|entry/i],
];

/** The use of a room from its name; rooms without a telling name get 'other'. */
export function roomUseOf(name: string): RoomUse {
  // "סלון ומטבח": an open living space is furnished as a living room.
  if (/סלון/.test(name) && /מטבח/.test(name)) return 'living';
  for (const [u, re] of RULES) if (re.test(name)) return u;
  return 'other';
}

export const isWet = (u: RoomUse) => u === 'bath' || u === 'wc';
/** 6.1: a balcony or a yard: under the open sky, or on its edge. */
export const isOutdoors = (name: string) => { const u = roomUseOf(name); return u === 'balcony' || u === 'garden'; };
