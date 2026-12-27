// 6.1: dimensions over a plan or a section: those the app draws from the model, and the user's own measurements.

import type { ReactNode } from 'react';
import { Dimension } from '../../drawing/dimension';
import type { ViewCtx } from '../../drawing/viewport';
import { renderMeasure } from '../../measure/render';
import { dist } from '../../site/poly';
import { dimText } from '../../site/units';
import type { BuildingModel } from '../model';
import { autoDims, levelMeasures, type DrawnMeasure } from '../measures';
import type { BuildingData } from '../types';

export const renderMeasures = (list: DrawnMeasure[], ctx: ViewCtx, selected?: Set<string>): ReactNode[] => list.map((x) => (x.geo && !x.m.hidden ? renderMeasure(x.m, x.geo, ctx, { selected: selected?.has(x.m.id) }) : null));

/** Automatic dimensions and measurements of a level (nothing when the project hides them). */
export function renderPlanDims(d: BuildingData, m: BuildingModel, levelId: string, ctx: ViewCtx, selected?: Set<string>): ReactNode {
  if (d.measureView?.hide) return null;
  const mm = ctx.pu / ctx.k, U = d.units ?? 'm';
  return (
    <g data-testid="plan-dims">
      {autoDims(d, m, levelId).map((x, i) => {
        const L = dist(x.a, x.b), text = dimText(L, U);
        // A number that is longer than its line is written smaller, so that neighbours do not run together.
        const size = Math.max(1.5, Math.min(2.6, L / mm / (text.length * 0.62)));
        return <Dimension key={`a${i}`} a={x.a} b={x.b} offset={x.off + x.row * mm} ctx={ctx} color={ctx.bw ? '#111' : x.row > 0 ? '#5b6673' : '#222'} text={text} width={0.15} size={size} halo={x.row > 0} />;
      })}
      {renderMeasures(levelMeasures(d, m, levelId), ctx, selected)}
    </g>
  );
}
