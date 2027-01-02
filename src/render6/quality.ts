// 6.0: the four graphics modes of the 3D views, and the automatic choice by the device's speed.
// Every mode renders the same model: only the look (light, shadows, detail) changes, never sizes or positions.
// 6.1: these are the levels of the working view; the final render has its own (ui/view3d/proStore.ts).

export type QualityMode = 'performance' | 'balanced' | 'high' | 'pro';

export interface QualitySpec {
  label: string;
  hint: string;
  /** Upper limit of the device pixel ratio. */
  pixelRatio: number;
  shadows: boolean;
  /** Size of the sun's shadow map, px. */
  shadowMap: number;
  /** Soft shadow radius (PCF filter). */
  shadowRadius: number;
  /** Screen-space ambient occlusion (soft contact shadows in corners and under furniture). */
  ao: boolean;
  aoSamples: number;
  /** Anti-aliasing after the effects: none, FXAA (fast) or SMAA (sharper). The canvas itself is multisampled. */
  aa: 'none' | 'fxaa' | 'smaa';
  /** Multisampling of the scene picture (0 = off: FXAA alone smooths the edges, much lighter for weak devices). */
  msaa: number;
  /** Size of one face of the environment cube used for lighting and reflections, px. */
  envSize: number;
  /** 6.1: size of one side of the picture of the room that shiny things mirror, px. */
  mirror: number;
  /** Detailed 3D models of furniture (sofas with cushions, chairs with legs...). */
  detail: boolean;
  /** Texture size per repeat, px. */
  texPx: number;
  /** 6.1: how fine the pictures of materials are, and how much memory they may take (surface/store.ts). */
  surfaces: 'low' | 'mid' | 'high' | 'ultra';
  /** Relief (normal maps) on textured materials. */
  normalMaps: boolean;
  /** Most lamps that light the scene at night. */
  maxLamps: number;
  /** Window light: soft sky light entering through the nearest windows (area lights). */
  windowLights: number;
  /** 6.1: real light in the rooms, worked out in the background (light/rooms.ts), instead of window lights. */
  rooms: boolean;
  /** Glow around bright lamps and the sun at night. */
  bloom: boolean;
  /** Distant landscape: number of trees / houses scattered in the far scene (fraction of the full count). */
  landscapeDensity: number;
  /** Animated wind in curtains, plants and water. */
  wind: boolean;
  /** 6.1: when the view rests, this many slightly moved frames are averaged: smooth edges and soft shadows. */
  rest: number;
  /** 6.1: contact shadows in the averaged frames also where moving frames have none. */
  restAo: boolean;
}

export const QUALITY: Record<QualityMode, QualitySpec> = {
  performance: {
    label: 'נמוכה', hint: 'הכי מהיר: למחשבים חלשים ולפרויקטים גדולים במיוחד. רהיטים פשוטים, בלי צללים.',
    pixelRatio: 1, shadows: false, shadowMap: 1024, shadowRadius: 1, ao: false, aoSamples: 8, aa: 'fxaa', msaa: 0, envSize: 128, mirror: 256,
    detail: false, texPx: 256, surfaces: 'low', normalMaps: false, maxLamps: 4, windowLights: 0, rooms: true, bloom: false, landscapeDensity: 0.35, wind: false, rest: 8, restAo: false,
  },
  balanced: {
    label: 'בינונית', hint: 'מתאימה לרוב המחשבים הניידים: צללים, חומרים עם תבליט ורהיטים מפורטים.',
    pixelRatio: 1.5, shadows: true, shadowMap: 2048, shadowRadius: 3, ao: false, aoSamples: 8, aa: 'fxaa', msaa: 4, envSize: 256, mirror: 256,
    detail: true, texPx: 512, surfaces: 'mid', normalMaps: true, maxLamps: 8, windowLights: 4, rooms: true, bloom: false, landscapeDensity: 0.7, wind: true, rest: 16, restAo: true,
  },
  high: {
    label: 'גבוהה', hint: 'למחשבים עם כרטיס מסך טוב: חומרים וצללים חדים יותר, הצללה עדינה בפינות וזוהר סביב מנורות.',
    pixelRatio: 2, shadows: true, shadowMap: 4096, shadowRadius: 4, ao: true, aoSamples: 16, aa: 'smaa', msaa: 4, envSize: 512, mirror: 512,
    detail: true, texPx: 1024, surfaces: 'high', normalMaps: true, maxLamps: 12, windowLights: 8, rooms: true, bloom: true, landscapeDensity: 1, wind: true, rest: 24, restAo: true,
  },
  pro: {
    label: 'אולטרה', hint: 'הכול ברמה המרבית. כבדה גם למחשבים חזקים; לתמונה סופית עדיף הרינדור המקצועי שבסטודיו.',
    pixelRatio: 2, shadows: true, shadowMap: 4096, shadowRadius: 5, ao: true, aoSamples: 24, aa: 'smaa', msaa: 4, envSize: 512, mirror: 512,
    detail: true, texPx: 1024, surfaces: 'ultra', normalMaps: true, maxLamps: 16, windowLights: 12, rooms: true, bloom: true, landscapeDensity: 1, wind: true, rest: 40, restAo: true,
  },
};

export const QUALITY_ORDER: QualityMode[] = ['performance', 'balanced', 'high', 'pro'];

const KEY = 'archicut-6-quality';
const AUTO_KEY = 'archicut-6-quality-auto';

let gpu: string | null = null;
/** The device's GPU, when the browser tells it (used only to guess a good starting mode). */
function gpuName(): string {
  if (gpu !== null) return gpu;
  gpu = '';
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') ?? c.getContext('webgl');
    if (!gl) return gpu;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { /* unknown */ }
  return gpu;
}

/** A first guess from the device (phones and software GPUs start fast; desktop GPUs start high). */
export function guessQuality(): QualityMode {
  if (typeof navigator === 'undefined') return 'balanced';
  return guessFor(gpuName(), { mobile: /android|iphone|ipad|mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && window.innerWidth < 900), memory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8 });
}

/** The starting level for a graphics card, by its name. Graphics built into the processor (Intel UHD, Iris) start in the middle. */
export function guessFor(name: string, o: { mobile: boolean; memory: number }): QualityMode {
  const g = name.toLowerCase();
  if (/swiftshader|llvmpipe|software|basic render/.test(g)) return 'performance';
  if (o.memory <= 2) return 'performance';
  if (o.mobile) return 'balanced';
  if (/nvidia|geforce|rtx|radeon rx|apple m[1-9]|apple gpu/.test(g) && o.memory >= 8) return 'high';
  return 'balanced';
}

export function loadQuality(): { mode: QualityMode; auto: boolean } {
  try {
    const auto = localStorage.getItem(AUTO_KEY) !== '0';
    const m = localStorage.getItem(KEY) as QualityMode | null;
    if (!auto && m && QUALITY[m]) return { mode: m, auto };
    return { mode: learned() ?? guessQuality(), auto: true };
  } catch { return { mode: 'balanced', auto: true }; }
}

export function saveQuality(mode: QualityMode, auto: boolean) {
  try { localStorage.setItem(KEY, mode); localStorage.setItem(AUTO_KEY, auto ? '1' : '0'); } catch { /* private mode */ }
}

const LEARNED = 'archicut-61-quality-learned';

/** 6.1: the level the automatic choice settled on, on this machine (forgotten when its graphics card changes). */
function learned(): QualityMode | null {
  try {
    const l = JSON.parse(localStorage.getItem(LEARNED) ?? 'null') as { gpu: string; mode: QualityMode } | null;
    return l && l.gpu === gpuName() && QUALITY[l.mode] ? l.mode : null;
  } catch { return null; }
}

/** The highest level that fits, for projects where a higher one was too slow (until the page is closed). */
const caps = new Map<string, QualityMode>();

/**
 * 6.1: the automatic choice after a movement that was too slow (−1) or easy (1) for the level: the next level, or null
 * to stay. It never goes above 'high' (the top level is for those who ask for it), and does not try a level again that
 * was too slow for the project.
 */
export function autoStep(project: string, mode: QualityMode, dir: -1 | 1): QualityMode | null {
  const next = QUALITY_ORDER[QUALITY_ORDER.indexOf(mode) + dir];
  if (!next || QUALITY_ORDER.indexOf(next) > QUALITY_ORDER.indexOf(caps.get(project) ?? 'high')) return null;
  if (dir < 0) caps.set(project, next);
  try { localStorage.setItem(LEARNED, JSON.stringify({ gpu: gpuName(), mode: next })); } catch { /* private mode */ }
  return next;
}
