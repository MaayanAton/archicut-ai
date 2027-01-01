import { describe, expect, it } from 'vitest';
import { typing } from './keys';

const key = (key: string, tagName: string, type = '', o: Partial<KeyboardEvent> = {}) => typing({ key, target: { tagName, type }, ...o } as unknown as KeyboardEvent);

describe('6.1 keys while something in a panel has the focus', () => {
  it('a field in which one writes keeps them all', () => {
    for (const k of ['a', 'Delete', 'Escape', 'Enter', '5']) { expect(key(k, 'INPUT', 'text')).toBe(true); expect(key(k, 'TEXTAREA')).toBe(true); expect(key(k, 'INPUT', 'number')).toBe(true); }
    expect(key('z', 'INPUT', 'text', { ctrlKey: true })).toBe(true);
  });
  it('a tick, a slider, a colour and a list keep only their own', () => {
    for (const type of ['checkbox', 'range', 'color', 'radio']) { expect(key('z', 'INPUT', type, { ctrlKey: true })).toBe(false); expect(key('Delete', 'INPUT', type)).toBe(false); expect(key('Escape', 'INPUT', type)).toBe(false); expect(key('r', 'INPUT', type)).toBe(false); }
    expect(key(' ', 'INPUT', 'checkbox')).toBe(true); expect(key('ArrowLeft', 'INPUT', 'checkbox')).toBe(false); expect(key('ArrowLeft', 'INPUT', 'range')).toBe(true); expect(key('ArrowUp', 'INPUT', 'radio')).toBe(true);
    expect(key('ב', 'SELECT')).toBe(true); expect(key('ArrowDown', 'SELECT')).toBe(true); expect(key('z', 'SELECT', '', { metaKey: true })).toBe(false); expect(key('Delete', 'SELECT')).toBe(false); expect(key('Escape', 'SELECT')).toBe(false);
  });
  it('everything else has none', () => { expect(key('Delete', 'BUTTON')).toBe(false); expect(key('a', 'BODY')).toBe(false); expect(typing({ key: 'a', target: null } as unknown as KeyboardEvent)).toBe(false); });
});
