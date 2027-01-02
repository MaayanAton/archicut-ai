// 6.1: what a walk needs on the screen, the same for the building and the site: its keys, the buttons for a touch
// screen, the ring on the ground where one walks to, and the moment of darkness when one appears somewhere else.

import type { MouseEvent, PointerEvent } from 'react';
import * as THREE from 'three';
import type { Move } from '../../building/walker';
import { keepKeys, type WalkSettings } from './WalkCard';
import type { WalkControl } from './walkControl';

const KEYS: Record<string, Move> = { ArrowUp: 'f', KeyW: 'f', ArrowDown: 'b', KeyS: 'b', KeyA: 'l', KeyD: 'r', ArrowLeft: 'tl', ArrowRight: 'tr', KeyQ: 'tl', KeyE: 'tr', KeyR: 'u', PageUp: 'u', KeyF: 'd', PageDown: 'd', ShiftLeft: 'run', ShiftRight: 'run' };

/** The keys belong to the walk while it is on; returns what lets them go again. */
export function walkKeys(walker: WalkControl): () => void {
  const down = (e: KeyboardEvent) => {
    if (!walker.on || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLInputElement | null, tag = t?.tagName, range = tag === 'INPUT' && t!.type === 'range';
    // A slider keeps the arrows, a text field all keys.
    if (tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && !range && t!.type !== 'checkbox') || (range && !e.code.startsWith('Key'))) return;
    if (e.code === 'Space' && tag !== 'BUTTON' && tag !== 'INPUT' && tag !== 'SUMMARY' && walker.task?.kind === 'tour') { walker.pause(); e.preventDefault(); e.stopPropagation(); return; }
    const k = KEYS[e.code];
    if (!k) return;
    if (k !== 'run' && walker.who.path) walker.stop();
    walker.who.keys.add(k); e.preventDefault(); e.stopPropagation();
  };
  const up = (e: KeyboardEvent) => { const k = KEYS[e.code]; if (k) walker.who.keys.delete(k); };
  // Keys that are held while the window loses the focus are let go.
  const quiet = () => walker.who.keys.clear();
  window.addEventListener('blur', quiet);
  window.addEventListener('keydown', down, true);
  window.addEventListener('keyup', up);
  return () => { window.removeEventListener('blur', quiet); window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', up); };
}

/** Passes on how one walks: speed, height of the eyes, flying, and whether furniture stops. */
export function walkHow(walk: WalkControl | undefined, how: WalkSettings) {
  const who = walk?.who;
  if (!who) return;
  who.speed = how.speed * 1000; who.things = how.things;
  who.grow(how.eye);
  if (how.fly !== who.fly) { if (how.fly) { walk!.stop(); who.fly = true; } else who.land(); }
}

/** Darkens the picture for a moment: a jump from one place to another is not seen. */
export function fadeOver(el: HTMLElement | null, fn: () => void) {
  if (!el) { fn(); return; }
  el.classList.add('on');
  window.setTimeout(() => { fn(); window.setTimeout(() => el.classList.remove('on'), 60); }, 190);
}

/** A ring on the ground shows for a moment where one walks to. */
export class StepMark {
  private mark: { p: THREE.Vector3; at: number } | null = null;
  set(x: number, y: number, z: number) { this.mark = { p: new THREE.Vector3(x, y, z), at: performance.now() }; }
  /** Draws it over the picture of the camera; w, h: its size. */
  place(box: SVGSVGElement | null, camera: THREE.Camera, w: number, h: number, on: boolean) {
    if (!box) return;
    const { mark } = this, old = !mark || !on || performance.now() - mark.at > 900;
    box.style.display = old ? 'none' : '';
    if (old) { this.mark = null; return; }
    const v = new THREE.Vector3(), pts: string[] = [];
    for (let i = 0; i < 28; i++) {
      v.set(mark!.p.x + 240 * Math.cos((i * Math.PI) / 14), mark!.p.y + 240 * Math.sin((i * Math.PI) / 14), mark!.p.z + 15).project(camera);
      if (v.z > 1) { box.style.display = 'none'; return; }
      pts.push(`${(((v.x + 1) / 2) * w).toFixed(1)},${(((1 - v.y) / 2) * h).toFixed(1)}`);
    }
    box.firstElementChild!.setAttribute('points', pts.join(' '));
  }
}

/** The buttons for walking with a finger. */
export function WalkPad({ walk, fly }: { walk: () => WalkControl | undefined; fly: boolean }) {
  const hold = (k: Move) => {
    const go = () => { const w = walk(); if (!w) return; if (w.who.path) w.stop(); w.who.keys.add(k); }, stop = () => walk()?.who.keys.delete(k);
    return { onPointerDown: (e: PointerEvent) => { e.preventDefault(); go(); }, onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop, onContextMenu: (e: MouseEvent) => e.preventDefault() };
  };
  return (
    <div className="walk-pad" aria-label="שליטה בסיור" onMouseDown={keepKeys}>
      <button className="btn icon" aria-label="פנייה שמאלה" {...hold('tl')}>↶</button>
      <button className="btn icon" aria-label="קדימה" {...hold('f')}>▲</button>
      <button className="btn icon" aria-label="פנייה ימינה" {...hold('tr')}>↷</button>
      <button className="btn icon" aria-label="צעד שמאלה" {...hold('l')}>◀</button>
      <button className="btn icon" aria-label="אחורה" {...hold('b')}>▼</button>
      <button className="btn icon" aria-label="צעד ימינה" {...hold('r')}>▶</button>
      {fly && <><button className="btn icon" aria-label="למעלה" {...hold('u')}>⤒</button><span /><button className="btn icon" aria-label="למטה" {...hold('d')}>⤓</button></>}
    </div>
  );
}
