import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXT_ID, askExtensionToRead, extensionVersion, getExtensionStatus, isSnapshot, sendToExtension } from '../extension';

const SNAP = { version: 1, host: 'd2l.example.ca', readAt: '2026-11-28T18:00:00.000Z', api: { lp: '1', le: '1' }, courses: [], items: [], skipped: [] };

type Runtime = { lastError?: unknown; sendMessage: unknown };

function fakeChrome(reply: (msg: unknown) => unknown, lastError?: { message: string }) {
  const runtime: Runtime = { sendMessage: null };
  const sendMessage = vi.fn((_id: string, msg: unknown, cb: (r: unknown) => void) => {
    const r = reply(msg);
    if (r === 'never') return;
    setTimeout(() => {
      runtime.lastError = lastError;
      cb(r);
    }, 0);
  });
  runtime.sendMessage = sendMessage;
  (globalThis as { chrome?: unknown }).chrome = { runtime };
  return sendMessage;
}

afterEach(() => {
  delete (globalThis as { chrome?: unknown }).chrome;
  vi.useRealTimers();
});

describe('page and extension', () => {
  it('answers "not there" without Chrome', async () => {
    expect(await sendToExtension({ type: 'juggle:hello' })).toBeNull();
    expect(await extensionVersion()).toBeNull();
    expect(await getExtensionStatus()).toBeNull();
  });

  it('talks to the pinned extension ID', async () => {
    const send = fakeChrome(() => ({ ok: true, version: '0.1.0' }));
    expect(await extensionVersion()).toBe('0.1.0');
    expect(send.mock.calls[0][0]).toBe(EXT_ID);
    expect(EXT_ID).toMatch(/^[a-p]{32}$/);
  });

  it('gives up after 1.5 s, and on a Chrome error', async () => {
    vi.useFakeTimers();
    fakeChrome(() => 'never');
    const p = extensionVersion();
    await vi.advanceTimersByTimeAsync(1600);
    expect(await p).toBeNull();
    vi.useRealTimers();
    fakeChrome(() => ({ ok: true, version: '1' }), { message: 'Could not establish connection' });
    expect(await extensionVersion()).toBeNull();
  });

  it('passes on a good snapshot and drops a bad one', async () => {
    fakeChrome(() => ({ ok: true, version: '0.1.0', snapshot: SNAP, error: null, reading: false }));
    expect(await getExtensionStatus()).toEqual({ version: '0.1.0', snapshot: SNAP, error: null, reading: false });
    fakeChrome(() => ({ ok: true, version: '0.1.0', snapshot: { ...SNAP, items: [{ title: 1 }] }, error: 'signed-out', reading: true }));
    expect(await getExtensionStatus()).toEqual({ version: '0.1.0', snapshot: null, error: 'signed-out', reading: true });
    fakeChrome(() => ({ ok: true }));
    expect(await askExtensionToRead()).toBe(true);
  });

  it('checks snapshot shapes', () => {
    expect(isSnapshot(SNAP)).toBe(true);
    expect(isSnapshot({ ...SNAP, version: 2 })).toBe(false);
    expect(isSnapshot({ ...SNAP, items: [{ orgUnitId: 1, source: 'email', id: 'a', title: 'b', due: null }] })).toBe(false);
    expect(isSnapshot({ ...SNAP, grades: [{ orgUnitId: 1, gradeObjectId: 2, name: 'Q', pointsNumerator: 1, pointsDenominator: null, weight: null }] })).toBe(true);
  });
});
