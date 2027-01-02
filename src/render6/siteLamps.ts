// The lamps of a site (streets, paths, gardens) as lights of the 3D view.

import { lightsOf } from '../site/lights';
import type { SiteModel } from '../site/section';
import type { LampDef } from './engine';

export const siteLamps = (model: SiteModel): LampDef[] => model.items.flatMap(({ e, s }) => lightsOf(e, model.terrain, e.kind === 'string-lights' ? s.prims.flatMap((p) => (p.t === 'cyl' ? [{ x: p.c.x, y: p.c.y, z: p.z1 }] : [])) : undefined));
