import { describe, expect, it, vi } from 'vitest';
import type { D2lSnapshot } from '../../src/types';
import type { Stored } from '../src/shared';
import { fromJuggle, handleExternal, handleInternal } from '../src/messages';

const SNAP: D2lSnapshot = { version: 1, host: 'd2l.ucalgary.ca', readAt: '2026-11-28T18:00:00.000Z', api: { lp: '1', le: '1' }, courses: [], items: [], skipped: [] };
const JUGGLE = { origin: 'https://juggle-delta.vercel.app', url: 'https://juggle-delta.vercel.app/import/d2l' };
const NOW = 1_000_000_000;

function fake(stored: Stored = {}, tabs: { id?: number; url?: string }[] = []) {
  const store: Stored = { ...stored };
  const deps = {
    version: '0.1.0',
    now: () => NOW,
    storage: {
      local: {
        get: vi.fn(async () => ({ ...store })),
        set: vi.fn(async (items: Stored) => void Object.assign(store, items)),
        remove: vi.fn(async () => {}),
      },
    },
    tabs: {
      query: vi.fn(async () => tabs),
      sendMessage: vi.fn(async (): Promise<unknown> => ({ ok: true })),
      create: vi.fn(async (p: { url: string; active?: boolean }) => ({ id: 9, url: p.url })),
      reload: vi.fn(async () => {}),
    },
  };
  return { deps, store };
}

describe('messages from the Juggle page', () => {
  it('ignores other sites and unknown messages', async () => {
    const { deps } = fake({ snapshot: SNAP });
    expect(await handleExternal({ type: 'juggle:snapshot' }, { origin: 'https://evil.example' }, deps)).toBeUndefined();
    expect(await handleExternal({ type: 'juggle:snapshot' }, { url: 'https://juggle-delta.vercel.app.evil.example/' }, deps)).toBeUndefined();
    expect(await handleExternal({ type: 'juggle:delete-everything' }, JUGGLE, deps)).toBeUndefined();
    expect(await handleExternal('juggle:hello', JUGGLE, deps)).toBeUndefined();
    expect(fromJuggle({ url: 'http://localhost:5173/import/d2l' })).toBe(true);
    expect(fromJuggle({})).toBe(false);
  });

  it('says hello and hands over the snapshot', async () => {
    const { deps } = fake({ snapshot: SNAP, error: null, readingSince: NOW - 1000 });
    expect(await handleExternal({ type: 'juggle:hello' }, JUGGLE, deps)).toEqual({ ok: true, version: '0.1.0' });
    expect(await handleExternal({ type: 'juggle:snapshot' }, JUGGLE, deps)).toEqual({ ok: true, version: '0.1.0', snapshot: SNAP, error: null, reading: true, triedAt: null, marks: false });
  });

  it('turns marks on, and forgets them when turned off', async () => {
    const item = { orgUnitId: 1, source: 'quiz' as const, id: 'quiz:3', title: 'Quiz 2', due: null, gradeObjectId: 11 };
    const grade = { orgUnitId: 1, gradeObjectId: 11, name: 'Quiz 2', pointsNumerator: 8, pointsDenominator: 10, weight: null };
    const { deps, store } = fake({ snapshot: { ...SNAP, items: [item], grades: [grade] } });
    expect(await handleExternal({ type: 'juggle:marks', on: true }, JUGGLE, deps)).toEqual({ ok: true, marks: true });
    expect(store.marks).toBe(true);
    expect(store.snapshot?.grades).toEqual([grade]);
    expect(await handleExternal({ type: 'juggle:marks', on: 'yes' }, JUGGLE, deps)).toEqual({ ok: false, error: 'bad-request' });
    expect(await handleExternal({ type: 'juggle:marks', on: false }, { origin: 'https://evil.example' }, deps)).toBeUndefined();
    expect(store.marks).toBe(true);
    await handleExternal({ type: 'juggle:marks', on: false }, JUGGLE, deps);
    expect(store.marks).toBe(false);
    expect(store.snapshot?.grades).toBeUndefined();
    expect(store.snapshot?.items[0]).not.toHaveProperty('gradeObjectId');
  });

  it('lets the popup turn marks on, which reads D2L', async () => {
    const { deps, store } = fake({ snapshot: SNAP }, [{ id: 4, url: 'https://d2l.ucalgary.ca/d2l/home' }]);
    expect(await handleInternal({ type: 'popup:marks', on: true }, { id: 'me' }, { ...deps, selfId: 'me' })).toEqual({ ok: true, opened: false });
    expect(store.marks).toBe(true);
    expect(await handleInternal({ type: 'popup:marks', on: false }, { id: 'other' }, { ...deps, selfId: 'me' })).toBeUndefined();
    expect(store.marks).toBe(true);
  });

  it('stops counting a read that started long ago', async () => {
    const { deps } = fake({ readingSince: NOW - 10 * 60 * 1000 });
    expect(await handleExternal({ type: 'juggle:snapshot' }, JUGGLE, deps)).toMatchObject({ snapshot: null, reading: false });
  });

  it('asks an open D2L tab to read, or reloads it when it has no content script yet', async () => {
    const { deps, store } = fake({}, [{ id: 4, url: 'https://d2l.ucalgary.ca/d2l/home' }]);
    expect(await handleExternal({ type: 'juggle:refresh' }, JUGGLE, deps)).toEqual({ ok: true, opened: false });
    expect(deps.tabs.sendMessage).toHaveBeenCalledWith(4, { type: 'juggle:read-now' });
    expect(store.askedAt).toBe(NOW);

    deps.tabs.sendMessage.mockRejectedValueOnce(new Error('Receiving end does not exist'));
    await handleExternal({ type: 'juggle:refresh' }, JUGGLE, deps);
    expect(deps.tabs.reload).toHaveBeenCalledWith(4);
  });

  it('opens D2L when no tab is open: in front the first time, behind after that', async () => {
    const first = fake();
    expect(await handleExternal({ type: 'juggle:refresh' }, JUGGLE, first.deps)).toEqual({ ok: true, opened: true });
    expect(first.deps.tabs.create).toHaveBeenCalledWith({ url: 'https://d2l.ucalgary.ca/d2l/home', active: true });

    const later = fake({ snapshot: SNAP }, [{ id: 5, url: 'https://d2l.ucalgary.ca/d2l/login' }]);
    await handleExternal({ type: 'juggle:refresh' }, JUGGLE, later.deps);
    expect(later.deps.tabs.create).toHaveBeenCalledWith({ url: 'https://d2l.ucalgary.ca/d2l/home', active: false });
  });
});

describe('course PDFs', () => {
  it('asks an open D2L tab for the file and passes its answer back', async () => {
    const { deps } = fake({}, [{ id: 4, url: 'https://d2l.ucalgary.ca/d2l/home/101' }]);
    deps.tabs.sendMessage.mockResolvedValueOnce({ ok: true, base64: 'JVBERi0=', bytes: 5 });
    expect(await handleExternal({ type: 'juggle:file', orgUnitId: 101, topicId: 201 }, JUGGLE, deps)).toEqual({ ok: true, base64: 'JVBERi0=', bytes: 5 });
    expect(deps.tabs.sendMessage).toHaveBeenCalledWith(4, { type: 'juggle:get-file', orgUnitId: 101, topicId: 201 });
  });

  it('opens D2L behind Juggle and waits for it to load', async () => {
    const { deps } = fake();
    const sleep = vi.fn(async () => {});
    deps.tabs.sendMessage.mockRejectedValueOnce(new Error('no listener')).mockRejectedValueOnce(new Error('no listener')).mockResolvedValueOnce({ ok: true, base64: 'x', bytes: 1 });
    expect(await handleExternal({ type: 'juggle:file', orgUnitId: 101, topicId: 201 }, JUGGLE, { ...deps, sleep })).toMatchObject({ ok: true });
    expect(deps.tabs.create).toHaveBeenCalledWith({ url: 'https://d2l.ucalgary.ca/d2l/home', active: false });
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it('reloads a D2L tab whose content script went stale (extension reloaded), then asks again', async () => {
    const { deps } = fake({}, [{ id: 4, url: 'https://d2l.ucalgary.ca/d2l/home' }]);
    deps.tabs.sendMessage.mockRejectedValueOnce(new Error('Receiving end does not exist')).mockRejectedValueOnce(new Error('still loading')).mockResolvedValueOnce({ ok: true, base64: 'x', bytes: 1 });
    expect(await handleExternal({ type: 'juggle:file', orgUnitId: 101, topicId: 201 }, JUGGLE, { ...deps, sleep: async () => {} })).toMatchObject({ ok: true });
    expect(deps.tabs.reload).toHaveBeenCalledTimes(1);
    expect(deps.tabs.reload).toHaveBeenCalledWith(4);
  });

  it('gives up when the tab never answers', async () => {
    const { deps } = fake({}, [{ id: 4, url: 'https://d2l.ucalgary.ca/d2l/home' }]);
    deps.tabs.sendMessage.mockRejectedValue(new Error('no listener'));
    expect(await handleExternal({ type: 'juggle:file', orgUnitId: 101, topicId: 201 }, JUGGLE, { ...deps, sleep: async () => {} })).toEqual({ ok: false, error: 'no-tab' });
  });

  it('takes only numeric IDs, and only from Juggle', async () => {
    const { deps } = fake({}, [{ id: 4, url: 'https://d2l.ucalgary.ca/d2l/home' }]);
    expect(await handleExternal({ type: 'juggle:file', orgUnitId: '101/../../x', topicId: 2 }, JUGGLE, deps)).toEqual({ ok: false, error: 'bad-request' });
    expect(await handleExternal({ type: 'juggle:file', orgUnitId: 1.5, topicId: 2 }, JUGGLE, deps)).toEqual({ ok: false, error: 'bad-request' });
    expect(await handleExternal({ type: 'juggle:file', orgUnitId: 101, topicId: 2 }, { origin: 'https://evil.example' }, deps)).toBeUndefined();
    expect(deps.tabs.sendMessage).not.toHaveBeenCalled();
  });
});

describe('messages from the popup', () => {
  it('only takes "read now" from the extension itself, not from a tab', async () => {
    const { deps } = fake();
    const self = { ...deps, selfId: 'me' };
    expect(await handleInternal({ type: 'popup:read' }, { id: 'other' }, self)).toBeUndefined();
    expect(await handleInternal({ type: 'popup:read' }, { id: 'me', tab: { id: 1 } }, self)).toBeUndefined();
    expect(await handleInternal({ type: 'juggle:hello' }, { id: 'me' }, self)).toBeUndefined();
    expect(await handleInternal({ type: 'popup:read' }, { id: 'me' }, self)).toEqual({ ok: true, opened: true });
  });
});
