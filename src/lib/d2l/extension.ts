/**
 * The Juggle page talking to the Juggle Chrome extension (extension/). The page can only reach it
 * when the extension is installed and lists this site in `externally_connectable`; anywhere else
 * (Safari, Firefox, phones, not installed) every call answers "not there" within 3 s.
 */
import type { D2lSnapshot } from '../../types';

/** Pinned by the `key` in extension/manifest.json, so it's the same on every computer. */
export const EXT_ID = 'alknekgkhccamkahfkiljemcfhoagkei';
/** Where testers find the load-unpacked steps. */
export const EXT_INSTALL_URL = 'https://github.com/shahadanAP/juggle/tree/main/extension#install';
/** Chrome may need a moment to wake the extension's service worker. */
const TIMEOUT_MS = 3000;

export type ExtensionMessage =
  | { type: 'juggle:hello' }
  | { type: 'juggle:snapshot' }
  | { type: 'juggle:refresh' }
  | { type: 'juggle:marks'; on: boolean }
  | { type: 'juggle:file'; orgUnitId: number; topicId: number };

/** Why the last read in D2L didn't work, as the extension reports it. */
export type ExtensionReadError = 'signed-out' | 'no-api' | 'failed';

export interface ExtensionStatus {
  version: string;
  snapshot: D2lSnapshot | null;
  /** The last read failed (the snapshot, if any, is from before). */
  error: ExtensionReadError | null;
  /** A read is running in a D2L tab right now. */
  reading: boolean;
  /** When the last read started (ms), so a finished or failed read can be told from an old one. */
  triedAt: number | null;
  /** The student turned reading marks on. Left out by versions before 0.4.0, which can't. */
  marks?: boolean;
}

interface ChromeRuntime {
  sendMessage: (id: string, message: unknown, callback: (response: unknown) => void) => void;
  lastError?: { message?: string };
}

function runtime(): ChromeRuntime | null {
  const rt = (globalThis as { chrome?: { runtime?: Partial<ChromeRuntime> } }).chrome?.runtime;
  return rt && typeof rt.sendMessage === 'function' ? (rt as ChromeRuntime) : null;
}

/**
 * Can this page talk to an extension at all? Chrome only gives a page `chrome.runtime` if an extension
 * that lists the site was installed when the page loaded, so after adding Juggle the page must reload.
 */
export function extensionReachable(): boolean {
  return runtime() !== null;
}

/** Sends one message; null when there's no extension, it errors, or it doesn't answer in time. */
export function sendToExtension(message: ExtensionMessage, timeoutMs = TIMEOUT_MS): Promise<unknown> {
  const rt = runtime();
  if (!rt) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    try {
      rt.sendMessage(EXT_ID, message, (response) => {
        clearTimeout(timer);
        // Reading lastError tells Chrome the failure was handled ("receiving end does not exist").
        resolve(rt.lastError ? null : response);
      });
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNumOrNull = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v));

/** Checks a snapshot from the extension before the page uses it. */
export function isSnapshot(v: unknown): v is D2lSnapshot {
  if (!isObj(v) || v.version !== 1 || !isStr(v.readAt) || !isStr(v.host) || !Array.isArray(v.courses) || !Array.isArray(v.items) || !Array.isArray(v.skipped)) return false;
  const courses = v.courses.every((c) => isObj(c) && typeof c.orgUnitId === 'number' && isStr(c.code) && isStr(c.name));
  const items = v.items.every(
    (i) =>
      isObj(i) &&
      typeof i.orgUnitId === 'number' &&
      isStr(i.id) &&
      isStr(i.title) &&
      (i.due === null || isStr(i.due)) &&
      (i.submittedAt === undefined || i.submittedAt === null || isStr(i.submittedAt)) &&
      ['dropbox', 'quiz', 'calendar'].includes(i.source as string),
  );
  const grades =
    v.grades === undefined ||
    (Array.isArray(v.grades) &&
      v.grades.every((g) => isObj(g) && typeof g.orgUnitId === 'number' && typeof g.gradeObjectId === 'number' && isStr(g.name) && isNumOrNull(g.pointsNumerator) && isNumOrNull(g.pointsDenominator) && isNumOrNull(g.weight)));
  const files =
    v.files === undefined ||
    (Array.isArray(v.files) &&
      v.files.every((f) => isObj(f) && typeof f.orgUnitId === 'number' && typeof f.topicId === 'number' && isStr(f.title) && isStr(f.module) && (f.available === null || isStr(f.available))));
  return courses && items && grades && files;
}

/** Is the extension installed (and does it know this site)? Returns its version, or null. */
export async function extensionVersion(): Promise<string | null> {
  const r = await sendToExtension({ type: 'juggle:hello' });
  return isObj(r) && r.ok === true && isStr(r.version) ? r.version : null;
}

/** What the extension last read from D2L. Null when there's no extension. */
export async function getExtensionStatus(): Promise<ExtensionStatus | null> {
  const r = await sendToExtension({ type: 'juggle:snapshot' });
  if (!isObj(r) || r.ok !== true) return null;
  const error = r.error === 'signed-out' || r.error === 'no-api' || r.error === 'failed' ? r.error : null;
  return {
    version: isStr(r.version) ? r.version : '',
    snapshot: isSnapshot(r.snapshot) ? r.snapshot : null,
    error,
    reading: r.reading === true,
    triedAt: typeof r.triedAt === 'number' && Number.isFinite(r.triedAt) ? r.triedAt : null,
    ...(typeof r.marks === 'boolean' ? { marks: r.marks } : {}),
  };
}

/** Asks the extension to read D2L now: it uses an open D2L tab, or opens one. */
export async function askExtensionToRead(): Promise<boolean> {
  const r = await sendToExtension({ type: 'juggle:refresh' }, 3000);
  return isObj(r) && r.ok === true;
}

/**
 * Turns reading marks on or off in the extension. Off also forgets the marks it already read. Doesn't
 * start a read. False when the extension isn't there or is too old.
 */
export async function setExtensionMarks(on: boolean): Promise<boolean> {
  const r = await sendToExtension({ type: 'juggle:marks', on });
  return isObj(r) && r.ok === true;
}

/** The first extension version that can read marks. */
export const MARKS_VERSION = '0.4.0';
/** The first extension version that can hand over course PDFs. */
export const FILES_VERSION = '0.2.0';

/** Is `version` at least `min` ("0.10.0" > "0.9.1")? */
export function atLeast(version: string, min: string): boolean {
  const a = version.split('.').map(Number);
  const b = min.split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (d !== 0) return d > 0;
  }
  return true;
}

export type FileError = 'no-extension' | 'slow' | 'signed-out' | 'too-big' | 'not-pdf' | 'no-tab' | 'failed';
/** One file can take a while: opening D2L (up to 20 s), waiting out a D2L slow-down (up to 20 s), the download. */
const FILE_TIMEOUT_MS = 90_000;
const TIMED_OUT = Symbol('timed out');
export type CourseFile = { ok: true; bytes: Uint8Array } | { ok: false; error: FileError };

/** One course PDF, downloaded by the extension in a D2L tab as the student. Up to 90 s (it may open D2L first). */
export async function getCourseFile(orgUnitId: number, topicId: number): Promise<CourseFile> {
  if (!runtime()) return { ok: false, error: 'no-extension' };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const r = await Promise.race([
    sendToExtension({ type: 'juggle:file', orgUnitId, topicId }, FILE_TIMEOUT_MS + 1000),
    new Promise<typeof TIMED_OUT>((done) => {
      timer = setTimeout(() => done(TIMED_OUT), FILE_TIMEOUT_MS);
    }),
  ]).finally(() => clearTimeout(timer));
  if (r === TIMED_OUT) return { ok: false, error: 'slow' };
  if (!isObj(r)) return { ok: false, error: 'no-extension' };
  if (r.ok === true && isStr(r.base64)) {
    try {
      const bin = atob(r.base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return { ok: true, bytes };
    } catch {
      return { ok: false, error: 'failed' };
    }
  }
  const e = r.error;
  return { ok: false, error: e === 'signed-out' || e === 'too-big' || e === 'not-pdf' || e === 'no-tab' ? e : 'failed' };
}
