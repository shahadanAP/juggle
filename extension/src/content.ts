/**
 * Runs on D2L pages. Reads the student's own courses and due dates with same-origin requests from
 * this tab (so they carry the student's D2L session), at most every 6 hours unless asked, and keeps
 * the result in the extension's storage. Only GETs. Cookies and tokens never leave this tab.
 */
import { D2lReadError, readD2l, type D2lResponse } from '../../src/lib/d2l/valence';
import { getChrome } from './chrome';
import { ASK_KEEPS_MS, READ_EVERY_MS, STORED_KEYS, isReading } from './shared';

const chrome = getChrome();

async function sameOriginGet(path: string): Promise<D2lResponse> {
  try {
    const r = await fetch(path, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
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
  const stale = !s.snapshot || now - Date.parse(s.snapshot.readAt) > READ_EVERY_MS;
  if (!force && !asked && !stale) return;
  await chrome.storage.local.set({ readingSince: now, askedAt: null });
  try {
    const snapshot = await readD2l(sameOriginGet, { host: location.host, marks: false });
    await chrome.storage.local.set({ snapshot, error: null, readingSince: null });
  } catch (e) {
    await chrome.storage.local.set({ error: e instanceof D2lReadError ? e.reason : 'failed', readingSince: null });
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if ((message as { type?: unknown } | null)?.type !== 'juggle:read-now') return;
  void maybeRead(true);
  sendResponse({ ok: true });
});

// Only in the top page, not in D2L's many frames.
if (window.top === window) void maybeRead(false);
