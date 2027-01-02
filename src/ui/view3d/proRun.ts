// 6.1: starts a professional render: reads the scene, chooses the number of threads for this computer, and keeps the
// window informed. Loaded only when a render starts.

import * as THREE from 'three';
import { extractScene, sceneBytes, type ExtractOpts } from '../../tracer/extract';
import { renderSource, traceInput } from '../../tracer/input';
import { loadWeights } from '../../tracer/denoise';
import { RenderJob, type Thread } from '../../tracer/job';
import TraceWorker from '../../tracer/worker?worker&inline';
import { stayAwake } from './awake';
import { PicView } from './picView';
import { FINAL, developOf, saveSpeed, usePro, type Info, type ProRequest } from './proStore';

/**
 * Threads for this computer: two are left for the page and the system, and every thread holds a copy of the scene, so a
 * large scene on a computer with little memory gets fewer.
 */
export function threadsFor(cores: number, memoryGB: number, bytes: number): number {
  const room = memoryGB <= 4 ? 500e6 : memoryGB <= 8 ? 1300e6 : 2600e6;
  return Math.max(1, Math.min(cores > 3 ? cores - 2 : cores - 1, 12, Math.floor(room / (bytes * 1.35 + 60e6))));
}

/** seen: size in the picture, px, of something `rad` mm around a point; near: pixels per mm at the nearest place of a box. */
export function seenBy({ camera: c, w, h, pano }: Pick<ProRequest, 'camera' | 'w' | 'h' | 'pano'>): Required<Pick<ExtractOpts, 'seen' | 'near'>> {
  c.updateMatrixWorld();
  const eye = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld);
  if (!(c as THREE.PerspectiveCamera).isPerspectiveCamera && !pano) { const o = c as THREE.OrthographicCamera, k = (h * o.zoom) / Math.max(1, o.top - o.bottom); return { seen: (_, rad) => 2 * rad * k, near: () => k }; }
  const f = pano ? w / (2 * Math.PI) : h / 2 / Math.tan(THREE.MathUtils.degToRad((c as THREE.PerspectiveCamera).getEffectiveFOV()) / 2);
  return { seen: (at, rad) => (2 * rad * f) / Math.max(rad * 0.5, at.distanceTo(eye) - rad), near: (box) => f / Math.max(400, box.distanceToPoint(eye)) };
}

const infoOf = (j: RenderJob): Info => ({ phase: j.phase, progress: j.progress, left: j.left, worked: j.worked, spp: j.spp, threads: j.threads, paused: j.paused, error: j.error });

/** How long a render waits for the light of the rooms in the view, ms; without it its brightness is measured on the picture alone. */
const LIGHT_WAIT = 90000;
export async function start(r: ProRequest): Promise<void> {
  const t0 = performance.now(), f = FINAL[r.level], { eng } = r, lit = eng.litAs;
  try {
    const [{ roots, holes, done }] = await Promise.all([r.scene(r.camera, r.pano), eng.skyReady()]);
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8, cores = navigator.hardwareConcurrency || 4;
    const grass = eng.grassFor(roots, r.camera, r.w, r.h, r.pano);
    const scene = await extractScene(traceInput(eng, { roots: grass ? [...roots, grass.root] : roots, holes, envWidth: 1024 }), { texMax: 1024, texBudget: mem <= 4 ? 48e6 : 96e6, ...seenBy(r) }).finally(() => { done?.(); grass?.dispose(); });
    // How bright the picture may become is asked from the view: its light has to be that of this house, this hour and these
    // lamps. (Just after a change it is not yet, and a bedroom behind closed curtains would come out black.)
    await eng.lightReady(LIGHT_WAIT);
    // Closed while the scene was being read.
    if (!usePro.getState().preparing) return;
    const src = renderSource(eng, r.camera, scene, { w: r.w, h: r.h, lens: r.lens, focus: r.focus, pano: r.pano, other: eng.litAs !== lit });
    const job = new RenderJob({ ...src, samples: f.samples, settle: f.settle, depth: f.depth, threads: threadsFor(cores, mem, sceneBytes(scene)), spawn: () => new TraceWorker() as unknown as Thread, weights: loadWeights() });
    const view = new PicView(job, developOf(job, r.adjust));
    usePro.setState({ preparing: false, info: infoOf(job), shot: { w: job.spec.w, h: job.spec.h, level: r.level, pano: r.pano, dpi: r.dpi, file: r.file, adjust: r.adjust, base: r.adjust, job, view, toSheet: r.toSheet } });
    const prep = performance.now() - t0, awake = stayAwake();
    let last = 0, phase = '';
    job.onChange = () => {
      if (usePro.getState().shot?.job !== job) return;
      const now = performance.now(), turn = job.phase !== phase;
      if (turn && phase === 'look' && job.phase === 'render') { view.setLook(developOf(job, usePro.getState().shot!.adjust)); view.seed(); }
      phase = job.phase;
      if (!turn && now - last < 200 && !job.over && !job.paused) return;
      last = now;
      usePro.setState({ info: infoOf(job) });
    };
    await job.run();
    void awake.then((off) => off());
    if (job.phase === 'done') {
      view.finish();
      saveSpeed({ ...job.speed(), prep });
    }
  } catch (e) {
    console.error(e);
    if (usePro.getState().preparing) usePro.setState({ preparing: false, info: { phase: 'failed', progress: 0, left: 0, worked: 0, spp: 0, threads: 0, paused: false, error: String(e) } });
  }
}
