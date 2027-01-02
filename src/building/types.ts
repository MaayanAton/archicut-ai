// Data model of the "building planning and interior design" module (תכנון מבנים ועיצוב פנים).
// Plain JSON only. One model feeds the plans, the 3D model, the sections and elevations, the tables and the sheets.
//
// Units: every length is in real-world millimetres (like the rest of the app). Levels (z) are absolute heights in
// millimetres where 0 is the project's ±0.00. The interface shows metres. Angles are degrees, counter-clockwise,
// 0 = along +X. The plan uses +Y as "up on the screen".

import type { Vec2 } from '../geometry/vec';
import type { BackgroundImage } from '../document/types';
import type { Measure } from '../measure/model';
import type { Units } from '../site/units';
import type { SiteElement } from '../site/types';
import type { AroundKind } from '../town/around';
import type { GardenLook } from '../town/ownStyles';

/** Version of the building data inside a project. Raised when the shape changes; see migrate.ts. */
export const BUILDING_SCHEMA = 1;

/**
 * Renovation phase of an element. Projects that are not renovations keep everything as 'new' and never show phases.
 * existing = stays; demolish = exists today and is removed in the proposal; new = added by the proposal.
 */
export type Phase = 'existing' | 'demolish' | 'new';

export const PHASE_LABELS: Record<Phase, string> = { existing: 'קיים', demolish: 'להריסה', new: 'חדש' };

/** Which state of a renovation a view shows. */
export type ViewState = 'existing' | 'demolition' | 'proposed' | 'compare';

export const VIEW_STATE_LABELS: Record<ViewState, string> = {
  existing: 'מצב קיים',
  demolition: 'תוכנית הריסה',
  proposed: 'מצב מוצע',
  compare: 'השוואה',
};

export type LevelKind = 'basement' | 'ground' | 'upper' | 'mezzanine' | 'roof';

export const LEVEL_KIND_LABELS: Record<LevelKind, string> = {
  basement: 'מרתף', ground: 'קומת קרקע', upper: 'קומה נוספת', mezzanine: 'מפלס ביניים', roof: 'קומת גג',
};

export interface Level {
  id: string;
  name: string;
  kind: LevelKind;
  /** Level of the finished floor, mm (absolute). */
  elevation: number;
  /** Clear height from the floor to the ceiling, mm. Walls default to this height. */
  ceilingHeight: number;
  /** Thickness of this level's floor slab (below the elevation), mm. */
  slabThickness: number;
  /** Generate the floor slab from the outline of the walls. */
  autoFloor: boolean;
  /** Generate a ceiling slab when there is no level directly above. */
  autoCeiling: boolean;
  /** Background plan for this level (uploaded image or PDF page), placed with its bottom-left corner at bgOrigin. */
  background: BackgroundImage | null;
  bgOrigin: Vec2;
  bgLocked: boolean;
}

/**
 * Finish of a surface. Version 3.0 stored only material and colour; version 4.0 adds optional fields (v: 4 and the
 * texture settings). A finish without v keeps its 3.0 look, so stored projects do not change until they are edited.
 */
export interface Finish {
  material: string;
  color: string;
  /** Set when the finish was edited in 4.0: textures, sizes and joints below are used. */
  v?: 4;
  /** Second colour of patterned materials (wallpaper print, veins). */
  color2?: string;
  /** Tile, plank or pattern size, mm. */
  tw?: number;
  th?: number;
  /** Texture rotation, degrees. */
  angle?: number;
  layout?: import('../materials/catalog').Layout;
  grout?: string;
  groutW?: number;
  /** 0 glossy … 1 matte. */
  rough?: number;
  metal?: number;
  opacity?: number;
  /** Custom local image (id in BuildingData.images), used as the texture. */
  img?: string;
  /** 4.0: moves the pattern on a wall face, mm: from the face's left edge (as seen in front of it) and from the floor. */
  ox?: number;
  oy?: number;
}

/** Extra fields shared by every element in 4.0 (all optional, so 3.0 data stays valid). */
export interface ElExtra {
  /** A locked element is not moved, rotated or deleted by ordinary editing. */
  locked?: boolean;
  /** A hidden element is kept in the project but not drawn. */
  hidden?: boolean;
  /** Layer id (BuildingData.layers). */
  layer?: string;
}

/** Part of one face of a wall with its own finish (tiles up to 1.20 m, an accent strip...). Heights from the floor. */
export interface WallZone {
  id: string;
  side: 'L' | 'R';
  /** Along the wall from its start, mm; null = from the start / to the end of the face. */
  s0: number | null;
  s1: number | null;
  z0: number;
  /** null = up to the top of the wall. */
  z1: number | null;
  finish: Finish;
  name?: string;
  /** 5.0: the zone is a room's part of a shared wall side: its extents follow the room (see surfaces.ts). */
  room?: string;
  seg?: true;
}

export type WallKind = 'exterior' | 'interior' | 'partition';

export const WALL_KIND_LABELS: Record<WallKind, string> = { exterior: 'קיר חיצוני', interior: 'קיר פנימי', partition: 'מחיצה' };

export interface Wall extends ElExtra {
  id: string;
  levelId: string;
  /** Centre line from a to b. "Left" means left of a→b. */
  a: Vec2;
  b: Vec2;
  thickness: number;
  /** null = the level's ceiling height. */
  height: number | null;
  kind: WallKind;
  phase: Phase;
  /** Finishes of the left and right faces (paint colours, cladding). */
  left: Finish;
  right: Finish;
  /** Colour of the wall's body (seen on top and at free ends). */
  core: string;
  /** 4.0: partial finishes on the faces, drawn over the face finish in order. */
  zones?: WallZone[];
}

export type OpeningKind =
  | 'door' | 'door-double' | 'door-sliding' | 'door-entry' | 'door-glass'
  | 'window' | 'window-sliding' | 'window-fixed' | 'window-large' | 'vitrine';

/** Outline of an opening in the wall's elevation (4.0). Curved shapes cut a real curved hole. */
export type OpeningShape = 'rect' | 'arch' | 'segment' | 'pointed' | 'ellipse' | 'round' | 'oval';

export const OPENING_SHAPE_LABELS: Record<OpeningShape, string> = {
  rect: 'מלבני', arch: 'קשת חצי־עגולה', segment: 'קשת שטוחה (מקטע)', pointed: 'קשת מחודדת', ellipse: 'קשת אליפטית', round: 'עגול', oval: 'אליפטי (סגלגל)',
};

/** Special kinds of openings (4.0), stored with a 3.0 kind so that 3.0 still opens the project. */
export type OpeningVariant = 'passage' | 'barn' | 'protected' | 'deco' | 'grid' | 'niche' | 'metal' | 'pivot';

export interface Opening extends ElExtra {
  id: string;
  wallId: string;
  kind: OpeningKind;
  /** Distance along the wall from its start (a) to the opening's centre, mm. */
  pos: number;
  width: number;
  height: number;
  /** Height of the bottom of the opening above the floor (0 for doors), mm. */
  sill: number;
  /** Which face of the wall a door swings towards: 'L' = left of a→b, 'R' = right. */
  side: 'L' | 'R';
  /** Hinge side, seen along a→b: at the end nearer a ('start') or nearer b ('end'). */
  hinge: 'start' | 'end';
  /** Frame colour and frame material. */
  color: string;
  material: string;
  phase: Phase;
  /** 4.0: outline (default rect). */
  shape?: OpeningShape;
  /** 4.0: height of the arch above its springing line, mm (segment, pointed and elliptical arches). */
  rise?: number;
  variant?: OpeningVariant;
  /** 4.0: depth of a niche from the wall face, mm. */
  depth?: number;
  /** 4.0: glass colour and leaf colour. */
  glass?: string;
  leaf?: string;
  /** Preset the opening was made from (label in the interface). */
  preset?: string;
  /** 6.0: kind of glass (clear, frosted, tinted, textured, coloured, reflective). Without it: clear. */
  glassType?: GlassKind;
  /** 6.0: insect screen on the outer face: fixed frame, sliding, pleated or roller. */
  screen?: ScreenKind;
  /** 6.0: how far the screen is drawn across the opening, 0 … 1 (default 1 = closed). */
  screenClosed?: number;
  /** 6.0: glazing divisions (vertical and horizontal bars inside the glass), 0 = none. */
  divV?: number;
  divH?: number;
  /** 6.0: frame profile width, mm (default 50). */
  frameW?: number;
  /** 6.0: number of sliding or folding leaves (sliding doors and windows, folding doors). */
  leaves?: number;
  /** 6.0: the leaves fold (accordion glass wall) instead of sliding. A separate field (not a variant), so that 5.0
   *  keeps it when it opens and saves the project. */
  fold?: boolean;
  /** 6.1: a pocket door: one leaf, or two, that slide into the wall. With one leaf, hinge says towards which end. */
  pocket?: 'single' | 'double';
  /** 6.1: how far the door stands open, 0 … 1. Without it: swinging doors stand open, sliding ones closed. */
  open?: number;
  /** 6.1: material of the leaf (with its colour), instead of the plain leaf colour. */
  leafFin?: Finish;
  /** 6.1: a leaf with a glass pane in a frame (divV / divH = its glazing bars). */
  leafGlass?: boolean;
}

/** 6.0: glass types. Stored as a word, so older versions ignore it and draw clear glass. */
export type GlassKind = 'clear' | 'frosted' | 'tinted' | 'textured' | 'colored' | 'reflective';
export const GLASS_KIND_LABELS: Record<GlassKind, string> = { clear: 'שקופה', frosted: 'חלבית', tinted: 'כהה', textured: 'מחוספסת', colored: 'צבעונית', reflective: 'רפלקטיבית' };
/** 6.0: insect screens. */
export type ScreenKind = 'fixed' | 'sliding' | 'pleated' | 'roller';
export const SCREEN_LABELS: Record<ScreenKind, string> = { fixed: 'רשת קבועה', sliding: 'רשת הזזה', pleated: 'רשת נגללת בקפלים (פליסה)', roller: 'רשת גלילה' };

export interface FloorFinish {
  material: string;
  color: string;
  /** Tile or plank size, mm (0 = no pattern). */
  tileW: number;
  tileH: number;
  /** Laying direction, degrees. */
  angle: number;
  /** 4.0 fields, as in Finish. */
  v?: 4;
  color2?: string;
  layout?: import('../materials/catalog').Layout;
  grout?: string;
  groutW?: number;
  rough?: number;
  img?: string;
}

/** 4.0: design of a room's ceiling (for illustration only). */
export interface CeilingDesign {
  finish: Finish;
  /** Lowered ceiling: distance below the structural ceiling, mm (0 = none). */
  drop: number;
  /** Decorative beams under the ceiling (0 = none). */
  beams: number;
  beamW: number;
  beamH: number;
  /** Direction of the beams, degrees. */
  beamDir: number;
  beamColor: string;
  /** 6.0: made by a design style (the next style replaces it; a ceiling the user designed only gets a new colour). */
  auto?: true;
  /** 6.1: light hidden behind the edge of a lowered part. */
  cove?: CeilingCove;
}

/** 6.1: the ceiling comes down along the walls ('border') or a panel hangs in the middle ('island'), with light behind the edge. */
export interface CeilingCove {
  kind: 'border' | 'island';
  /** Distance of the edge from the walls, and how far the lowered part is below the rest, mm. */
  band: number;
  depth: number;
  /** The light: lit, strength 0.1..1, tone as in Furniture.light. */
  on: boolean; dim: number; temp: string;
}

/** 4.0: a part of a floor with its own finish (a rug of tiles in a parquet floor, a kitchen strip). */
export interface FloorZone extends ElExtra {
  id: string;
  levelId: string;
  name: string;
  pts: Vec2[];
  floor: FloorFinish;
}

/** Room: either found automatically from the walls around a point (seed), or drawn as a polygon. */
export interface Room extends ElExtra {
  id: string;
  levelId: string;
  name: string;
  mode: 'auto' | 'manual';
  seed: Vec2;
  pts: Vec2[];
  floor: FloorFinish;
  /** In a renovation: in which state the room exists. */
  state: 'all' | 'existing' | 'proposed';
  showArea: boolean;
  /** 4.0: ceiling design. */
  ceiling?: CeilingDesign;
  /** 4.0: a protected room shown for study (ממ״ד להמחשה); never a certified design. */
  safeRoom?: boolean;
}

export type SlabKind = 'floor' | 'ceiling' | 'balcony' | 'void';

export const SLAB_KIND_LABELS: Record<SlabKind, string> = { floor: 'רצפה', ceiling: 'תקרה', balcony: 'מרפסת', void: 'חלל פתוח (פתח ברצפה)' };

export interface Slab extends ElExtra {
  id: string;
  levelId: string;
  kind: SlabKind;
  pts: Vec2[];
  thickness: number;
  /** Top of the slab relative to the level's floor, mm (floor and balcony: usually 0; ceiling: the ceiling height). */
  top: number;
  /** Balcony railing height, mm (0 = none). */
  railing: number;
  color: string;
  material: string;
  phase: Phase;
  /** 6.1: the railing of a balcony (its height is `railing`). Absent: the glass panes of older versions. */
  rail?: RailDesign;
}

/** 6.1: what fills a railing: upright bars, glass, cables, flat rails, or a built wall. */
export type RailKind = 'bars' | 'glass' | 'cables' | 'slats' | 'wall';
export const RAIL_LABELS: Record<RailKind, string> = { bars: 'מוטות', glass: 'זכוכית', cables: 'כבלים', slats: 'פסים אופקיים', wall: 'קיר בנוי' };

export interface RailDesign {
  kind: RailKind;
  /** Height above the steps (at their front edges) or above the floor, mm. */
  h: number;
  /** The handrail. */
  grip: 'round' | 'flat' | 'none';
  /** Finish of the handrail, of the metal parts, and of a built wall. */
  gripFin?: Finish;
  metalFin?: Finish;
  wallFin?: Finish;
  /** Colour of the glass. */
  tint?: string;
}

/** 6.1: where the railing of a stair goes. auto: on every side without a wall. */
export interface StairRail extends RailDesign {
  sides: 'auto' | 'left' | 'right' | 'both' | 'none';
  /** Around the opening in the floor above. */
  top: boolean;
  /** A handrail also where the side runs along a wall. */
  wall?: boolean;
}

export type StairShape = 'straight' | 'L' | 'U';
/** 6.1: stairs that turn all the way. Older versions, which do not know them, show the shape of `shape`. */
export type StairForm = 'curved' | 'spiral';
/** 6.1: how a stair is built: cast, between two side beams, on one beam in the middle, or steps that float. */
export type StairBuild = 'solid' | 'sides' | 'mono' | 'float';
export const BUILD_LABELS: Record<StairBuild, string> = { solid: 'יצוקות', sides: 'קורות צד', mono: 'קורה מרכזית', float: 'מרחפות' };

export const STAIR_SHAPE_LABELS: Record<StairShape, string> = { straight: 'ישרות', L: 'בצורת L', U: 'בצורת U' };

export interface Stair extends ElExtra {
  id: string;
  levelId: string;
  shape: StairShape;
  /** Middle of the first step's front edge. */
  p: Vec2;
  /** Walking direction of the first flight, degrees. */
  rot: number;
  width: number;
  /** Total height difference, mm. */
  rise: number;
  /** Number of risers. */
  risers: number;
  /** Tread depth (going), mm. */
  going: number;
  /** Landing depth for U stairs (the landing of L stairs is width × width), mm. */
  landing: number;
  /** Gap between the two flights of U stairs, mm. */
  gap: number;
  turn: 'left' | 'right';
  /** Cut an opening in the floor slab of the level the stairs reach. */
  cutUpper: boolean;
  color: string;
  material: string;
  phase: Phase;
  /** 6.1: a curved or a spiral stair, how far it turns (degrees), and its inner radius (of the pole of a spiral one), mm. */
  form?: StairForm;
  sweep?: number;
  radius?: number;
  /** 6.1: how it is built. Absent: the plain blocks of older versions. */
  build?: StairBuild;
  /** 6.1: thickness of the steps, mm. */
  tread?: number;
  /** 6.1: the gaps between the steps are closed with boards. */
  closed?: boolean;
  /** 6.1: finish of the steps, and of what carries them. */
  treadFin?: Finish;
  bodyFin?: Finish;
  rail?: StairRail;
  /** 6.1: a strip of light under every step. */
  led?: LightState;
  /** 6.1: the plan of its own level stops at the usual cut line and shows the steps above it dashed. */
  cutLine?: boolean;
}

export type RoofShape = 'flat' | 'shed' | 'gable';

export const ROOF_SHAPE_LABELS: Record<RoofShape, string> = { flat: 'גג שטוח', shed: 'גג חד־שיפועי', gable: 'גג דו־שיפועי' };

export interface Roof extends ElExtra {
  id: string;
  levelId: string;
  shape: RoofShape;
  /** Outline at the wall line. Shed and gable roofs use the rectangle along pts[0]→pts[1]. */
  pts: Vec2[];
  /** Bottom of the roof at the eaves, relative to the level's floor, mm. */
  base: number;
  thickness: number;
  /** Pitch, degrees (shed and gable). */
  slope: number;
  overhang: number;
  /** Parapet height for flat roofs, mm (0 = none). */
  parapet: number;
  /** Fill the triangles under the pitched roof at the ends (gables). */
  gableWalls: boolean;
  color: string;
  material: string;
  phase: Phase;
  /** 5.0: the roof's form (shape keeps the nearest 3.0 / 4.0 shape for older versions of the app). */
  form?: RoofForm;
  /** 5.0: height of the ridge / apex above the eaves at the wall line, mm (null or absent = from the slope). */
  rise?: number | null;
  /** 5.0: radius of a vault or a dome, mm (absent = semicircle / the largest that fits). */
  radius?: number | null;
  /** 5.0: number of peaks of a multi-peak roof. */
  peaks?: number;
  /** 5.0: heights of the corners of a variable roof above the eaves (along the outline from its first point), mm. */
  corners?: number[];
  /** 5.0: the roof's material (absent = plain colour, as before). */
  finish?: Finish;
  /** 6.1: the curve of a vault or a dome (absent = round). */
  profile?: RoofProfile;
  /** 6.1: a dome or a round roof with this many flat sides (absent or 0 = round). */
  sides?: number;
  /** 6.1: the flat roof under a dome is open, so the dome is seen from the room below. */
  openBelow?: boolean;
  /** 6.1: the material of the under side, seen from the room (absent = as the roof itself). */
  under?: Finish;
  /** 6.1: windows and skylights in the roof. */
  windows?: RoofWindow[];
  /** 6.1: walls without a height of their own go up to this roof (absent: they end at the eaves, as before 6.1). */
  walls?: boolean;
  /** 6.1: a roof (or a part of it) made of glass between bars. */
  glass?: RoofGlass;
}

export type RoofProfile = 'round' | 'pointed' | 'parabola' | 'bell';

/** 6.1: a window in the roof. */
export interface RoofWindow {
  id: string;
  kind: 'window' | 'fixed' | 'bubble';
  /** Centre, as a part (0..1) of the roof's length and width at the wall line. */
  x: number;
  y: number;
  /** Clear size along the level line and along the slope, mm. */
  w: number;
  h: number;
  round?: boolean;
  /** Frame colour. */
  color: string;
  glassType?: string;
  /** Glass tint. */
  tint?: string;
  /** How far a roof window stands open, 0..1. */
  open?: number;
}

/** 6.1: glass instead of the opaque roof: all of it, its middle (the top), one side or one end. */
export interface RoofGlass {
  part: 'all' | 'middle' | 'side1' | 'side2' | 'end1' | 'end2';
  /** How much of the roof the part takes, 0..1 (all = 1). */
  share: number;
  type?: string;
  tint?: string;
  /** Colour and width (mm) of the bars, and the distances between them along the roof and up the slope, mm. */
  bar: string;
  barW: number;
  stepA: number;
  stepB: number;
}

export type RoofForm = 'flat' | 'shed' | 'gable' | 'hip' | 'pyramid' | 'spire' | 'cone' | 'dome' | 'vault' | 'multi' | 'butterfly' | 'free';

/** 4.0: state of a light fitting. */
export interface LightState {
  on: boolean;
  /** 0 … 1. */
  dim: number;
  /** Colour of the light: warm, neutral, cold or a custom colour. */
  temp: 'warm' | 'neutral' | 'cold' | string;
}

export interface Furniture extends ElExtra {
  id: string;
  levelId: string;
  /** Catalogue item, see furniture.ts. */
  kind: string;
  name: string;
  p: Vec2;
  rot: number;
  w: number;
  d: number;
  h: number;
  /** Height of the bottom above the floor, mm (upper cabinets, mirrors, lamps). */
  elev: number;
  color: string;
  color2: string;
  material: string;
  phase: Phase;
  /** 4.0: third colour and the materials of the item's parts (slot 1, 2, 3). Without mats the 3.0 look is kept. */
  color3?: string;
  mats?: (string | null)[];
  light?: LightState;
  /** 5.0: options of the library item (curtain folds and sheerness, sink bowls, tap style...). */
  opt?: Record<string, number | string>;
  /** 5.0: the full finish of each slot (gloss, size, direction), used when its material is the slot's material. */
  fins?: (Finish | null)[];
  /** 6.0: added by automatic furnishing (the run's id). "Furnish again" replaces only such items in the room. */
  auto?: string;
  /** 6.1: the detailed design it shows (src/library/designs.ts). Without one the item is drawn by its kind. */
  model?: string;
  /** 6.1: the design is mirrored (its chaise longue is on the other side). */
  flip?: boolean;
}

export interface Column extends ElExtra {
  id: string;
  levelId: string;
  p: Vec2;
  w: number;
  d: number;
  round: boolean;
  rot: number;
  /** null = the level's ceiling height. */
  height: number | null;
  color: string;
  phase: Phase;
}

export interface Beam extends ElExtra {
  id: string;
  levelId: string;
  a: Vec2;
  b: Vec2;
  w: number;
  h: number;
  color: string;
  phase: Phase;
}

export type Annotation =
  | ({ id: string; levelId: string; type: 'dim'; a: Vec2; b: Vec2; offset: number } & ElExtra)
  | ({ id: string; levelId: string; type: 'text'; p: Vec2; text: string; size: number } & ElExtra);

export interface BldSection {
  id: string;
  label: string;
  mode: 'section' | 'elevation';
  a: Vec2;
  b: Vec2;
  /** 1: looking to the left of a→b, -1: looking to the right. */
  side: 1 | -1;
  /** How far beyond the plane elements are drawn, mm. */
  depth: number;
  showDims: boolean;
  showLevels: boolean;
  showFurniture: boolean;
}

export type SheetPaper = 'A4' | 'A3' | 'A2' | 'A1';

export type PlanKind = 'plan' | 'furniture' | 'existing' | 'demolition' | 'proposed';

export const PLAN_KIND_LABELS: Record<PlanKind, string> = {
  plan: 'תוכנית קומה', furniture: 'תוכנית ריהוט', existing: 'תוכנית מצב קיים', demolition: 'תוכנית הריסה', proposed: 'תוכנית מצב מוצע',
};

/** 6.1: what a plan on a sheet shows around the house. */
export type PlanOutside = 'garden' | 'around' | 'top';

export type BSheetItem =
  | { id: string; type: 'plan'; x: number; y: number; scale: number; levelId: string; plan: PlanKind; dims: boolean; title: string; /** 6.1: false = without the project's measurements. */ measures?: boolean;
      /** 6.1: in its garden, also amid its neighbours, or the whole house from above amid them; reach = how far from the plot, mm. */ outside?: PlanOutside; reach?: number }
  | { id: string; type: 'section'; x: number; y: number; scale: number; sectionId: string; title: string; measures?: boolean;
      /** 6.1: with the neighbours and the garden behind the house; reach = how far beside it, mm (missing = as wide as the drawing is). */ behind?: boolean; reach?: number }
  /** 6.0: rich = the 6.0 materials and light; imageKey 'studio' = a studio image (kept as it is, not re-taken). */
  | { id: string; type: 'view3d'; x: number; y: number; w: number; h: number; view: 'iso' | 'persp'; image: string | null; imageKey: string; title: string; rich?: boolean; /** 6.1: amid its garden and its neighbours (with rich). */ around?: boolean }
  | { id: string; type: 'legend'; x: number; y: number; title: string }
  | { id: string; type: 'north'; x: number; y: number; size: number }
  | { id: string; type: 'text'; x: number; y: number; text: string; size: number; bold: boolean }
  | { id: string; type: 'areas'; x: number; y: number; title: string }
  | { id: string; type: 'openings'; x: number; y: number; title: string }
  | { id: string; type: 'info'; x: number; y: number };

export type BSheetItemType = BSheetItem['type'];

export interface SheetInfo {
  projectTitle: string;
  student: string;
  course: string;
  lecturer: string;
  institution: string;
  date: string;
  sheetNo: string;
}

export interface BSheet {
  id: string;
  name: string;
  paper: SheetPaper;
  orientation: 'portrait' | 'landscape';
  blackWhite: boolean;
  frame: boolean;
  ruler: boolean;
  items: BSheetItem[];
}

export interface BuildingData {
  schema: number;
  levels: Level[];
  walls: Wall[];
  openings: Opening[];
  rooms: Room[];
  slabs: Slab[];
  stairs: Stair[];
  roofs: Roof[];
  furniture: Furniture[];
  columns: Column[];
  beams: Beam[];
  annotations: Annotation[];
  sections: BldSection[];
  sheets: BSheet[];
  info: SheetInfo;
  /** Lot boundary (optional), drawn on the ground level. */
  lot: Vec2[];
  /** Level of the ground around the building, mm (drawn in sections and elevations). */
  groundLevel: number;
  /** A renovation project shows phases (existing / demolish / new). */
  renovation: boolean;
  /** Phase given to newly drawn elements in a renovation. */
  drawPhase: Phase;
  grid: { size: number; show: boolean; snap: boolean };
  /** Direction of north on the plan, degrees from +Y, counter-clockwise. */
  north: number;
  /** 4.0: floor zones, layers and local images (custom wallpapers). All optional. */
  floorZones?: FloorZone[];
  layers?: BLayer[];
  images?: CustomImage[];
  /** 6.0: the visualisation settings of the project (landscape, time of day, light, quality of renders). */
  viz?: VizData;
  /** 6.0: saved camera views. */
  cameras?: SavedCamera[];
  /** 6.1: the film of the project: where it goes and how (film/). */
  film?: FilmData;
  /** 6.0: a plan image under the drawing (imported plan, scaled by a known dimension). */
  underlay?: Underlay | null;
  /** 6.0: design alternatives (copies of the finishes and furniture, compared and restored). */
  alternatives?: DesignAlt[];
  /** 6.1: the unit in which lengths are typed and written (stored in mm always). Missing = metres. */
  units?: Units;
  /** 6.1: measurements in plans, sections and elevations. */
  measures?: Measure[];
  /** 6.1: which dimensions are shown. */
  measureView?: MeasureView;
  /** 6.1: the neighbourhood around the house and an automatic garden, made from these few numbers (outside.ts). */
  around?: AroundSettings;
  /** 6.1: what the owner drew outside: paths, lawns, fences, plants, seats... elements of the site module on level ground. */
  yard?: SiteElement[];
}

/** 6.1: the surroundings of a house, as they are saved. */
export interface AroundSettings {
  /** The neighbours and their streets are shown. */
  on: boolean;
  kind: AroundKind;
  size: 1 | 2 | 3;
  /** Where the street passes, degrees in the plan (0 to the right, 90 up). */
  side: number;
  /** Another number gives other houses and another garden. */
  seed: number;
  /** An automatic garden on the project's own plot, as long as nothing was drawn there. */
  garden: boolean;
  /** The style of that garden; missing = as in the neighbourhood. */
  look?: GardenLook;
  /** Another garden of the same style. */
  turn?: number;
  /** Shown in the plan, and in sections and elevations; missing = yes. */
  plan?: boolean; views?: boolean;
  /** In 3D, neighbours that stand between the camera and the house are left out; missing = yes. */
  hide?: boolean;
}

/** 6.1: display of dimensions: hide = none at all; the others are drawn by the app from the model. */
export interface MeasureView {
  hide?: boolean;
  /** The whole building, outside. */
  outer?: boolean;
  /** Every outside wall: corners and openings. */
  chain?: boolean;
  /** Inside of every room. */
  rooms?: boolean;
  /** From every side of the plot to the house. */
  plot?: boolean;
}
/** The drawing of the garden: the `levelId` of the measurements that were put in it. */
export const YARD = '~yard';

/** 6.0: visualisation settings saved with the project. All fields optional; missing = defaults. */
export interface VizData {
  landscape?: string;
  /** Direction the landscape's main view faces, degrees in the plan (−90 = towards −Y, the bottom of the plan). */
  viewDir?: number;
  hour?: number;
  day?: number;
  lat?: number;
  clouds?: number;
  exposure?: number;
  contrast?: number;
  saturation?: number;
  warmth?: number;
  vignette?: number;
  /** Lamps on in daylight too. */
  lampsDay?: boolean;
  /** 6.1: which clouds (absent = fluffy ones). */
  cloudKind?: string;
  /** 6.1: the sun placed by hand: degrees clockwise from north, and above the horizon (absent: where the hour puts it). */
  sunAz?: number;
  sunAlt?: number;
  /** 6.1: the lamps inside and outside (absent = lit), how strong all of them are (1 = as set in each lamp), and warmer (−1) or cooler (1). */
  lampsIn?: boolean;
  lampsOut?: boolean;
  lampPower?: number;
  lampTone?: number;
}

/** 6.0: a saved camera: position, target and lens (mm, degrees). */
export interface SavedCamera {
  id: string;
  name: string;
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
  /** The time of day and landscape of the view, when saved with it. */
  hour?: number;
  landscape?: string;
  /** 6.1: the night view, or a sun that was placed by hand (as in VizData). */
  night?: boolean;
  sunAz?: number;
  sunAlt?: number;
  /** Eye-level (walk) view. */
  eye?: boolean;
  /** 6.1: the photo mode: upright lines stay upright; how far away it is sharp (m) and how blurred the rest is (0: not); light and colour of this picture; the shape of the picture ('16:9', 'a4', …). */
  upright?: boolean;
  focus?: number;
  blur?: number;
  exposure?: number;
  contrast?: number;
  warmth?: number;
  aspect?: string;
  /** 6.1: taken of the house without its ceilings, or also without its roof (missing: the whole house). */
  open?: 'open' | 'bare';
  /** 6.1: … and only up to this storey. */
  upTo?: string;
  /** 6.1: a small picture of it (a data address). */
  pic?: string;
}

/** 6.1: a stop of the project's film. goal: a place of the walk (a room, the garden…); cam: a saved view; air: everything from above; round: a flight around it. */
export interface FilmStop { k: 'goal' | 'cam' | 'air' | 'round'; id?: string; /** Another view of the same place. */ n?: number; /** Seconds. */ stay?: number; /** The picture before melts into this one, even if a way leads here. */ join?: 'melt' }
/** 6.1: the film of a project: only what was chosen; the way from stop to stop is worked out anew (film/plan.ts). */
export interface FilmData {
  /** Where it goes: missing = a short film of the main places; full = the whole tour on foot; cams = the saved views, in their order; own = the stops chosen by hand. */
  plan?: 'full' | 'cams' | 'own';
  /** The stops chosen by hand (kept also while another plan is chosen). */
  stops?: FilmStop[];
  /** Walking, m a second (usual: 1.2). */
  speed?: number;
  /** Shorter or longer stays than usual; none: flights through saved views do not stop on their way. */
  pause?: 'none' | 'short' | 'long';
  /** Names of the places are not shown; the time of day does not follow the saved views. */
  names?: false; hours?: false;
  /** A title at the beginning, and a smaller line under it. */
  title?: string; under?: string;
}

/** 6.0: an imported plan image under the drawing. x, y = world position of the image's bottom-left corner (mm). */
export interface Underlay {
  imageId: string;
  levelId: string;
  x: number;
  y: number;
  /** mm per image pixel. */
  scale: number;
  /** Rotation, degrees counter-clockwise. */
  rot: number;
  opacity: number;
  locked: boolean;
  visible: boolean;
  /** The image has been scaled by a known dimension (otherwise the scale is a guess shown as such). */
  calibrated: boolean;
}

/** 6.0: a design alternative: the finishes and furniture of the project at the time it was saved. */
export interface DesignAlt {
  id: string;
  name: string;
  created: number;
  style?: string;
  data: Pick<BuildingData, 'walls' | 'rooms' | 'furniture' | 'floorZones' | 'openings'>;
  thumb?: string;
}

export interface BLayer { id: string; name: string; visible: boolean; locked: boolean }

/** A picture chosen by the user from the device (for a custom wallpaper). Kept inside the project, never uploaded. */
export interface CustomImage { id: string; name: string; dataUrl: string; w: number; h: number }
