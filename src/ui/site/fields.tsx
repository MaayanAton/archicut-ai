import { useEffect, useRef, useState } from 'react';
import { lengthText, parseLength, UNIT_LABEL } from '../../site/units';
import { parseNum } from '../common';
import { useUnits } from '../units';

interface Props {
  /** Value in millimetres. */
  value: number | null;
  onChange: (mm: number) => void;
  label?: string;
  unit?: string;
  min?: number;
  max?: number;
  ariaLabel?: string;
  placeholder?: string;
  /** 'm': a length, typed in the project's unit (metres or centimetres) or with a unit after it, stored in mm.
   *  'n': plain number. 'deg': degrees. */
  kind?: 'm' | 'n' | 'deg';
  integer?: boolean;
  allowNegative?: boolean;
  onFocus?: () => void;
}

/** Number field. Lengths are typed in metres or centimetres ("2.5", "250 ס״מ") and stored exactly in millimetres. */
export function MField({ value, onChange, label, unit, min, max, ariaLabel, placeholder, kind = 'm', integer, allowNegative = false, onFocus }: Props) {
  const units = useUnits((s) => s.units);
  const toText = (v: number | null) => (kind === 'm' ? lengthText(v, units) : v === null || !Number.isFinite(v) ? '' : String(Number(v.toFixed(4))));
  const [text, setText] = useState(toText(value));
  const [bad, setBad] = useState<string | null>(null);
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(toText(value)); }, [value, units]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = (t: string) => {
    const raw = kind === 'm' ? parseLength(t, units) : parseNum(t);
    if (raw === null) { setBad('שדה חובה'); return; }
    if (raw === 'invalid') { setBad('מספר לא תקין'); return; }
    let v = raw;
    if (integer && !Number.isInteger(v)) { setBad('מספר שלם בלבד'); return; }
    if (!allowNegative && v < 0 && (min === undefined || min >= 0)) { setBad('ערך שלילי אינו אפשרי'); return; }
    if (min !== undefined && v < min) { setBad(`מינימום ${kind === 'm' ? lengthText(min, units) : min}`); return; }
    if (max !== undefined && v > max) { setBad(`מקסימום ${kind === 'm' ? lengthText(max, units) : max}`); return; }
    setBad(null);
    if (kind === 'deg') v = ((v % 360) + 540) % 360 - 180;
    if (v !== value) onChange(v);
  };
  const u = unit ?? (kind === 'm' ? UNIT_LABEL[units] : kind === 'deg' ? '°' : undefined);
  const input = (
    <div className={u ? 'input-unit' : undefined}>
      <input className={`input numeric ${bad ? 'invalid' : ''}`} inputMode="decimal" value={text} aria-label={ariaLabel ?? label} placeholder={placeholder}
        aria-invalid={!!bad} title={bad ?? undefined}
        onFocus={() => { focused.current = true; onFocus?.(); }}
        onChange={(e) => { setText(e.target.value); commit(e.target.value); }}
        onBlur={() => { focused.current = false; setBad(null); setText(toText(value)); }} />
      {u && <span className="unit">{u}</span>}
    </div>
  );
  return (
    <label className="field">
      {label && <span>{label}</span>}
      {input}
      {bad && <span className="small" style={{ color: 'var(--danger)' }}>{bad}</span>}
    </label>
  );
}
