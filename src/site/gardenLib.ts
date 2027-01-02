// 6.1: garden furniture and ornaments of the site library. Some are the detailed designs of the house library, so the same
// sofa can stand in the living room's terrace or in the garden; the others have shapes of their own (town/garden.ts). The
// solids here are what the plan, the sections and the tables show; default sizes are common, editable starting values.

import { designById, designParts, designSize } from '../library/designs';
import type { LibItem, ParamDef, SPart, Slot } from './library';

const m = (label: string, key: string, min = 0, max?: number): ParamDef => ({ key, label, unit: 'm', min, max });
const WDH = [m('אורך', 'w', 100), m('עומק', 'd', 50), m('גובה', 'h', 50)];
const B = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, c: Slot = 1): SPart => ({ t: 'box', x0, y0, x1, y1, z0, z1, c });
const BC = (cx: number, cy: number, w: number, d: number, z0: number, z1: number, c: Slot = 1): SPart => B(cx - w / 2, cy - d / 2, cx + w / 2, cy + d / 2, z0, z1, c);
const CY = (x: number, y: number, r: number, z0: number, z1: number, c: Slot = 1): SPart => ({ t: 'cyl', x, y, r, z0, z1, c });
const SL = (x0: number, x1: number, y0: number, y1: number, b0: number, b1: number, t0: number, t1: number, c: Slot = 1): SPart => ({ t: 'slice', x0, x1, y0, y1, b0, b1, t0, t1, c });
const EL = (x: number, y: number, r: number, rz: number, zc: number, c: Slot = 1): SPart => ({ t: 'ell', x, y, r, rz, zc, c });

type Def = Omit<LibItem, 'solid' | 'geom' | 'footprint'> & Partial<Pick<LibItem, 'geom' | 'footprint' | 'solid'>>;
const item = (d: Def): LibItem => ({ solid: true, geom: 'point', ...(d.geom === 'line' ? {} : { footprint: 'rect' as const }), ...d });

/** An item of the house library that stands in the garden, with the design it shows. */
const fromHouse = (kind: string, design: string, label: string, desc: string, kw: string): LibItem => {
  const x = designById(design)!, size = designSize(x), c = x.slots.map((s) => s.color);
  return item({
    kind, label, category: 'furniture', sub: 'ריהוט גן', layer: 'furniture', material: x.slots[0].family === 'wood' ? 'wood' : x.slots[0].family === 'stone' ? 'stone' : 'metal', color: c[0], color2: c[1] ?? c[0], params: { ...size }, fields: WDH, desc, kw: `${kw} ריהוט גן מרפסת חצר`, design,
    parts: (p) => designParts(x, p('w'), p('d'), p('h')).flatMap((q): SPart[] => (q.t === 'poly' ? [{ t: 'poly', pts: q.pts, z0: q.z0, z1: q.z1, c: q.c === 1 || q.c === 2 ? q.c : (c[2] as `#${string}`) ?? 2 }] : [])),
  });
};

export const GARDEN_LIBRARY: LibItem[] = [
  fromHouse('garden-corner', 'garden-corner', 'פינת ישיבה עם כריות', 'ספה פינתית נמוכה לגינה, עם כריות מושב וגב.', 'ספה פינתית סלון גן ישיבה'),
  fromHouse('garden-sofa', 'garden-sofa-steel', 'ספת גן', 'ספה במסגרת מתכת עם כריות.', 'ספה ישיבה כריות'),
  fromHouse('garden-armchair', 'garden-chair-steel', 'כורסת גן', 'כורסה במסגרת מתכת עם כרית.', 'כורסה כיסא ישיבה'),
  fromHouse('garden-table', 'garden-table-steel', 'שולחן אוכל לגינה', 'שולחן מתכת לאירוח בחוץ.', 'שולחן אוכל אירוח'),
  fromHouse('bistro-set', 'bistro-set', 'שולחן קטן ושני כיסאות', 'פינת קפה לזוג: שולחן עגול ושני כיסאות מתקפלים.', 'ביסטרו בית קפה זוג בראנץ׳'),
  fromHouse('sun-lounger', 'lounger-wicker', 'מיטת שיזוף קלועה', 'מיטת שיזוף קלועה עם משענת.', 'שיזוף בריכה נוח ראטן קש'),
  fromHouse('fire-table', 'fire-table', 'שולחן אש', 'שולחן נמוך עם אח גז במרכזו.', 'מדורה אש חימום גז'),
  fromHouse('patio-heater', 'heater-tower', 'מחמם חוץ', 'מחמם גז גבוה לערבי חורף.', 'חימום תנור גז פטרייה'),
  item({ kind: 'hammock', label: 'ערסל על מעמד', category: 'leisure', sub: 'פנאי', layer: 'leisure', material: 'wood', color2: '#d9c7a3', params: { w: 3200, d: 1200, h: 1300 }, fields: WDH, desc: 'ערסל בד על מעמד עץ, בלי צורך בעצים.', kw: 'ערסל נדנוד מנוחה גינה', parts: (p) => { const w = p('w'), d = p('d'), h = p('h'); return [BC(-w * 0.25, 0, 90, d, 0, 80), BC(w * 0.25, 0, 90, d, 0, 80), SL(-w / 2, -w / 4, -45, 45, h - 120, 60, h, 180), BC(0, 0, w / 2, 90, 60, 180), SL(w / 4, w / 2, -45, 45, 60, h - 120, 180, h), SL(-w / 2 + 380, 0, -d * 0.4, d * 0.4, h * 0.62, h * 0.3, h * 0.66, h * 0.34, 2), SL(0, w / 2 - 380, -d * 0.4, d * 0.4, h * 0.3, h * 0.62, h * 0.34, h * 0.66, 2)]; } }),
  item({ kind: 'swing-bench', label: 'נדנדת גן עם גגון', category: 'leisure', sub: 'פנאי', layer: 'leisure', material: 'wood', color2: '#d8d2c2', params: { w: 2100, d: 1350, h: 2050 }, fields: WDH, desc: 'ספסל מתנדנד לשניים על שרשראות, עם גגון בד.', kw: 'נדנדה ספסל זוגית גינה גגון', parts: (p) => { const w = p('w'), d = p('d'), h = p('h'), X = w / 2 - 50, sw = w - 360; return [...[-1, 1].flatMap((s) => [BC(s * X, -d / 2 + 50, 70, 90, 0, h - 190), BC(s * X, d / 2 - 50, 70, 90, 0, h - 190)]), BC(0, 0, w, d * 0.92, h - 190, h - 20, 2), BC(0, 0, sw, Math.min(620, d * 0.5), 400, 440), BC(0, Math.min(620, d * 0.5) / 2 + 30, sw, 60, 500, 950)]; } }),
  item({ kind: 'garden-shed', label: 'מחסן גינה', category: 'built', sub: 'מבני גינה', layer: 'built', material: 'wood', color2: '#5a5f63', params: { w: 2600, d: 2000, h: 2500 }, fields: WDH, desc: 'מחסן עץ לכלי גינה, עם דלת, חלון וגג משופע.', kw: 'מחסן צריף כלים סככה בקתה', parts: (p) => { const w = p('w'), d = p('d'), h = p('h'), wall = h - Math.min(620, w * 0.26); return [BC(0, 0, w, d, 0, wall), SL(-w / 2 - 140, 0, -d / 2 - 140, d / 2 + 140, wall - 100, h - 40, wall - 20, h, 2), SL(0, w / 2 + 140, -d / 2 - 140, d / 2 + 140, h - 40, wall - 100, h, wall - 20, 2)]; } }),
  item({ kind: 'veg-bed', label: 'ערוגת ירק מעץ', category: 'plants', sub: 'שיחים וצמחים', layer: 'plants', material: 'wood', color2: '#5f8f47', params: { w: 2400, d: 1000, h: 400 }, fields: WDH, desc: 'ערוגה מוגבהת מקורות עץ, עם שורות ירקות ותמיכות לעגבניות.', kw: 'ירקות ערוגה עגבניות חסה תבלינים גן ירק', parts: (p) => { const w = p('w'), d = p('d'), h = p('h'), n = Math.max(2, Math.round((w - 200) / 430)), rows = Math.max(1, Math.round((d - 260) / 340)); return [BC(0, 0, w, d, 0, h - 60), ...[[-1, 0], [1, 0], [0, -1], [0, 1]].map(([x, y]) => (x ? BC((x * (w - 45)) / 2, 0, 45, d, h - 60, h) : BC(0, (y * (d - 45)) / 2, w, 45, h - 60, h))), ...Array.from({ length: rows * n }, (_, i): SPart => { const r = Math.floor(i / n), c = i % n, back = r === rows - 1, q = back ? 190 : 150; return EL(-w / 2 + 140 + ((w - 280) * (c + 0.5)) / n, -d / 2 + 180 + ((d - 360) * (rows === 1 ? 0.5 : r / (rows - 1))), q, back ? 420 : 110, h - 60 + (back ? 400 : 100), 'foliage'); })]; } }),
  item({ kind: 'urn', label: 'כד חרס גדול', category: 'furniture', sub: 'פריטי נוי', layer: 'furniture', material: 'stone', color: '#b5714f', footprint: 'circle', params: { dia: 700, h: 950 }, fields: [m('קוטר', 'dia', 150), m('גובה', 'h', 150)], desc: 'כד חרס ים־תיכוני, לקישוט גינה, מרפסת או כניסה.', kw: 'כד אמפורה חרס נוי קישוט פיתוס', parts: (p) => { const r = p('dia') / 2, h = p('h'); return [CY(0, 0, r * 0.7, 0, h * 0.15), CY(0, 0, r, h * 0.15, h * 0.72), CY(0, 0, r * 0.68, h * 0.72, h)]; } }),
  item({ kind: 'rock', label: 'סלע נוי', category: 'plants', sub: 'שיחים וצמחים', layer: 'plants', material: 'stone', color: '#a79f90', footprint: 'circle', params: { dia: 1000, h: 600 }, fields: [m('קוטר', 'dia', 150), m('גובה', 'h', 80)], desc: 'סלע טבעי לגינה, לבד או בקבוצה.', kw: 'סלע אבן בולדר גן סלעים', parts: (p) => [EL(0, 0, p('dia') / 2, p('h') * 0.62, p('h') * 0.38)] }),
  item({ kind: 'string-lights', label: 'שרשרת נורות', category: 'furniture', sub: 'תאורה', geom: 'line', layer: 'furniture', material: 'metal', color: '#3a3d41', params: { h: 2900 }, fields: [m('גובה', 'h', 1500)], desc: 'נורות על כבל בין עמודים: עמוד בכל נקודה של הקו.', kw: 'נורות שרשרת תאורה גינה ערב פסטון' }),
  item({ kind: 'light-spike', label: 'ספוט לעץ או לקיר', category: 'furniture', sub: 'תאורה', layer: 'furniture', material: 'metal', color: '#2c2e31', footprint: 'rect', params: { h: 300, tilt: 60, cone: 30 }, fields: [m('גובה', 'h', 80, 2000)], desc: 'ספוט קטן על יתד, שמאיר מלמטה עץ, שיח גבוה או קיר. מכוונים אותו בלחיצה אחת אל העץ הקרוב.', kw: 'תאורה ספוט זרקור הארה עץ גינה לילה לד', parts: (p) => [CY(0, 0, 9, 0, p('h') - 30), CY(0, 0, 46, p('h') - 50, p('h') + 40)] }),
  item({ kind: 'light-ground', label: 'תאורה שקועה בקרקע', category: 'furniture', sub: 'תאורה', layer: 'furniture', material: 'metal', color: '#c2c6ca', footprint: 'circle', params: { dia: 180, h: 33, tilt: 0, cone: 30 }, fields: [m('קוטר', 'dia', 60, 600)], desc: 'גוף תאורה עגול בגובה הריצוף, שמאיר כלפי מעלה.', kw: 'תאורה שקועה ריצוף הארה מלמטה עץ קיר לד', parts: (p) => [CY(0, 0, p('dia') / 2, 0, p('h') - 3), CY(0, 0, p('dia') * 0.38, p('h') - 3, p('h'), 'lamp')] }),
  item({ kind: 'light-line', label: 'פס לד בריצוף', category: 'furniture', sub: 'תאורה', geom: 'line', layer: 'furniture', material: 'metal', color: '#aab0b5', params: { width: 40, h: 33 }, fields: [m('רוחב', 'width', 15, 300)], desc: 'פס אור דק בגובה הריצוף, לאורך שביל, דק או קו בריכה.', kw: 'לד פס אור תאורה שביל ריצוף קו תאורה שקועה' }),
];
