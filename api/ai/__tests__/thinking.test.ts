// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __resetThinkingForTests, dropThinkingIfRejected, thinkingConfig, withRetry } from '../_lib/gemini.js';

// A paid plan with credits to spare (credits.test.ts covers the charging itself).
vi.mock('../_lib/credits.js', () => ({ charge: async () => ({ ok: true, refund: async () => {} }) }));
const apiError = (status: number, message: string) => Object.assign(new Error(message), { status });

beforeEach(() => {
  __resetThinkingForTests();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  __resetThinkingForTests();
  vi.restoreAllMocks();
});

describe('thinking setting', () => {
  it('asks for low thinking by default', () => {
    expect(thinkingConfig()).toEqual({ thinkingLevel: 'LOW' });
  });

  it('drops the setting only for a 400 that names it', () => {
    expect(dropThinkingIfRejected(apiError(400, 'Invalid JSON payload: unknown field'))).toBe(false);
    expect(dropThinkingIfRejected(apiError(500, 'thinking backend busy'))).toBe(false);
    expect(thinkingConfig()).toBeDefined();
    expect(dropThinkingIfRejected(apiError(400, 'thinking_level is not supported for this model'))).toBe(true);
    expect(thinkingConfig()).toBeUndefined();
    expect(dropThinkingIfRejected(apiError(400, 'thinking_level is not supported for this model'))).toBe(false);
  });

  it('withRetry retries once at once without the setting, and never asks for it again', async () => {
    const seen: unknown[] = [];
    const fn = vi.fn(async () => {
      const config = thinkingConfig();
      seen.push(config);
      if (config) throw apiError(400, 'thinkingConfig.thinkingLevel is not supported');
      return 'ok';
    });
    await expect(withRetry(fn)).resolves.toBe('ok');
    expect(seen).toEqual([{ thinkingLevel: 'LOW' }, undefined]);
    await expect(withRetry(fn)).resolves.toBe('ok');
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('other 400s still fail straight away', async () => {
    const fn = vi.fn(async () => {
      throw apiError(400, 'API key not valid');
    });
    await expect(withRetry(fn)).rejects.toThrow('API key not valid');
    expect(fn).toHaveBeenCalledTimes(1);
    expect(thinkingConfig()).toBeDefined();
  });
});
