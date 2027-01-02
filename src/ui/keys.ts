// 6.1: who a key belongs to. A field in which one writes keeps all of its keys. A tick, a slider, a colour or a list keeps
// only those that work it; undo, Delete, Esc and the letters go to the drawing, without a click somewhere else first.

const OWN: Record<string, RegExp> = {
  checkbox: /^ $/, radio: /^( |Arrow.*)$/, range: /^(Arrow.*|Page.*|Home|End)$/, color: /^( |Enter)$/, button: /^( |Enter)$/, file: /^( |Enter)$/, reset: /^( |Enter)$/, submit: /^( |Enter)$/,
};

/** Does this key belong to the field that has the focus? */
export function typing(e: KeyboardEvent): boolean {
  const t = e.target as HTMLInputElement | null, tag = t?.tagName, mod = e.ctrlKey || e.metaKey;
  if (!t || !tag) return false;
  if (tag === 'TEXTAREA' || t.isContentEditable) return true;
  // (A list finds its lines by their letters.)
  if (tag === 'SELECT') return !mod && e.key !== 'Delete' && e.key !== 'Escape';
  if (tag !== 'INPUT') return false;
  const own = OWN[t.type];
  return own ? !mod && own.test(e.key) : true;
}
