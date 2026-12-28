// The working mode: how many pixels a machine is given in motion, when its quality level does not fit, and the order
// of frames: quick while something moves, one full frame at rest, then finer and finer until the next change.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Live, Pace } from './live';
import type { VizEngine } from './engine';

/** Drives a movement of n frames on a machine whose card needs fixed + area · scale² ms, with or without its own clock. */
function drive(p: Pace, n: number, m: { fixed: number; area: number; cpu: number; clock: boolean }, seen: number[] = []) {
  let s = 7;
  const noise = () => { s = (s * 16807) % 2147483647; return 0.92 + (s / 2147483647) * 0.16; };
  for (let i = 0; i < n; i++) {
    const gpu = (m.fixed + m.area * p.scale ** 2) * noise(), work = Math.max(gpu, m.cpu), gap = Math.max(1, Math.ceil(work / 16.7)) * 16.7;
    seen.push(p.scale);
    p.add({ gpu: m.clock ? gpu : null, cpu: m.cpu, gap, scale: p.scale });
  }
  return { gpu: m.fixed + m.area * p.scale ** 2, seen };
}

describe('pace of a moving view', () => {
  it.each([true, false])('gives a slow card fewer pixels, so that it keeps up (card clock: %s)', (clock) => {
    const p = new Pace(), r = drive(p, 400, { fixed: 2, area: 26, cpu: 5, clock });
    expect(r.gpu).toBeLessThan(16.7);
    expect(p.scale).toBeGreaterThanOrEqual(0.5);
    expect(p.scale).toBeLessThan(0.8);
    // Within a dozen frames it is already quick, and in the end it does not wander.
    expect(2 + 26 * r.seen[14] ** 2).toBeLessThan(17);
    const end = r.seen.slice(-200);
    expect(end.filter((k, i) => i && k !== end[i - 1]).length).toBeLessThan(clock ? 3 : 6);
    expect(p.verdict()).toBe(0);
  });

  it('gives a card that has time all the pixels, also after a harder scene', () => {
    const p = new Pace();
    drive(p, 200, { fixed: 2, area: 40, cpu: 5, clock: true });
    expect(p.scale).toBeLessThan(0.6);
    drive(p, 200, { fixed: 1, area: 7, cpu: 5, clock: true });
    expect(p.scale).toBe(1);
    const q = new Pace();
    drive(q, 200, { fixed: 2, area: 40, cpu: 5, clock: false });
    drive(q, 900, { fixed: 1, area: 7, cpu: 5, clock: false });
    expect(q.scale).toBe(1);
  });

  it('does not take pixels away when the time goes into describing the scene', () => {
    const p = new Pace();
    drive(p, 200, { fixed: 1, area: 4, cpu: 24, clock: false });
    expect(p.scale).toBe(1);
  });

  it('says when a level is too heavy, and when a higher one would fit', () => {
    const slow = new Pace(), fast = new Pace(), fine = new Pace();
    drive(slow, 120, { fixed: 25, area: 60, cpu: 8, clock: true });
    expect(slow.scale).toBe(0.5);
    expect(slow.verdict()).toBe(-1);
    drive(fast, 200, { fixed: 0.5, area: 3, cpu: 4, clock: true });
    expect(fast.verdict()).toBe(1);
    drive(fine, 200, { fixed: 1, area: 9, cpu: 4, clock: true });
    expect(fine.verdict()).toBe(0);
  });

  it('does not count pauses', () => {
    const p = new Pace();
    for (let i = 0; i < 60; i++) p.add({ gpu: null, cpu: 3, gap: 1e4, scale: 1 });
    expect(p.scale).toBe(1);
    expect(p.verdict()).toBe(0);
  });
});

describe('order of frames', () => {
  let t = 1000;
  beforeEach(() => { t = 1000; vi.spyOn(performance, 'now').mockImplementation(() => t); vi.stubGlobal('document', { hidden: false }); });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  /** An engine that only notes what it was asked to draw. */
  function setup(o: { animated?: boolean; idle?: number; mirror?: number; until?: (kind: string) => number; cost?: { quick: number; full: number; first?: number } } = {}) {
    const log: string[] = [];
    const gl = { getExtension: () => null, fenceSync: () => ({}), flush: () => {}, getSyncParameter: () => 1, deleteSync: () => {}, SIGNALED: 1 };
    const eng = {
      renderer: { getContext: () => gl }, canvas: { dataset: {} as Record<string, string> }, q: { rest: 6 }, busy: false, animated: !!o.animated, clock: null as number | null, stats: { calls: 1, triangles: 2 },
      ready: (kind: string) => t >= (o.until?.(kind) ?? 0),
      render: () => log.push(`full${o.animated ? ` ${eng.clock!.toFixed(2)}` : ''}`), renderQuick: (k: number) => log.push(`quick ${k}`), refine: (n: number, show: boolean) => log.push(`fine ${n}${show ? ' shown' : ''}`),
    };
    // What shiny things mirror has six sides, and is out of date when something came.
    let sides = o.mirror ?? 0;
    Object.defineProperty(eng, 'mirrorLeft', { get: () => sides > 0 });
    Object.assign(eng, { dull: () => { if (o.mirror) sides = o.mirror; }, mirrorStep: () => { log.push('side'); return --sides === 0; } });
    let idle = o.idle ?? 0;
    const live = new Live(eng as unknown as VizEngine, { before: () => {}, after: () => {}, idle: () => { if (!idle) return null; log.push('tidy'); return --idle ? 'more' : 'done'; }, waiting: (on) => log.push(on ? 'preparing' : 'prepared'), level: (dir) => log.push(`level ${dir}`) });
    /** The next picture of the screen comes when the machine is done with the last frame. */
    const run = (ms: number, each?: () => void) => {
      for (const end = t + ms; t < end;) {
        const n = log.length;
        each?.();
        live.tick(t);
        t += !o.cost || log.length === n ? 16 : log.length === 1 && o.cost.first ? o.cost.first : o.cost[log.at(-1)!.startsWith('quick') ? 'quick' : 'full'];
      }
    };
    return { live, eng, log, run };
  }

  it('draws what shiny things mirror when the view rests, one side at a time, and then the view with it', () => {
    const { live, log, run } = setup({ mirror: 6 });
    run(1500);
    expect(log.slice(0, 9)).toEqual(['full', 'side', 'side', 'side', 'side', 'side', 'side', 'full', 'fine 0']);
    // A movement stops it, and it goes on afterwards. A picture of a material that arrives asks for a new one.
    log.length = 0; live.renew(); run(3000);
    expect(log.filter((x) => x === 'side')).toHaveLength(6);
    expect(log.at(-1)).toBe('fine 5 shown');
  });

  it('answers a single change with a full frame, then makes it finer and stops', () => {
    const { live, eng, log, run } = setup();
    run(1000);
    expect(log).toEqual(['full', 'fine 0', 'fine 1', 'fine 2', 'fine 3 shown', 'fine 4 shown', 'fine 5 shown']);
    expect(eng.canvas.dataset.state).toBe('fine 6/6');
    log.length = 0;
    live.request();
    run(50);
    expect(log).toEqual(['full']);
    expect(live.moving).toBe(false);
  });

  it('draws quick frames while something keeps changing, and a full one when it stops', () => {
    const { live, log, run } = setup();
    run(400);
    log.length = 0;
    run(480, () => live.request());
    expect(live.moving).toBe(true);
    expect(log.slice(4).every((x) => x === 'quick 1')).toBe(true);
    log.length = 0;
    run(220);
    expect(log).toEqual(['full']);
    expect(live.moving).toBe(false);
  });

  it('recognises a movement on a very slow machine, draws nothing heavy in it, and asks for a lower level', () => {
    const { live, log, run } = setup({ cost: { quick: 220, full: 700 } });
    run(1500);
    log.length = 0;
    run(3000, () => live.request());
    expect(live.moving).toBe(true);
    expect(log.filter((x) => x !== 'quick 1' && !/^quick 0/.test(x))).toEqual([]);
    log.length = 0;
    run(150);
    // The frame itself is not a pause: no heavy frame right after it.
    expect(log).toEqual([]);
    run(100);
    expect(log).toEqual(['level -1', 'full']);
  });

  it('is not put off by a slow first frame, which also loads programs and pictures', () => {
    const { live, log, run } = setup({ cost: { quick: 30, full: 60, first: 5000 } });
    run(9000);
    expect(log.slice(0, 3)).toEqual(['full', 'full', 'fine 0']);
    expect(log.at(-1)).toBe('fine 5 shown');
    expect(live.full).toBeLessThan(100);
    // A machine that is really that slow is asked three times at most, and then left alone.
    const slow = setup({ cost: { quick: 220, full: 700 } });
    slow.run(9000);
    expect(slow.log).toEqual(['full', 'full', 'full']);
  });

  it('a change in the middle of the fine frames starts them again', () => {
    const { live, log, run } = setup();
    run(330);
    expect(log.at(-1)).toMatch(/^fine/);
    log.length = 0;
    live.request();
    run(1000);
    expect(log[0]).toBe('full');
    expect(log.filter((x) => x === 'fine 0').length).toBe(1);
    expect(log.at(-1)).toBe('fine 5 shown');
  });

  it('a picture of a material that arrives is no movement: the resting view takes it in, not more often than the machine can bear', () => {
    const { live, log, run } = setup({ cost: { quick: 220, full: 700 } });
    run(1500);
    log.length = 0;
    run(12000, () => live.renew());
    expect(live.moving).toBe(false);
    expect(log.every((x) => x === 'full' || x.startsWith('fine'))).toBe(true);
    // A full frame costs 0.7 s here: at most about a third of the time goes into showing arrivals.
    const n = log.filter((x) => x === 'full').length;
    expect(n).toBeGreaterThan(2);
    expect(n).toBeLessThan(6);
    log.length = 0;
    // While someone turns the view, arrivals wait.
    run(3000, () => { live.request(); live.renew(); });
    expect(log.slice(4).every((x) => x.startsWith('quick'))).toBe(true);
    log.length = 0;
    run(4000);
    expect(log.filter((x) => x === 'full').length).toBe(1);
  });

  it('tidies in the pauses and shows the result', () => {
    const { log, run } = setup({ idle: 3 });
    run(1500);
    expect(log.filter((x) => x === 'tidy').length).toBe(3);
    expect(log.filter((x) => x === 'full').length).toBe(2);
    expect(log.lastIndexOf('full')).toBe(log.lastIndexOf('tidy') + 1);
    expect(log.at(-1)).toBe('fine 5 shown');
  });

  it('keeps water moving while someone looks, and then lets the picture rest', () => {
    const { live, log, run } = setup({ animated: true });
    run(3000);
    const n = log.length, times = log.map((x) => Number(x.split(' ')[1]));
    expect(n).toBeGreaterThan(60);
    expect(times.at(-1)!).toBeGreaterThan(times[0] + 2);
    // Never a jump: at most a tenth of a second between two frames.
    expect(times.every((v, i) => !i || v - times[i - 1] < 0.11)).toBe(true);
    run(26000);
    expect(log.at(-1)).toBe('fine 5 shown');
    log.length = 0;
    live.touch();
    run(200);
    expect(log[0]).toMatch(/^full/);
    expect(Number(log[0].split(' ')[1]) - times.at(-1)!).toBeLessThan(26);
  });

  it('keeps the last picture while the graphics card prepares the next one, and says so after a moment', () => {
    let from = 1000 + 900;
    const { live, log, run } = setup({ until: () => from });
    run(1000);
    expect(log.slice(0, 3)).toEqual(['preparing', 'prepared', 'full']);
    // A short wait is not worth a word.
    log.length = 0;
    from = t + 200;
    live.request();
    run(190);
    expect(log).toEqual([]);
    run(30);
    expect(log).toEqual(['full']);
  });

  it('draws in any case when the browser never says that it is ready', () => {
    const { log, run } = setup({ until: () => Infinity });
    run(19900);
    expect(log).toEqual(['preparing']);
    run(500);
    expect(log.slice(0, 3)).toEqual(['preparing', 'prepared', 'full']);
  });

  it('starts the averaged frames only when their effects are ready', () => {
    const { log, run } = setup({ until: (k) => (k === 'fine' ? 3000 : 0) });
    run(1900);
    expect(log).toEqual(['full']);
    run(600);
    expect(log.at(-1)).toBe('fine 5 shown');
  });

  it('waits while a still picture is being made', () => {
    const { live, eng, log, run } = setup();
    run(900);
    log.length = 0;
    eng.busy = true; live.request(); run(200);
    expect(log).toEqual([]);
    eng.busy = false; run(20);
    expect(log[0]).toBe('full');
  });
});
