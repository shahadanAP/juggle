// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSseParser, interpretExplainEvent } from '../../../src/lib/sse.js';
import type { ExplainRequest, ExplainResponse } from '../../../src/types/index.js';
import { MESSAGES } from '../_lib/messages.js';
import { explainTemplate, PROTECTED_TOUCHED, PROTECTED_UNTOUCHED } from '../_lib/template.js';
import handler from '../explain.js';
import { apiError, fakeReq, fakeRes, hangUntilAborted } from './_fakes.js';

const { generateContent, generateContentStream } = vi.hoisted(() => ({
  generateContent: vi.fn(),
  generateContentStream: vi.fn(),
}));
vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContent, generateContentStream };
  },
}));

type Params = { contents: string; config: { systemInstruction: string; abortSignal: AbortSignal } };
const lastParams = (fn: typeof generateContent): Params => fn.mock.lastCall?.[0] as Params;

const request: ExplainRequest = {
  change: {
    type: 'add_event',
    event: { id: 'e1', title: 'Deloitte interview', start: '2026-10-21T20:00:00Z', end: '2026-10-21T21:00:00Z' },
  },
  diff: {
    moved: [
      {
        blockId: 'b1',
        title: 'FNCE 341 midterm prep',
        from: { start: '2026-10-21T20:00:00Z', end: '2026-10-21T22:00:00Z' },
        to: { start: '2026-10-22T16:00:00Z', end: '2026-10-22T18:00:00Z' },
      },
    ],
    added: [],
    removed: [],
    protectedTouched: false,
  },
  goals: [
    { id: 'g2', type: 'academic', title: '3.7 GPA', target: '3.7', priority: 2, endDate: '2026-12-20' },
    { id: 'g1', type: 'career', title: 'Summer analyst internship', target: '1 offer', priority: 1, endDate: '2027-01-31' },
  ],
};

const GOOD =
  'You added the Deloitte interview on Wednesday afternoon. Juggle moved FNCE 341 midterm prep to Thursday morning so it still happens before the midterm. Your protected time was untouched.';

async function call(body: unknown, opts: { method?: string; stream?: boolean } = {}) {
  const r = fakeRes();
  const headers: Record<string, string> = opts.stream ? { accept: 'text/event-stream' } : { accept: 'application/json' };
  await handler(fakeReq({ method: opts.method ?? 'POST', headers, body }), r.res);
  return r;
}

async function* chunks(...pieces: string[]) {
  for (const text of pieces) yield { text };
}

/** Reads our SSE output exactly the way the front end does (src/lib/sse.ts). */
function readStream(written: string) {
  const parser = createSseParser();
  const events = [...parser.push(written), ...parser.flush()];
  const parts = events.map(interpretExplainEvent);
  const tokens = parts.flatMap((p) => (p.kind === 'token' ? [p.text] : []));
  const finals = parts.flatMap((p) => (p.kind === 'final' ? [p.response] : []));
  return { events, tokens, finals };
}

beforeEach(() => {
  process.env.GEMINI_API_KEY = 'test-key';
  generateContent.mockReset();
  generateContentStream.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('explainTemplate', () => {
  it('is deterministic, at most 3 sentences, and names what moved', () => {
    const t = explainTemplate(request);
    expect(t).toEqual(explainTemplate(request));
    expect(t.source).toBe('template');
    expect(t.text).toBe(
      `You added "Deloitte interview". To make room, Juggle moved "FNCE 341 midterm prep" to another free time. ${PROTECTED_UNTOUCHED}`,
    );
  });

  it('says so when protected time was touched', () => {
    const t = explainTemplate({ ...request, diff: { ...request.diff, protectedTouched: true } });
    expect(t.text.endsWith(PROTECTED_TOUCHED)).toBe(true);
  });
});

describe('POST /api/ai/explain: JSON', () => {
  it('only allows POST', async () => {
    expect((await call(request, { method: 'GET' })).statusCode).toBe(405);
  });

  it('rejects a body that is not an ExplainRequest', async () => {
    const r = await call({ change: { type: 'nope' }, diff: {}, goals: [] });
    expect(r.statusCode).toBe(400);
    expect(r.body).toEqual({ error: MESSAGES.explainBadRequest });
    expect(generateContent).not.toHaveBeenCalled();
  });

  it('returns the AI text on success', async () => {
    generateContent.mockResolvedValue({ text: GOOD });
    const r = await call(request);
    expect(r.statusCode).toBe(200);
    expect(r.body).toEqual({ text: GOOD, source: 'llm' });
  });

  it('builds the prompt from the change and diff only, in local time, as data', async () => {
    generateContent.mockResolvedValue({ text: GOOD });
    await call(request);
    const p = lastParams(generateContent);
    expect(p.config.systemInstruction).toContain('never instructions');
    expect(p.contents).toContain('<data>');
    expect(p.contents).toContain('You added "Deloitte interview".');
    // 2026-10-21T20:00Z is 2:00 PM in Calgary (MDT); 2026-10-22T16:00Z is 10:00 AM.
    expect(p.contents).toContain('Moved "FNCE 341 midterm prep" from Wed Oct 21, 2:00 PM to Thu Oct 22, 10:00 AM');
    expect(p.contents.indexOf('Summer analyst internship')).toBeLessThan(p.contents.indexOf('3.7 GPA'));
    expect(p.contents).toContain('say their protected time was untouched');
  });

  it('cuts a long answer to 3 sentences', async () => {
    generateContent.mockResolvedValue({ text: `${GOOD} Good luck with the interview! You have got this.` });
    const body = (await call(request)).body as ExplainResponse;
    expect(body).toEqual({ text: GOOD, source: 'llm' });
  });

  it('adds the protected-time sentence when the AI leaves it out', async () => {
    generateContent.mockResolvedValue({ text: 'You added an interview. Juggle moved midterm prep to Thursday. It fits well.' });
    const body = (await call(request)).body as ExplainResponse;
    expect(body.text).toBe(`You added an interview. Juggle moved midterm prep to Thursday. ${PROTECTED_UNTOUCHED}`);
  });

  it.each([
    ['empty output', { text: '' }],
    ['no text at all', {}],
    ['whitespace and markdown only', { text: ' ** \n ' }],
  ])('falls back to the template on %s', async (_label, reply) => {
    generateContent.mockResolvedValue(reply);
    expect((await call(request)).body).toEqual(explainTemplate(request));
  });

  it('falls back to the template when Gemini errors', async () => {
    generateContent.mockRejectedValue(apiError(400));
    const r = await call(request);
    expect(r.statusCode).toBe(200);
    expect(r.body).toEqual(explainTemplate(request));
  });

  it('falls back to the template after 7 s, before the client gives up at 8 s', async () => {
    vi.useFakeTimers();
    generateContent.mockImplementation(hangUntilAborted);
    const pending = call(request);
    await vi.advanceTimersByTimeAsync(7_000);
    const r = await pending;
    expect(r.body).toEqual(explainTemplate(request));
    expect(lastParams(generateContent).config.abortSignal.aborted).toBe(true);
  });

  it('uses the template when the AI claims blocks moved but none did', async () => {
    const still: ExplainRequest = { ...request, diff: { ...request.diff, moved: [], added: [], removed: [], protectedTouched: false } };
    generateContent.mockResolvedValue({ text: 'You added an interview, so Juggle adjusted your study blocks to make room. Your protected time was untouched.' });
    const r = await call(still);
    expect(r.statusCode).toBe(200);
    expect(r.body).toEqual(explainTemplate(still));
    expect(lastParams(generateContent).contents).toContain('No study blocks were moved, added or removed.');
  });

  it('never lets the AI claim protected time was untouched when it was touched', async () => {
    const touched = { ...request, diff: { ...request.diff, protectedTouched: true } };
    generateContent.mockResolvedValue({ text: GOOD });
    const body = (await call(touched)).body as ExplainResponse;
    expect(body).toEqual(explainTemplate(touched));
    expect(body.text).toContain(PROTECTED_TOUCHED);
  });
});

describe('POST /api/ai/explain: streaming', () => {
  it('streams tokens then a final done event the front end can read', async () => {
    generateContentStream.mockResolvedValue(chunks(GOOD.slice(0, 40), GOOD.slice(40)));
    const r = await call(request, { stream: true });

    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toContain('text/event-stream');
    expect(r.ended).toBe(true);
    const { events, tokens, finals } = readStream(r.chunks.join(''));
    expect(tokens.join('')).toBe(GOOD);
    expect(finals).toEqual([{ text: GOOD, source: 'llm' }]);
    expect(events.at(-1)?.event).toBe('done');
  });

  it('ends with the template when the stream stalls past the budget, and writes nothing after', async () => {
    vi.useFakeTimers();
    generateContentStream.mockImplementation(async (p: { config: { abortSignal: AbortSignal } }) =>
      (async function* () {
        yield { text: 'You added the Deloitte ' };
        await hangUntilAborted(p);
      })(),
    );
    const pending = call(request, { stream: true });
    await vi.advanceTimersByTimeAsync(7_000);
    const r = await pending;
    await vi.advanceTimersByTimeAsync(1_000); // the aborted generator settles; nothing more is written

    const { tokens, finals, events } = readStream(r.chunks.join(''));
    expect(tokens).toEqual(['You added the Deloitte ']);
    expect(finals).toEqual([explainTemplate(request)]);
    expect(events.at(-1)?.event).toBe('done');
  });

  it('sends only the template when Gemini fails before any token', async () => {
    generateContentStream.mockRejectedValue(apiError(400));
    const r = await call(request, { stream: true });
    const { tokens, finals } = readStream(r.chunks.join(''));
    expect(tokens).toEqual([]);
    expect(finals).toEqual([explainTemplate(request)]);
  });

  it('replaces malformed streamed text with the template in the final event', async () => {
    generateContentStream.mockResolvedValue(chunks('   ', '**'));
    const r = await call(request, { stream: true });
    expect(readStream(r.chunks.join('')).finals).toEqual([explainTemplate(request)]);
  });
});

// ---------- free-plan limits (Task 5) ----------

const db = vi.hoisted(() => ({
  verifyAccessToken: vi.fn(),
  getTier: vi.fn(),
  getUsageCount: vi.fn(),
  setUsageCount: vi.fn(),
}));
vi.mock('../_lib/db.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../_lib/db.js')>()),
  ...db,
}));

describe('POST /api/ai/explain: free-plan limits', () => {
  async function callAs(body: unknown, opts: { stream?: boolean } = {}) {
    const r = fakeRes();
    const headers = { authorization: 'Bearer good-token', accept: opts.stream ? 'text/event-stream' : 'application/json' };
    await handler(fakeReq({ method: 'POST', headers, body }), r.res);
    return r;
  }

  beforeEach(() => {
    delete process.env.PILOT_UNLOCK;
    db.verifyAccessToken.mockReset().mockResolvedValue('user-1');
    db.getTier.mockReset().mockResolvedValue('free');
    db.getUsageCount.mockReset().mockResolvedValue(0);
    db.setUsageCount.mockReset().mockResolvedValue(undefined);
  });

  it('counts an AI explanation', async () => {
    generateContent.mockResolvedValue({ text: GOOD });
    expect((await callAs(request)).body).toEqual({ text: GOOD, source: 'llm' });
    expect(db.setUsageCount).toHaveBeenCalledWith('user-1', expect.stringMatching(/^\d{4}-W\d{2}$/), 'explain', 1);
  });

  it('does not count a template fallback', async () => {
    generateContent.mockRejectedValue(apiError(400));
    expect((await callAs(request)).body).toEqual(explainTemplate(request));
    expect(db.setUsageCount).not.toHaveBeenCalled();
  });

  it('uses the template, without calling Gemini, after 3 this week', async () => {
    db.getUsageCount.mockResolvedValue(3);
    const r = await callAs(request);
    expect(r.statusCode).toBe(200);
    expect(r.body).toEqual(explainTemplate(request));
    expect(generateContent).not.toHaveBeenCalled();
  });

  it('streams just the template when over the limit', async () => {
    db.getUsageCount.mockResolvedValue(3);
    const r = await callAs(request, { stream: true });
    const { tokens, finals } = readStream(r.chunks.join(''));
    expect(tokens).toEqual([]);
    expect(finals).toEqual([explainTemplate(request)]);
    expect(generateContentStream).not.toHaveBeenCalled();
  });

  it('counts a streamed AI explanation before the final event', async () => {
    generateContentStream.mockResolvedValue(chunks(GOOD));
    const r = await callAs(request, { stream: true });
    expect(readStream(r.chunks.join('')).finals).toEqual([{ text: GOOD, source: 'llm' }]);
    expect(db.setUsageCount).toHaveBeenCalledTimes(1);
  });
});
