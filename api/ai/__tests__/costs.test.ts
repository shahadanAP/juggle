// @vitest-environment node
// Cost guards: output caps, page limits on PDFs, the shared cache on the syllabus and lessons
// endpoints, hourly ceilings per student, the IPv6 demo limit, and calls that can't succeed.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LessonNotesRequest } from '../../../src/types/index.js';
import { __resetCacheForTests, cacheKey } from '../_lib/cache.js';
import {
  DEFAULT_MODEL,
  FALLBACK_MODELS,
  GONE_REST_MS,
  PDF_PAGE_TOKENS,
  __resetModelsForTests,
  generateStructured,
  logUsage,
  modelId,
  pdfHasMorePages,
  switchModelIfQuota,
} from '../_lib/gemini.js';
import { MESSAGES } from '../_lib/messages.js';
import { DEMO_CALLS_PER_HOUR, USER_CALLS_PER_HOUR, __resetRateLimitsForTests, demoCallAllowed, limitKey, userCallAllowed } from '../_lib/rateLimit.js';
import { MAX_ROSTER_PDF_PAGES } from '../_lib/roster.js';
import { MAX_PDF_PAGES, SYLLABUS_ATTEMPT_MS, SYLLABUS_MAX_OUTPUT_TOKENS, shareableRead } from '../_lib/syllabus.js';
import { modelSyllabusSchema } from '../_lib/schemas.js';
import draftHandler from '../draft.js';
import emailHandler from '../email.js';
import lessonsHandler from '../lessons.js';
import postingHandler from '../posting.js';
import rosterHandler from '../roster.js';
import syllabusHandler from '../syllabus.js';
import { apiError, fakeReq, fakeRes } from './_fakes.js';

// A paid plan with credits to spare (credits.test.ts covers the charging itself).
vi.mock('../_lib/credits.js', () => ({ charge: async () => ({ ok: true, refund: async () => {} }) }));
const { generateContent, countTokens, db } = vi.hoisted(() => ({
  generateContent: vi.fn(),
  countTokens: vi.fn(),
  db: { verifyAccessToken: vi.fn(), getTier: vi.fn(), getUsageCount: vi.fn(), setUsageCount: vi.fn(), getSharedAnswers: vi.fn(), putSharedAnswers: vi.fn() },
}));
vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContent, countTokens };
  },
}));
vi.mock('../_lib/db.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../_lib/db.js')>()), ...db }));

type Handler = (req: VercelRequest, res: VercelResponse) => Promise<void>;
type Params = { model: string; contents: { parts: { text?: string }[] }[]; config: { systemInstruction: string; maxOutputTokens?: number } };
const lastParams = () => generateContent.mock.lastCall?.[0] as Params;
const reply = (value: unknown) => ({ text: JSON.stringify(value) });
const pages = (n: number) => ({ totalTokens: n * PDF_PAGE_TOKENS + 1 });

async function call(handler: Handler, body: unknown, headers: Record<string, string> = { authorization: 'Bearer good-token' }) {
  const r = fakeRes();
  await handler(fakeReq({ method: 'POST', headers, body }), r.res);
  return r;
}

const PDF_B64 = Buffer.from('%PDF-1.7\n% fake outline\n').toString('base64');
const syllabusModel = {
  course_code: 'FNCE 341',
  course_name: 'Corporate Finance',
  credits: 3,
  class_meetings: [{ day: 'TUE', start: '9:30', end: '10:45', recurrence: 'weekly', kind: 'lecture', section: 'L01' }],
  deliverables: [
    { title: 'Midterm', type: 'midterm', due_local: '2026-10-21', tba: false, weight_pct: 40, confidence: 0.95 },
    { title: 'Final exam', type: 'final', due_local: null, tba: true, weight_pct: 60, confidence: 0.9 },
  ],
};

beforeEach(() => {
  process.env.GEMINI_API_KEY = 'test-key';
  vi.stubEnv('GEMINI_MODEL', '');
  vi.stubEnv('SUPABASE_URL', 'https://fake.supabase.test');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'fake-service-role');
  delete process.env.PILOT_UNLOCK;
  __resetModelsForTests();
  __resetCacheForTests();
  __resetRateLimitsForTests();
  generateContent.mockReset();
  countTokens.mockReset().mockResolvedValue(pages(5));
  db.verifyAccessToken.mockReset().mockImplementation(async (jwt: string) => (jwt === 'good-token' ? 'user-1' : null));
  db.getTier.mockReset().mockResolvedValue('free');
  db.getUsageCount.mockReset().mockResolvedValue(0);
  db.setUsageCount.mockReset().mockResolvedValue(undefined);
  db.getSharedAnswers.mockReset().mockResolvedValue(new Map());
  db.putSharedAnswers.mockReset().mockResolvedValue(undefined);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('generateStructured', () => {
  const ask = (over: object = {}) =>
    generateStructured({
      scope: 'test',
      system: 'Read it.',
      parts: [{ text: 'x' }],
      schema: modelSyllabusSchema,
      jsonSchema: { type: 'object' },
      signal: new AbortController().signal,
      ...over,
    });

  it('sends the output cap when one is given, and none otherwise', async () => {
    generateContent.mockResolvedValue(reply(syllabusModel));
    await ask({ maxOutputTokens: 1234 });
    expect(lastParams().config.maxOutputTokens).toBe(1234);
    await ask();
    expect(lastParams().config).not.toHaveProperty('maxOutputTokens');
  });

  it('tells the caller which model answered, after a fallback too', async () => {
    const onModel = vi.fn();
    generateContent.mockRejectedValueOnce(apiError(503)).mockResolvedValue(reply(syllabusModel));
    await ask({ onModel });
    expect(onModel).toHaveBeenCalledWith(FALLBACK_MODELS[0]);
  });

  it('does not ask again when the prompt itself was blocked (it would only be blocked again)', async () => {
    generateContent.mockResolvedValue({ text: undefined, promptFeedback: { blockReason: 'OTHER' } });
    expect(await ask()).toBeNull();
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it('still retries once when the answer was just malformed', async () => {
    generateContent.mockResolvedValueOnce({ text: '{"course_code":' }).mockResolvedValue(reply(syllabusModel));
    expect(await ask()).not.toBeNull();
    expect(generateContent).toHaveBeenCalledTimes(2);
  });

  it('logs token counts only, never content', () => {
    const info = vi.mocked(console.info);
    logUsage('syllabus', { modelVersion: 'gemini-3.6-flash', usageMetadata: { promptTokenCount: 2634, candidatesTokenCount: 3342, thoughtsTokenCount: 12 } });
    expect(info).toHaveBeenCalledWith('[ai/syllabus] tokens model=gemini-3.6-flash in=2634 out=3342 thinking=12');
    logUsage('syllabus', {});
    expect(info).toHaveBeenCalledTimes(1);
  });
});

describe('a model that is gone (404)', () => {
  it('moves to the next model and rests the gone one for an hour', () => {
    const now = 1_000_000;
    expect(switchModelIfQuota(apiError(404), now)).toBe(false); // a 404 that isn't about the model
    expect(switchModelIfQuota(Object.assign(new Error('models/gemini-3.5-flash is not found for API version v1beta'), { status: 404 }), now)).toBe(true);
    expect(modelId(now + GONE_REST_MS - 1)).toBe(FALLBACK_MODELS[0]);
    expect(modelId(now + GONE_REST_MS)).toBe(DEFAULT_MODEL);
  });
});

describe('pdfHasMorePages', () => {
  const pdf = { inlineData: { mimeType: 'application/pdf', data: PDF_B64 } };
  const signal = new AbortController().signal;
  it('compares the page count from countTokens with the limit', async () => {
    countTokens.mockResolvedValueOnce(pages(10));
    expect(await pdfHasMorePages(pdf, 10, signal)).toBe(false);
    countTokens.mockResolvedValueOnce(pages(11));
    expect(await pdfHasMorePages(pdf, 10, signal)).toBe(true);
  });
  it('lets the read go ahead when the count fails', async () => {
    countTokens.mockRejectedValueOnce(apiError(500));
    expect(await pdfHasMorePages(pdf, 10, signal)).toBe(false);
    countTokens.mockResolvedValueOnce({});
    expect(await pdfHasMorePages(pdf, 10, signal)).toBe(false);
  });
});

describe('POST /api/ai/syllabus: cost guards', () => {
  it('reads with a longer time per model and a cap on the answer', async () => {
    generateContent.mockResolvedValue(reply(syllabusModel));
    expect((await call(syllabusHandler, { fileBase64: PDF_B64 })).statusCode).toBe(200);
    expect(lastParams().config.maxOutputTokens).toBe(SYLLABUS_MAX_OUTPUT_TOKENS);
    expect(SYLLABUS_ATTEMPT_MS).toBeGreaterThan(15_000);
  });

  it(`turns down a PDF of more than ${MAX_PDF_PAGES} pages before Gemini reads it`, async () => {
    countTokens.mockResolvedValue(pages(MAX_PDF_PAGES + 1));
    const r = await call(syllabusHandler, { fileBase64: PDF_B64 });
    expect(r.statusCode).toBe(422);
    expect(r.body).toEqual({ error: MESSAGES.syllabusPdfTooLong });
    expect(generateContent).not.toHaveBeenCalled();
  });

  it(`reads a PDF of exactly ${MAX_PDF_PAGES} pages, and pasted text without counting`, async () => {
    generateContent.mockResolvedValue(reply(syllabusModel));
    countTokens.mockResolvedValue(pages(MAX_PDF_PAGES));
    expect((await call(syllabusHandler, { fileBase64: PDF_B64 })).statusCode).toBe(200);
    countTokens.mockClear();
    expect((await call(syllabusHandler, { text: 'FNCE 341 outline' })).statusCode).toBe(200);
    expect(countTokens).not.toHaveBeenCalled();
  });

  it('saves a clean read, and a classmate uploading the same outline gets it without a Gemini call', async () => {
    generateContent.mockResolvedValue(reply(syllabusModel));
    const first = await call(syllabusHandler, { fileBase64: PDF_B64, termHint: 'Fall 2026' });
    expect(first.statusCode).toBe(200);
    const [[saved]] = db.putSharedAnswers.mock.lastCall as [{ key: string; scope: string; model: string; result: unknown }[]];
    expect(saved).toMatchObject({ scope: 'syllabus', model: DEFAULT_MODEL, result: syllabusModel });

    generateContent.mockClear();
    countTokens.mockClear();
    db.getSharedAnswers.mockResolvedValue(new Map([[saved.key, saved.result]]));
    db.verifyAccessToken.mockResolvedValue('user-2');
    const second = await call(syllabusHandler, { fileBase64: PDF_B64, termHint: 'Fall 2026' });
    expect(second.body).toEqual(first.body);
    expect(generateContent).not.toHaveBeenCalled();
  });

  it('never shares across terms: the term hint is part of the key', async () => {
    generateContent.mockResolvedValue(reply(syllabusModel));
    await call(syllabusHandler, { fileBase64: PDF_B64, termHint: 'Fall 2026' });
    await call(syllabusHandler, { fileBase64: PDF_B64, termHint: 'Winter 2027' });
    const keys = db.putSharedAnswers.mock.calls.map(([rows]) => (rows as { key: string }[])[0].key);
    expect(new Set(keys).size).toBe(2);
  });
});

describe('shareableRead', () => {
  const read = (over: object) => shareableRead(modelSyllabusSchema.parse({ ...syllabusModel, ...over }));
  it('shares only clean reads', () => {
    expect(read({})).toBe(true);
    expect(read({ deliverables: [] })).toBe(false);
    expect(read({ deliverables: [{ ...syllabusModel.deliverables[0], weight_pct: 30 }, syllabusModel.deliverables[1]] })).toBe(false);
    expect(read({ deliverables: [{ ...syllabusModel.deliverables[0], confidence: 0.6 }, syllabusModel.deliverables[1]] })).toBe(false);
    expect(read({ deliverables: [{ ...syllabusModel.deliverables[0], due_local: 'week 7' }, syllabusModel.deliverables[1]] })).toBe(false);
    expect(read({ class_meetings: [{ ...syllabusModel.class_meetings[0], start: 'noonish' }] })).toBe(false);
  });
});

describe('POST /api/ai/lessons: shared answers per lesson', () => {
  const body: LessonNotesRequest = {
    courseCode: 'FNCE 341',
    lessons: [
      { key: 'mine:1', title: 'Lecture 7: Options', excerpt: 'Call options give the right to buy.' },
      { key: 'mine:2', title: 'Lecture 8: Futures', excerpt: 'A futures contract is marked to market daily.' },
    ],
  };
  const answer = {
    lessons: [
      { key: 'mine:1', topics: ['Call options'], approach: 'Price each example by hand.' },
      { key: 'mine:2', topics: ['Futures', 'Marking to market'], approach: 'Redo the daily settlement table.' },
    ],
  };

  it('sends only lessons nobody has read yet, and saves each new one without the student’s file key', async () => {
    generateContent.mockResolvedValue(reply({ lessons: [answer.lessons[1]] }));
    const savedKeys: string[] = [];
    db.getSharedAnswers.mockImplementation(async (keys: string[]) => {
      savedKeys.push(...keys);
      return new Map([[keys[0], { topics: ['Call options'], approach: 'Price each example by hand.' }]]);
    });
    const r = await call(lessonsHandler, body);
    expect(r.body).toEqual({ lessons: answer.lessons.map(({ key, topics, approach }) => ({ key, topics, approach })) });
    const prompt = lastParams().contents[0].parts.map((p) => p.text ?? '').join('\n');
    expect(prompt).toContain('Lecture 8: Futures');
    expect(prompt).not.toContain('Lecture 7: Options');
    expect(lastParams().config.maxOutputTokens).toBeGreaterThan(0);
    expect(db.putSharedAnswers).toHaveBeenCalledWith(
      [{ key: savedKeys[1], scope: 'lessons', model: DEFAULT_MODEL, result: { topics: ['Futures', 'Marking to market'], approach: 'Redo the daily settlement table.' } }],
      expect.any(AbortSignal),
    );
  });

  it('a classmate with the same files (other file keys) needs no Gemini call', async () => {
    const shared = new Map<string, unknown>();
    db.getSharedAnswers.mockImplementation(async (keys: string[]) => new Map(keys.filter((k) => shared.has(k)).map((k) => [k, shared.get(k)])));
    db.putSharedAnswers.mockImplementation(async (rows: { key: string; result: unknown }[]) => rows.forEach((row) => shared.set(row.key, row.result)));
    generateContent.mockResolvedValue(reply(answer));
    const first = await call(lessonsHandler, body);

    generateContent.mockClear();
    const theirs = { ...body, lessons: body.lessons.map((l, i) => ({ ...l, key: `theirs:${i}` })) };
    const second = await call(lessonsHandler, theirs);
    expect(generateContent).not.toHaveBeenCalled();
    expect((second.body as { lessons: { topics: string[] }[] }).lessons.map((l) => l.topics)).toEqual(
      (first.body as { lessons: { topics: string[] }[] }).lessons.map((l) => l.topics),
    );
    // The course is part of the key: another course's lecture with the same title is read afresh.
    await call(lessonsHandler, { ...theirs, courseCode: 'ACCT 323' });
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it('keeps the shared notes when the model fails for the rest', async () => {
    db.getSharedAnswers.mockImplementation(async (keys: string[]) => new Map([[keys[0], { topics: ['Call options'], approach: 'Price each example by hand.' }]]));
    generateContent.mockRejectedValue(new Error('down'));
    const r = await call(lessonsHandler, body);
    expect(r.body).toEqual({
      lessons: [
        { key: 'mine:1', topics: ['Call options'], approach: 'Price each example by hand.' },
        { key: 'mine:2', topics: [], approach: null },
      ],
    });
  });

  it('uses the same key for the same lesson whatever the student’s file key is', () => {
    const a = cacheKey('lessons', DEFAULT_MODEL, 's', {}, ['FNCE 341', 'Lecture 7', 'x']);
    expect(cacheKey('lessons', DEFAULT_MODEL, 's', {}, ['FNCE 341', 'Lecture 7', 'x'])).toBe(a);
  });
});

describe('POST /api/ai/roster: page limit', () => {
  it(`turns down a roster PDF of more than ${MAX_ROSTER_PDF_PAGES} pages; images are never counted`, async () => {
    countTokens.mockResolvedValue(pages(MAX_ROSTER_PDF_PAGES + 1));
    const body = { imageBase64: PDF_B64, mimeType: 'application/pdf', rosterName: 'Priya K.', weekStart: '2026-10-19' };
    const r = await call(rosterHandler, body);
    expect(r.statusCode).toBe(422);
    expect(r.body).toEqual({ error: MESSAGES.rosterPdfTooLong });
    expect(generateContent).not.toHaveBeenCalled();

    countTokens.mockClear();
    generateContent.mockResolvedValue(reply({ name_found: true, name_exact: true, shifts: [] }));
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]).toString('base64');
    expect((await call(rosterHandler, { ...body, imageBase64: jpeg, mimeType: 'image/jpeg' })).statusCode).toBe(200);
    expect(countTokens).not.toHaveBeenCalled();
    expect(lastParams().config.maxOutputTokens).toBeGreaterThan(0);
  });
});

describe('hourly ceiling per signed-in student', () => {
  it('counts each student and each reader separately', () => {
    const t0 = Date.UTC(2026, 9, 20, 12);
    for (let i = 0; i < USER_CALLS_PER_HOUR.roster; i++) expect(userCallAllowed('user-a', 'roster', t0 + i)).toBe(true);
    expect(userCallAllowed('user-a', 'roster', t0 + 1_000)).toBe(false);
    expect(userCallAllowed('user-a', 'posting', t0 + 1_000)).toBe(true);
    expect(userCallAllowed('user-b', 'roster', t0 + 1_000)).toBe(true);
    expect(userCallAllowed('user-a', 'roster', t0 + 60 * 60_000 + 1)).toBe(true);
  });

  const fill = (kind: keyof typeof USER_CALLS_PER_HOUR) => {
    for (let i = 0; i < USER_CALLS_PER_HOUR[kind]; i++) userCallAllowed('user-1', kind);
  };

  it('roster, posting and email answer a calm 429 without calling Gemini', async () => {
    fill('roster');
    fill('posting');
    fill('email');
    const roster = await call(rosterHandler, { imageBase64: PDF_B64, mimeType: 'application/pdf', rosterName: 'Priya K.', weekStart: '2026-10-19' });
    const posting = await call(postingHandler, { text: 'Analyst at Maple Leaf Capital' });
    const email = await call(emailHandler, { text: 'Can you cover Saturday?', timezone: 'America/Edmonton', courses: [] });
    for (const r of [roster, posting, email]) expect(r.body).toEqual({ error: MESSAGES.userLimit });
    expect(generateContent).not.toHaveBeenCalled();
  });

  it('draft falls back to its template and lessons to empty notes, never an error', async () => {
    fill('draft');
    fill('lessons');
    const draft = await call(draftHandler, { kind: 'application_follow_up', context: { company: 'Maple Leaf Capital', role: 'Analyst' } });
    expect(draft.statusCode).toBe(200);
    expect(draft.body).toMatchObject({ source: 'template' });
    const lessons = await call(lessonsHandler, { courseCode: 'FNCE 341', lessons: [{ key: 'k', title: 'Lecture 1', excerpt: '' }] });
    expect(lessons.body).toEqual({ lessons: [{ key: 'k', topics: [], approach: null }] });
    expect(generateContent).not.toHaveBeenCalled();
  });
});

describe('demo limit over IPv6', () => {
  it('counts an IPv6 /64 as one caller, and IPv4-mapped addresses as IPv4', () => {
    expect(limitKey('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64');
    expect(limitKey('2001:0db8:0001:0002:ffff:ffff:ffff:ffff')).toBe('2001:db8:1:2::/64');
    expect(limitKey('2001:db8::5')).toBe('2001:db8:0:0::/64');
    expect(limitKey('::ffff:203.0.113.9')).toBe('203.0.113.9');
    expect(limitKey('203.0.113.9')).toBe('203.0.113.9');
  });

  it('a device rotating addresses inside its /64 still meets the limit', () => {
    const t0 = Date.UTC(2026, 9, 20, 12);
    const from = (ip: string) => fakeReq({ headers: { 'x-forwarded-for': ip } });
    for (let i = 0; i < DEMO_CALLS_PER_HOUR; i++) expect(demoCallAllowed(from(`2001:db8:9:9::${(i + 1).toString(16)}`), t0)).toBe(true);
    expect(demoCallAllowed(from('2001:db8:9:9::ffff'), t0)).toBe(false);
    expect(demoCallAllowed(from('2001:db8:9:a::1'), t0)).toBe(true);
  });
});
