// 6.1: the measuring panels of a house: its measurements, what an exact number moves, and the automatic dimensions.

import { deleteUnlocked } from '../../building/edit';
import { changeAt, type MeasurePlace } from '../../building/measureEdit';
import type { BuildingModel } from '../../building/model';
import type { BuildingData, MeasureView } from '../../building/types';
import { type DrawnMeasure, type Looked, type Measure, MEASURE_KINDS } from '../../measure/model';
import { Check, toast } from '../common';
import { endChange, type MeasureHost, patchMeasure, setMeasureView, setUnits } from '../measure/host';
import { MeasurePanel, MeasureProps } from '../measure/MeasurePanel';
import { useBldUi } from './bldUi';
import type { SetB } from './PlanEditor';

/** Removes a measurement, unless it is locked. */
export function dropMeasure(d: BuildingData, setData: SetB, id: string) {
  const r = deleteUnlocked(d, [id]);
  setData(() => r.data);
  if (useBldUi.getState().sel.includes(id)) useBldUi.getState().select(r.kept);
  if (r.note) toast(r.note);
}

function useHost(d: BuildingData, setData: SetB, projectId: string, look: (m: Measure) => Looked | null): MeasureHost {
  const tool = useBldUi((s) => s.tool), sel = useBldUi((s) => s.sel);
  return {
    projectId, look, sel, units: d.units ?? 'm', hide: !!d.measureView?.hide, kind: tool.t === 'measure' ? tool.kind : null,
    setUnits: (u) => setData((dd) => setUnits(dd, u)), setHide: (hide) => setData((dd) => setMeasureView(dd, { hide })),
    setKind: (kind) => useBldUi.getState().setTool({ t: 'measure', kind }), done: () => useBldUi.getState().setTool({ t: 'select' }),
    select: (id) => useBldUi.setState({ tool: { t: 'select' }, sel: [id], surf: [] }),
    patch: (id, p, record) => setData((dd) => patchMeasure(dd, id, p), record), remove: (id) => dropMeasure(d, setData, id),
  };
}

interface Props { d: BuildingData; setData: SetB; projectId: string; look: (m: Measure) => Looked | null }

/** The panel of the measuring tool, for a plan or for a section. */
export function BldMeasurePanel({ d, setData, projectId, look, list, inSection }: Props & { list: DrawnMeasure[]; inSection: boolean }) {
  const host = useHost(d, setData, projectId, look), v = d.measureView ?? {};
  const view = (patch: MeasureView) => setData((dd) => setMeasureView(dd, patch));
  return (
    <MeasurePanel host={host} kinds={MEASURE_KINDS.filter((k) => !inSection || k.inSection)} list={list}>
      {!inSection && (
        <fieldset className="measure-auto" disabled={!!v.hide}>
          <legend className="small">מידות אוטומטיות</legend>
          <Check checked={!!v.chain} onChange={(on) => view({ chain: on })}>שרשראות מידה מחוץ לבית (פינות ופתחים)</Check>
          <Check checked={!!v.outer} onChange={(on) => view({ outer: on })}>אורך ורוחב כלליים</Check>
          <Check checked={!!v.rooms} onChange={(on) => view({ rooms: on })}>מידות פנים של כל חדר</Check>
        </fieldset>
      )}
    </MeasurePanel>
  );
}

/** Properties of one measurement. place: what it lies on in a section. */
export function BldMeasureProps({ d, model, setData, projectId, look, drawn, place }: Props & { model: BuildingModel; drawn: DrawnMeasure; place?: MeasurePlace }) {
  const host = useHost(d, setData, projectId, look), end = (k: 0 | 1) => endChange(changeAt(d, model, drawn.m, k, place), (next) => setData(() => next));
  return <MeasureProps host={host} drawn={drawn} ends={[end(0), end(1)]} />;
}
