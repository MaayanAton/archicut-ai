// 6.1: drawings of hundreds of things that do not change while the pointer moves (the surroundings of a house, the house
// in its garden). Each is drawn once, moved with the view, and drawn again only when the view was zoomed a lot.

import { type ReactNode, useRef } from 'react';
import type { ViewCtx } from '../drawing/viewport';
import { v2 } from '../geometry/vec';

/** of: what the drawing depends on, besides how large it is. */
export type Still = (name: string, of: unknown[], ctx: ViewCtx, draw: (ctx: ViewCtx) => ReactNode) => ReactNode;

export function useStill(): Still {
  const kept = useRef(new Map<string, { of: unknown[]; node: ReactNode }>());
  return (name, of, ctx, draw) => {
    const k = 2 ** Math.round(Math.log2(ctx.k)), now = [...of, k, ctx.bw], o = ctx.T(v2(0, 0));
    let hit = kept.current.get(name);
    if (!hit || hit.of.length !== now.length || hit.of.some((x, i) => x !== now[i])) kept.current.set(name, (hit = { of: now, node: draw({ ...ctx, k, T: (p) => v2(p.x * k, -p.y * k) }) }));
    return <g key={name} transform={`translate(${o.x} ${o.y}) scale(${ctx.k / k})`}>{hit.node}</g>;
  };
}

/** The same, for drawings with text and lines that keep their size on the screen: drawn again whenever the view changes, but not while only the pointer moves. */
export function useSame(): Still {
  const kept = useRef(new Map<string, { of: unknown[]; node: ReactNode }>());
  return (name, of, ctx, draw) => {
    const o = ctx.T(v2(0, 0)), now = [...of, ctx.k, ctx.bw, o.x, o.y];
    let hit = kept.current.get(name);
    if (!hit || hit.of.length !== now.length || hit.of.some((x, i) => x !== now[i])) kept.current.set(name, (hit = { of: now, node: draw(ctx) }));
    return <g key={name}>{hit.node}</g>;
  };
}
