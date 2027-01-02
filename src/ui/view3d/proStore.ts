// 6.1: the professional render as the app sees it: one render at a time, with its window, its settings after rendering
// (exposure, balance, colours) and what is known about this computer's speed. The render itself (light simulation,
// threads, cleaning) is loaded only when the first one starts.

import { create } from 'zustand';
import type * as THREE from 'three';
import type { VizEngine } from '../../render6/engine';
import type { GroundHole } from '../../render6/groundHoles';
import type { Phase, RenderJob } from '../../tracer/job';
import type { Develop } from '../../tracer/picture';
import type { PicView } from './picView';

// ---------------------------------------------------------------- quality of the final picture

export type FinalLevel = 'low' | 'medium' | 'high' | 'ultra';
export interface FinalSpec { label: string; hint: string; /** Most samples per pixel, and when a spot counts as settled. */ samples: number; settle: number; /** Most bounces of light. */ depth: number }
export const FINAL: Record<FinalLevel, FinalSpec> = {
  low: { label: 'נמוכה', hint: 'טיוטה מהירה לבדיקת הזווית והאור.', samples: 8, settle: 0, depth: 4 },
  medium: { label: 'בינונית', hint: 'טובה למצגת ולשיתוף.', samples: 32, settle: 0.05, depth: 6 },
  high: { label: 'גבוהה', hint: 'להגשה: אור, צללים והשתקפויות מדויקים.', samples: 112, settle: 0.026, depth: 8 },
  ultra: { label: 'אולטרה', hint: 'איכות מרבית להדפסה גדולה. אורכת הכי הרבה זמן.', samples: 400, settle: 0.011, depth: 12 },
};
export const FINAL_ORDER: FinalLevel[] = ['low', 'medium', 'high', 'ultra'];

// ---------------------------------------------------------------- speed of this computer

export interface Speed { /** Pixels × samples per ms and cleaned pixels per ms (all threads together), share of the samples that adaptive rendering really used, and preparation, ms. */ paint: number; wash: number; used: number; prep: number }
const SPEED_KEY = 'archicut-61-speed';
export function loadSpeed(): Speed | null {
  try { const s = JSON.parse(localStorage.getItem(SPEED_KEY) ?? 'null') as Speed | null; return s && s.paint > 0 && s.wash > 0 ? s : null; } catch { return null; }
}
export function saveSpeed(s: Speed) { try { localStorage.setItem(SPEED_KEY, JSON.stringify(s)); } catch { /* private mode */ } }

/** Expected time of a render on this computer, ms (null before the first render). */
export function expected(px: number, level: FinalLevel, s = loadSpeed()): number | null {
  if (!s) return null;
  const f = FINAL[level];
  return s.prep + (px * f.samples * (f.settle ? s.used : 1)) / s.paint + (px * 1.6) / s.wash;
}

/** "כ־40 שניות", "כ־3 דקות", "כשעה ורבע". */
export function fmtSpan(ms: number): string {
  const s = ms / 1000;
  if (s < 8) return 'כמה שניות';
  if (s < 55) return `כ־${Math.round(s / 5) * 5} שניות`;
  if (s < 90) return 'כדקה';
  if (s < 55 * 60) return `כ־${Math.round(s / 60)} דקות`;
  const q = Math.round(s / 900) / 4, h = Math.floor(q), part = ['', ' ורבע', ' וחצי', ' ושלושת רבעי'][Math.round((q - h) * 4)];
  return h <= 1 ? `כשעה${part}` : h === 2 ? `כשעתיים${part}` : `כ־${h} שעות${part}`;
}

/** Size of a file. */
export const fmtSize = (b: number) => (b < 1e6 ? `${Math.max(1, Math.round(b / 1e3))} KB` : b < 1e9 ? `${Math.round(b / 1e6)} MB` : `${(b / 1e9).toFixed(1)} GB`);

// ---------------------------------------------------------------- one render

export interface Adjust { exposure: number; balance: number; white: number; glow: number; contrast: number; saturation: number; warmth: number; vignette: number }
export interface Info { phase: Phase; progress: number; left: number; worked: number; spp: number; threads: number; paused: boolean; error: string }

export interface ProShot {
  w: number; h: number; level: FinalLevel; pano: boolean;
  /** Dots per inch of a picture made for paper. */
  dpi: number | null;
  /** File name without its ending. */
  file: string;
  adjust: Adjust; base: Adjust;
  job: RenderJob; view: PicView;
  toSheet?: (url: string) => Promise<void>;
}

interface ProState { shot: ProShot | null; info: Info | null; open: boolean; /** Preparing the scene, before the job exists. */ preparing: boolean }
export const usePro = create<ProState>(() => ({ shot: null, info: null, open: false, preparing: false }));

export const developOf = (job: RenderJob, a: Adjust): Develop => ({
  exposure: job.exposure * 2 ** a.exposure, balance: a.balance, white: a.white, glow: a.glow,
  grade: { brightness: 0, contrast: a.contrast, saturation: a.saturation, warmth: a.warmth, vignette: a.vignette },
});

export const working = (i: Info | null) => !!i && i.phase !== 'done' && i.phase !== 'failed' && i.phase !== 'stopped';

export function setAdjust(p: Partial<Adjust>) {
  const { shot } = usePro.getState();
  if (!shot) return;
  const adjust = { ...shot.adjust, ...p };
  usePro.setState({ shot: { ...shot, adjust } });
  shot.view.setLook(developOf(shot.job, adjust));
}

/** Ends whatever is running and forgets the picture. */
export function dropPro() {
  const { shot } = usePro.getState();
  shot?.job.stop();
  shot?.view.dispose();
  usePro.setState({ shot: null, info: null, open: false, preparing: false });
}

/** `done` is called once the objects have been read. */
export interface FinalScene { roots: THREE.Object3D[]; holes: GroundHole[]; done?: () => void }

export interface ProRequest {
  eng: VizEngine;
  /** The view's camera, framed for the picture. */
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  /** Full-detail objects of the project as the view shows it (roofs, floors and cuts included), and the holes in the ground; for this camera (pano: for a picture all around it). */
  scene: (camera: THREE.Camera, pano: boolean) => Promise<FinalScene>;
  w: number; h: number; pano: boolean; level: FinalLevel; dpi: number | null; file: string;
  /** Lens opening (radius, mm; 0 = everything sharp) and the distance that is sharp, mm. */
  lens: number; focus: number;
  adjust: Adjust;
  toSheet?: (url: string) => Promise<void>;
}

export async function startPro(r: ProRequest): Promise<void> {
  dropPro();
  usePro.setState({ open: true, preparing: true });
  const run = await import('./proRun');
  await run.start(r);
}
