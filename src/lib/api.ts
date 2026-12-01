/**
 * Typed fetch helpers for every endpoint in `api/ai/` (Aniruddha) and `api/integrations/` (Tristan).
 *
 * - Sends `Authorization: Bearer <supabase access token>` when the user is signed in.
 * - Returns typed results; throws `ApiError` (with a plain-English `message`) on failure.
 * - `explainStream` never throws for server problems: it falls back to a deterministic template.
 */
import type {
  BuddyView,
  LessonNotesRequest,
  LessonNotesResponse,
  ChangeEvent,
  CohortStats,
  DraftRequest,
  DraftResponse,
  EmailExtractRequest,
  ExplainRequest,
  ExplainResponse,
  ExtractedEmail,
  ExtractedRoster,
  ExtractedSyllabus,
  ISODateTime,
  PostingRequest,
  RosterRequest,
  SyllabusRequest,
} from '../types';
import type { PaidPlan, PlanStatus } from '../logic/credits';
import { AI_LOCKED_TEXT, aiLocked, creditsChanged } from './aiLock';
import { createSseParser, interpretExplainEvent } from './sse';
import { supabase } from './supabase';
import { hasWellbeingFlag, raiseWellbeing } from './wellbeing';

// ---------- Errors ----------

export type ApiErrorCode =
  | 'network'
  | 'timeout'
  | 'aborted'
  | 'unauthorized'
  | 'forbidden'
  | 'payment'
  | 'not_found'
  | 'too_large'
  | 'rate_limited'
  | 'bad_request'
  | 'server'
  | 'bad_response';

/** Thrown by every helper in this file. `message` is safe to show to the student as-is. */
export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number | null;
  readonly endpoint: string;

  constructor(message: string, info: { code: ApiErrorCode; status?: number | null; endpoint: string }) {
    super(message);
    this.name = 'ApiError';
    this.code = info.code;
    this.status = info.status ?? null;
    this.endpoint = info.endpoint;
  }
}

export function isApiError(err: unknown): err is ApiError {
  return err instanceof ApiError;
}

const MESSAGES: Record<ApiErrorCode, string> = {
  network: "Can't reach Juggle's server. Check your connection and try again.",
  timeout: 'That took longer than expected. Try again in a moment.',
  aborted: 'Cancelled.',
  unauthorized: 'Please sign in again to use this.',
  forbidden: "You don't have access to this.",
  payment: AI_LOCKED_TEXT,
  not_found: "That couldn't be found. It may have been removed.",
  too_large: 'That file is too big. Try one under 3 MB.',
  rate_limited: "You've reached the limit for now. Try again later.",
  bad_request: "Juggle couldn't use that. Check it and try again.",
  server: 'Something went wrong on our side. Try again in a minute.',
  bad_response: 'The server sent something unexpected. Try again in a minute.',
};

function codeForStatus(status: number): ApiErrorCode {
  if (status === 401) return 'unauthorized';
  if (status === 402) return 'payment';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 413) return 'too_large';
  if (status === 429) return 'rate_limited';
  if (status >= 500) return 'server';
  return 'bad_request';
}

// ---------- Low-level request ----------

/** Responses that may carry the wellbeing flag (the UI then shows support resources). */
export type WithWellbeing<T> = T & { wellbeing?: boolean };

export interface RequestOptions {
  signal?: AbortSignal;
  /** Milliseconds before giving up (default 30 s). */
  timeoutMs?: number;
  /** For tests. Defaults to the global fetch. */
  fetchImpl?: typeof fetch;
}

/** `{ Authorization: 'Bearer …' }` when signed in, otherwise `{}`. Never throws. */
export async function authHeaders(): Promise<Record<string, string>> {
  if (!supabase) return {};
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

function linkSignals(outer: AbortSignal | undefined, inner: AbortController): () => void {
  if (!outer) return () => {};
  if (outer.aborted) {
    inner.abort();
    return () => {};
  }
  const onAbort = () => inner.abort();
  outer.addEventListener('abort', onAbort);
  return () => outer.removeEventListener('abort', onAbort);
}

async function readServerMessage(res: Response): Promise<string | null> {
  try {
    const body: unknown = await res.json();
    if (typeof body === 'object' && body !== null) {
      const b = body as Record<string, unknown>;
      const msg = typeof b.error === 'string' ? b.error : typeof b.message === 'string' ? b.message : null;
      if (msg && msg.length <= 200) return msg;
    }
  } catch {
    /* not JSON */
  }
  return null;
}

/** Shared JSON request with auth, timeout, abort and plain-English errors. */
export async function request<T>(
  method: 'GET' | 'POST' | 'DELETE',
  endpoint: string,
  body?: unknown,
  opts: RequestOptions = {},
): Promise<T> {
  // A free account: refused here instead of after a round trip (the server refuses it too).
  const ai = endpoint.startsWith('/api/ai/');
  if (ai && aiLocked()) throw new ApiError(AI_LOCKED_TEXT, { code: 'payment', status: 402, endpoint });
  const doFetch = opts.fetchImpl ?? fetch;
  const controller = new AbortController();
  const unlink = linkSignals(opts.signal, controller);
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, opts.timeoutMs ?? 30_000);

  try {
    const headers: Record<string, string> = { Accept: 'application/json', ...(await authHeaders()) };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let res: Response;
    try {
      res = await doFetch(endpoint, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
    } catch {
      if (timedOut) throw new ApiError(MESSAGES.timeout, { code: 'timeout', endpoint });
      if (opts.signal?.aborted) throw new ApiError(MESSAGES.aborted, { code: 'aborted', endpoint });
      throw new ApiError(MESSAGES.network, { code: 'network', endpoint });
    }

    if (!res.ok) {
      const code = codeForStatus(res.status);
      // Show the server's own plain message for 4xx and 503 (endpoints return calm, specific text,
      // e.g. "Google Calendar sync isn't switched on"); other 5xx get the general message.
      const serverMsg = res.status < 500 || res.status === 503 ? await readServerMessage(res) : null;
      throw new ApiError(serverMsg ?? MESSAGES[code], { code, status: res.status, endpoint });
    }
    if (res.status === 204) return undefined as T;
    try {
      const parsed = (await res.json()) as T;
      if (hasWellbeingFlag(parsed)) raiseWellbeing();
      return parsed;
    } catch {
      if (timedOut) throw new ApiError(MESSAGES.timeout, { code: 'timeout', endpoint });
      throw new ApiError(MESSAGES.bad_response, { code: 'bad_response', status: res.status, endpoint });
    }
  } finally {
    clearTimeout(timer);
    unlink();
    if (ai) creditsChanged();
  }
}

// ---------- AI endpoints (api/ai, owner: Aniruddha) ----------

/** POST /api/ai/syllabus: read a syllabus PDF or pasted text. Allow up to 60 s. */
export function extractSyllabus(req: SyllabusRequest, opts: RequestOptions = {}) {
  return request<WithWellbeing<ExtractedSyllabus>>('POST', '/api/ai/syllabus', req, { timeoutMs: 60_000, ...opts });
}

/** POST /api/ai/roster: read the student's own row from a roster photo. */
export function extractRoster(req: RosterRequest, opts: RequestOptions = {}) {
  return request<WithWellbeing<ExtractedRoster>>('POST', '/api/ai/roster', req, { timeoutMs: 60_000, ...opts });
}

/** Response of POST /api/ai/posting (api/ai builds it from this type). */
export interface ExtractedPosting {
  company: string;
  role: string;
  deadline: ISODateTime | null; // null = rolling; Juggle plans it 21 days out
  hours: number; // default 2.5
  warnings: string[];
  /** One or two sentences on what the job is ('' when unclear). Missing from older servers. */
  summary?: string;
  /** What to send, e.g. ["Resume", "Cover letter"]. */
  materials?: string[];
}

/** POST /api/ai/posting: pasted posting text, or `{ url }` for best-effort URL mode. */
export function extractPosting(req: PostingRequest | { url: string }, opts: RequestOptions = {}) {
  return request<WithWellbeing<ExtractedPosting>>('POST', '/api/ai/posting', req, { timeoutMs: 30_000, ...opts });
}

/** POST /api/ai/email: the shifts, deadlines and events in one email the student pasted (never an inbox). */
export function extractEmail(req: EmailExtractRequest, opts: RequestOptions = {}) {
  return request<WithWellbeing<ExtractedEmail>>('POST', '/api/ai/email', req, { timeoutMs: 30_000, ...opts });
}

/** POST /api/ai/draft: an application follow-up email. Never sent by the app. */
export function draftMessage(req: DraftRequest, opts: RequestOptions = {}) {
  return request<WithWellbeing<DraftResponse>>('POST', '/api/ai/draft', req, opts);
}

/** POST /api/ai/lessons: topics and a study approach for up to 6 lecture PDFs (title + short excerpt each). */
export function lessonNotes(req: LessonNotesRequest, opts: RequestOptions = {}) {
  return request<LessonNotesResponse>('POST', '/api/ai/lessons', req, opts);
}

/** One change the rescue chat's AI proposes. The browser checks it before anything happens. */
export interface AiAction {
  type: 'add' | 'fit_free' | 'add_study' | 'remove' | 'move' | 'free_day' | 'allow_study' | 'end_classes' | 'settle_clash' | 'use_time' | 'progress' | 'put_in_calendar' | 'open_page' | 'undo';
  quote: string;
  title: string;
  category: 'work' | 'social' | 'family' | 'health' | 'exercise' | 'club' | 'errand' | 'custom';
  days: ('MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN')[];
  dates: string[];
  start: string;
  end: string;
  level: 'must' | 'need' | 'optional';
  inPerson: boolean;
  ids: string[];
  clashId: string;
  keep: 'suggested' | 'other';
  taskId: string;
  done: number;
  /** fit_free: the most hours to take on each day (0 or missing: the whole free stretch). */
  hours?: number;
  /** add_study and move: the student said sleep time may be used. */
  allowSleep?: boolean;
  /** open_page: a screen's path, like "/courses". */
  page?: string;
  /** open_page: short phrases on that screen to highlight. */
  focus?: string[];
}

/** POST /api/ai/chat: one turn of the rescue chat. `reply: null` means answer with the built-in rules. */
export function aiChat(req: { today: string; state: string; messages: { from: 'me' | 'juggle'; text: string }[] }, opts: RequestOptions = {}) {
  return request<{ reply: string | null; actions: AiAction[] }>('POST', '/api/ai/chat', req, { timeoutMs: 25_000, ...opts });
}

// ---------- Explanations (FR-07) ----------

/** How long to wait for a complete AI explanation before using the template. */
export const EXPLAIN_TIMEOUT_MS = 8_000;

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function describeChange(change: ChangeEvent): string {
  switch (change.type) {
    case 'add_event':
      return `You added "${change.event.title}".`;
    case 'remove_event':
      return 'You removed an event from your week.';
    case 'add_shift':
      return `You added a ${change.shift.jobLabel} shift.`;
    case 'confirm_week_shifts':
      return "You confirmed this week's roster.";
    case 'checkin':
      return "You checked in on today's plan.";
    case 'edit_deliverable':
      return `You updated "${change.deliverable.title}".`;
  }
}

/**
 * Deterministic client-side explanation (no AI), built only from the change and the diff.
 * At most 3 sentences; never mentions grades or job offers.
 */
export function templateExplanation(req: ExplainRequest): ExplainResponse {
  const { diff } = req;
  const sentences = [describeChange(req.change)];
  const moved = diff.moved.length;
  if (moved > 0) {
    const first = diff.moved[0].title;
    sentences.push(
      moved === 1
        ? `To make room, Juggle moved "${first}" to another free time.`
        : `To make room, Juggle moved ${plural(moved, 'study block')}, including "${first}".`,
    );
  } else if (diff.added.length > 0 || diff.removed.length > 0) {
    const parts: string[] = [];
    if (diff.added.length > 0) parts.push(`added ${plural(diff.added.length, 'block')}`);
    if (diff.removed.length > 0) parts.push(`removed ${plural(diff.removed.length, 'block')}`);
    sentences.push(`Juggle ${parts.join(' and ')} to keep the plan realistic.`);
  } else {
    sentences.push('Nothing else in your plan needed to move.');
  }
  sentences.push(
    diff.protectedTouched
      ? 'Some protected time was affected, so please check the changes.'
      : 'Your protected time was untouched.',
  );
  return { text: sentences.join(' '), source: 'template' };
}

/** POST /api/ai/explain without streaming (plain JSON). Prefer `explainStream` in the UI. */
export function explain(req: ExplainRequest, opts: RequestOptions = {}) {
  return request<ExplainResponse>('POST', '/api/ai/explain', req, { timeoutMs: EXPLAIN_TIMEOUT_MS, ...opts });
}

function asExplainResponse(body: unknown): ExplainResponse | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as Record<string, unknown>;
  if (typeof b.text !== 'string' || b.text.trim() === '') return null;
  return { text: b.text.trim(), source: b.source === 'template' ? 'template' : 'llm' };
}

/**
 * Streams the AI explanation for a rebalance.
 *
 * Calls `onText(textSoFar)` as tokens arrive, then resolves with the final response.
 * On any error, a malformed stream, or no complete response within 8 s, it calls
 * `onText(template)` and resolves with `templateExplanation(req)` (`source: 'template'`).
 * It only rejects (with `ApiError` code 'aborted') when *your* `signal` aborts.
 */
export async function explainStream(
  req: ExplainRequest,
  onText: (textSoFar: string) => void,
  signal?: AbortSignal,
  opts: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<ExplainResponse> {
  const endpoint = '/api/ai/explain';
  const doFetch = opts.fetchImpl ?? fetch;
  const controller = new AbortController();
  const unlink = linkSignals(signal, controller);
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? EXPLAIN_TIMEOUT_MS);

  const fallback = (): ExplainResponse => {
    const t = templateExplanation(req);
    onText(t.text);
    return t;
  };

  try {
    if (signal?.aborted) throw new ApiError(MESSAGES.aborted, { code: 'aborted', endpoint });
    if (aiLocked()) return fallback();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      ...(await authHeaders()),
    };
    const res = await doFetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(req),
      signal: controller.signal,
    });
    if (!res.ok) return fallback();

    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('text/event-stream') || !res.body) {
      // The server answered with plain JSON (e.g. it chose the template path itself).
      const body: unknown = await res.json();
      if (hasWellbeingFlag(body)) raiseWellbeing();
      const parsed = asExplainResponse(body);
      if (!parsed) return fallback();
      onText(parsed.text);
      return parsed;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    const parser = createSseParser();
    let textSoFar = '';
    const got: { final: ExplainResponse | null } = { final: null };
    let wellbeingRaised = false;

    const handle = (events: ReturnType<typeof parser.push>) => {
      for (const ev of events) {
        const part = interpretExplainEvent(ev);
        if (part.wellbeing && !wellbeingRaised) {
          wellbeingRaised = true;
          raiseWellbeing();
        }
        if (part.kind === 'token') {
          textSoFar += part.text;
          onText(textSoFar);
        } else if (part.kind === 'final') {
          got.final = part.response;
        } else if (part.kind === 'error') {
          throw new Error(part.message);
        }
      }
    };

    // On timeout or caller abort, cancel the reader so a pending read() ends right away
    // (some streams don't error on abort by themselves).
    const stopReading = () => {
      reader.cancel().catch(() => {});
    };
    controller.signal.addEventListener('abort', stopReading);
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done || controller.signal.aborted) break;
        handle(parser.push(decoder.decode(value, { stream: true })));
        if (got.final) break;
      }
    } finally {
      controller.signal.removeEventListener('abort', stopReading);
    }
    if (controller.signal.aborted) {
      if (signal?.aborted) throw new ApiError(MESSAGES.aborted, { code: 'aborted', endpoint });
      return fallback(); // timed out
    }
    if (!got.final) handle(parser.push(decoder.decode()).concat(parser.flush()));
    reader.cancel().catch(() => {});

    const result = got.final;
    if (!result || result.text === '') return fallback();
    if (result.text !== textSoFar) onText(result.text);
    return result;
  } catch (err) {
    if (signal?.aborted) {
      throw err instanceof ApiError ? err : new ApiError(MESSAGES.aborted, { code: 'aborted', endpoint });
    }
    return fallback();
  } finally {
    clearTimeout(timer);
    unlink();
  }
}

// ---------- Integrations (api/integrations, owner: Tristan) ----------

export interface HealthResponse {
  ok: boolean;
  db?: 'ok' | 'error';
  time?: ISODateTime;
}
/** GET /api/integrations/health */
export function checkHealth(opts: RequestOptions = {}) {
  return request<HealthResponse>('GET', '/api/integrations/health', undefined, { timeoutMs: 10_000, ...opts });
}

/** The .ics feed token. The server sends `path`; the Settings card builds the full link from the token. */
export interface CalendarTokenResponse {
  token: string;
  path?: string;
  url?: string;
}
/** POST /api/integrations/calendar/token: create or regenerate the private .ics feed link. */
export function createCalendarToken(opts: RequestOptions = {}) {
  return request<CalendarTokenResponse>('POST', '/api/integrations/calendar/token', {}, opts);
}

/**
 * PILOT_UNLOCK is a server setting the browser can't see, so the response says so: `checkout: true`
 * (`pilotUnlock: false`) sends the student to Stripe Checkout (test mode).
 */
export interface UpgradeIntentResponse {
  upgradeIntentAt: ISODateTime;
  checkout?: boolean;
  pilotUnlock?: boolean;
}

/** POST /api/integrations/upgrade-intent: records that "Upgrade" was tapped (pilot KPI). */
export function recordUpgradeIntent(opts: RequestOptions = {}) {
  return request<UpgradeIntentResponse>('POST', '/api/integrations/upgrade-intent', {}, opts);
}

/** GET /api/integrations/plan: the plan and credits of the signed-in student. */
export function getPlan(opts: RequestOptions = {}) {
  return request<PlanStatus>('GET', '/api/integrations/plan', undefined, opts);
}

export type DevAction = { action: 'unlock'; code: string } | { action: 'view'; as: PlanStatus['plan'] } | { action: 'reset' } | { action: 'leave' };
/** POST /api/integrations/dev: developer accounts. Answers with the plan as it is now. */
export function devAction(body: DevAction, opts: RequestOptions = {}) {
  return request<PlanStatus>('POST', '/api/integrations/dev', body, opts);
}

/** POST /api/integrations/stripe/portal → Stripe's page to change or cancel a plan. */
export function managePlan(opts: RequestOptions = {}) {
  return request<{ url: string }>('POST', '/api/integrations/stripe/portal', {}, opts);
}

/** POST /api/integrations/stripe/checkout (test mode only) → Stripe Checkout URL. Returns to /pricing?checkout=success|cancelled. */
export function startCheckout(plan: PaidPlan, opts: RequestOptions = {}) {
  return request<{ url: string }>('POST', '/api/integrations/stripe/checkout', { plan }, opts);
}

/**
 * Starts Google Calendar connection. A browser redirect can't send the Bearer header, so
 * GET /api/integrations/google/start returns `{ url }` (the consent URL) and sets a same-origin state
 * cookie; the UI then sets `window.location.href = url`. Google returns to /settings?google=connected|denied|error.
 */
export function googleStart(opts: RequestOptions = {}) {
  return request<{ url: string }>('GET', '/api/integrations/google/start', undefined, opts);
}

/** POST /api/integrations/google/sync → counts. A 403 means Google access was revoked: connect again. */
export function googleSync(opts: RequestOptions = {}) {
  return request<{ upserted: number; deleted: number; unchanged?: number }>('POST', '/api/integrations/google/sync', {}, opts);
}

/** POST /api/integrations/google/disconnect */
export function googleDisconnect(opts: RequestOptions = {}) {
  return request<{ ok: boolean }>('POST', '/api/integrations/google/disconnect', {}, opts);
}

/** POST /api/integrations/cohort/create (advisor). */
export function createCohort(name: string, opts: RequestOptions = {}) {
  return request<{ id: string; joinCode: string; name?: string }>('POST', '/api/integrations/cohort/create', { name }, opts);
}

/** POST /api/integrations/cohort/join: explicit opt-in. */
export function joinCohort(joinCode: string, opts: RequestOptions = {}) {
  return request<{ cohortId: string; name?: string }>('POST', '/api/integrations/cohort/join', { joinCode }, opts);
}

/** POST /api/integrations/cohort/leave. */
export function leaveCohort(cohortId: string, opts: RequestOptions = {}) {
  return request<{ ok: boolean }>('POST', '/api/integrations/cohort/leave', { cohortId }, opts);
}

/** GET /api/integrations/cohort/:id/stats (owner only). */
export function getCohortStats(cohortId: string, opts: RequestOptions = {}) {
  return request<CohortStats>('GET', `/api/integrations/cohort/${encodeURIComponent(cohortId)}/stats`, undefined, opts);
}

/** POST /api/integrations/buddy/share → a share token + link. */
export function shareWithBuddy(displayName: string, opts: RequestOptions = {}) {
  return request<{ token: string; url: string; displayName?: string }>('POST', '/api/integrations/buddy/share', { displayName }, opts);
}

/** GET /api/integrations/buddy/:token (public view: name, week, completion % only). */
export function getBuddyView(token: string, opts: RequestOptions = {}) {
  return request<BuddyView>('GET', `/api/integrations/buddy/${encodeURIComponent(token)}`, undefined, opts);
}

/** DELETE /api/integrations/buddy/:token: revoke the share link (owner only, 204). */
export function revokeBuddy(token: string, opts: RequestOptions = {}) {
  return request<void>('DELETE', `/api/integrations/buddy/${encodeURIComponent(token)}`, undefined, opts);
}

/** One event from an imported calendar (same shape as playbooks `parseICS`). */
export interface ImportedIcsEvent {
  uid: string;
  title: string;
  start: ISODateTime;
  end: ISODateTime;
}
/** POST /api/integrations/ics-import { url }: D2L calendar feed import. Returns parseICS events; nothing is saved. */
export function importIcs(url: string, opts: RequestOptions = {}) {
  return request<ImportedIcsEvent[]>('POST', '/api/integrations/ics-import', { url }, opts);
}

/** POST /api/integrations/mcp/token: personal read-only AI-assistant token. */
export function createMcpToken(opts: RequestOptions = {}) {
  return request<{ token: string; url: string }>('POST', '/api/integrations/mcp/token', {}, opts);
}

/** POST /api/integrations/mcp/token { revoke: true }: turn off the personal AI-assistant token (204). */
export function revokeMcpToken(opts: RequestOptions = {}) {
  return request<void>('POST', '/api/integrations/mcp/token', { revoke: true }, opts);
}
