// 6.1: the buildings around a project: detailed houses of several kinds (src/town). They show the surroundings; their
// sizes are common starting values and none of them is a plan of a real building.

import type { LibItem, ParamDef } from './library';
import { HOUSE_SIZES, type HouseStyle } from '../town/form';
import { houseKind, ROOFED, usualColors } from '../town/house';

const NOTE = 'מבנה להמחשת הסביבה. אינו תכנון של הבניין עצמו.';

const house = (style: HouseStyle, label: string, desc: string, kw: string): LibItem => {
  const S = HOUSE_SIZES[style], c = usualColors(style, 0);
  const fields: ParamDef[] = [
    { key: 'w', label: 'רוחב החזית', unit: 'm', min: S.w[0], max: Math.max(60000, S.w[1] * 2) }, { key: 'd', label: 'עומק', unit: 'm', min: S.d[0], max: Math.max(30000, S.d[1] * 1.5) },
    { key: 'floors', label: 'מספר קומות', unit: 'n', min: S.floors[0], max: S.floors[2], integer: true }, { key: 'floorH', label: 'גובה קומה', unit: 'm', min: 2600, max: 5000 },
  ];
  return {
    kind: houseKind(style), label, category: 'urban', sub: 'בתים ובניינים שכנים', geom: 'point', layer: 'built', material: style === 'stone' ? 'stone' : 'plaster', footprint: 'rect', solid: true,
    color: c.wall, color2: ROOFED.has(style) ? c.roof : c.wall2, params: { w: S.w[1], d: S.d[1], floors: S.floors[1], floorH: S.floorH, look: 0, mirror: 0, shops: 0, cover: 0 }, fields,
    desc, kw: `${kw} שכנים סביבה בניין בית שכונה`, note: NOTE,
  };
};

export const TOWN_LIBRARY: LibItem[] = [
  house('modern', 'בית מודרני', 'בית פרטי מודרני: קופסאות לבנות זו על זו, חלונות גדולים, אבן ועץ וגג שטוח.', 'וילה מודרנית קוביות פרטי'),
  house('tiled', 'בית עם גג רעפים', 'בית פרטי עם גג רעפים, מרפסת כניסה, תריסי עץ וארובה.', 'וילה רעפים פרטי קוטג׳'),
  house('stone', 'בית אבן עם קשתות', 'בית אבן עם חלונות מקושתים, אכסדרה ומרפסת גג.', 'אבן ירושלמית קשתות ים תיכוני'),
  house('row', 'בתים טוריים', 'שורת בתים צמודים, לכל אחד כניסה משלו. מספר היחידות לפי הרוחב.', 'טוריים קוטג׳ים צמודי קרקע דו משפחתי'),
  house('farm', 'בית כפרי', 'בית נמוך וארוך עם גג רעפים ומרפסת עץ לכל אורכו.', 'כפרי מושב חווה צימר'),
  house('flats', 'בניין דירות', 'בניין מגורים עם מרפסות, קומת כניסה מחופה אבן ודודי שמש על הגג. אפשר להוסיף חנויות בקומת הקרקע.', 'דירות קומות משותף שיכון'),
  house('tower', 'מגדל מגורים', 'מגדל עם מרפסות זכוכית בפינות.', 'מגדל גורד שחקים קומות'),
];
