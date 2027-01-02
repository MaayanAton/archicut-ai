// 6.1: a window over the whole app (a render, a series, a film): the keys belong to it. Otherwise Delete, Ctrl+Z or a
// letter would change the project behind it, unseen.

import { useEffect, useRef } from 'react';
import { useWayBack } from '../common';

/** esc: what the Escape key does. */
export function useAlone(esc?: () => void) {
  const now = useRef(esc);
  now.current = esc;
  useWayBack();
  // The keyboard goes on inside the window.
  useEffect(() => {
    const win = [...document.querySelectorAll<HTMLElement>('.pro-window')].pop();
    if (win && !win.contains(document.activeElement)) { win.tabIndex = -1; win.focus({ preventScroll: true }); }
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      // (A question of the app lies over the window.)
      if (document.querySelector('.overlay')) return;
      if (e.key === 'Escape') now.current?.();
      e.stopPropagation();
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, []);
}
