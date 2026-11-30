// @vitest-environment node
// The shared answer cache (course outlines, lecture excerpts): keys, fail-open behaviour, and when
// an answer is saved or a fresh read is made.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  ASKED_AGAIN_MS,
  CACHE_REST_MS,
  CACHE_TTL_DAYS,
  CACHE_WAIT_MS,
  __resetCacheForTests,
  askedAgain,
  cacheKey,
  readShared,
  sharedStructured,
  writeShared,
} from '../_lib/cache.js';
import { DEFAULT_MODEL, FALLBACK_MODELS, __resetModelsForTests } from '../_lib/gemini.js';
import { apiError } from './_fakes.js';

const { generateContent, db } = vi.hoisted(() => ({
  generateContent: vi.fn(),
  db: { getSharedAnswers: vi.fn(), putSharedAnswers: vi.fn() },
}));
vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContent };
  },
}));
vi.mock('../_lib/db.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../_lib/db.js')>()), ...db }));

const schema = z.object({ answer: z.string() });
const request = (over: object = {}) => ({
  scope: 'syllabus',
  system: 'Read the outline.',
  parts: [{ text: 'The syllabus is the attached PDF.' }, { inlineData: { mimeType: 'application/pdf', data: 'JVBERi0=' } }],
  schema,
  jsonSchema: { type: 'object' },
  signal: new AbortController().signal,
  requester: 'user-1',
  keep: () => true,
  ...over,
});
const keyOf = (r = request()) => cacheKey(r.scope, DEFAULT_MODEL, r.system, r.jsonSchema, r.parts);

beforeEach(() => {
  __resetCacheForTests();
  __resetModelsForTests();
  vi.stubEnv('GEMINI_MODEL', '');
  vi.stubEnv('SUPABASE_URL', 'https://fake.supabase.test');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'fake-service-role');
  process.env.GEMINI_API_KEY = 'test-key';
  generateContent.mockReset().mockResolvedValue({ text: JSON.stringify({ answer: 'fresh' }) });
  db.getSharedAnswers.mockReset().mockResolvedValue(new Map());
  db.putSharedAnswers.mockReset().mockResolvedValue(undefined);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('cacheKey', () => {
  it('is the same for the same request and changes with anything that decides the answer', () => {
    const base = keyOf();
    expect(keyOf()).toBe(base);
    expect(base).toMatch(/^[0-9a-f]{64}$/);
    const r = request();
    expect(cacheKey('lessons', DEFAULT_MODEL, r.system, r.jsonSchema, r.parts)).not.toBe(base);
    expect(cacheKey(r.scope, FALLBACK_MODELS[0], r.system, r.jsonSchema, r.parts)).not.toBe(base);
    expect(cacheKey(r.scope, DEFAULT_MODEL, `${r.system} Changed.`, r.jsonSchema, r.parts)).not.toBe(base);
    expect(cacheKey(r.scope, DEFAULT_MODEL, r.system, { type: 'array' }, r.parts)).not.toBe(base);
    expect(cacheKey(r.scope, DEFAULT_MODEL, r.system, r.jsonSchema, [r.parts[0], { inlineData: { mimeType: 'application/pdf', data: 'JVBERi1=' } }])).not.toBe(base);
  });
});

describe('readShared and writeShared fail open', () => {
  it('never touch the database when Supabase is not configured', async () => {
    vi.stubEnv('SUPABASE_URL', '');
    expect(await readShared(['k'])).toEqual(new Map());
    await writeShared([{ key: 'k', scope: 's', model: 'm', result: {} }]);
    expect(db.getSharedAnswers).not.toHaveBeenCalled();
    expect(db.putSharedAnswers).not.toHaveBeenCalled();
  });

  it('only asks for answers newer than the time limit', async () => {
    const now = Date.UTC(2026, 9, 20);
    await readShared(['k'], now);
    expect(db.getSharedAnswers).toHaveBeenCalledWith(['k'], new Date(now - CACHE_TTL_DAYS * 86_400_000).toISOString(), expect.any(AbortSignal));
  });

  it('after a database error (e.g. no table yet), skips the cache for a while instead of paying for it on every call', async () => {
    const now = 1_000_000;
    db.getSharedAnswers.mockRejectedValueOnce(new Error('relation "ai_cache" does not exist'));
    expect(await readShared(['k'], now)).toEqual(new Map());
    expect(await readShared(['k'], now + CACHE_REST_MS - 1)).toEqual(new Map());
    await writeShared([{ key: 'k', scope: 's', model: 'm', result: {} }], now + 1);
    expect(db.getSharedAnswers).toHaveBeenCalledTimes(1);
    expect(db.putSharedAnswers).not.toHaveBeenCalled();
    await readShared(['k'], now + CACHE_REST_MS);
    expect(db.getSharedAnswers).toHaveBeenCalledTimes(2);
  });

  it('gives up on a slow database after a short wait', async () => {
    vi.useFakeTimers();
    db.getSharedAnswers.mockReturnValue(new Promise(() => {}));
    const read = readShared(['k']);
    await vi.advanceTimersByTimeAsync(CACHE_WAIT_MS);
    expect(await read).toEqual(new Map());
  });
});

describe('askedAgain', () => {
  it('is true only for the same requester and answer within the hour', () => {
    const now = 1_000_000;
    expect(askedAgain('user-1', 'k', now)).toBe(false);
    expect(askedAgain('user-2', 'k', now)).toBe(false);
    expect(askedAgain('user-1', 'other', now)).toBe(false);
    expect(askedAgain('user-1', 'k', now + 1_000)).toBe(true);
    expect(askedAgain('user-1', 'k', now + 1_000 + ASKED_AGAIN_MS)).toBe(false);
    expect(askedAgain(null, 'k', now)).toBe(false);
    expect(askedAgain(null, 'k', now)).toBe(false);
  });
});

describe('sharedStructured', () => {
  it('answers from the cache without calling Gemini or the size check', async () => {
    db.getSharedAnswers.mockResolvedValue(new Map([[keyOf(), { answer: 'saved' }]]));
    const beforeModel = vi.fn(async () => {});
    expect(await sharedStructured({ ...request(), beforeModel })).toEqual({ answer: 'saved' });
    expect(generateContent).not.toHaveBeenCalled();
    expect(beforeModel).not.toHaveBeenCalled();
  });

  it('reads with Gemini on a miss, then saves the answer under the request key', async () => {
    expect(await sharedStructured(request())).toEqual({ answer: 'fresh' });
    expect(generateContent).toHaveBeenCalledTimes(1);
    expect(db.putSharedAnswers).toHaveBeenCalledWith([{ key: keyOf(), scope: 'syllabus', model: DEFAULT_MODEL, result: { answer: 'fresh' } }], expect.any(AbortSignal));
  });

  it('reads again when a saved answer no longer fits the schema', async () => {
    db.getSharedAnswers.mockResolvedValue(new Map([[keyOf(), { wrong: true }]]));
    expect(await sharedStructured(request())).toEqual({ answer: 'fresh' });
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it('keeps doubtful answers and lighter models’ answers to the student who asked', async () => {
    await sharedStructured(request({ keep: () => false }));
    expect(db.putSharedAnswers).not.toHaveBeenCalled();

    generateContent.mockReset().mockRejectedValueOnce(apiError(429)).mockResolvedValue({ text: JSON.stringify({ answer: 'lite' }) });
    expect(await sharedStructured(request({ requester: 'user-9' }))).toEqual({ answer: 'lite' });
    expect(generateContent.mock.lastCall?.[0]).toMatchObject({ model: FALLBACK_MODELS[0] });
    expect(db.putSharedAnswers).not.toHaveBeenCalled();
  });

  it('gives the same student a fresh read when they ask for the same file again, and saves that one', async () => {
    db.getSharedAnswers.mockResolvedValue(new Map([[keyOf(), { answer: 'saved' }]]));
    expect(await sharedStructured(request())).toEqual({ answer: 'saved' });
    expect(await sharedStructured(request())).toEqual({ answer: 'fresh' });
    expect(generateContent).toHaveBeenCalledTimes(1);
    expect(db.putSharedAnswers).toHaveBeenCalledTimes(1);
    // A classmate still gets the saved answer.
    expect(await sharedStructured(request({ requester: 'user-2' }))).toEqual({ answer: 'saved' });
  });

  it('works exactly as before when the database is down', async () => {
    db.getSharedAnswers.mockRejectedValue(new Error('down'));
    db.putSharedAnswers.mockRejectedValue(new Error('down'));
    expect(await sharedStructured(request())).toEqual({ answer: 'fresh' });
  });

  it('stops before Gemini when the size check throws', async () => {
    const tooLong = new Error('too long');
    await expect(sharedStructured({ ...request(), beforeModel: async () => Promise.reject(tooLong) })).rejects.toBe(tooLong);
    expect(generateContent).not.toHaveBeenCalled();
  });
});
