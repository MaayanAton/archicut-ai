// 6.1: a series of professional renders: several saved angles one after the other, with nobody at the computer. Every
// picture that is ready is kept as a file at once; at the end they are looked at and saved together (SeriesWindow.tsx).

import { create } from 'zustand';
import { stayAwake } from './awake';
import { developOf, dropPro, usePro, type Info, type ProShot } from './proStore';

export interface Taken { name: string; /** Without its ending. */ file: string; w: number; h: number; dpi: number | null; blob: Blob; url: string; /** For the list. */ small: string; ms: number }
export interface Series {
  /** Name of the file that holds all of them. */
  title: string;
  names: string[];
  /** How long each is expected to take, ms (null: not known). */
  times: (number | null)[];
  at: number;
  taken: Taken[];
  /** Pictures that could not be made. */
  lost: string[];
  done: boolean;
  /** No other picture after this one. */
  last: boolean;
  toSheet?: (url: string) => Promise<void>;
}
export const useSeries = create<{ now: Series | null }>(() => ({ now: null }));

const set = (p: (s: Series) => Partial<Series>) => useSeries.setState(({ now }) => (now ? { now: { ...now, ...p(now) } } : {}));

/** Forgets the pictures. */
export function dropSeries() {
  for (const t of useSeries.getState().now?.taken ?? []) URL.revokeObjectURL(t.url);
  useSeries.setState({ now: null });
}

/** After this picture there is no other; at once: this one is not finished either. */
export function endSeries(atOnce: boolean) {
  set((s) => ({ last: atOnce || !s.last }));
  if (!atOnce) return;
  usePro.getState().shot?.job.stop();
  usePro.setState({ preparing: false });
}

/** What the series still takes, ms (null: not known). */
export function seriesLeft(s: Series, info: Info | null): number | null {
  const own = info && info.left > 0 ? info.left : info?.phase === 'done' ? 0 : s.times[s.at];
  if (own === null) return null;
  // The pictures that are ready tell better than what was expected.
  const k = s.taken.length ? s.taken.reduce((n, t) => n + t.ms, 0) / Math.max(1, s.taken.reduce((n, t) => n + (s.times[s.names.indexOf(t.name)] ?? t.ms), 0)) : 1;
  return s.last ? own : s.times.slice(s.at + 1).reduce<number>((n, t) => n + (t ?? own) * k, own);
}

async function keep(name: string, shot: ProShot, info: Info): Promise<Taken> {
  const { pictureFile } = await import('../../tracer/export');
  const blob = await pictureFile(shot.job.pic, developOf(shot.job, shot.adjust), shot.view.finalAids, 'image/png', shot.dpi);
  const k = Math.min(1, 320 / Math.max(shot.w, shot.h)), pic = await createImageBitmap(blob, { resizeWidth: Math.round(shot.w * k), resizeHeight: Math.round(shot.h * k), resizeQuality: 'high' }), c = document.createElement('canvas');
  c.width = pic.width; c.height = pic.height;
  c.getContext('2d')!.drawImage(pic, 0, 0);
  pic.close();
  return { name, file: shot.file, w: shot.w, h: shot.h, dpi: shot.dpi, blob, url: URL.createObjectURL(blob), small: c.toDataURL('image/jpeg', 0.85), ms: info.worked };
}

/** take(i): goes to an angle and makes its picture; comes back when that render is over. */
export async function runSeries(title: string, names: string[], times: (number | null)[], take: (i: number) => Promise<void>, toSheet?: Series['toSheet']): Promise<void> {
  dropSeries();
  useSeries.setState({ now: { title, names, times, at: 0, taken: [], lost: [], done: false, last: false, toSheet } });
  const awake = stayAwake(), over = () => useSeries.getState().now?.last !== false;
  for (let i = 0; i < names.length && !over(); i++) {
    dropPro();
    set(() => ({ at: i }));
    usePro.setState({ open: true, preparing: true });
    try {
      await take(i);
      const { shot, info } = usePro.getState();
      if (shot && info?.phase === 'done') { const t = await keep(names[i], shot, info); set((s) => ({ taken: [...s.taken, t] })); continue; }
    } catch (e) { console.error(e); }
    if (!over()) set((s) => ({ lost: [...s.lost, names[i]] }));
  }
  dropPro();
  set(() => ({ done: true }));
  (await awake)();
}

/** A finished picture as a JPEG file. */
export async function jpegOf(t: Taken): Promise<Blob> {
  const { withDpi } = await import('../../tracer/export');
  const pic = await createImageBitmap(t.blob), c = document.createElement('canvas');
  c.width = pic.width; c.height = pic.height;
  c.getContext('2d', { alpha: false })!.drawImage(pic, 0, 0);
  pic.close();
  const blob = await new Promise<Blob | null>((ok) => { c.toBlob(ok, 'image/jpeg', 0.95); });
  c.width = c.height = 0;
  if (!blob) throw new Error('memory');
  return t.dpi ? new Blob([withDpi(new Uint8Array(await blob.arrayBuffer()), t.dpi) as BlobPart], { type: 'image/jpeg' }) : blob;
}
