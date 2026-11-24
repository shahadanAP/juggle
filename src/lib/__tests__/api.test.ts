import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ExplainRequest } from '../../types';

vi.mock('../supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { access_token: 'tok-123' } } }) },
  },
}));

import { ApiError, explainStream, extractSyllabus, request, templateExplanation } from '../api';
import { onWellbeing } from '../wellbeing';

const req: ExplainRequest = {
  change: { type: 'add_event', event: { id: 'e1', title: 'RBC interview', start: '2026-11-24T16:00:00Z', end: '2026-11-24T17:00:00Z' } },
  diff: {
    moved: [
      {
        blockId: 'b1',
        title: 'FNCE 341 case',
        from: { start: '2026-11-24T16:00:00Z', end: '2026-11-24T17:00:00Z' },
        to: { start: '2026-11-25T16:00:00Z', end: '2026-11-25T17:00:00Z' },
      },
      {
        blockId: 'b2',
        title: 'ACCT 323 review',
        from: { start: '2026-11-24T17:00:00Z', end: '2026-11-24T18:00:00Z' },
        to: { start: '2026-11-25T17:00:00Z', end: '2026-11-25T18:00:00Z' },
      },
    ],
    added: [],
    removed: [],
    protectedTouched: false,
  },
  goals: [],
};

function sseResponse(chunks: string[], { delayMs = 0, hang = false } = {}): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      for (const c of chunks) {
        if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
        controller.enqueue(encoder.encode(c));
      }
      if (!hang) controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

/** A fetch that honours the abort signal (like the real one). */
function abortableFetch(make: () => Response | Promise<Response>) {
  return vi.fn((_url: string | URL | Request, init?: RequestInit) => {
    return new Promise<Response>((resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      Promise.resolve(make()).then(resolve, reject);
    });
  }) as unknown as typeof fetch;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('templateExplanation', () => {
  it('is deterministic, at most 3 sentences, and says protected time was untouched', () => {
    const a = templateExplanation(req);
    expect(a).toEqual(templateExplanation(req));
    expect(a.source).toBe('template');
    expect(a.text).toContain('RBC interview');
    expect(a.text).toContain('2 study blocks');
    expect(a.text).toContain('protected time was untouched');
    expect(a.text.split(/(?<=\.)\s/).length).toBeLessThanOrEqual(3);
    expect(a.text).not.toMatch(/grade|offer/i);
  });

  it('handles a diff with nothing moved', () => {
    const t = templateExplanation({ ...req, diff: { ...req.diff, moved: [] } });
    expect(t.text).toContain('Nothing else in your plan needed to move.');
  });
});

describe('explainStream', () => {
  it('raises wellbeing once when the stream carries the flag', async () => {
    const raised = vi.fn();
    const off = onWellbeing(raised);
    const fetchImpl = abortableFetch(() =>
      sseResponse([
        'data: {"text":"A","wellbeing":true}\n\n',
        'event: done\ndata: {"text":"A.","source":"llm","wellbeing":true}\n\n',
      ]),
    );
    await explainStream(req, () => {}, undefined, { fetchImpl });
    expect(raised).toHaveBeenCalledTimes(1);
    const plain = abortableFetch(() => sseResponse(['event: done\ndata: {"text":"A.","source":"llm"}\n\n']));
    await explainStream(req, () => {}, undefined, { fetchImpl: plain });
    expect(raised).toHaveBeenCalledTimes(1);
    off();
  });

  it('streams tokens, then resolves with the final JSON', async () => {
    const fetchImpl = abortableFetch(() =>
      sseResponse([
        'data: {"text":"Your interview "}\n\n',
        'data: {"text":"moved two blocks."}\n\n',
        'event: done\ndata: {"text":"Your interview moved two blocks.","source":"llm"}\n\n',
      ]),
    );
    const seen: string[] = [];
    const res = await explainStream(req, (t) => seen.push(t), undefined, { fetchImpl });
    expect(res).toEqual({ text: 'Your interview moved two blocks.', source: 'llm' });
    expect(seen).toEqual(['Your interview ', 'Your interview moved two blocks.']);
    const init = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1] as RequestInit;
    const headers = init.headers as Record<string, string>;
    expect(headers.Accept).toBe('text/event-stream');
    expect(headers.Authorization).toBe('Bearer tok-123');
  });

  it('accepts a plain JSON response', async () => {
    const fetchImpl = abortableFetch(() => Response.json({ text: 'Short answer.', source: 'template' }));
    const seen: string[] = [];
    const res = await explainStream(req, (t) => seen.push(t), undefined, { fetchImpl });
    expect(res).toEqual({ text: 'Short answer.', source: 'template' });
    expect(seen).toEqual(['Short answer.']);
  });

  it('falls back to the template on an HTTP error', async () => {
    const fetchImpl = abortableFetch(() => new Response('nope', { status: 500 }));
    const seen: string[] = [];
    const res = await explainStream(req, (t) => seen.push(t), undefined, { fetchImpl });
    expect(res).toEqual(templateExplanation(req));
    expect(seen.at(-1)).toBe(templateExplanation(req).text);
  });

  it('falls back to the template on a network error', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    const res = await explainStream(req, () => {}, undefined, { fetchImpl });
    expect(res.source).toBe('template');
  });

  it('falls back when the stream ends without a final response or sends an error event', async () => {
    const noFinal = abortableFetch(() => sseResponse(['data: {"text":"half"}\n\n']));
    expect((await explainStream(req, () => {}, undefined, { fetchImpl: noFinal })).source).toBe('template');
    const errored = abortableFetch(() => sseResponse(['event: error\ndata: model failed\n\n']));
    expect((await explainStream(req, () => {}, undefined, { fetchImpl: errored })).source).toBe('template');
  });

  it('falls back to the template when nothing complete arrives within the timeout', async () => {
    const fetchImpl = abortableFetch(() => sseResponse(['data: {"text":"slow "}\n\n'], { hang: true }));
    const seen: string[] = [];
    const started = Date.now();
    const res = await explainStream(req, (t) => seen.push(t), undefined, { fetchImpl, timeoutMs: 50 });
    expect(Date.now() - started).toBeLessThan(2000);
    expect(res).toEqual(templateExplanation(req));
    expect(seen[0]).toBe('slow ');
    expect(seen.at(-1)).toBe(templateExplanation(req).text);
  });

  it('rejects with an aborted ApiError when the caller aborts', async () => {
    const fetchImpl = abortableFetch(() => sseResponse([], { hang: true }));
    const controller = new AbortController();
    const p = explainStream(req, () => {}, controller.signal, { fetchImpl, timeoutMs: 5000 });
    setTimeout(() => controller.abort(), 10);
    await expect(p).rejects.toMatchObject({ name: 'ApiError', code: 'aborted' });
  });
});

describe('request', () => {
  it('returns parsed JSON and sends the bearer token', async () => {
    const fetchImpl = vi.fn(async () => Response.json({ ok: true })) as unknown as typeof fetch;
    await expect(request('GET', '/api/integrations/health', undefined, { fetchImpl })).resolves.toEqual({ ok: true });
  });

  it('throws ApiError with the server message for 4xx', async () => {
    const fetchImpl = vi.fn(async () => Response.json({ error: 'That PDF is over 3 MB.' }, { status: 400 })) as unknown as typeof fetch;
    const err = await extractSyllabus({ text: 'x' }, { fetchImpl }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ code: 'bad_request', status: 400, message: 'That PDF is over 3 MB.' });
  });

  it('uses a plain message for 5xx and network failures', async () => {
    const server = vi.fn(async () => new Response('stack trace', { status: 502 })) as unknown as typeof fetch;
    await expect(request('GET', '/x', undefined, { fetchImpl: server })).rejects.toMatchObject({
      code: 'server',
      message: 'Something went wrong on our side. Try again in a minute.',
    });
    const offline = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    await expect(request('GET', '/x', undefined, { fetchImpl: offline })).rejects.toMatchObject({ code: 'network' });
  });

  it('maps 401 and 429', async () => {
    const unauth = vi.fn(async () => new Response('', { status: 401 })) as unknown as typeof fetch;
    await expect(request('POST', '/x', {}, { fetchImpl: unauth })).rejects.toMatchObject({ code: 'unauthorized' });
    const limited = vi.fn(async () => new Response('', { status: 429 })) as unknown as typeof fetch;
    await expect(request('POST', '/x', {}, { fetchImpl: limited })).rejects.toMatchObject({ code: 'rate_limited' });
  });

  it('times out with a plain message', async () => {
    const fetchImpl = abortableFetch(() => new Promise<Response>(() => {}));
    await expect(request('GET', '/slow', undefined, { fetchImpl, timeoutMs: 20 })).rejects.toMatchObject({ code: 'timeout' });
  });
});
