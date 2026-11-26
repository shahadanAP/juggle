// Test-only fakes: a Vercel request/response pair that also records streamed (SSE) writes.
import type { VercelRequest, VercelResponse } from '@vercel/node';

export function fakeReq(
  init: { method?: string; headers?: Record<string, string>; body?: unknown } = {},
): VercelRequest {
  return {
    method: init.method ?? 'POST',
    headers: init.headers ?? {},
    query: {},
    body: init.body,
  } as unknown as VercelRequest;
}

export interface FakeRes {
  res: VercelResponse;
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
  /** Everything passed to write(), in order. */
  chunks: string[];
  ended: boolean;
}

export function fakeRes(): FakeRes {
  const out: FakeRes = {
    res: undefined as unknown as VercelResponse,
    statusCode: 200,
    headers: {},
    body: undefined,
    chunks: [],
    ended: false,
  };
  const res = {
    status(code: number) {
      out.statusCode = code;
      return res;
    },
    json(body: unknown) {
      out.body = body;
      out.ended = true;
      return res;
    },
    setHeader(name: string, value: string) {
      out.headers[name.toLowerCase()] = value;
      return res;
    },
    flushHeaders() {},
    write(chunk: string) {
      if (out.ended) throw new Error('write after end');
      out.chunks.push(chunk);
      return true;
    },
    end() {
      out.ended = true;
      return res;
    },
  };
  out.res = res as unknown as VercelResponse;
  return out;
}

/** An error shaped like the SDK's ApiError (only `status` matters to our retry logic). */
export function apiError(status: number): Error {
  return Object.assign(new Error(`HTTP ${status}`), { status });
}

/** A promise that only settles when the request's abort signal fires (simulates a hung call). */
export function hangUntilAborted(params: { config?: { abortSignal?: AbortSignal } }): Promise<never> {
  return new Promise((_, reject) => {
    params.config?.abortSignal?.addEventListener('abort', () => reject(new Error('aborted')));
  });
}
