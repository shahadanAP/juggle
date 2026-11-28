// One Gemini client for every api/ai endpoint, plus timeout and retry helpers.
import { GoogleGenAI, type Part, type ThinkingConfig, type ThinkingLevel } from '@google/genai';
import type { z } from 'zod';
import { HttpError, logError } from './http.js';
import { MESSAGES } from './messages.js';

/**
 * Used only when GEMINI_MODEL isn't set; set it to override without a code change.
 * Timed on the free tier (Nov 27, 2026) with a short made-up syllabus: gemini-3.5-flash answered
 * in about 1 s with low thinking, while gemini-3.8-flash took 53-80 s and blew every time limit.
 */
export const DEFAULT_MODEL = 'gemini-3.5-flash';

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

let thinkingAccepted = true;

/**
 * Reading a document and writing 1–3 sentences don't need long reasoning. Low thinking keeps the
 * readers inside their time limits and uses less of the free quota. Undefined once the model has
 * turned the setting down (see `dropThinkingIfRejected`).
 */
export function thinkingConfig(): ThinkingConfig | undefined {
  return thinkingAccepted ? { thinkingLevel: 'LOW' as ThinkingLevel } : undefined;
}

/**
 * A 400 that names the thinking setting means this model doesn't take it. Stop sending it (for
 * this server instance) and return true, so the caller can retry straight away without it.
 */
export function dropThinkingIfRejected(err: unknown): boolean {
  const status = (err as { status?: unknown } | null)?.status;
  const message = err instanceof Error ? err.message : String(err ?? '');
  if (!thinkingAccepted || status !== 400 || !/thinking/i.test(message)) return false;
  thinkingAccepted = false;
  logError('gemini', new Error('model rejected thinkingConfig; sending requests without it'));
  return true;
}

/** Test-only: start each test with the thinking setting on. */
export function __resetThinkingForTests(): void {
  thinkingAccepted = true;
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

/** Calls to Gemini when the output doesn't match the schema (first try + one retry). */
const SCHEMA_ATTEMPTS = 2;

/**
 * Asks Gemini for JSON matching `jsonSchema` and validates it with `schema`. Retries once when
 * the output doesn't match (and once on a 429/5xx, via withRetry). Returns null if both tries
 * were unusable, so the caller can answer with its own calm message.
 */
export async function generateStructured<T>(opts: {
  scope: string;
  system: string;
  parts: Part[];
  schema: z.ZodType<T>;
  jsonSchema: Record<string, unknown>;
  signal: AbortSignal;
}): Promise<T | null> {
  const gemini = getGemini();
  for (let attempt = 1; attempt <= SCHEMA_ATTEMPTS; attempt++) {
    const response = await withRetry(
      () =>
        gemini.models.generateContent({
          model: modelId(),
          contents: [{ role: 'user', parts: opts.parts }],
          config: {
            systemInstruction: opts.system,
            responseMimeType: 'application/json',
            responseJsonSchema: opts.jsonSchema,
            thinkingConfig: thinkingConfig(),
            abortSignal: opts.signal,
          },
        }),
      opts.signal,
    );
    const parsed = opts.schema.safeParse(parseJson(response.text));
    if (parsed.success) return parsed.data;
    logError(opts.scope, new Error(`invalid model output (attempt ${attempt})`));
  }
  return null;
}

function parseJson(text: string | undefined): unknown {
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Calls `fn`; on a 429 or 5xx waits 2 s and tries once more (unless `signal` has aborted). If the
 * model turns down the thinking setting, tries again at once without it. `fn` must build its
 * request each time it runs, so the retry picks up the change.
 */
export async function withRetry<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!signal?.aborted && dropThinkingIfRejected(err)) return withRetry(fn, signal);
    if (!isRetryable(err) || signal?.aborted) throw err;
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    if (signal?.aborted) throw err;
    return fn();
  }
}
