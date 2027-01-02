import { useState, type RefObject } from 'react';
import { parseLength, UNIT_LABEL } from '../../site/units';
import { useUnits } from '../units';

/** 6.1: an exact length for the next point of what is being drawn. Digits typed over the drawing land here. */
export function LengthEntry({ inputRef, onEnter, label = 'אורך הקטע הבא' }: { inputRef: RefObject<HTMLInputElement | null>; onEnter: (mm: number) => void; label?: string }) {
  const units = useUnits((s) => s.units);
  const [text, setText] = useState('');
  const mm = parseLength(text, units), bad = mm === 'invalid' || (typeof mm === 'number' && mm <= 0);
  return (
    <span className="length-entry">
      <span className="input-unit">
        <input ref={inputRef} className={`input numeric ${bad ? 'invalid' : ''}`} inputMode="decimal" value={text} aria-label={label} placeholder="אורך מדויק" title="הקלידי אורך ולחצי Enter: הנקודה הבאה תהיה בכיוון הסמן, במרחק הזה בדיוק"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key !== 'Enter' || typeof mm !== 'number' || bad) return; e.preventDefault(); e.stopPropagation(); onEnter(mm); setText(''); e.currentTarget.blur(); }} />
        <span className="unit">{UNIT_LABEL[units]}</span>
      </span>
    </span>
  );
}

/** Digits typed while drawing go to the length field, wherever the pointer is. */
export function typeInto(input: HTMLInputElement | null, e: KeyboardEvent): boolean {
  if (!input || e.ctrlKey || e.metaKey || e.altKey || !/^[0-9.,]$/.test(e.key)) return false;
  input.focus();
  input.select();
  return true;
}
