// Metres in the interface, millimetres in the engine. Conversions never round the stored value.

import { fmt } from '../geometry/vec';

/**
 * Parses a length typed in metres and returns millimetres, exactly as typed:
 * "12.345" -> 12345 (no 12344.999… from floating point). Accepts a comma as decimal separator.
 * Empty -> null. Anything else -> 'invalid'.
 */
export function parseMetersToMm(s: string): number | null | 'invalid' {
  const t = s.trim().replace(',', '.').replace(/^\+/, '');
  if (t === '') return null;
  const m = t.match(/^(-?)(\d*)(?:\.(\d*))?$/);
  if (!m || (m[2] === '' && (m[3] ?? '') === '')) return 'invalid';
  const sign = m[1] ? -1 : 1;
  const int = m[2] || '0';
  const frac = (m[3] ?? '').padEnd(3, '0');
  // Shift the decimal point three places in the string, then parse once.
  const mmStr = `${int}${frac.slice(0, 3)}${frac.length > 3 ? '.' + frac.slice(3) : ''}`;
  const v = Number(mmStr);
  return Number.isFinite(v) ? sign * v : 'invalid';
}

/** Millimetres shown as metres for display only, e.g. 12345 -> "12.35". */
export const mToStr = (mm: number, digits = 2) => fmt(mm / 1000, digits);

/** Length label: "12.35 מ׳". */
export const fmtM = (mm: number, digits = 2) => `${mToStr(mm, digits)} מ׳`;

/** Area label from mm²: "123.45 מ״ר". */
export const fmtArea = (mm2: number, digits = 2) => `${fmt(mm2 / 1e6, digits)} מ״ר`;

/** Level label in the usual architectural form: +1.20, ±0.00, -0.45 (metres). */
export function fmtLevel(mm: number) {
  const v = Number((mm / 1000).toFixed(2));
  if (v === 0) return '±0.00';
  return `${v > 0 ? '+' : '-'}${Math.abs(v).toFixed(2)}`;
}

/** Editable text of a millimetre value in metres, up to 4 decimals (0.1 mm), without trailing zeros. */
export function mmToMetersText(mm: number | null) {
  if (mm === null || !Number.isFinite(mm)) return '';
  return String(Number((mm / 1000).toFixed(4)));
}

export const fmtSlope = (ratio: number) => {
  if (!Number.isFinite(ratio)) return '—';
  const pct = ratio * 100;
  const oneIn = Math.abs(ratio) > 1e-9 ? ` (1:${fmt(1 / Math.abs(ratio), 1)})` : '';
  return `${fmt(pct, 2)}%${oneIn}`;
};

// ---------------------------------------------------------------- 6.1: metres or centimetres

/** Unit in which a project's lengths are typed and written. Heights (levels) stay in metres, as is usual. */
export type Units = 'm' | 'cm';
export const UNIT_LABEL: Record<Units, string> = { m: 'מ׳', cm: 'ס״מ' };

/** Decimal places from a typed unit to millimetres. Longer words first, so that "מ״מ" is not read as "מ". */
const UNIT_WORDS: [RegExp, number][] = [
  [/^(?:mm|מ[״"”'׳]*מ|מילימטרים|מילימטר|מ[״"”])/i, 0],
  [/^(?:cm|c|ס[״"”'׳]*מ|סנטימטרים|סנטימטר|סנטים|סנטי|ס[״"”'׳]*)/i, 1],
  [/^(?:m|מטרים|מטר|מ[׳']?)/i, 3],
];

/**
 * A typed length in millimetres, exactly as typed. A number alone is in the given unit; a unit written after it wins:
 * "2.5" (metres), "250" (centimetres), "250 ס״מ", "2.5m", "1200 מ״מ", "2 מ׳ 35 ס״מ".
 * Empty -> null. Anything else -> 'invalid'.
 */
export function parseLength(s: string, units: Units = 'm'): number | null | 'invalid' {
  let t = s.trim().replace(/[\u200e\u200f\u202a-\u202e]/g, '').replace(/,/g, '.');
  if (t === '') return null;
  let total = 0, parts = 0, neg = false;
  while (t) {
    const m = t.match(/^([+-]?)(\d*)(?:\.(\d*))?/)!;
    if (m[2] === '' && (m[3] ?? '') === '') return 'invalid';
    if (m[1] && parts) return 'invalid';
    neg ||= m[1] === '-';
    t = t.slice(m[0].length).trimStart();
    let places = units === 'm' ? 3 : 1, named = false;
    for (const [re, k] of UNIT_WORDS) { const u = t.match(re); if (u) { places = k; named = true; t = t.slice(u[0].length).trimStart(); break; } }
    if (t && !named) return 'invalid';
    // Shift the decimal point in the string, then parse once: no 12344.999… from floating point.
    const frac = (m[3] ?? '').padEnd(places, '0');
    const v = Number(`${m[2] || '0'}${frac.slice(0, places)}${frac.length > places ? `.${frac.slice(places)}` : ''}`);
    if (!Number.isFinite(v)) return 'invalid';
    total += v;
    if (++parts > 3) return 'invalid';
  }
  return neg ? -total : total;
}

/** Editable text of a length in the unit, without trailing zeros and without the unit's name. */
export const lengthText = (mm: number | null, units: Units) => (units === 'm' ? mmToMetersText(mm) : mm === null || !Number.isFinite(mm) ? '' : String(Number((mm / 10).toFixed(3))));

/** A dimension as written in drawings: metres with two decimals ("3.45"), or centimetres ("345", "12.5"). */
export const dimText = (mm: number, units: Units = 'm', digits = 2) => (units === 'm' ? mToStr(mm, digits) : fmt(mm / 10, 1));

/** A length with its unit: "3.45 מ׳", "345 ס״מ". */
export const fmtLenU = (mm: number, units: Units = 'm', digits = 2) => `${dimText(mm, units, digits)} ${UNIT_LABEL[units]}`;
