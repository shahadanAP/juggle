// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_MODEL,
  FALLBACK_MODELS,
  BUSY_REST_MS,
  QUOTA_REST_MS,
  __resetModelsForTests,
  attemptWithLimit,
  modelId,
  switchModelIfQuota,
  withRetry,
} from '../_lib/gemini.js';

// A paid plan with credits to spare (credits.test.ts covers the charging itself).
vi.mock('../_lib/credits.js', () => ({ charge: async () => ({ ok: true, refund: async () => {} }) }));
const apiError = (status: number, message: string) => Object.assign(new Error(message), { status });

beforeEach(() => {
  __resetModelsForTests();
  vi.stubEnv('GEMINI_MODEL', '');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  __resetModelsForTests();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('model fallback on a used-up quota', () => {
  it('starts on the default model, or GEMINI_MODEL when set', () => {
    expect(modelId()).toBe(DEFAULT_MODEL);
    vi.stubEnv('GEMINI_MODEL', 'gemini-custom');
    expect(modelId()).toBe('gemini-custom');
  });

  it('moves down the chain on each 429 and stops at the last model', () => {
    const now = 1_000_000;
    expect(switchModelIfQuota(apiError(429, 'quota'), now)).toBe(true);
    expect(modelId(now)).toBe(FALLBACK_MODELS[0]);
    expect(switchModelIfQuota(apiError(429, 'quota'), now)).toBe(true);
    expect(modelId(now)).toBe(FALLBACK_MODELS[1]);
    expect(switchModelIfQuota(apiError(429, 'quota'), now)).toBe(false);
    expect(modelId(now)).toBe(FALLBACK_MODELS[1]);
  });

  it('moves to the next model on a 503 and rests the busy one for a shorter time', () => {
    const now = 1_000_000;
    expect(switchModelIfQuota(apiError(503, 'This model is currently experiencing high demand.'), now)).toBe(true);
    expect(modelId(now)).toBe(FALLBACK_MODELS[0]);
    expect(modelId(now + BUSY_REST_MS - 1)).toBe(FALLBACK_MODELS[0]);
    expect(modelId(now + BUSY_REST_MS)).toBe(DEFAULT_MODEL);
    expect(BUSY_REST_MS).toBeLessThan(QUOTA_REST_MS);
  });

  it('ignores errors that are not 429s or 503s', () => {
    expect(switchModelIfQuota(apiError(500, 'busy'))).toBe(false);
    expect(switchModelIfQuota(apiError(400, 'bad request'))).toBe(false);
    expect(modelId()).toBe(DEFAULT_MODEL);
  });

  it('tries a rested model again after the rest period', () => {
    const now = 1_000_000;
    switchModelIfQuota(apiError(429, 'quota'), now);
    expect(modelId(now + QUOTA_REST_MS - 1)).toBe(FALLBACK_MODELS[0]);
    expect(modelId(now + QUOTA_REST_MS)).toBe(DEFAULT_MODEL);
  });

  it('withRetry retries at once on the next model, without the 2 s wait', async () => {
    const seen: string[] = [];
    const fn = vi.fn(async () => {
      const model = modelId();
      seen.push(model);
      if (model === DEFAULT_MODEL) throw apiError(429, 'Quota exceeded');
      return 'ok';
    });
    const started = Date.now();
    await expect(withRetry(fn)).resolves.toBe('ok');
    expect(seen).toEqual([DEFAULT_MODEL, FALLBACK_MODELS[0]]);
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});

describe('a model that never answers', () => {
  it('gives up after the limit with a 503, aborting the call, and withRetry moves to the next model', async () => {
    const seen: string[] = [];
    const aborted: boolean[] = [];
    const outer = new AbortController();
    const result = await withRetry(
      () =>
        attemptWithLimit(
          (signal) => {
            const model = modelId();
            seen.push(model);
            if (model !== DEFAULT_MODEL) return Promise.resolve('read');
            return new Promise<string>((_, reject) => {
              signal.addEventListener('abort', () => {
                aborted.push(true);
                reject(new Error('aborted'));
              });
            });
          },
          outer.signal,
          30,
        ),
      outer.signal,
    );
    expect(result).toBe('read');
    expect(seen).toEqual([DEFAULT_MODEL, FALLBACK_MODELS[0]]);
    expect(aborted).toEqual([true]);
  });

  it('stops at once when the caller aborts', async () => {
    const outer = new AbortController();
    const run = attemptWithLimit(
      (signal) => new Promise<string>((_, reject) => signal.addEventListener('abort', () => reject(new Error('stopped')))),
      outer.signal,
      10_000,
    );
    outer.abort();
    await expect(run).rejects.toThrow('stopped');
  });
});
