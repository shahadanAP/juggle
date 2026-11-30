// One Gemini client for every api/ai endpoint, plus timeout and retry helpers.
import { GoogleGenAI, type GenerateContentResponseUsageMetadata, type Part, type ThinkingConfig, type ThinkingLevel } from '@google/genai';
import type { z } from 'zod';
import { HttpError, logError } from './http.js';
import { MESSAGES } from './messages.js';

/**
 * Used only when GEMINI_MODEL isn't set; set it to override without a code change.
 * Timed on the free tier (Nov 27, 2026) with a short made-up syllabus: gemini-3.5-flash answered
 * in about 1 s with low thinking, while gemini-3.8-flash took 53-80 s and blew every time limit.
 * Google has since retired gemini-3.5-flash and answers its requests with gemini-3.6-flash (same
 * price, LOW thinking still honoured; checked Nov 30, 2026), so we name 3.6 directly: the day the
 * old name stops answering, nothing has to fall back to a lighter model.
 */
export const DEFAULT_MODEL = 'gemini-3.6-flash';

/**
 * Tried in order when the current model says its quota is used up (429). The free tier counts
 * quota per model and allows gemini-3.5-flash only 20 requests a day, so one busy demo would
 * otherwise stop every reader. Both answered the same test in about 1 s.
 */
export const FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];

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

/** How long a model that ran out of quota is skipped before we try it again. */
export const QUOTA_REST_MS = 10 * 60_000;

/**
 * How long a model that said it is too busy (503 "high demand") is skipped. These spikes pass
 * quickly, but on Nov 28, 2026 gemini-3.5-flash answered 503 to every call for minutes while the
 * lite models answered in under a second, so every syllabus failed without this switch.
 */
export const BUSY_REST_MS = 2 * 60_000;

/**
 * How long a model the API says doesn't exist (404) is skipped. On Nov 30, 2026 calls to
 * gemini-3.5-flash were already answered by gemini-3.6-flash (it is deprecated); once it is shut
 * down, a 404 moves every reader to the next model instead of failing them all.
 */
export const GONE_REST_MS = 60 * 60_000;

/** Model id → time (ms) until which it is skipped, for this server instance. */
const restingUntil = new Map<string, number>();

function modelChain(): string[] {
  const first = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  return [first, ...FALLBACK_MODELS.filter((m) => m !== first)];
}

/** The model the chain starts with (GEMINI_MODEL, else DEFAULT_MODEL), whether or not it is resting. */
export function primaryModel(): string {
  return modelChain()[0];
}

/** The first model in the chain that isn't resting; the last one if they all are. */
export function modelId(now: number = Date.now()): string {
  const chain = modelChain();
  return chain.find((m) => (restingUntil.get(m) ?? 0) <= now) ?? chain[chain.length - 1];
}

/** How long an error rests the current model, or null when it isn't about the model. */
function restFor(err: unknown): { ms: number; why: string } | null {
  const status = (err as { status?: unknown } | null)?.status;
  if (status === 429) return { ms: QUOTA_REST_MS, why: 'quota used up' };
  if (status === 503) return { ms: BUSY_REST_MS, why: 'model busy' };
  const message = err instanceof Error ? err.message : '';
  if (status === 404 && /model/i.test(message)) return { ms: GONE_REST_MS, why: 'model not found' };
  return null;
}

/**
 * A 429 means the current model's quota (per minute or per day) is used up; a 503 means it is too
 * busy right now; a 404 that names the model means it is gone. Rest that model and return true when
 * another one is left to try, so the caller can retry straight away on the next model.
 */
export function switchModelIfQuota(err: unknown, now: number = Date.now()): boolean {
  const rest = restFor(err);
  if (!rest) return false;
  const current = modelId(now);
  const chain = modelChain();
  if (current === chain[chain.length - 1]) return false;
  restingUntil.set(current, now + rest.ms);
  logError('gemini', new Error(`${rest.why} on ${current}; switching to ${modelId(now)}`));
  return true;
}

/** Test-only: every model available again. */
export function __resetModelsForTests(): void {
  restingUntil.clear();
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

/**
 * One model gets this long to answer a structured read. Normally they take 1-5 s, but on Nov 28,
 * 2026 gemini-3.5-flash sometimes hung for minutes without answering, which used up the whole
 * time limit. After this long the model counts as busy and the next one in the chain is tried.
 */
export const ATTEMPT_TIMEOUT_MS = 15_000;

/**
 * A model that didn't answer within ATTEMPT_TIMEOUT_MS. Its 503 status moves withRetry on to the
 * next model; if it is the last error, endpoints treat it like any other time-out (504).
 */
export class ModelBusyError extends TimeoutError {
  readonly status = 503;
  constructor(ms: number) {
    super();
    this.message = `No answer within ${ms} ms`;
  }
}

/** Runs one Gemini call, aborting it after `ms` with a ModelBusyError. */
export function attemptWithLimit<T>(
  run: (signal: AbortSignal) => Promise<T>,
  outer: AbortSignal,
  ms: number = ATTEMPT_TIMEOUT_MS,
): Promise<T> {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (outer.aborted) controller.abort();
  else outer.addEventListener('abort', onAbort);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      // Reject first, so the race ends with this "busy" error and not the aborted call's error.
      reject(new ModelBusyError(ms));
      controller.abort();
    }, ms);
  });
  const work = run(controller.signal);
  // Once the limit wins the race, the aborted call still rejects; nothing is waiting for it.
  work.catch(() => {});
  return Promise.race([work, limit]).finally(() => {
    clearTimeout(timer);
    outer.removeEventListener('abort', onAbort);
  });
}

/** Calls to Gemini when the output doesn't match the schema (first try + one retry). */
const SCHEMA_ATTEMPTS = 2;

/**
 * One line per AI call with its token counts (never any content), so each feature's real cost shows
 * in the server logs. Thinking tokens are billed as output.
 */
export function logUsage(scope: string, response: { usageMetadata?: GenerateContentResponseUsageMetadata; modelVersion?: string } | undefined): void {
  const u = response?.usageMetadata;
  if (!u) return;
  const cached = u.cachedContentTokenCount ? ` cached=${u.cachedContentTokenCount}` : '';
  console.info(
    `[ai/${scope}] tokens model=${response?.modelVersion ?? '?'} in=${u.promptTokenCount ?? 0}${cached} out=${u.candidatesTokenCount ?? 0} thinking=${u.thoughtsTokenCount ?? 0}`,
  );
}

export interface StructuredRequest<T> {
  scope: string;
  system: string;
  parts: Part[];
  schema: z.ZodType<T>;
  jsonSchema: Record<string, unknown>;
  signal: AbortSignal;
  /** How long one model gets before the next is tried (default ATTEMPT_TIMEOUT_MS). */
  attemptMs?: number;
  /**
   * Most tokens one answer may use, thinking included. Set well above real answers: it only stops a
   * runaway answer (a model stuck repeating itself) from billing up to the model's 65,536-token limit.
   */
  maxOutputTokens?: number;
  /** Called with the model whose answer was accepted (the shared cache keeps only the primary's). */
  onModel?: (model: string) => void;
}

/**
 * Asks Gemini for JSON matching `jsonSchema` and validates it with `schema`. Retries once when
 * the output doesn't match (and once on a 429/5xx, via withRetry). Returns null if both tries
 * were unusable, so the caller can answer with its own calm message.
 */
export async function generateStructured<T>(opts: StructuredRequest<T>): Promise<T | null> {
  const gemini = getGemini();
  for (let attempt = 1; attempt <= SCHEMA_ATTEMPTS; attempt++) {
    let model = '';
    const response = await withRetry(
      () =>
        attemptWithLimit(
          (signal) => {
            model = modelId();
            return gemini.models.generateContent({
              model,
              contents: [{ role: 'user', parts: opts.parts }],
              config: {
                systemInstruction: opts.system,
                responseMimeType: 'application/json',
                responseJsonSchema: opts.jsonSchema,
                thinkingConfig: thinkingConfig(),
                ...(opts.maxOutputTokens ? { maxOutputTokens: opts.maxOutputTokens } : {}),
                abortSignal: signal,
              },
            });
          },
          opts.signal,
          opts.attemptMs,
        ),
      opts.signal,
    );
    logUsage(opts.scope, response);
    const parsed = opts.schema.safeParse(parseJson(response.text));
    if (parsed.success) {
      opts.onModel?.(model);
      return parsed.data;
    }
    // A blocked prompt is blocked again on a retry: asking twice would only bill the input twice.
    if (response.promptFeedback?.blockReason) {
      logError(opts.scope, new Error('prompt blocked'));
      return null;
    }
    logError(opts.scope, new Error(`invalid model output (attempt ${attempt})`));
  }
  return null;
}

/** Gemini 3 reads each PDF page as an image of this many input tokens (its default for PDFs). */
export const PDF_PAGE_TOKENS = 560;
/** countTokens normally answers in 0.15-0.4 s; past this, the read goes ahead without the check. */
export const COUNT_TIMEOUT_MS = 2_000;

/**
 * True when the PDF in `pdf` has more than `maxPages` pages, counted with countTokens (free).
 * Without this, one 3 MB upload of up to 1,000 blank pages costs about 560,000 input tokens.
 * Fails open: when the count can't be had, the read goes ahead as before.
 */
export async function pdfHasMorePages(pdf: Part, maxPages: number, signal: AbortSignal): Promise<boolean> {
  try {
    const counted = await attemptWithLimit(
      // Async, so a client without countTokens rejects instead of throwing past the time limit.
      async (inner) =>
        getGemini().models.countTokens({ model: primaryModel(), contents: [{ role: 'user', parts: [pdf] }], config: { abortSignal: inner } }),
      signal,
      COUNT_TIMEOUT_MS,
    );
    const tokens = counted.totalTokens;
    return typeof tokens === 'number' && tokens > maxPages * PDF_PAGE_TOKENS + 50;
  } catch (err) {
    logError('count', err);
    return false;
  }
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
 * model turns down the thinking setting, tries again at once without it; on a 429 with a fallback
 * model left (or a 503 from a busy model), tries again at once on that model. `fn` must build its request each time it runs
 * (calling `modelId()` and `thinkingConfig()`), so the retry picks up the change.
 */
export async function withRetry<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!signal?.aborted && dropThinkingIfRejected(err)) return withRetry(fn, signal);
    if (!signal?.aborted && switchModelIfQuota(err)) return withRetry(fn, signal);
    if (!isRetryable(err) || signal?.aborted) throw err;
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    if (signal?.aborted) throw err;
    return fn();
  }
}
