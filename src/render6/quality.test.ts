import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QUALITY, QUALITY_ORDER, guessFor } from './quality';

describe('the starting level by the graphics card', () => {
  const desk = { mobile: false, memory: 8 };
  it('starts in the middle on graphics built into the processor (the target laptop)', () => {
    expect(guessFor('ANGLE (Intel, Intel(R) UHD Graphics (0x000046B3) Direct3D11 vs_5_0 ps_5_0, D3D11)', desk)).toBe('balanced');
    expect(guessFor('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x000046A6) Direct3D11 vs_5_0 ps_5_0, D3D11)', { mobile: false, memory: 16 })).toBe('balanced');
    expect(guessFor('ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)', desk)).toBe('balanced');
  });
  it('starts high on a card of its own, low without one', () => {
    expect(guessFor('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)', desk)).toBe('high');
    expect(guessFor('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', desk)).toBe('performance');
    expect(guessFor('ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)', desk)).toBe('performance');
    expect(guessFor('', desk)).toBe('balanced');
    expect(guessFor('Apple GPU', { mobile: true, memory: 8 })).toBe('balanced');
    expect(guessFor('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)', { mobile: false, memory: 2 })).toBe('performance');
  });
});

describe('the automatic level', () => {
  let store: Record<string, string>;
  const fresh = async () => { vi.resetModules(); return await import('./quality'); };
  beforeEach(() => { store = {}; vi.stubGlobal('localStorage', { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } }); });

  it('goes down when it is too slow, and does not try that level again for the project', async () => {
    const q = await fresh();
    expect(q.autoStep('a', 'balanced', -1)).toBe('performance');
    expect(q.autoStep('a', 'performance', 1)).toBeNull();
    // Another project may be lighter.
    expect(q.autoStep('b', 'performance', 1)).toBe('balanced');
    expect(q.autoStep('a', 'performance', -1)).toBeNull();
  });

  it('never goes to the top level by itself, and remembers where it settled', async () => {
    const q = await fresh();
    expect(q.autoStep('a', 'balanced', 1)).toBe('high');
    expect(q.autoStep('a', 'high', 1)).toBeNull();
    expect((await fresh()).loadQuality()).toEqual({ mode: 'high', auto: true });
  });

  it('keeps a level that was chosen by hand', async () => {
    const q = await fresh();
    q.saveQuality('pro', false);
    expect(q.loadQuality()).toEqual({ mode: 'pro', auto: false });
  });

  it('has four levels, from light to heavy', () => {
    expect(QUALITY_ORDER.map((m) => QUALITY[m].label)).toEqual(['נמוכה', 'בינונית', 'גבוהה', 'אולטרה']);
    const n = QUALITY_ORDER.map((m) => QUALITY[m]);
    for (let i = 1; i < n.length; i++) { expect(n[i].texPx).toBeGreaterThanOrEqual(n[i - 1].texPx); expect(n[i].rest).toBeGreaterThan(n[i - 1].rest); expect(n[i].maxLamps).toBeGreaterThan(n[i - 1].maxLamps); }
  });
});
