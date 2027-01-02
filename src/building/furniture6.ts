// Version 6.0 library items: the garden and the terrace (a sunken pool, a raised spa, sun loungers, garden sofas and
// tables, a parasol, planters, trees and a hedge). Like every item they are made of simple parts, so the plan symbol,
// the sections and the 3D view show the same shapes; the realistic 3D view draws them with detailed models.
// A pool's basin goes below the floor (negative heights): the ground around it is cut open in 3D.

import type { FurnItem, Part, PartColor } from './furniture';
import { IN_A_BOX, potOption } from './plants61';

const box = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, c: PartColor = 1): Part => ({ t: 'box', x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z0, z1, c });
const bc = (cx: number, cy: number, w: number, d: number, z0: number, z1: number, c: PartColor = 1): Part => box(cx - w / 2, cy - d / 2, cx + w / 2, cy + d / 2, z0, z1, c);
const cyl = (cx: number, cy: number, r: number, z0: number, z1: number, c: PartColor = 1): Part => ({ t: 'cyl', cx, cy, r, z0, z1, c });
const poly = (pts: [number, number][], z0: number, z1: number, c: PartColor = 1, holes?: [number, number][][]): Part => ({ t: 'poly', pts, z0, z1, c, ...(holes ? { holes } : {}) });
const circle = (r: number, n = 32, cx = 0, cy = 0): [number, number][] => Array.from({ length: n }, (_, i) => [cx + r * Math.cos((i * 2 * Math.PI) / n), cy + r * Math.sin((i * 2 * Math.PI) / n)] as [number, number]);
const rect = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

type Ex = Partial<FurnItem>;
const I = (kind: string, label: string, sub: string, keywords: string, [w, d, h]: [number, number, number], elev: number, [color, color2, color3]: [string, string, string?], material: string, parts: FurnItem['parts'], ex: Ex = {}): FurnItem =>
  ({ kind, label, cat: 'outdoor', sub, keywords, w, d, h, elev, color, color2, ...(color3 ? { color3 } : {}), material, parts, v4: true, v6: true, mount: 'floor', ...ex });

/** Depth of a pool's water below its coping, and of its basin, mm. */
export const POOL_WATER = 120;

/** Kinds whose parts go below the floor (the 3D ground is cut open around them). */
export const SUNKEN_KINDS = new Set(['pool-rect', 'pool-lap', 'pool-round']);

function poolRect(w: number, d: number, h: number, coping = 300): Part[] {
  const iw = w / 2 - coping, id = d / 2 - coping, wall = 200;
  return [
    // Coping (slot 2) around the water, at floor level.
    poly(rect(-w / 2, -d / 2, w / 2, d / 2), 0, 40, 2, [rect(-iw, -id, iw, id)]),
    // Basin walls and floor (slot 1, tiles), below the floor.
    poly(rect(-iw, -id, iw, id), -h, 0, 1, [rect(-iw + wall, -id + wall, iw - wall, id - wall)]),
    box(-iw + wall, -id + wall, iw - wall, id - wall, -h, -h + 150, 1),
    // Water surface.
    box(-iw + wall, -id + wall, iw - wall, id - wall, -POOL_WATER - 20, -POOL_WATER, 'water'),
    // Steps in one corner.
    ...[0, 1, 2].map((k) => box(-iw + wall, id - wall - 400 * (3 - k), -iw + wall + 1400, id - wall, -h + 150, -h + 150 + ((h - 150) * (k + 1)) / 4, 1)),
  ];
}

function poolRound(w: number, _d: number, h: number): Part[] {
  const r = w / 2, ri = r - 300, wall = 200;
  return [
    poly(circle(r, 40), 0, 40, 2, [circle(ri, 40)]),
    poly(circle(ri, 40), -h, 0, 1, [circle(ri - wall, 40)]),
    poly(circle(ri - wall, 40), -h, -h + 150, 1),
    poly(circle(ri - wall, 40), -POOL_WATER - 20, -POOL_WATER, 'water'),
  ];
}

function lounger(w: number, d: number, h: number): Part[] {
  const seat = h * 0.85;
  return [
    box(-w / 2, -d / 2 + 60, -w / 2 + 40, d / 2 - 60, 0, seat - 60, 2), box(w / 2 - 40, -d / 2 + 60, w / 2, d / 2 - 60, 0, seat - 60, 2),
    box(-w / 2, -d / 2 + 200, w / 2, d / 2 - 650, seat - 60, seat, 1),
    { t: 'slice', x0: -w / 2, x1: w / 2, y0: d / 2 - 650, y1: d / 2, b0: seat - 60, b1: seat - 60, t0: seat + 380, t1: seat + 380, c: 1 },
  ];
}

function gardenSofa(w: number, d: number, h: number, seats: number): Part[] {
  const arm = 160, seat = 420, back = 180;
  const out: Part[] = [box(-w / 2, -d / 2, w / 2, d / 2, 60, seat - 120, 2), box(-w / 2, d / 2 - back, w / 2, d / 2, 60, h, 2), box(-w / 2, -d / 2, -w / 2 + arm, d / 2, 60, h * 0.78, 2), box(w / 2 - arm, -d / 2, w / 2, d / 2, 60, h * 0.78, 2)];
  out.push(...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => bc((sx * (w - 80)) / 2, (sy * (d - 80)) / 2, 60, 60, 0, 60, 'dark')));
  const sw = (w - 2 * arm) / seats;
  for (let i = 0; i < seats; i++) out.push(box(-w / 2 + arm + i * sw + 8, -d / 2 + 40, -w / 2 + arm + (i + 1) * sw - 8, d / 2 - back, seat - 120, seat, 1));
  for (let i = 0; i < seats; i++) out.push(box(-w / 2 + arm + i * sw + 20, d / 2 - back - 140, -w / 2 + arm + (i + 1) * sw - 20, d / 2 - back, seat, h - 40, 1));
  return out;
}

function tree(w: number, h: number, kind: 'olive' | 'palm' | 'citrus'): Part[] {
  if (kind === 'palm') {
    const out: Part[] = [cyl(0, 0, 160, 0, h - 900, 2)];
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; out.push({ t: 'slice', x0: Math.min(0, Math.cos(a) * w * 0.48), x1: Math.max(0, Math.cos(a) * w * 0.48) + 1, y0: Math.sin(a) * w * 0.48 - 120, y1: Math.sin(a) * w * 0.48 + 120, b0: h - 900, b1: h - 1300, t0: h - 700, t1: h - 1100, c: 'leaf' }); }
    return out;
  }
  const trunkH = kind === 'olive' ? h * 0.38 : h * 0.3;
  const out: Part[] = [cyl(0, 0, kind === 'olive' ? 170 : 90, 0, trunkH + 200, 2)];
  const n = 5;
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; const r = (w / 2) * Math.sqrt(Math.max(0.08, 1 - (2 * t - 1) ** 2)); out.push(cyl(0, 0, r, trunkH + ((h - trunkH) * i) / n, trunkH + ((h - trunkH) * (i + 1)) / n, 'leaf')); }
  return out;
}

export const FURNITURE6: FurnItem[] = [
  I('pool-rect', 'בריכת שחייה מלבנית', 'בריכות ומים', 'בריכה בריכת שחייה מים גינה', [8000, 4000, 1500], 0, ['#5aa9c9', '#e9e3d6'], 'tile', (w, d, h) => poolRect(w, d, h), { mats: ['mosaic', 'travertine'], slots: ['אריחי אגן', 'קופינג (שפה)'], rooms: ['any'], note: 'הבריכה מוצגת להמחשה: האגן יורד מתחת לרצפה והקרקע נפתחת סביבו בתלת־ממד. אין זה תכנון הנדסי.' }),
  I('pool-lap', 'בריכה צרה וארוכה (בריכת שחייה למקצים)', 'בריכות ומים', 'בריכה צרה ארוכה שחייה', [12000, 2600, 1400], 0, ['#3f8fb3', '#d9d4ca'], 'tile', (w, d, h) => poolRect(w, d, h, 250), { mats: ['tile-concretelook', 'paving-stone'], slots: ['אריחי אגן', 'קופינג (שפה)'] }),
  I('pool-round', 'בריכה עגולה', 'בריכות ומים', 'בריכה עגולה', [4500, 4500, 1300], 0, ['#5aa9c9', '#e9e3d6'], 'tile', (w, d, h) => poolRound(w, d, h), { mats: ['mosaic', 'travertine'], slots: ['אריחי אגן', 'קופינג (שפה)'] }),
  // 6.1: kept for existing projects; the library offers the tubs of spa.ts instead.
  I('spa-round', 'ג׳קוזי חיצוני מוגבה', 'בריכות ומים', 'ג׳קוזי ספא אמבט חם', [2200, 2200, 900], 0, ['#6b4a33', '#5aa9c9'], 'deck-wood', (w, _d, h) => [poly(circle(w / 2, 32), 0, h, 1, [circle(w / 2 - 180, 32)]), poly(circle(w / 2 - 180, 32), 0, h - 200, 1), poly(circle(w / 2 - 180, 32), h - 200, h - 190, 'water')], { mats: ['fw-teak', null], slots: ['חיפוי', 'מים'], hidden: true }),
  I('sun-lounger', 'מיטת שיזוף', 'ריהוט גן', 'מיטת שיזוף שזלונג בריכה', [700, 1950, 380], 0, ['#f1ede4', '#9a7a55'], 'fabric', (w, d, h) => lounger(w, d, h), { mats: ['linen', 'fw-teak'], slots: ['מזרן', 'מסגרת'] }),
  I('garden-sofa', 'ספת גן תלת־מושבית', 'ריהוט גן', 'ספת גן מרפסת חוץ', [2200, 850, 700], 0, ['#e9e4da', '#5c5f63'], 'fabric', (w, d, h) => gardenSofa(w, d, h, 3), { mats: ['linen', 'aluminium'], slots: ['כריות', 'מסגרת'] }),
  I('garden-armchair', 'כורסת גן', 'ריהוט גן', 'כורסת גן מרפסת חוץ', [850, 850, 700], 0, ['#e9e4da', '#5c5f63'], 'fabric', (w, d, h) => gardenSofa(w, d, h, 1), { mats: ['linen', 'aluminium'], slots: ['כרית', 'מסגרת'] }),
  I('garden-table', 'שולחן אוכל לגינה', 'ריהוט גן', 'שולחן גן חוץ אוכל מרפסת', [2000, 950, 740], 0, ['#9a7a55', '#3a3f45'], 'wood', (w, d, h) => [box(-w / 2, -d / 2, w / 2, d / 2, h - 40, h, 1), ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => bc((sx * (w - 160)) / 2, (sy * (d - 160)) / 2, 60, 60, 0, h - 40, 2))], { mats: ['fw-teak', 'black-matte'], slots: ['משטח', 'רגליים'] }),
  I('parasol', 'שמשייה', 'ריהוט גן', 'שמשייה צל חוץ', [2700, 2700, 2500], 0, ['#ece6d8', '#6b6f74'], 'fabric', (w, _d, h) => [cyl(0, 0, 280, 0, 60, 2), cyl(0, 0, 25, 60, h, 2), ...[0, 1, 2, 3].map((k) => cyl(0, 0, (w / 2) * (1 - k / 4), h - 380 + k * 90, h - 380 + (k + 1) * 90, 1))], { mats: ['linen', 'aluminium'], slots: ['בד', 'עמוד'] }),
  I('planter-box', 'אדנית עם צמחים', 'צמחייה', 'אדנית עציץ צמחים', [1200, 450, 900], 0, ['#4a4d52', '#5b8f4a'], 'concrete', (w, d, h) => { const z = Math.min(500, h * 0.6); return [box(-w / 2, -d / 2, w / 2, d / 2, 0, z, 1), box(-w / 2 + 40, -d / 2 + 40, w / 2 - 40, d / 2 - 40, z, z + 20, 'soil'), ...[-0.3, 0, 0.3].map((k) => cyl(k * w, 0, d * 0.42, z + 20, h, 'leaf'))]; }, { mats: ['concrete', null], slots: ['אדנית', 'צמחים'], opts: [potOption('shrubs', IN_A_BOX)] }),
  I('tree-olive', 'עץ זית', 'צמחייה', 'עץ זית גינה', [3500, 3500, 4500], 0, ['#7d8a5a', '#6e5a44'], 'plant', (w, _d, h) => tree(w, h, 'olive'), { slots: ['עלווה', 'גזע'] }),
  I('tree-palm', 'עץ דקל', 'צמחייה', 'דקל תמר גינה', [4000, 4000, 7000], 0, ['#5d8a3e', '#8a7458'], 'plant', (w, _d, h) => tree(w, h, 'palm'), { slots: ['כפות', 'גזע'] }),
  I('tree-citrus', 'עץ הדר (לימון)', 'צמחייה', 'עץ לימון הדר תפוז', [2200, 2200, 3000], 0, ['#4f7f38', '#6e5a44'], 'plant', (w, _d, h) => tree(w, h, 'citrus'), { slots: ['עלווה', 'גזע'] }),
  I('hedge', 'גדר חיה', 'צמחייה', 'גדר חיה שיחים', [3000, 600, 1500], 0, ['#4f7a3a', '#3e6330'], 'plant', (w, d, h) => [box(-w / 2, -d / 2, w / 2, d / 2, 0, h, 1)], { slots: ['עלווה'] }),
  I('outdoor-lamp', 'פנס גן', 'תאורת חוץ', 'פנס גן תאורת חוץ עמוד', [250, 250, 900], 0, ['#2f3134', '#fff3c8'], 'steel-black', (_w, _d, h) => [cyl(0, 0, 90, 0, h - 220, 1), cyl(0, 0, 110, h - 220, h - 40, 'lamp'), cyl(0, 0, 125, h - 40, h, 1)], { light: { type: 'point', z: 750, power: 0.35 }, slots: ['גוף', 'אור'] }),
];
