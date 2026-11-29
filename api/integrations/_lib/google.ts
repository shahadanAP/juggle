// Google Calendar write-sync helpers (FR-14). Plain fetch calls to Google's OAuth and Calendar v3
// REST APIs (no SDK, so cold starts stay small and tests can stub fetch). Tokens are never logged.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { VercelRequest } from '@vercel/node';
import type { PlanBlock } from '../../../src/types/index.js';
import { HttpError, requireEnv } from './http.js';

export const SCOPES = ['https://www.googleapis.com/auth/calendar.events', 'https://www.googleapis.com/auth/calendar.app.created'];
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const CAL_API = 'https://www.googleapis.com/calendar/v3';
const TIMEOUT_MS = 8000;

/** The OAuth state cookie (holds a nonce that must match the signed `state`). */
export const STATE_COOKIE = 'juggle_google_oauth';
const STATE_TTL_S = 10 * 60;

export function appUrl(): string {
  return requireEnv('APP_URL').replace(/\/+$/, '');
}

export function redirectUri(): string {
  return `${appUrl()}/api/integrations/google/callback`;
}

/** Where the browser lands after the consent screen (Shahadan's Settings page reads `?google=`). */
export function settingsUrl(result: 'connected' | 'denied' | 'error'): string {
  return `${appUrl()}/settings?google=${result}`;
}

// ---------- OAuth state (signed, short-lived, bound to a browser cookie) ----------

function stateKey(): Buffer {
  return createHash('sha256').update(`juggle-google-state:${requireEnv('GOOGLE_CLIENT_SECRET')}`).digest();
}

function sign(payload: string): string {
  return createHmac('sha256', stateKey()).update(payload).digest('base64url');
}

/** A state value `userId.expires.nonce.signature`, plus the nonce to put in the cookie. */
export function createState(userId: string, now = Date.now()): { state: string; nonce: string } {
  const nonce = randomBytes(16).toString('base64url');
  const payload = `${userId}.${Math.floor(now / 1000) + STATE_TTL_S}.${nonce}`;
  return { state: `${payload}.${sign(payload)}`, nonce };
}

/** The user id inside a valid, unexpired state whose nonce matches the cookie; otherwise null. */
export function verifyState(state: unknown, cookieNonce: string | null, now = Date.now()): string | null {
  if (typeof state !== 'string' || !cookieNonce) return null;
  const parts = state.split('.');
  if (parts.length !== 4) return null;
  const [userId, expires, nonce, sig] = parts;
  const expected = Buffer.from(sign(`${userId}.${expires}.${nonce}`));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (!/^\d+$/.test(expires) || Number(expires) * 1000 < now) return null;
  const a = Buffer.from(nonce);
  const b = Buffer.from(cookieNonce);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return userId || null;
}

export function stateCookie(nonce: string): string {
  return `${STATE_COOKIE}=${nonce}; Path=/api/integrations/google; Max-Age=${STATE_TTL_S}; HttpOnly; Secure; SameSite=Lax`;
}

export function clearStateCookie(): string {
  return `${STATE_COOKIE}=; Path=/api/integrations/google; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

export function readCookie(req: VercelRequest, name: string): string | null {
  const header = req.headers.cookie;
  if (typeof header !== 'string') return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim() || null;
  }
  return null;
}

export function consentUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: requireEnv('GOOGLE_CLIENT_ID'),
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent', // always returns a refresh token, even on a reconnect
    include_granted_scopes: 'false',
    state,
  });
  return `${AUTH_URL}?${params}`;
}

// ---------- HTTP ----------

/** Google said the refresh token is no longer valid (revoked in Google, or expired). */
export class GoogleAccessLost extends Error {
  constructor() {
    super('Google access lost');
    this.name = 'GoogleAccessLost';
  }
}

async function google(url: string, init: RequestInit = {}): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new HttpError(502, 'Google Calendar is not answering right now. Try again in a minute.');
  }
}

async function tokenRequest(params: Record<string, string>): Promise<Record<string, unknown>> {
  const res = await google(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: requireEnv('GOOGLE_CLIENT_ID'),
      client_secret: requireEnv('GOOGLE_CLIENT_SECRET'),
      ...params,
    }).toString(),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.status === 400 && body.error === 'invalid_grant') throw new GoogleAccessLost();
  if (!res.ok) throw new HttpError(502, 'Google sign-in did not work. Try connecting again.');
  return body;
}

/** Swaps the consent code for tokens. */
export async function exchangeCode(code: string): Promise<{ accessToken: string; refreshToken: string | null; scope: string }> {
  const body = await tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: redirectUri() });
  if (typeof body.access_token !== 'string') throw new HttpError(502, 'Google sign-in did not work. Try connecting again.');
  return {
    accessToken: body.access_token,
    refreshToken: typeof body.refresh_token === 'string' ? body.refresh_token : null,
    scope: typeof body.scope === 'string' ? body.scope : '',
  };
}

/** A fresh access token from the stored refresh token. Throws GoogleAccessLost if it was revoked. */
export async function accessTokenFor(refreshToken: string): Promise<string> {
  const body = await tokenRequest({ refresh_token: refreshToken, grant_type: 'refresh_token' });
  if (typeof body.access_token !== 'string') throw new HttpError(502, 'Google Calendar is not answering right now.');
  return body.access_token;
}

/** Revokes the token at Google. Best effort: an already-revoked token is fine. */
export async function revokeAtGoogle(token: string): Promise<void> {
  try {
    await fetch(REVOKE_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    // The row is deleted anyway, so Juggle can never use the token again.
  }
}

async function calendarApi(accessToken: string, path: string, init: RequestInit = {}): Promise<Response> {
  const res = await google(`${CAL_API}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json', ...(init.headers ?? {}) },
  });
  if (res.status === 401) throw new GoogleAccessLost();
  return res;
}

async function failed(res: Response): Promise<never> {
  await res.body?.cancel().catch(() => {});
  if (res.status === 403 || res.status === 429) throw new HttpError(503, 'Google Calendar is busy. Try again in a minute.');
  throw new HttpError(502, 'Google Calendar did not accept the change. Try again in a minute.');
}

// ---------- The "Juggle" calendar ----------

/** True if the calendar still exists and this app can use it. */
export async function calendarExists(accessToken: string, calendarId: string): Promise<boolean> {
  const res = await calendarApi(accessToken, `/calendars/${encodeURIComponent(calendarId)}`);
  await res.body?.cancel().catch(() => {});
  return res.ok;
}

/** Creates the secondary "Juggle" calendar and returns its id. */
export async function createJuggleCalendar(accessToken: string, timeZone: string): Promise<string> {
  const res = await calendarApi(accessToken, '/calendars', {
    method: 'POST',
    body: JSON.stringify({ summary: 'Juggle', description: 'Study and application blocks planned by Juggle.', timeZone }),
  });
  if (!res.ok) await failed(res);
  const body = (await res.json()) as { id?: unknown };
  if (typeof body.id !== 'string') throw new HttpError(502, 'Google Calendar did not create the Juggle calendar.');
  return body.id;
}

// ---------- Events ----------

/**
 * A Google event id derived from the block id. Google allows only base32hex characters (a–v, 0–9),
 * 5–1024 long, so we use the SHA-256 hex digest (always 64 characters from 0–9a–f).
 */
export function eventIdFor(blockId: string): string {
  return createHash('sha256').update(`juggle:${blockId}`).digest('hex');
}

export interface GoogleEvent {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  start?: { dateTime?: string };
  end?: { dateTime?: string };
}

export interface EventBody {
  id: string;
  status: 'confirmed';
  summary: string;
  description: string;
  start: { dateTime: string; timeZone: string };
  end: { dateTime: string; timeZone: string };
  transparency: 'opaque';
  reminders: { useDefault: false };
  extendedProperties: { private: { juggleBlockId: string } };
}

const KIND_LABEL: Record<PlanBlock['kind'], string> = {
  study: 'Study block',
  application: 'Application block',
  buffer: 'Buffer time',
};

/** The event for one plan block. No reminders: Juggle doesn't nag. */
export function eventFor(block: PlanBlock, timeZone: string): EventBody {
  return {
    id: eventIdFor(block.id),
    status: 'confirmed',
    summary: block.done ? `✓ ${block.title}` : block.title,
    description: `${KIND_LABEL[block.kind] ?? 'Block'} planned by Juggle. Changes in Juggle replace this event.`,
    start: { dateTime: new Date(block.start).toISOString(), timeZone },
    end: { dateTime: new Date(block.end).toISOString(), timeZone },
    transparency: 'opaque',
    reminders: { useDefault: false },
    extendedProperties: { private: { juggleBlockId: block.id } },
  };
}

const sameInstant = (a: string | undefined, b: string) => !!a && Date.parse(a) === Date.parse(b);

/** True when Google already shows exactly this event (so the sync can skip a write). */
export function unchanged(existing: GoogleEvent, want: EventBody): boolean {
  return (
    existing.status !== 'cancelled' &&
    existing.summary === want.summary &&
    existing.description === want.description &&
    sameInstant(existing.start?.dateTime, want.start.dateTime) &&
    sameInstant(existing.end?.dateTime, want.end.dateTime)
  );
}

/** Every event in the Juggle calendar (it only ever holds Juggle's own events). */
export async function listEvents(accessToken: string, calendarId: string): Promise<GoogleEvent[]> {
  const out: GoogleEvent[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 20; page++) {
    const q = new URLSearchParams({ maxResults: '2500', showDeleted: 'false', singleEvents: 'true' });
    if (pageToken) q.set('pageToken', pageToken);
    const res = await calendarApi(accessToken, `/calendars/${encodeURIComponent(calendarId)}/events?${q}`);
    if (res.status === 404) throw new HttpError(409, 'The Juggle calendar was removed from Google. Connect again to recreate it.');
    if (!res.ok) await failed(res);
    const body = (await res.json()) as { items?: GoogleEvent[]; nextPageToken?: string };
    out.push(...(body.items ?? []));
    pageToken = body.nextPageToken;
    if (!pageToken) break;
  }
  return out;
}

/** Inserts the event, or updates it if the id already exists (including a previously deleted one). */
export async function upsertEvent(accessToken: string, calendarId: string, event: EventBody, exists: boolean): Promise<void> {
  const base = `/calendars/${encodeURIComponent(calendarId)}/events`;
  if (!exists) {
    const res = await calendarApi(accessToken, base, { method: 'POST', body: JSON.stringify(event) });
    if (res.ok) return void (await res.body?.cancel().catch(() => {}));
    if (res.status !== 409) await failed(res);
    await res.body?.cancel().catch(() => {});
  }
  const res = await calendarApi(accessToken, `${base}/${event.id}`, { method: 'PUT', body: JSON.stringify(event) });
  if (!res.ok) await failed(res);
  await res.body?.cancel().catch(() => {});
}

export async function deleteEvent(accessToken: string, calendarId: string, eventId: string): Promise<void> {
  const res = await calendarApi(accessToken, `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, {
    method: 'DELETE',
  });
  // 404/410: already gone, which is what we wanted.
  if (!res.ok && res.status !== 404 && res.status !== 410) await failed(res);
  await res.body?.cancel().catch(() => {});
}

/** Runs `fn` over `items` with at most `limit` in flight (stays under Google's per-user rate limit). */
export async function forEachLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await fn(items[next++]);
  });
  await Promise.all(workers);
}
