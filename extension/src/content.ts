/**
 * Runs on D2L pages. Reads the student's own courses, due dates and (when turned on) marks with same-origin requests from
 * this tab (so they carry the student's D2L session), at most every 6 hours unless asked, and keeps
 * the result in the extension's storage. Only GETs. Cookies and tokens never leave this tab.
 */
import { D2lReadError, readD2l, type D2lResponse } from '../../src/lib/d2l/valence';
import { getChrome } from './chrome';
import { ASK_KEEPS_MS, STORED_KEYS, isReading, isSignInPage, isStale, withoutMarks } from './shared';

const chrome = getChrome();

async function sameOriginGet(path: string): Promise<D2lResponse> {
  try {
    const r = await fetch(path, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (isSignInPage({ ok: r.ok, redirected: r.redirected, url: r.url, contentType: r.headers.get('Content-Type') })) return { status: 401, body: null };
    const wait = Number(r.headers.get('X-Rate-Limit-Reset') ?? r.headers.get('Retry-After'));
    let body: unknown = null;
    if (r.ok) {
      try {
        body = await r.json();
      } catch {
        body = null;
      }
    }
    return { status: r.status, body, retryAfter: Number.isFinite(wait) && wait > 0 ? wait : null };
  } catch {
    return { status: 0, body: null };
  }
}

async function maybeRead(force: boolean) {
  const now = Date.now();
  const s = await chrome.storage.local.get(STORED_KEYS);
  if (isReading(s, now)) return; // another D2L tab is on it
  const asked = !!s.askedAt && now - s.askedAt < ASK_KEEPS_MS;
  if (!force && !asked && !isStale(s, now)) return;
  await chrome.storage.local.set({ readingSince: now, askedAt: null, triedAt: now });
  try {
    let marks = !!s.marks;
    let snapshot = await readD2l(sameOriginGet, { host: location.host, marks });
    // Marks may be turned on or off while the read runs: on means read once more, off means keep none.
    const wanted = !!(await chrome.storage.local.get(STORED_KEYS)).marks;
    if (wanted && !marks) {
      marks = true;
      await chrome.storage.local.set({ readingSince: Date.now() });
      snapshot = await readD2l(sameOriginGet, { host: location.host, marks });
    }
    const keep = !!(await chrome.storage.local.get(STORED_KEYS)).marks;
    await chrome.storage.local.set({ snapshot: keep ? snapshot : withoutMarks(snapshot), error: null, readingSince: null });
  } catch (e) {
    await chrome.storage.local.set({ error: e instanceof D2lReadError ? e.reason : 'failed', readingSince: null });
  }
}

/** Biggest course file Juggle will read. */
const MAX_FILE_BYTES = 25 * 1024 * 1024;

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** One course PDF, read as the student with a same-origin GET. Answers with its bytes as base64. */
async function getFile(orgUnitId: number, topicId: number) {
  const { snapshot } = await chrome.storage.local.get(STORED_KEYS);
  const le = snapshot?.api.le;
  if (!le) return { ok: false, error: 'not-read' };
  try {
    const url = `/d2l/api/le/${le}/${orgUnitId}/content/topics/${topicId}/file?stream=false`;
    let r = await fetch(url, { credentials: 'same-origin' });
    if (r.status === 429) {
      // D2L says "too many requests": wait as long as it asks (at most 20 s), then try once more.
      const wait = Number(r.headers.get('Retry-After') ?? r.headers.get('X-Rate-Limit-Reset'));
      await new Promise((done) => setTimeout(done, Math.min(Math.max(Number.isFinite(wait) ? wait : 5, 1), 20) * 1000));
      r = await fetch(url, { credentials: 'same-origin' });
    }
    if (r.status === 401 || isSignInPage({ ok: r.ok, redirected: r.redirected, url: r.url, contentType: r.headers.get('Content-Type') })) {
      return { ok: false, error: 'signed-out' };
    }
    if (!r.ok) return { ok: false, error: 'failed', status: r.status };
    // When D2L says the size up front, a file that is too big isn't downloaded at all.
    const declared = Number(r.headers.get('Content-Length'));
    if (Number.isFinite(declared) && declared > MAX_FILE_BYTES) {
      r.body?.cancel().catch(() => {});
      return { ok: false, error: 'too-big', bytes: declared };
    }
    const blob = await r.blob();
    if (blob.size > MAX_FILE_BYTES) return { ok: false, error: 'too-big', bytes: blob.size };
    const head = new Uint8Array(await blob.slice(0, 5).arrayBuffer());
    if (String.fromCharCode(...head) !== '%PDF-') return { ok: false, error: 'not-pdf' };
    return { ok: true, base64: await toBase64(blob), bytes: blob.size };
  } catch {
    return { ok: false, error: 'failed' };
  }
}

const isId = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const m = message as { type?: unknown; orgUnitId?: unknown; topicId?: unknown } | null;
  if (m?.type === 'juggle:read-now') {
    void maybeRead(true);
    sendResponse({ ok: true });
    return;
  }
  if (m?.type === 'juggle:get-file' && isId(m.orgUnitId) && isId(m.topicId)) {
    void getFile(m.orgUnitId, m.topicId).then(sendResponse);
    return true; // answering later
  }
});

// Only in the top page, not in D2L's many frames.
if (window.top === window) void maybeRead(false);
