/** Settings shared by the extension's parts. Keep in step with manifest.json. */
import type { D2lSnapshot } from '../../src/types';

export const D2L_HOST = 'd2l.ucalgary.ca';
export const D2L_HOME = `https://${D2L_HOST}/d2l/home`;
export const JUGGLE_URL = 'https://juggle-delta.vercel.app';

/** Juggle pages allowed to ask for the snapshot (also listed in manifest `externally_connectable`). */
export const JUGGLE_ORIGINS = ['https://juggle-delta.vercel.app', 'http://localhost:5173', 'http://localhost:4173'];

/** Read on its own at most this often; "Read now" skips the wait. */
export const READ_EVERY_MS = 6 * 60 * 60 * 1000;
/** A read that started longer ago than this has died (tab closed). */
export const READ_STUCK_MS = 2 * 60 * 1000;
/** A "read now" ask is kept this long for a D2L tab that's still loading. */
export const ASK_KEEPS_MS = 5 * 60 * 1000;

export type ReadError = 'signed-out' | 'no-api' | 'failed';

/** What's kept in chrome.storage.local. Never cookies or tokens: only what was read. */
export interface Stored {
  snapshot?: D2lSnapshot | null;
  error?: ReadError | null;
  /** When the running read started, or null. */
  readingSince?: number | null;
  /** When Juggle or the popup asked for a read that hasn't started yet. */
  askedAt?: number | null;
  /** When the last read started, so Juggle can tell a finished read (or a failed one) from an old one. */
  triedAt?: number | null;
  /** The student turned reading marks on. Off until they do. */
  marks?: boolean | null;
}
export const STORED_KEYS = ['snapshot', 'error', 'readingSince', 'askedAt', 'triedAt', 'marks'] as const;

/** A snapshot without the student's marks, for when reading them is off. */
export function withoutMarks(snapshot: D2lSnapshot): D2lSnapshot {
  if (!snapshot.grades && !snapshot.items.some((i) => i.gradeObjectId !== undefined)) return snapshot;
  const { grades: _grades, ...rest } = snapshot;
  return { ...rest, items: rest.items.map(({ gradeObjectId: _id, ...item }) => item) };
}

export function isReading(s: Stored, now: number): boolean {
  return !!s.readingSince && now - s.readingSince < READ_STUCK_MS;
}

/** Due for a read: never read, read by an older version (no PDF list), marks just turned on, or over 6 hours ago. */
export function isStale(s: Stored, now: number): boolean {
  return !s.snapshot || !s.snapshot.files || (!!s.marks && !s.snapshot.grades) || now - Date.parse(s.snapshot.readAt) > READ_EVERY_MS;
}

/**
 * D2L answered with its sign-in page instead of data: the session ran out. Requests follow D2L's
 * redirect to the login page, so it shows as an HTML page or a final URL under /d2l/login.
 */
export function isSignInPage(r: { ok: boolean; redirected: boolean; url: string; contentType: string | null }): boolean {
  if (r.redirected && /\/d2l\/(login|lp\/auth)|\/login\b/i.test(r.url)) return true;
  return r.ok && /text\/html/i.test(r.contentType ?? '');
}
