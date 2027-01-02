// Drawing of a building section or elevation (SVG), in section coordinates: x = s, y = level (both mm).
// Cut solids are poché (heavy outline, dark fill); solids beyond the plane are thin lines with a light fill, drawn
// far to near so nearer ones hide farther ones. Earth below the ground line is hatched.

import type { ReactNode } from 'react';
import { type Vec2, v2 } from '../../geometry/vec';
import { Dimension } from '../../drawing/dimension';
import type { Box, ViewCtx } from '../../drawing/viewport';
import { dimText, fmtLevel, type Units } from '../../site/units';
import type { BSectionResult, SPt, SShape } from '../section';

const P = (q: SPt): Vec2 => v2(q.s, q.z);

export function bSectionBox(r: BSectionResult): Box {
  const w = Math.max(1000, r.sMax - r.sMin);
  const pad = Math.max(w * 0.06, 1200);
  return { minX: r.sMin - pad * 1.6, minY: Math.min(r.zMin, r.ground) - 2600, maxX: r.sMax + pad * 2.6, maxY: r.zMax + 1400 };
}

export interface BSecOpts { mode: 'section' | 'elevation'; showDims: boolean; showLevels: boolean; highlight?: Set<string>; units?: Units; /** 6.1: what stands behind the house (its neighbours and its garden), already drawn, and how far the ground reaches with it. */ behind?: { node: ReactNode; s0: number; s1: number } | null }

const tone = (hex: string, k: number) => {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  const f = (v: number) => Math.round(v + (255 - v) * k);
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
};

let clipSeq = 0;

export function renderBSection(r: BSectionResult, ctx: ViewCtx, o: BSecOpts): ReactNode {
  const T = ctx.T, pu = ctx.pu, bw = ctx.bw;
  const lw = (mm: number) => mm * pu;
  const wpu = pu / ctx.k; // world mm per paper mm
  const d = (pts: SPt[], closed = true) => `M${pts.map((q) => { const s = T(P(q)); return `${s.x.toFixed(2)} ${s.y.toFixed(2)}`; }).join('L')}${closed ? 'Z' : ''}`;
  const hl = o.highlight ?? new Set<string>();
  const id = `bsc${++clipSeq}`;
  const own = Math.max(1500, (r.sMax - r.sMin) * 0.05), s0 = Math.min(r.sMin - own, o.behind?.s0 ?? Infinity), s1 = Math.max(r.sMax + own, o.behind?.s1 ?? -Infinity);
  const zDatum = Math.min(r.zMin, r.ground) - 1200;
  // The outline of the earth goes down and up again around each sunken pool or tub the plane cuts (6.1).
  const top = r.pits.slice().sort((a, b) => a.s0 - b.s0).flatMap((p): SPt[] => [{ s: p.s0, z: r.ground }, { s: p.s0, z: p.z }, { s: p.s1, z: p.z }, { s: p.s1, z: r.ground }]);
  const earth: SPt[] = [{ s: s0, z: r.ground }, ...top, { s: s1, z: r.ground }, { s: s1, z: zDatum }, { s: s0, z: zDatum }];

  // Beyond: thin lines, light fill.
  // 5.0: a curved roof (dome, vault) is made of many small faces; their edges are drawn fine and light, like the
  // shading lines of a hand-drawn dome, so that the elevation does not turn into a dense net.
  const roofFaces = new Map<string, number>();
  for (const c of r.beyond) if (c.role === 'roof' && !c.smooth && !c.line) roofFaces.set(c.id, (roofFaces.get(c.id) ?? 0) + 1);
  const beyond = r.beyond.map((c, i) => {
    const isHl = hl.has(c.id);
    // 6.1: the outline and creases of a curved surface.
    if (c.line) return <path key={`b${i}`} d={d(c.poly, false)} fill="none" stroke={isHl ? '#e8590c' : '#6b6b6b'} strokeWidth={lw(c.role === 'glass' ? 0.1 : 0.13)} strokeLinecap="round" />;
    const glass = c.role === 'glass' || c.role === 'railing' || c.role === 'screen' || c.role === 'water';
    const curved = c.role === 'roof' && (roofFaces.get(c.id) ?? 0) > 24;
    const fill = bw ? '#ffffff' : glass ? '#dcebf3' : c.type === 'furniture' ? tone(c.color, 0.55) : c.role === 'roof' ? tone(c.color, 0.45) : tone(c.color, 0.35);
    // 6.1: a piece of a curved surface has no edges of its own (its fill closes the hairline to its neighbours).
    if (c.smooth) return <path key={`b${i}`} d={d(c.poly)} fill={fill} fillOpacity={glass ? 0.7 : 1} stroke={glass ? 'none' : c.role === 'frame' ? (bw ? '#8a8a8a' : tone(c.color, 0.2)) : fill} strokeWidth={lw(c.role === 'frame' ? 0.05 : 0.12)} strokeLinejoin="round" />;
    // 6.1: a piece of a wall between openings: no line where it goes on into the next piece.
    if (c.lines && !isHl) return (
      <g key={`b${i}`}>
        <path d={d(c.poly)} fill={fill} stroke={fill} strokeWidth={lw(0.12)} strokeLinejoin="round" />
        {c.lines.length > 0 && <path d={c.lines.map((l) => d(l, false)).join('')} fill="none" stroke="#6b6b6b" strokeWidth={lw(0.13)} strokeLinejoin="round" strokeLinecap="round" />}
      </g>
    );
    const face = <path key={`b${i}`} d={d(c.poly) + (c.holes ?? []).map((h) => d(h)).join('')} fillRule="evenodd" fill={fill} fillOpacity={glass ? 0.7 : 1} stroke={isHl ? '#e8590c' : curved ? '#9a9a9a' : '#6b6b6b'} strokeWidth={lw(glass ? 0.1 : curved ? 0.06 : 0.13)} strokeLinejoin="round" />;
    // 6.1: the tiles of a roof as fine lines at their real distances; in a small scale only some of them, so that they stay apart.
    if (!c.tiles) return face;
    const some = (l: [SPt, SPt][][], dist: number) => { const k = Math.max(1, Math.ceil((1.1 * wpu) / Math.max(1, dist))); return l.filter((_, j) => j % k === k - 1).flat().map((q) => d(q, false)).join(''); };
    return <g key={`b${i}`}>{face}<path data-tiles={c.id} d={some(c.tiles.across, c.tiles.da) + some(c.tiles.up, c.tiles.du)} fill="none" stroke={bw ? '#9a9a9a' : tone(c.color, 0.05)} strokeOpacity={0.75} strokeWidth={lw(0.05)} /></g>;
  });

  // Earth hatch.
  const hatch: ReactNode[] = [];
  const sp = 2.2 * wpu;
  const hgt = r.ground - zDatum;
  const from = r.sMin - own - hgt, stroke = (s: number, i: number) => {
    const a = T(v2(s, zDatum)), b = T(v2(s + hgt, r.ground));
    hatch.push(<line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={bw ? '#777' : '#a58a68'} strokeWidth={lw(0.1)} />);
  };
  for (let s = from, i = 0; s < r.sMax + own && i < 3000; s += sp, i++) stroke(s, i);
  // (Beside the house it goes on in the same step; seen from so near that there would be thousands, only around the house.)
  if (o.behind && (s1 - s0) / sp < 2500) {
    for (let s = from - sp, i = -1; s > s0 - hgt; s -= sp, i--) stroke(s, i);
    for (let n = Math.ceil((r.sMax + own - from) / sp), s = from + n * sp; s < s1; s += sp, n++) stroke(s, n);
  }

  // Cut solids: structure as poché; glass, frames, door leaves and furniture lighter. Pieces of one element get a wide
  // outline first and their fills on top, so the seams between pieces disappear.
  const groups = new Map<string, SShape[]>();
  for (const c of r.cut) { const k = `${c.id}|${c.role}`; if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(c); }
  const structure: ReactNode[] = [], light: ReactNode[] = [];
  let gi = 0;
  for (const list of groups.values()) {
    gi++;
    const role = list[0].role, type = list[0].type;
    const isHl = hl.has(list[0].id);
    const line = isHl ? '#e8590c' : '#111';
    // 6.1: cut pieces of a curved surface join into one shape: a wide outline first, then the fills.
    if (list[0].smooth && role !== 'roof') {
      const fill = role === 'glass' ? (bw ? '#fff' : '#cfe3ee') : bw ? '#fff' : tone(list[0].color, 0.3);
      list.forEach((c, i) => light.push(<path key={`so${gi}-${i}`} d={d(c.poly)} fill="none" stroke={line} strokeWidth={lw(0.2) * 2} strokeLinejoin="round" />));
      list.forEach((c, i) => light.push(<path key={`si${gi}-${i}`} d={d(c.poly)} fill={fill} stroke="none" />));
      continue;
    }
    if (role === 'glass' || role === 'railing' || role === 'screen') { list.forEach((c, i) => light.push(<path key={`g${gi}-${i}`} d={d(c.poly)} fill={bw ? '#fff' : '#cfe3ee'} stroke={line} strokeWidth={lw(0.18)} />)); continue; }
    if (role === 'water') {
      // 6.1: water: a light fill with its surface line; no outline where it meets the basin.
      list.forEach((c, i) => {
        const z = Math.max(...c.poly.map((q) => q.z)), s = c.poly.map((q) => q.s);
        light.push(<g key={`wt${gi}-${i}`}><path d={d(c.poly)} fill={bw ? '#fff' : '#d6ebf4'} stroke="none" /><path d={d([{ s: Math.min(...s), z }, { s: Math.max(...s), z }], false)} fill="none" stroke={bw ? '#333' : '#2b7ea1'} strokeWidth={lw(0.2)} /></g>);
      });
      continue;
    }
    if (role === 'frame' || role === 'leaf') { list.forEach((c, i) => light.push(<path key={`l${gi}-${i}`} d={d(c.poly)} fill={bw ? '#fff' : tone(c.color, 0.3)} stroke={line} strokeWidth={lw(0.2)} />)); continue; }
    if (role === 'finish') { list.forEach((c, i) => light.push(<path key={`w${gi}-${i}`} d={d(c.poly)} fill={bw ? '#fff' : tone(c.color, 0.15)} stroke={line} strokeWidth={lw(0.12)} />)); continue; }
    if (type === 'furniture') { list.forEach((c, i) => light.push(<path key={`f${gi}-${i}`} d={d(c.poly)} fill={bw ? '#fff' : tone(c.color, 0.25)} stroke={line} strokeWidth={lw(0.25)} />)); continue; }
    const fill = bw ? '#3a3a3a' : role === 'roof' ? '#6d5a48' : role === 'stair' ? '#6f6a63' : role === 'slab' || role === 'ceiling' ? '#5d5f63' : '#4a4d52';
    list.forEach((c, i) => structure.push(<path key={`o${gi}-${i}`} d={d(c.poly)} fill="none" stroke={line} strokeWidth={lw(0.5) * 2} strokeLinejoin="round" />));
    list.forEach((c, i) => structure.push(<path key={`i${gi}-${i}`} d={d(c.poly)} fill={isHl ? '#e8590c' : fill} stroke="none" />));
  }

  // Level marks at the right of the drawing, with a thin line across the building.
  const marks: ReactNode[] = [];
  if (o.showLevels) {
    const xr = r.sMax + 6 * wpu + 300;
    const seen: number[] = [];
    const rows = [...r.levels.map((l) => ({ z: l.z, name: l.name })), ...(Math.abs(r.zMax - r.levels[r.levels.length - 1]?.z) > 200 ? [{ z: r.zMax, name: 'נקודה עליונה' }] : [])];
    rows.forEach((lv, i) => {
      if (seen.some((z) => Math.abs(z - lv.z) < 3 * wpu)) return;
      seen.push(lv.z);
      const q = T(v2(xr, lv.z)), a = T(v2(r.sMin, lv.z));
      const h = 1.6 * pu;
      marks.push(
        <g key={`lv${i}`}>
          <line x1={a.x} y1={a.y} x2={q.x} y2={q.y} stroke="#888" strokeWidth={lw(0.1)} strokeDasharray={`${lw(2)} ${lw(1)}`} />
          <path d={`M${q.x} ${q.y}L${q.x - h * 0.6} ${q.y - h}L${q.x + h * 0.6} ${q.y - h}Z`} fill="#111" stroke="#111" strokeWidth={lw(0.15)} />
          <line x1={q.x} y1={q.y - h} x2={q.x + 16 * pu} y2={q.y - h} stroke="#111" strokeWidth={lw(0.13)} />
          <text x={q.x + 1 * pu} y={q.y - h - 0.8 * pu} fontSize={2.3 * pu} fontFamily="Rubik, Arial, sans-serif" direction="ltr" textAnchor="start" fill="#111">{fmtLevel(lv.z)}</text>
          <text x={q.x + 16 * pu} y={q.y + 2.4 * pu} fontSize={2 * pu} fontFamily="Rubik, Arial, sans-serif" direction="rtl" textAnchor="start" fill="#333">{lv.name}</text>
        </g>,
      );
    });
    // The ground level around the building.
    const g = T(v2(r.sMin - 1200, r.ground));
    const h = 1.6 * pu;
    marks.push(<g key="gl"><path d={`M${g.x} ${g.y}L${g.x - h * 0.6} ${g.y - h}L${g.x + h * 0.6} ${g.y - h}Z`} fill="#fff" stroke="#111" strokeWidth={lw(0.15)} /><text x={g.x - 1 * pu} y={g.y - h - 0.8 * pu} fontSize={2.1 * pu} fontFamily="Rubik, Arial, sans-serif" direction="ltr" textAnchor="end" fill="#111">{fmtLevel(r.ground)}</text></g>);
  }

  const dims: ReactNode[] = [];
  if (o.showDims) {
    // Heights of the openings the plane passes through.
    const used: number[] = [];
    for (const [i, op] of [...r.openings].sort((a, b) => a.s - b.s).entries()) {
      if (used.some((s) => Math.abs(s - op.s) < 7 * wpu)) continue;
      used.push(op.s);
      dims.push(<Dimension key={`od${i}`} a={v2(op.s, op.z0)} b={v2(op.s, op.z1)} offset={-3 * wpu} ctx={ctx} color="#1f4fa8" width={0.15} text={dimText(op.z1 - op.z0, o.units)} />);
    }
    // Level to level on the left.
    const zs = [...new Set(r.levels.map((l) => l.z))].sort((a, b) => a - b);
    const xl = r.sMin - 4 * wpu;
    for (let i = 0; i + 1 < zs.length; i++) dims.push(<Dimension key={`ld${i}`} a={v2(xl, zs[i + 1])} b={v2(xl, zs[i])} offset={0} ctx={ctx} color="#222" width={0.15} text={dimText(zs[i + 1] - zs[i], o.units)} />);
    if (zs.length && r.zMax - zs[zs.length - 1] > 100) dims.push(<Dimension key="ldt" a={v2(xl - 7 * wpu, r.zMax)} b={v2(xl - 7 * wpu, zs[0])} offset={0} ctx={ctx} color="#222" width={0.15} text={dimText(r.zMax - zs[0], o.units)} />);
    // Overall width.
    dims.push(<Dimension key="hd" a={v2(r.sMin, zDatum)} b={v2(r.sMax, zDatum)} offset={-5 * wpu} ctx={ctx} color="#222" width={0.15} text={dimText(r.sMax - r.sMin, o.units)} />);
  }

  return (
    <g>
      <defs><clipPath id={id}><path d={d(earth)} /></clipPath></defs>
      {o.behind?.node}
      {beyond}
      <path d={d(earth)} fill={bw ? '#ffffff' : '#f3eee4'} stroke="none" />
      <g clipPath={`url(#${id})`}>{hatch}</g>
      <path d={d([{ s: s0, z: r.ground }, ...top, { s: s1, z: r.ground }], false)} fill="none" stroke="#111" strokeWidth={lw(o.mode === 'section' ? 0.6 : 0.4)} />
      {light}
      {structure}
      {marks}
      {dims}
    </g>
  );
}
