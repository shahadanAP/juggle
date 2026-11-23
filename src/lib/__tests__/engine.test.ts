import { describe, expect, it, vi } from 'vitest';
import { callWithFallback, isNotImplemented } from '../engine';

const notImplemented = () => {
  throw new Error('not implemented: foo');
};
const broken = () => {
  throw new Error('real bug');
};

describe('callWithFallback', () => {
  it('returns the real result and never touches the mock', () => {
    const mock = vi.fn(() => 'mock');
    const onMock = vi.fn();
    expect(callWithFallback('foo', (x: number) => `real ${x}`, mock, [1], true, onMock)).toBe('real 1');
    expect(mock).not.toHaveBeenCalled();
    expect(onMock).not.toHaveBeenCalled();
  });

  it('uses the mock in dev when the real function is not implemented', () => {
    const onMock = vi.fn();
    const result = callWithFallback('foo', notImplemented as (x: number) => string, (x: number) => `mock ${x}`, [2], true, onMock);
    expect(result).toBe('mock 2');
    expect(onMock).toHaveBeenCalledWith('foo');
  });

  it('propagates "not implemented" in production', () => {
    expect(() => callWithFallback('foo', notImplemented, () => 'mock', [], false)).toThrow('not implemented: foo');
  });

  it('propagates "not implemented" when there is no mock', () => {
    expect(() => callWithFallback('foo', notImplemented, undefined, [], true)).toThrow('not implemented');
  });

  it('never hides real errors behind the mock', () => {
    expect(() => callWithFallback('foo', broken, () => 'mock', [], true)).toThrow('real bug');
  });
});

describe('isNotImplemented', () => {
  it('matches only placeholder errors', () => {
    expect(isNotImplemented(new Error('not implemented: rebalance'))).toBe(true);
    expect(isNotImplemented(new Error('Not implemented'))).toBe(false);
    expect(isNotImplemented('not implemented')).toBe(false);
  });
});

describe('engine (dev, in tests)', () => {
  it('always returns week loads after engineReady(), from the real code or the dev mock', async () => {
    const engine = await import('../engine');
    const { priyaPreviewInput } = await import('../__preview__/fixture');
    await engine.engineReady();
    const weeks = engine.computeWeeklyLoad(priyaPreviewInput());
    expect(weeks.length).toBeGreaterThan(10);
    const usedMock = engine.mockedFunctions().includes('computeWeeklyLoad');
    expect(engine.isUsingMocks()).toBe(usedMock || engine.mockedFunctions().length > 0);
  });

  it('buildPlanSchedule returns a schedule', async () => {
    const engine = await import('../engine');
    const { priyaPreviewInput } = await import('../__preview__/fixture');
    await engine.engineReady();
    const s = engine.buildPlanSchedule(priyaPreviewInput(), { from: '2026-11-23T15:00:00Z' });
    expect(Array.isArray(s.blocks)).toBe(true);
  });
});
