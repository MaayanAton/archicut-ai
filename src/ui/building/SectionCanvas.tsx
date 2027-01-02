// 6.1: the drawing of a section or an elevation of a house, which can be measured.

import { useEffect, useMemo, useRef } from 'react';
import { useStore } from '../../document/store';
import { sectionMeasures, shownMeasurePts } from '../../building/measures';
import type { BuildingModel } from '../../building/model';
import { type Behind, renderBehind } from '../../building/render/outside';
import { bSectionBox, renderBSection } from '../../building/render/section';
import type { BSectionResult } from '../../building/section';
import type { BldSection, BuildingData } from '../../building/types';
import { addPt, boxValid, padBox } from '../../drawing/viewport';
import { MEASURE_KINDS, measureKind } from '../../measure/model';
import { renderMeasures } from '../../measure/render';
import { PanZoomCanvas } from '../PanZoomCanvas';
import { useSame, useStill } from '../still';
import { putMeasure } from '../measure/host';
import { useMeasureLayer } from '../measure/layer';
import type { SetB } from './PlanEditor';
import { useBldUi } from './bldUi';
import { dropMeasure } from './measureHost';
import { sectionSheet } from './measureSheets';

/** behind: the neighbours and the garden, which stand behind the house in this drawing. */
export function SectionCanvas({ projectId, d, model, res, sec, title, setData, behind = null }: { projectId: string; d: BuildingData; model: BuildingModel; res: BSectionResult; sec: BldSection; title: string; setData: SetB; behind?: Behind | null }) {
  const tool = useBldUi((s) => s.tool), sel = useBldUi((s) => s.sel), U = d.units ?? 'm', hide = !!d.measureView?.hide;
  const sheet = useMemo(() => sectionSheet(d, model, res, sec.id, setData), [d, model, res, sec.id, setData]);
  const list = useMemo(() => sectionMeasures(d, model, res, sec.id), [d, model, res, sec.id]);
  const ms = useMeasureLayer(
    { sheet, list, hide, put: (m, first) => { if (first) useStore.getState().checkpoint(projectId); setData((dd) => putMeasure(dd, m), false); }, remove: (id) => dropMeasure(d, setData, id) },
    { kind: tool.t === 'measure' && measureKind(tool.kind).inSection ? tool.kind : null, kinds: MEASURE_KINDS, choosing: tool.t === 'select', sel: sel.length === 1 ? sel[0] : null, select: (id) => useBldUi.getState().select(id ? [id] : []) },
  );
  const k = useRef(1);
  const box = useMemo(() => (hide ? [] : shownMeasurePts(list)).reduce((b, p) => addPt(b, p, 300), bSectionBox(res)), [res, list, hide]);
  const hl = useMemo(() => new Set(sel), [sel]);
  // While a measurement is being drawn here, the plan beside it leaves the keyboard alone.
  useEffect(() => { useBldUi.setState({ measuring: ms.drafting ? 'section' : null }); return () => useBldUi.setState({ measuring: null }); }, [ms.drafting]);

  const same = useSame(), still = useStill();
  return (
    <div className="stage-col">
      {ms.hint && <div className="hint-bar small" role="status">{ms.hint}</div>}
      <PanZoomCanvas testId="bld-section" box={boxValid(box) ? box : padBox(bSectionBox(res), 0)} fitKey={`${sec.id}-${sec.mode}-${sec.side}`} label={title} keepInView cursor={ms.hint ? 'crosshair' : 'default'}
        pointer={{ down: (e, w) => ms.down(e, w, k.current), move: (e, w) => { ms.move(e, w, k.current); }, up: () => { ms.up(); }, hover: (w) => ms.hover(w, k.current) }}
        render={(ctx) => {
          k.current = ctx.k;
          return (
            <>
              {same('section', [res, sec, hl, U, hide, behind], ctx, (x) => renderBSection(res, x, { mode: sec.mode, showDims: sec.showDims && !hide, showLevels: sec.showLevels, highlight: hl, units: U, behind: behind && { s0: behind.s0, s1: behind.s1, node: still('behind', [behind], x, (c) => renderBehind(behind, c)) } }))}
              {!hide && <g>{renderMeasures(list, ctx, hl)}</g>}
              {ms.over(ctx)}
            </>
          );
        }} />
    </div>
  );
}
