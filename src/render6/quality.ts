// 6.0: the four graphics modes of the 3D views, and the automatic choice by the device's speed.
// Every mode renders the same model: only the look (light, shadows, detail) changes, never sizes or positions.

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
  /** Detailed 3D models of furniture (sofas with cushions, chairs with legs...). */
  detail: boolean;
  /** Texture size per repeat, px. */
  texPx: number;
  /** Relief (normal maps) on textured materials. */
  normalMaps: boolean;
  /** Most lamps that light the scene at night. */
  maxLamps: number;
  /** Window light: soft sky light entering through the nearest windows (area lights). */
  windowLights: number;
  /** Glow around bright lamps and the sun at night. */
  bloom: boolean;
  /** Distant landscape: number of trees / houses scattered in the far scene (fraction of the full count). */
  landscapeDensity: number;
  /** Animated wind in curtains, plants and water. */
  wind: boolean;
}

export const QUALITY: Record<QualityMode, QualitySpec> = {
  performance: {
    label: 'ביצועים', hint: 'מהיר: למחשבים חלשים ולפרויקטים גדולים. בלי צללים רכים ובלי עומק סביבתי.',
    pixelRatio: 1, shadows: false, shadowMap: 1024, shadowRadius: 1, ao: false, aoSamples: 8, aa: 'fxaa', msaa: 0, envSize: 128,
    detail: false, texPx: 256, normalMaps: false, maxLamps: 4, windowLights: 0, bloom: false, landscapeDensity: 0.35, wind: false,
  },
  balanced: {
    label: 'מאוזן', hint: 'ברירת המחדל לעבודה שוטפת: צללים, חומרים עם תבליט ורהיטים מפורטים.',
    pixelRatio: 1.5, shadows: true, shadowMap: 2048, shadowRadius: 3, ao: false, aoSamples: 8, aa: 'fxaa', msaa: 4, envSize: 256,
    detail: true, texPx: 512, normalMaps: true, maxLamps: 8, windowLights: 4, bloom: false, landscapeDensity: 0.7, wind: true,
  },
  high: {
    label: 'איכות גבוהה', hint: 'הדמיה איכותית: הצללה סביבתית (AO), צללים רכים ברזולוציה גבוהה, אור חלונות והשתקפויות.',
    pixelRatio: 2, shadows: true, shadowMap: 4096, shadowRadius: 4, ao: true, aoSamples: 16, aa: 'smaa', msaa: 4, envSize: 512,
    detail: true, texPx: 1024, normalMaps: true, maxLamps: 12, windowLights: 8, bloom: true, landscapeDensity: 1, wind: true,
  },
  pro: {
    label: 'רינדור מקצועי', hint: 'לצילום הסופי: כל השיפורים ברמה המרבית, ובסטודיו גם רינדור מצטבר (עשרות תמונות מתמזגות לצללים רכים ולקצוות חלקים).',
    pixelRatio: 2, shadows: true, shadowMap: 4096, shadowRadius: 5, ao: true, aoSamples: 24, aa: 'smaa', msaa: 4, envSize: 512,
    detail: true, texPx: 1024, normalMaps: true, maxLamps: 16, windowLights: 12, bloom: true, landscapeDensity: 1, wind: true,
  },
};

export const QUALITY_ORDER: QualityMode[] = ['performance', 'balanced', 'high', 'pro'];

const KEY = 'archicut-6-quality';
const AUTO_KEY = 'archicut-6-quality-auto';

/** The device's GPU, when the browser tells it (used only to guess a good starting mode). */
function gpuName(): string {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') ?? c.getContext('webgl');
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch { return ''; }
}

/** A first guess from the device (phones and software GPUs start fast; desktop GPUs start high). */
export function guessQuality(): QualityMode {
  if (typeof navigator === 'undefined') return 'balanced';
  const g = gpuName().toLowerCase();
  if (/swiftshader|llvmpipe|software|basic render/.test(g)) return 'performance';
  const mobile = /android|iphone|ipad|mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && window.innerWidth < 900);
  if (mobile) return 'balanced';
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  if (/nvidia|geforce|rtx|radeon rx|apple m[1-9]|apple gpu/.test(g) && mem >= 8) return 'high';
  return 'balanced';
}

export function loadQuality(): { mode: QualityMode; auto: boolean } {
  try {
    const auto = localStorage.getItem(AUTO_KEY) !== '0';
    const m = localStorage.getItem(KEY) as QualityMode | null;
    if (!auto && m && QUALITY[m]) return { mode: m, auto };
    return { mode: guessQuality(), auto: true };
  } catch { return { mode: 'balanced', auto: true }; }
}

export function saveQuality(mode: QualityMode, auto: boolean) {
  try { localStorage.setItem(KEY, mode); localStorage.setItem(AUTO_KEY, auto ? '1' : '0'); } catch { /* private mode */ }
}

/**
 * Automatic adjustment: frame times are collected while the view moves; a mode that stays slow (under ~24 fps)
 * steps down once, and a fast one (over ~55 fps) may step up to 'high' (never to 'pro', which is for final images).
 */
export class AutoQuality {
  private times: number[] = [];
  private last = 0;
  private onChange: (m: QualityMode) => void;
  mode: QualityMode;
  constructor(onChange: (m: QualityMode) => void, mode: QualityMode) { this.onChange = onChange; this.mode = mode; }
  frame(now: number) {
    if (this.last) { const dt = now - this.last; if (dt < 500) this.times.push(dt); }
    this.last = now;
    if (this.times.length < 90) return;
    const sorted = this.times.slice().sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)];
    this.times = [];
    const i = QUALITY_ORDER.indexOf(this.mode);
    if (med > 42 && i > 0) { this.mode = QUALITY_ORDER[i - 1]; this.onChange(this.mode); }
    else if (med < 18 && i < 2) { this.mode = QUALITY_ORDER[i + 1]; this.onChange(this.mode); }
  }
  /** Frames stop between interactions; the next frame should not count the pause. */
  pause() { this.last = 0; }
}
