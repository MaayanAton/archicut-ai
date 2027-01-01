// 6.1: the drawing of a section or an elevation of a site, which can be measured.

import { useMemo, useRef } from 'react';
import { addPt, boxValid } from '../../drawing/viewport';
import { SITE_KINDS, measureKind } from '../../measure/model';
import { renderMeasures } from '../../measure/render';
import { shownPts } from '../../site/measures';
import { renderSiteSection, sectionBox } from '../../site/render/section';
import type { SectionResult } from '../../site/section';
import type { SiteSection } from '../../site/types';
import { type MeasureSource, useMeasureLayer } from '../measure/layer';
import { PanZoomCanvas } from '../PanZoomCanvas';
import { useSame } from '../still';
import { useSiteUi } from './siteUi';

export function SiteSectionCanvas({ sec, res, title, src }: { sec: SiteSection; res: SectionResult; title: string; src: MeasureSource }) {
  const tool = useSiteUi((s) => s.tool), selM = useSiteUi((s) => s.selM), sel = useSiteUi((s) => s.sel), k = useRef(1), same = useSame();
  const kind = tool.t === 'measure' && tool.kind && measureKind(tool.kind, SITE_KINDS).inSection ? tool.kind : null;
  const ms = useMeasureLayer(src, { kind, kinds: SITE_KINDS, choosing: tool.t === 'select', sel: selM, select: (id) => useSiteUi.getState().selectMeasure(id) });
  const box = useMemo(() => (src.hide ? [] : shownPts(src.list)).reduce((b, p) => addPt(b, p, 300), sectionBox(res)), [res, src]);
  const hl = useMemo(() => new Set(sel), [sel]), selMs = useMemo(() => new Set(selM ? [selM] : []), [selM]), units = src.sheet.units;
  if (!boxValid(box)) return null;
  return (
    <div className="stage-col">
      {ms.hint && <div className="hint-bar small" role="status">{ms.hint}</div>}
      <PanZoomCanvas testId="site-section" box={box} fitKey={`${sec.id}-${Math.round(res.L)}`} label={title} keepInView cursor={ms.hint ? 'crosshair' : 'default'}
        pointer={{ down: (e, w) => ms.down(e, w, k.current), move: (e, w) => { ms.move(e, w, k.current); }, up: () => { ms.up(); }, hover: (w) => ms.hover(w, k.current) }}
        render={(ctx) => {
          k.current = ctx.k;
          return (
            <>
              {same('section', [res, sec, hl, units, src.hide], ctx, (c) => renderSiteSection(res, c, { mode: sec.mode, showDims: sec.showDims && !src.hide, showLevels: sec.showLevels, highlight: hl, units }))}
              {!src.hide && <g data-testid="section-dims">{renderMeasures(src.list, ctx, selMs)}</g>}
              {ms.over(ctx)}
            </>
          );
        }} />
    </div>
  );
}
