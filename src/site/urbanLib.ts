// 6.0: urban planning items: streets with sidewalks, shared lanes, crossings, building masses with floors and
// land-use zones (residential, commercial, public, open space, roads). Concept planning only: sizes are editable
// starting values and the zone colours follow common plan conventions loosely; nothing here is a statutory plan,
// a code check or an engineering approval.

import type { LibItem, ParamDef, SPart } from './library';

const m = (label: string, key: string, min = 0, max?: number): ParamDef => ({ key, label, unit: 'm', min, max });
const n = (label: string, key: string, min = 1, max = 40): ParamDef => ({ key, label, unit: 'n', min, max, integer: true });

/** Land uses: kind, label, plan colour. */
export const ZONING_USES: { kind: string; label: string; color: string; short: string }[] = [
  { kind: 'zone-res', label: 'מגורים', short: 'מגורים', color: '#f2d260' },
  { kind: 'zone-com', label: 'מסחר ותעסוקה', short: 'מסחר', color: '#b693d8' },
  { kind: 'zone-mixed', label: 'שימושים מעורבים (מגורים ומסחר)', short: 'מעורב', color: '#e9a15f' },
  { kind: 'zone-public', label: 'מבנים ומוסדות ציבור', short: 'ציבור', color: '#b88958' },
  { kind: 'zone-open', label: 'שטח ציבורי פתוח (שצ״פ)', short: 'שצ״פ', color: '#8cc56b' },
  { kind: 'zone-road', label: 'דרך / רחוב', short: 'דרך', color: '#e2786b' },
];
export const isZoning = (kind: string) => kind.startsWith('zone-');
export const USE_OF = new Map(ZONING_USES.map((u) => [u.kind, u]));

const zone = (u: (typeof ZONING_USES)[number]): LibItem => ({
  kind: u.kind, label: `ייעוד: ${u.label}`, category: 'urban', sub: 'ייעודי קרקע', geom: 'area', layer: 'zones', material: 'none', color: u.color,
  params: {}, fields: [], solid: false, kw: `ייעוד קרקע תב״ע ${u.label} ${u.short} אזור`,
  desc: `שטח בייעוד ${u.label}. נספר בטבלת הייעודים והשטחים. תכנון רעיוני בלבד.`,
});

/** Zebra crossing: white stripes across the width (w along the road, d across it). */
function crossing(p: (k: string) => number): SPart[] {
  const w = p('w'), d = p('d'), out: SPart[] = [];
  const k = Math.max(1, Math.floor(w / 1000));
  for (let i = 0; i < k; i++) {
    const x0 = -w / 2 + (w - k * 1000 + 500) / 2 + i * 1000;
    out.push({ t: 'box', x0, y0: -d / 2, x1: x0 + 500, y1: d / 2, z0: 0, z1: 12, c: 'white' });
  }
  return out;
}

export const URBAN_LIBRARY: LibItem[] = [
  {
    kind: 'road', label: 'רחוב עם מדרכות', category: 'urban', sub: 'רחובות', geom: 'line', layer: 'hardscape', material: 'concrete', color: '#595856', finish: 'asphalt',
    params: { width: 7000, sidewalk: 2500, curbH: 150, lanes: 2, park: 0, kerb: 0, paving: 0 },
    fields: [m('רוחב המיסעה', 'width', 2500, 40000), m('רוחב מדרכה (בכל צד)', 'sidewalk', 0, 10000), m('גובה אבן השפה', 'curbH', 0, 300), n('מספר נתיבים', 'lanes', 1, 8)],
    desc: 'רחוב: מיסעת אספלט עם סימון נתיבים, אבני שפה ומדרכות בשני הצדדים. ציירי את ציר הרחוב. רחובות שנפגשים מתחברים לצומת עם פינות מעוגלות.', kw: 'רחוב כביש דרך מדרכה מיסעה נתיבים', solid: true,
  },
  {
    kind: 'street-shared', label: 'סמטה / רחוב משולב', category: 'urban', sub: 'רחובות', geom: 'line', layer: 'hardscape', material: 'paving', finish: 'pavers',
    params: { width: 5000, thick: 100 }, fields: [m('רוחב', 'width', 1500, 20000), m('עובי הריצוף', 'thick', 0)],
    desc: 'רחוב מרוצף ללא מדרכות, משותף להולכי רגל ולרכב איטי.', kw: 'סמטה רחוב משולב מרוצף הולכי רגל', solid: true, surface: true,
  },
  {
    kind: 'roundabout', label: 'כיכר תנועה', category: 'urban', sub: 'רחובות', geom: 'point', layer: 'hardscape', material: 'concrete', color: '#595856', finish: 'asphalt', footprint: 'circle',
    params: { dia: 24000, island: 10000, sidewalk: 2500, curbH: 150, kerb: 0, paving: 0, cover: 0 },
    fields: [m('קוטר המיסעה', 'dia', 10000, 80000), m('קוטר האי שבמרכז (0 = רחבת סיבוב)', 'island', 0, 60000), m('רוחב מדרכה', 'sidewalk', 0, 10000), m('גובה אבן השפה', 'curbH', 0, 300)],
    desc: 'כיכר עם אי במרכז. רחובות שהקצה שלהם נוגע בה מתחברים אליה. בלי אי זו רחבת סיבוב בסוף רחוב.', kw: 'כיכר מעגל תנועה סיבוב צומת רחבת סיבוב', solid: true,
  },
  {
    kind: 'curb-ramp', label: 'הנמכת מדרכה', category: 'urban', sub: 'רחובות', geom: 'point', layer: 'hardscape', material: 'paving', color: '#c9c2b2', footprint: 'rect',
    params: { w: 3500, d: 1500 }, fields: [m('רוחב', 'w', 900, 12000)],
    desc: 'מקום שבו אבן השפה מונמכת: כניסת רכב לחניה או מעבר לעגלות. מניחים על המדרכה ליד המיסעה. במעבר חצייה ההנמכה נוצרת לבד.', kw: 'הנמכה מדרכה אבן שפה כניסה לחניה רמפה נגישות', solid: true,
  },
  {
    kind: 'crosswalk', label: 'מעבר חצייה', category: 'urban', sub: 'רחובות', geom: 'point', layer: 'hardscape', material: 'paving', color: '#f4f4f0', footprint: 'rect',
    params: { w: 6000, d: 3000 }, fields: [m('אורך (לרוחב הכביש)', 'w', 2000), m('רוחב', 'd', 1500)],
    desc: 'פסי מעבר חצייה. על רחוב הוא מסתדר לבד: לרוחב המיסעה, מאבן שפה לאבן שפה, עם הנמכת מדרכה בשני הצדדים.', kw: 'מעבר חציה זברה', solid: true, parts: crossing,
  },
  {
    kind: 'massing', label: 'מסת בינוי (בניין)', category: 'urban', sub: 'בינוי', geom: 'area', layer: 'built', material: 'plaster', color: '#ebe5d9',
    params: { floors: 4, floorH: 3200, unitSize: 100 },
    fields: [n('מספר קומות', 'floors', 1, 80), m('גובה קומה', 'floorH', 2400, 8000), { key: 'unitSize', label: 'שטח ממוצע ליחידת דיור (מ״ר, 0 = לא מגורים)', unit: 'n', min: 0, max: 2000 }],
    desc: 'נפח בניין בקומות להמחשת בינוי: שטח בנוי, גובה ויחידות דיור משוערות. אינו תכנון של הבניין עצמו.', kw: 'בניין מסה בינוי קומות מגורים מגדל', solid: true,
  },
  ...ZONING_USES.map(zone),
];
