import { defaultEpureSettings, type SpacePoint } from '../geometry/projection';
import type { SolidParams } from '../geometry/solids';
import { emptySite } from '../site/migrate';
import { DEMO_PARK_NAME, demoParkData } from '../site/demo';
import { emptyBuilding } from '../building/migrate';
import { DEMO_APARTMENT_NAME, DEMO_HOUSE_NAME, DEMO_RENOVATION_NAME, demoApartment, demoHouse, demoRenovation } from '../building/demo';
import { DEMO4_APARTMENT_NAME, DEMO4_HOUSE_NAME, DEMO4_SHOWROOM_NAME, demoLuxuryHouse, demoModernApartment, demoShowroom } from '../building/demo4';
import { DEMO4_PARK_NAME, demoGrandParkData } from '../site/demo4';
import { DEMO6_SEASIDE_NAME, demoSeasideHouse } from '../building/demo6';
import { DEMO61_FAMILY_NAME, demoFamilyHouse } from '../building/demo61';
import { inDetail } from '../building/designItem';
import type { BuildingData } from '../building/types';
import type { DrawingData, DrawingElement, PrintSettings, Project, ProjectType, TitleBlock } from './types';

export const uid = () =>
  (globalThis.crypto && 'randomUUID' in globalThis.crypto)
    ? globalThis.crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export const emptyTitleBlock = (title = ''): TitleBlock => ({
  title, name: '', className: '', date: '', exerciseNo: '', submitter: '', grade: '', sheetNo: '',
});

export const defaultPrint = (scale = 1): PrintSettings => ({
  paper: 'A4', orientation: 'portrait', scale, blackWhite: true, ruler: true, frame: true, printerCorrection: 1,
  include: 'both', printBackground: false,
});

export const emptySolid = (kind: SolidParams['kind'] = 'cube'): SolidParams => ({
  kind, a: null, w: null, d: null, h: null, r: null, n: null, rotX: 0, rotY: 0, rotZ: 0,
});

export const emptyDrawing = (): DrawingData => ({
  elements: [], background: null, grid: { size: 10, show: true, snap: true }, layout: 'overlay',
});

export function newProject(type: ProjectType, name: string): Project {
  const base = {
    id: uid(), name, createdAt: Date.now(), updatedAt: Date.now(), demo: false,
    titleBlock: emptyTitleBlock(type === 'projections' ? 'הנדסה תיאורית' : ''),
    print: defaultPrint(1),
  };
  if (type === 'projections')
    return {
      ...base, type,
      data: { points: [], epure: { ...defaultEpureSettings }, axo: { kind: 'cavalier', sideRight: true }, showConstruction: true },
    };
  if (type === 'section')
    return { ...base, type, data: { solid: emptySolid('cube'), plane: { orientation: 'horizontal', tilt: 0, azimuth: 0, offset: 0 } } };
  if (type === 'site') return { ...base, type, print: { ...defaultPrint(200), orientation: 'landscape' }, data: emptySite() };
  if (type === 'building') return { ...base, type, print: { ...defaultPrint(100), orientation: 'landscape', blackWhite: false }, data: emptyBuilding(uid()) };
  return { ...base, type, data: emptyDrawing() };
}

const P = (name: string, x: number | null, y: number | null, z: number | null): SpacePoint => ({ id: uid(), name, x, y, z });

const el = <T extends Omit<DrawingElement, 'id' | 'style' | 'width'>>(e: T, style: DrawingElement['style'] = 'solid', width = 0.35) =>
  ({ id: uid(), style, width, ...e }) as unknown as DrawingElement;

/**
 * Demonstration projects. All numbers here are invented sample values for trying
 * the app, clearly labelled as such. They are NOT taken from the course exercise.
 */
export function demoProjects(): Project[] {
  const now = Date.now();
  const mk = (p: Project, offset: number): Project => ({ ...p, demo: true, createdAt: now - offset, updatedAt: now - offset });

  const proj = newProject('projections', 'הדגמה: היטלי נקודות');
  if (proj.type === 'projections') {
    proj.data.points = [
      P('A', 40, 18, 28),
      P('B', 25, 28, 12),
      P('C', 58, 0, 22), // on pi2
      P('D', 10, 20, 0), // on pi1
      P('E', 72, -14, 24), // behind pi2 (quadrant II)
    ];
    proj.titleBlock = { ...proj.titleBlock, title: 'הנדסה תיאורית – הדגמה' };
  }

  const cube = newProject('section', 'הדגמה: חתך אלכסוני בקובייה');
  if (cube.type === 'section') {
    cube.data.solid = { ...emptySolid('cube'), a: 100, rotZ: 0 };
    cube.data.plane = { orientation: 'horizontal', tilt: 45, azimuth: 0, offset: 0 };
    cube.titleBlock.title = 'חתך בקובייה – הדגמה';
  }

  const cyl = newProject('section', 'הדגמה: חתך משופע בגליל');
  if (cyl.type === 'section') {
    cyl.data.solid = { ...emptySolid('cylinder'), r: 40, h: 140 };
    cyl.data.plane = { orientation: 'horizontal', tilt: 35, azimuth: 0, offset: 0 };
    cyl.titleBlock.title = 'חתך בגליל – הדגמה';
  }

  const cone = newProject('section', 'הדגמה: חתכי חרוט');
  if (cone.type === 'section') {
    cone.data.solid = { ...emptySolid('cone'), r: 50, h: 120 };
    cone.data.plane = { orientation: 'horizontal', tilt: 40, azimuth: 0, offset: -10 };
    cone.titleBlock.title = 'חתך בחרוט – הדגמה';
  }

  const draw = newProject('drawing', 'הדגמה: חדר עם מידות');
  if (draw.type === 'drawing') {
    draw.print.scale = 50;
    draw.data.grid.size = 100;
    draw.data.elements = [
      el({ kind: 'rect', x: 0, y: 0, w: 4000, h: 3000, angle: 0 }, 'solid', 0.5),
      el({ kind: 'line', a: { x: 900, y: 0 }, b: { x: 1800, y: 0 } }, 'dashed', 0.25),
      el({ kind: 'circle', c: { x: 3000, y: 2000 }, r: 450 }, 'solid', 0.25),
      el({ kind: 'dim', a: { x: 0, y: 3000 }, b: { x: 4000, y: 3000 }, offset: 500 }, 'solid', 0.18),
      el({ kind: 'dim', a: { x: 4000, y: 3000 }, b: { x: 4000, y: 0 }, offset: 500 }, 'solid', 0.18),
      el({ kind: 'text', p: { x: 1600, y: 900 }, text: 'חדר (נתוני הדגמה)', size: 4 }, 'solid', 0.25),
    ];
    draw.titleBlock.title = 'תוכנית חדר – הדגמה';
  }

  // The newest demos are made last so that they come first on the home screen.
  const b3 = demoBuildingProjects();
  const v4 = demoV4Projects();
  const v6 = demoV6Projects(), v61 = demoV61Projects();
  return [...v61, ...v6, ...v4, ...b3, mk(demoParkProject(), 0), mk(proj, 1000), mk(cube, 2000), mk(cyl, 3000), mk(cone, 4000), mk(draw, 5000)];
}

/** The site-planning demonstration: "פארק ציבורי לדוגמה", 60 × 40 m, with sample values only. */
export function demoParkProject(): Project {
  const park = newProject('site', `הדגמה: ${DEMO_PARK_NAME}`);
  if (park.type === 'site') {
    park.data = demoParkData(uid);
    park.print = { ...park.print, paper: 'A3', orientation: 'landscape', scale: 200, blackWhite: false };
    park.titleBlock = { ...park.titleBlock, title: `${DEMO_PARK_NAME} – הדגמה` };
  }
  return { ...park, demo: true };
}

/** The three building demonstrations of version 3.0 (an apartment, a two-storey house, a renovation). Sample values only. */
export function demoBuildingProjects(): Project[] {
  const now = Date.now();
  const list: [string, (id: () => string) => BuildingData, PrintSettings['paper']][] = [
    [DEMO_APARTMENT_NAME, demoApartment, 'A3'],
    [DEMO_HOUSE_NAME, demoHouse, 'A3'],
    [DEMO_RENOVATION_NAME, demoRenovation, 'A3'],
  ];
  return list.map(([name, make, paper], i) => {
    const p = newProject('building', name);
    if (p.type !== 'building') return p;
    p.data = make(uid);
    p.print = { ...p.print, paper, orientation: 'landscape', scale: 100, blackWhite: false };
    p.titleBlock = { ...p.titleBlock, title: p.data.info.projectTitle };
    return { ...p, demo: true, createdAt: now + 30 - i * 10, updatedAt: now + 30 - i * 10 };
  });
}

/** The four demonstrations of version 4.0 (a modern apartment with a study ממ״ד, a luxury house, an expanded park
 *  with a monumental gate, a materials showroom). Sample values only, clearly labelled as study demos. */
export function demoV4Projects(): Project[] {
  const now = Date.now();
  const list: [string, (id: () => string) => BuildingData, PrintSettings['paper']][] = [
    [DEMO4_APARTMENT_NAME, demoModernApartment, 'A3'],
    [DEMO4_HOUSE_NAME, demoLuxuryHouse, 'A3'],
    [DEMO4_SHOWROOM_NAME, demoShowroom, 'A3'],
  ];
  const out: Project[] = list.map(([name, make, paper], i) => {
    const p = newProject('building', name);
    if (p.type !== 'building') return p;
    p.data = make(uid);
    p.print = { ...p.print, paper, orientation: 'landscape', scale: 100, blackWhite: false };
    p.titleBlock = { ...p.titleBlock, title: p.data.info.projectTitle };
    return { ...p, demo: true, createdAt: now + 90 - i * 10, updatedAt: now + 90 - i * 10 };
  });
  const park = newProject('site', `הדגמה 4.0: ${DEMO4_PARK_NAME}`);
  if (park.type === 'site') {
    park.data = demoGrandParkData(uid);
    park.print = { ...park.print, paper: 'A3', orientation: 'landscape', scale: 250, blackWhite: false };
    park.titleBlock = { ...park.titleBlock, title: `${DEMO4_PARK_NAME} – הדגמה` };
  }
  out.splice(2, 0, { ...park, demo: true, createdAt: now + 75, updatedAt: now + 75 });
  return out;
}

/** The demonstrations of version 6.0 (realistic visualisation): each one a real, editable project with its saved
 *  cameras, landscape and time of day. Sample values only, clearly labelled as demos. Since 6.1 with detailed furniture. */
export const demoV6Projects = (): Project[] => [houseDemo(DEMO6_SEASIDE_NAME, (id) => inDetail(demoSeasideHouse(id)), 190)];

/** The demonstration of version 6.1: a family house in its street, with what 6.1 added. */
export const demoV61Projects = (): Project[] => [houseDemo(DEMO61_FAMILY_NAME, demoFamilyHouse, 220)];

/** later: how much (ms) after the other demos it counts as made, so that the newest come first on the home screen. */
function houseDemo(name: string, make: (id: () => string) => BuildingData, later: number): Project {
  const p = newProject('building', name), at = Date.now() + later;
  if (p.type !== 'building') return p;
  p.data = make(uid);
  p.print = { ...p.print, paper: 'A3', orientation: 'landscape', scale: 100, blackWhite: false };
  p.titleBlock = { ...p.titleBlock, title: p.data.info.projectTitle };
  return { ...p, demo: true, createdAt: at, updatedAt: at };
}
