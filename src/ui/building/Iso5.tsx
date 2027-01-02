// 5.0: small 3D preview pictures of library items (taps, curtains, sinks...): the item's own parts drawn in an
// axonometric view with simple shading, so the picture is exactly the item that will be placed.

import type { ReactNode } from 'react';
import { partColor, type FurnItem, type FurnOptValues, type Part } from '../../building/furniture';
import { mat } from '../../materials/catalog';

type V3 = [number, number, number];
interface Face { pts: V3[]; holes?: V3[][]; color: string; n: V3; alpha: number; metal: boolean }

const AZ = (35 * Math.PI) / 180, EL = (24 * Math.PI) / 180;
const R: V3 = [Math.cos(AZ), Math.sin(AZ), 0];
const V: V3 = [Math.sin(AZ) * Math.cos(EL), -Math.cos(AZ) * Math.cos(EL), Math.sin(EL)];
const U: V3 = [-Math.sin(EL) * Math.sin(AZ), Math.sin(EL) * Math.cos(AZ), Math.cos(EL)];
const L: V3 = (() => { const l: V3 = [-0.45, -0.6, 0.75]; const k = Math.hypot(...l); return [l[0] / k, l[1] / k, l[2] / k]; })();
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function hexMul(hex: string, k: number, lift = 0): string {
  const h = /^#?([0-9a-f]{6})$/i.exec(hex)?.[1] ?? '999999';
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).map((v) => Math.max(0, Math.min(255, Math.round(v * k + (255 - v * k) * lift))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/** The visible faces of the parts (back faces dropped), in world coordinates. */
function facesOf(parts: Part[], col: (p: Part) => { color: string; alpha: number; metal: boolean }): Face[] {
  const out: Face[] = [];
  const quad = (a: V3, b: V3, c: V3, d: V3, k: { color: string; alpha: number; metal: boolean }) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const n: V3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const m = Math.hypot(...n) || 1;
    out.push({ pts: [a, b, c, d], n: [n[0] / m, n[1] / m, n[2] / m], ...k });
  };
  const prism = (ring: [number, number][], zb: (x: number) => number, zt: (x: number) => number, k: { color: string; alpha: number; metal: boolean }, holes?: [number, number][][]) => {
    let r = ring;
    const area = r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
    if (area < 0) r = r.slice().reverse();
    for (let i = 0; i < r.length; i++) {
      const p = r[i], q = r[(i + 1) % r.length];
      quad([p[0], p[1], zb(p[0])], [q[0], q[1], zb(q[0])], [q[0], q[1], zt(q[0])], [p[0], p[1], zt(p[0])], k);
    }
    out.push({ pts: r.map((p) => [p[0], p[1], zt(p[0])] as V3), holes: holes?.map((h) => h.map((p) => [p[0], p[1], zt(p[0])] as V3)), n: [0, 0, 1], ...k });
  };
  for (const p of parts) {
    const k = col(p);
    if (p.t === 'box') prism([[p.x0, p.y0], [p.x1, p.y0], [p.x1, p.y1], [p.x0, p.y1]], () => p.z0, () => p.z1, k);
    else if (p.t === 'slice') {
      const lin = (a: number, b: number) => (x: number) => a + ((b - a) * (x - p.x0)) / Math.max(1e-6, p.x1 - p.x0);
      prism([[p.x0, p.y0], [p.x1, p.y0], [p.x1, p.y1], [p.x0, p.y1]], lin(p.b0, p.b1), lin(p.t0, p.t1), k);
    } else if (p.t === 'cyl') {
      const n = Math.max(10, Math.min(24, Math.round(p.r / 4)));
      prism(Array.from({ length: n }, (_, i) => [p.cx + p.r * Math.cos((i * 2 * Math.PI) / n), p.cy + p.r * Math.sin((i * 2 * Math.PI) / n)] as [number, number]), () => p.z0, () => p.z1, k);
    } else prism(p.pts, () => p.z0, () => p.z1, k, p.holes);
  }
  return out.filter((f) => dot(f.n, V) > 1e-4);
}

export interface IsoOpts { w: number; d: number; h: number; color: string; color2: string; color3?: string; mats?: (string | null)[]; opt?: FurnOptValues; size?: number; height?: number }

/** An axonometric picture of an item's parts (front, right side and top seen). */
export function IsoPicture({ item, o }: { item: FurnItem; o: IsoOpts }): ReactNode {
  const parts = item.parts(o.w, o.d, o.h, { ...(o.opt ?? {}), lod: 'low' });
  const faces = facesOf(parts, (p) => {
    const c = p.c;
    const slot = typeof c === 'number' ? o.mats?.[c - 1] : null;
    const def = slot ? mat(slot) : null;
    const color = c === 'lamp' ? '#fff3c8' : partColor(c, o.color, o.color2, o.color3);
    return { color, alpha: c === 'glass' || c === 'mirror' ? 0.4 : def && def.opacity < 0.99 ? Math.max(0.35, def.opacity) : 1, metal: !!def && def.metal >= 0.5 };
  });
  const proj = (q: V3): [number, number] => [dot(q, R), -dot(q, U)];
  const depth = (f: Face) => f.pts.reduce((s, q) => s + dot(q, V), 0) / f.pts.length;
  faces.sort((a, b) => depth(a) - depth(b));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const f of faces) for (const q of f.pts) { const [x, y] = proj(q); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (!Number.isFinite(x0)) return null;
  const pad = Math.max(x1 - x0, y1 - y0) * 0.06;
  const W = o.size ?? 60, H = o.height ?? W * 0.78;
  const path = (ring: V3[]) => ring.map((q, i) => { const [x, y] = proj(q); return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; }).join('') + 'Z';
  return (
    <svg viewBox={`${x0 - pad} ${y0 - pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}`} width={W} height={H} aria-hidden="true" preserveAspectRatio="xMidYMid meet">
      {faces.map((f, i) => {
        const lit = Math.max(0, dot(f.n, L));
        // Metals get a stronger contrast (a bright highlight and dark sides), the look of polished fittings.
        const k = f.metal ? 0.42 + 0.75 * lit : 0.62 + 0.42 * lit;
        const lift = f.metal && lit > 0.8 ? 0.35 : 0;
        return <path key={i} d={[path(f.pts), ...(f.holes ?? []).map(path)].join(' ')} fillRule="evenodd" fill={hexMul(f.color, Math.min(1.15, k), lift)} fillOpacity={f.alpha} stroke={hexMul(f.color, 0.55)} strokeOpacity={f.alpha < 1 ? 0.25 : 0.5} strokeWidth={Math.max(x1 - x0, y1 - y0) * 0.004} strokeLinejoin="round" />;
      })}
    </svg>
  );
}

const cache = new Map<string, ReactNode>();
/** The library picture of an item with its default size, colours and materials (cached). */
export function IsoLibraryPicture({ item, size = 60 }: { item: FurnItem; size?: number }) {
  const key = `${item.kind}|${size}`;
  let node = cache.get(key);
  if (!node) {
    node = <IsoPicture item={item} o={{ w: item.w, d: item.d, h: item.h, color: item.color, color2: item.color2, color3: item.color3, mats: item.mats ?? undefined, size, height: Math.round(size * 0.78) }} />;
    cache.set(key, node);
  }
  return <>{node}</>;
}
