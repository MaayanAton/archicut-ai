// 6.0: light or dark look for the app's own screens. Drawings, sheets, prints and PDFs stay on white paper in both.
// The choice is kept in this browser only (it is a display preference, not part of a project).

export type Theme = 'light' | 'dark';
const KEY = 'archicut-theme';

export function getTheme(): Theme {
  try { return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light'; } catch { return 'light'; }
}

export function applyTheme(t: Theme = getTheme()) {
  document.documentElement.dataset.theme = t;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', t === 'dark' ? '#111418' : '#1f4fa8');
}

export function setTheme(t: Theme) {
  try { localStorage.setItem(KEY, t); } catch { /* private mode: the look still changes for this visit */ }
  applyTheme(t);
}
