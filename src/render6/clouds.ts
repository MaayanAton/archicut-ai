// 6.1: the pictures of clouds (public/library/sky, made from photographs by scripts/library/sky/clouds.py). They come
// when the first sky with clouds is shown.

import * as THREE from 'three';
import { libraryFile } from '../library/file';
import CloudWorker from './cloudWorker?worker&inline';

export type CloudKind = 'cumulus' | 'cirrus' | 'flock' | 'broken';
export const CLOUD_KINDS: { id: CloudKind; label: string }[] = [
  { id: 'cumulus', label: 'ענני צמר' }, { id: 'cirrus', label: 'נוצות גבוהות' }, { id: 'flock', label: 'ענני כבשים' }, { id: 'broken', label: 'שכבת עננים' },
];
/** How high they are, km: high clouds are still lit after sunset. */
export const CLOUD_KM: Record<CloudKind, number> = { cumulus: 2, cirrus: 9, flock: 4.5, broken: 3 };

const have = new Map<CloudKind, THREE.DataTexture>(), coming = new Map<CloudKind, { at: number; tell: Set<() => void> }>();

/** The picture of a kind of clouds, or null while it is on its way (then `tell` is called when it is here). */
export function cloudTexture(kind: CloudKind, tell: () => void): THREE.Texture | null {
  const t = have.get(kind);
  if (t || typeof Worker === 'undefined' || typeof document === 'undefined') return t ?? null;
  const c = coming.get(kind);
  if (c) { c.tell.add(tell); if (performance.now() - c.at < 20000) return null; c.at = performance.now(); } else coming.set(kind, { at: performance.now(), tell: new Set([tell]) });
  void fetchClouds(kind);
  return null;
}

/** Resolves when the clouds are here, or could not come. */
export async function cloudsReady(kind: CloudKind): Promise<void> {
  if (have.has(kind) || typeof Worker === 'undefined') return;
  await new Promise<void>((ok) => { if (cloudTexture(kind, ok)) ok(); else setTimeout(ok, 15000); });
}

async function fetchClouds(kind: CloudKind) {
  let w: Worker | null = null;
  try {
    const data = await libraryFile(`sky/${kind}.webp`);
    w = new CloudWorker();
    const d = await new Promise<{ out: Uint8Array<ArrayBuffer>; w: number; h: number; error?: string }>((ok, no) => { w!.onmessage = (e) => ok(e.data); w!.onerror = no; w!.postMessage({ data, w: 4096 }, [data]); });
    if (d.error) throw new Error(d.error);
    const t = new THREE.DataTexture(d.out, d.w, d.h, THREE.RGFormat);
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true;
    have.set(kind, t);
    const c = coming.get(kind);
    coming.delete(kind);
    c?.tell.forEach((f) => f());
  } catch (e) { console.warn('clouds', kind, e); } finally { w?.terminate(); }
}
