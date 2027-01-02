// 6.0 template library: one list of the building and site templates. Opening a template creates an ordinary new
// project (not a demo): it can be changed, saved, exported and duplicated like any other. Sample values only.

import type { Project } from './types';
import { newProject, uid } from './factory';
import type { BuildingData } from '../building/types';
import { BUILDING_TEMPLATES } from '../building/templates6';
import { demoSeasideHouse } from '../building/demo6';
import { demoFamilyHouse } from '../building/demo61';
import { inDetail } from '../building/designItem';
import type { SiteData } from '../site/types';
import { SITE_TEMPLATES } from '../site/templates6';
import { demoGrandParkData } from '../site/demo4';
import { buildSiteModel } from '../site/section';
import { autoSheet } from '../site/render/sheet';

type Id = () => string;

export type TemplateGroup = 'houses' | 'rooms' | 'outdoor';

export const TEMPLATE_GROUPS: { id: TemplateGroup; label: string }[] = [
  { id: 'houses', label: 'בתים ודירות' },
  { id: 'rooms', label: 'חדרים' },
  { id: 'outdoor', label: 'גינות, פארקים ושכונות' },
];

export type Template6 =
  | { id: string; type: 'building'; group: TemplateGroup; name: string; desc: string; make: (id: Id) => BuildingData }
  | { id: string; type: 'site'; group: TemplateGroup; name: string; desc: string; concept?: true; make: (id: Id) => SiteData };

/** A site template with a submission sheet laid out automatically (plan, 3D view, legend), like the demos. */
const withSheet = (make: (id: Id) => SiteData, paper: 'A1' | 'A2' = 'A1') => (id: Id): SiteData => {
  const d = make(id);
  if (!d.sheets.length) d.sheets = [autoSheet(d, buildSiteModel(d), { id: id(), name: 'גיליון הגשה', paper, orientation: 'landscape', blackWhite: false, frame: true, ruler: true }, id, '')];
  return d;
};

const bt = (id: string) => BUILDING_TEMPLATES.find((t) => t.id === id)!;
const st = (id: string) => SITE_TEMPLATES.find((t) => t.id === id)!;
const b = (id: string, group: TemplateGroup): Template6 => ({ id: bt(id).id, type: 'building', group, name: bt(id).name, desc: bt(id).desc, make: bt(id).make });
const s = (id: string, concept = false): Template6 => ({ id: st(id).id, type: 'site', group: 'outdoor', name: st(id).name, desc: st(id).desc, ...(concept ? { concept: true as const } : {}), make: withSheet(st(id).make) });

export const TEMPLATES6: Template6[] = [
  { id: 'house-family', type: 'building', group: 'houses', name: 'בית משפחה עם גג מעוגל', desc: 'בית דו־קומתי ברחוב של וילות: קמרון עם סקיילייטים, כיפת זכוכית מעל מדרגות מעוגלות, דלתות כיס וג׳קוזי על הדק.', make: demoFamilyHouse },
  b('house-modern', 'houses'),
  { id: 'house-sea', type: 'building', group: 'houses', name: 'בית יוקרתי מול הים', desc: 'בית בקומה אחת עם ויטרינות זכוכית לים, בריכה, דק וגינה. נוף ים בשקיעה.', make: (id) => inDetail(demoSeasideHouse(id)) },
  b('house-med', 'houses'),
  b('house-rustic', 'houses'),
  b('house-pool', 'houses'),
  b('apartment', 'houses'),
  b('room-living', 'rooms'),
  b('room-kitchen', 'rooms'),
  b('room-bedroom', 'rooms'),
  s('garden'),
  { id: 'park', type: 'site', group: 'outdoor', name: 'פארק עירוני', desc: 'פארק 90×60 מ׳: שער, ציר ראשי, כיכר מזרקה, גן משחקים, מגרשי ספורט, גבעה עם אמפיתאטרון וגן מים.', make: demoGrandParkData },
  s('lane'),
  s('neighbourhood', true),
  s('compound', true),
];

export const templateById = (id: string) => TEMPLATES6.find((t) => t.id === id);

/** The template's data, for its preview picture only (never saved). */
export const templatePreviewData = (t: Template6): BuildingData | SiteData => t.make(uid);

/** A new, ordinary project from a template (fresh ids, not a demo, title block filled with its name). */
export function projectFromTemplate(t: Template6, name = t.name): Project {
  const p = newProject(t.type, name);
  if (p.type === 'building' && t.type === 'building') {
    p.data = t.make(uid);
    p.data.info = { ...p.data.info, projectTitle: name };
    p.print = { ...p.print, paper: 'A3', orientation: 'landscape', scale: 100, blackWhite: false };
  } else if (p.type === 'site' && t.type === 'site') {
    p.data = t.make(uid);
    p.data.info = { ...p.data.info, projectTitle: name };
    p.print = { ...p.print, paper: 'A3', orientation: 'landscape', scale: 500, blackWhite: false };
  }
  p.titleBlock = { ...p.titleBlock, title: name };
  return p;
}
