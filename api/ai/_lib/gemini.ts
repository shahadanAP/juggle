// One Gemini client for every api/ai endpoint, plus timeout and retry helpers.
import { GoogleGenAI } from '@google/genai';
import { HttpError } from './http.js';
import { MESSAGES } from './messages.js';

/**
 * Used only when GEMINI_MODEL isn't set. Copied from the @google/genai 3.6 SDK examples and the
 * AI Studio models page (listed as Stable); set GEMINI_MODEL to override without a code change.
 */
export const DEFAULT_MODEL = 'gemini-3.8-flash';

/** Wait before the single retry on a 429 or 5xx. */
export const RETRY_DELAY_MS = 2_000;

let client: GoogleGenAI | null = null;

export function getGemini(): GoogleGenAI {
  if (!client) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new HttpError(500, MESSAGES.missingConfig);
    client = new GoogleGenAI({ apiKey });
  }
  return client;
}

export function modelId(): string {
  return process.env.GEMINI_MODEL || DEFAULT_MODEL;
}

export class TimeoutError extends Error {
  constructor() {
    super('Timed out');
    this.name = 'TimeoutError';
  }
}

/**
 * Runs `run` with an abort signal and rejects with TimeoutError after `ms`, aborting the call.
 * (Aborting stops the client waiting; Gemini may still finish the request on its side.)
 */
export function withTimeout<T>(run: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new TimeoutError());
    }, ms);
  });
  return Promise.race([run(controller.signal), timeout]).finally(() => clearTimeout(timer));
}

/** True for errors worth one retry: rate limits (429) and server errors (5xx). */
export function isRetryable(err: unknown): boolean {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === 'number' && (status === 429 || status >= 500);
}

/** Calls `fn`; on a 429 or 5xx waits 2 s and tries once more (unless `signal` has aborted). */
export async function withRetry<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!isRetryable(err) || signal?.aborted) throw err;
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    if (signal?.aborted) throw err;
    return fn();
  }
}
