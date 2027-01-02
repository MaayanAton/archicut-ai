// Version 6.1 library items: kinds that the detailed designs needed and the catalogue did not have: standing lamps that
// give light, plant pots, a fire table, a bistro set, a patio heater, a planted corner, chairs for children. Each has its
// own simple shape too, so it can be used without a design, like every other item.

import type { FurnItem, Part, PartColor } from './furniture';
import { IN_A_POT, potOption } from './plants61';

const box = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, c: PartColor = 1): Part => ({ t: 'box', x0, y0, x1, y1, z0, z1, c });
const bc = (cx: number, cy: number, w: number, d: number, z0: number, z1: number, c: PartColor = 1): Part => box(cx - w / 2, cy - d / 2, cx + w / 2, cy + d / 2, z0, z1, c);
const cyl = (cx: number, cy: number, r: number, z0: number, z1: number, c: PartColor = 1): Part => ({ t: 'cyl', cx, cy, r, z0, z1, c });
const ring = (rx: number, ry: number, n = 28): [number, number][] => Array.from({ length: n }, (_, i) => [rx * Math.cos((i * 2 * Math.PI) / n), ry * Math.sin((i * 2 * Math.PI) / n)]);
/** Discs one above the other, their radius following the height: pots, shades, crowns of leaves. */
const turned = (cx: number, cy: number, z0: number, z1: number, r: (t: number) => number, n: number, c: PartColor): Part[] =>
  Array.from({ length: n }, (_, i) => cyl(cx, cy, r((i + 0.5) / n), z0 + ((z1 - z0) * i) / n, z0 + ((z1 - z0) * (i + 1)) / n, c));

const I = (kind: string, label: string, cat: FurnItem['cat'], sub: string, keywords: string, [w, d, h]: [number, number, number], [color, color2, color3]: [string, string, string?], material: string, mats: (string | null)[], slots: string[], parts: FurnItem['parts'], ex: Partial<FurnItem> = {}): FurnItem =>
  ({ kind, label, cat, sub, keywords, w, d, h, elev: 0, color, color2, ...(color3 ? { color3 } : {}), material, mats, slots, parts, v4: true, v6: true, mount: 'floor', ...ex });

const chair = (cx: number, front: 1 | -1, y: number, w: number, d: number, h: number): Part[] => [
  ...[-1, 1].flatMap((sx) => [-1, 1].map((sy) => bc(cx + (sx * (w - 30)) / 2, y + (sy * (d - 30)) / 2, 22, 22, 0, sy === front ? h : h * 0.52, 2))),
  bc(cx, y, w, d, h * 0.52, h * 0.52 + 22, 1), bc(cx, y + front * (d / 2 - 12), w, 22, h * 0.72, h, 1)];

export const FURNITURE61: FurnItem[] = [
  I('lamp-floor', 'מנורה עומדת', 'lighting', 'תאורה ניידת', 'מנורה עומדת רצפה אהיל קריאה סלון', [450, 450, 1600], ['#f2ece0', '#2f3134'], 'linen', ['linen', 'steel-black'], ['אהיל', 'רגל'],
    (w, _d, h) => [cyl(0, 0, w * 0.34, 0, 25, 2), cyl(0, 0, 12, 25, h * 0.8, 2), ...turned(0, 0, h * 0.8, h, (t) => (w / 2) * (1 - 0.16 * t), 3, 1), cyl(0, 0, w * 0.2, h * 0.86, h * 0.88, 'lamp')],
    { rooms: ['living', 'bedroom', 'office', 'any'], light: { type: 'point', z: 1380, power: 0.55 } }),
  I('planter', 'עציץ גדול (כלי)', 'decor', 'צמחים', 'עציץ כלי אדנית אגרטל רצפה צמח שתיל', [420, 420, 900], ['#e9e6df', '#5e8f4e', '#6b4f36'], 'ceramic', ['ceramic-white', null, null], ['כלי', 'צמח', 'אדמה'],
    (w, d, h) => { const p = Math.min(h * 0.5, 460), r = Math.min(w, d) / 2; return [...turned(0, 0, 0, p, (t) => r * (0.7 + 0.22 * t), 4, 1), cyl(0, 0, r * 0.84, p - 1, p + 2, 3), ...turned(0, 0, p, h, (t) => r * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, 0.25 + t * 0.75))), 5, 2)]; },
    { rooms: ['living', 'hall', 'any'], opts: [potOption('leaves', IN_A_POT)] }),
  I('chair-kids', 'כיסא לילדים', 'bedroom', 'חדר ילדים', 'כיסא ילדים קטן ספסל', [340, 340, 560], ['#e8c46a', '#d9b98c'], 'wood', ['fw-maple', 'fw-maple'], ['מושב', 'רגליים'],
    (w, d, h) => chair(0, 1, 0, w, d, h), { rooms: ['kids'] }),
  I('bistro-set', 'פינת בראנץ׳: שולחן ושני כיסאות', 'outdoor', 'ריהוט גן', 'שולחן בית קפה מרפסת בראנץ זוג כיסאות ביסטרו קפה', [620, 1750, 900], ['#3f5b52', '#3a3f45'], 'metal', ['black-matte', 'black-matte'], ['משטח ומושבים', 'רגליים'],
    (w, d, h) => { const r = Math.min(w, d * 0.36) / 2, cd = Math.min(420, d * 0.25), cw = Math.min(w, 420), t = Math.min(h * 0.84, 740); return [cyl(0, 0, r, t - 22, t, 1), cyl(0, 0, 22, 20, t - 22, 2), cyl(0, 0, r * 0.62, 0, 20, 2), ...chair(0, 1, d / 2 - cd / 2, cw, cd, h), ...chair(0, -1, -d / 2 + cd / 2, cw, cd, h)]; },
    { rooms: ['any'] }),
  I('fire-table', 'שולחן אש לגינה', 'outdoor', 'ריהוט גן', 'שולחן אש מדורה גז קמין חוץ חימום', [1100, 1100, 620], ['#6b6259', '#3a3f45'], 'stone', ['sl-granite-gray', 'black-matte'], ['משטח', 'בסיס'],
    (w, d, h) => [{ t: 'poly', pts: [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], holes: [ring(w * 0.2, d * 0.2)], z0: h - 40, z1: h, c: 1 }, bc(0, 0, w * 0.82, d * 0.82, 0, h - 40, 2), cyl(0, 0, Math.min(w, d) * 0.19, h - 40, h - 12, 'soil')], { rooms: ['any'], note: 'להמחשה בלבד. מתקן גז בפועל מתכננים ומתקינים עם בעלי מקצוע מורשים.' }),
  I('patio-heater', 'מחמם חוץ עומד', 'outdoor', 'ריהוט גן', 'מחמם פטרייה גינה מרפסת חימום גז', [820, 820, 2200], ['#c9ced2', '#8e959c'], 'metal', ['nickel-brushed', 'nickel-brushed'], ['גוף', 'עמוד'],
    (w, d, h) => { const r = Math.min(w, d) / 2; return [cyl(0, 0, r * 0.55, 0, h * 0.34, 1), cyl(0, 0, 32, h * 0.34, h * 0.82, 2), cyl(0, 0, r * 0.24, h * 0.82, h * 0.94, 2), ...turned(0, 0, h * 0.94, h, (t) => r * (1 - 0.8 * t), 3, 1)]; }, { rooms: ['any'], note: 'להמחשה בלבד. מתקן גז בפועל מתכננים ומתקינים עם בעלי מקצוע מורשים.' }),
  I('garden-corner', 'פינת גן עם ספסל ועציצים', 'outdoor', 'ריהוט גן', 'ספסל עציצים פינת ישיבה גינה חצר', [1500, 650, 900], ['#9a7a55', '#b5654a', '#5e8f4e'], 'wood', ['fw-teak', null, null], ['עץ', 'עציצים', 'צמחים'],
    (w, d, h) => { const b = w * 0.62; return [bc(-w / 2 + b / 2, 0, b, Math.min(d, 420), 400, 450, 1), ...[-1, 1].map((s) => bc(-w / 2 + b / 2 + (s * (b - 90)) / 2, 0, 60, Math.min(d, 380), 0, 400, 1)), ...turned(w / 2 - w * 0.16, 0, 0, 330, (t) => w * 0.11 * (0.8 + 0.3 * t), 3, 2), ...turned(w / 2 - w * 0.16, 0, 330, h, (t) => w * 0.16 * Math.sin(Math.PI * (0.2 + 0.7 * t)), 4, 3)]; },
    { rooms: ['any'] }),
];
