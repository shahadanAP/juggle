import { act, cleanup, render, waitFor } from '@testing-library/react';
import { useLayoutEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const signOut = vi.hoisted(() => vi.fn(async () => ({ error: null })));
vi.mock('../supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'u1' }, access_token: 't' } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      signOut,
    },
  },
}));
vi.mock('../store', () => ({
  loadState: vi.fn(),
  saveState: vi.fn(),
  deleteMyData: vi.fn(async () => {}),
  exportMyData: vi.fn(),
  setTrackingEnabled: vi.fn(),
  track: vi.fn(async () => {}),
  flushEvents: vi.fn(async () => {}),
  forgetSavedState: vi.fn(),
}));
vi.mock('../api', async (importActual) => ({
  ...(await importActual<typeof import('../api')>()),
  googleSync: vi.fn(),
}));
vi.mock('../engine', async (importActual) => ({
  ...(await importActual<typeof import('../engine')>()),
  rebalance: vi.fn(),
}));

import { cancelGoogleSync, googleStatus, setGoogleConnected } from '../../components/settings/googleSync';
import { ApiError, googleSync } from '../api';
import { newUserState } from '../appReducer';
import { AppProvider, useApp, type AppContextValue } from '../appState';
import { rebalance } from '../engine';
import { loadState, saveState } from '../store';
import { priyaPreviewInput } from '../__preview__/fixture';

const schedule = { blocks: [], unplaced: [], options: [] };
const sync = vi.mocked(googleSync);
const save = vi.mocked(saveState);

const ref: { app: AppContextValue | null } = { app: null };
function Grab() {
  const app = useApp();
  useLayoutEffect(() => {
    ref.app = app;
  });
  return null;
}

async function acceptOne() {
  await act(async () => {
    ref.app!.applyRebalance({ type: 'remove_event', eventId: 'e' });
  });
  await act(async () => ref.app!.acceptRebalance());
}

async function start() {
  render(
    <AppProvider>
      <Grab />
    </AppProvider>,
  );
  await waitFor(() => expect(ref.app?.state).toBeTruthy());
}

const settle = (ms = 1200) => act(async () => new Promise<void>((r) => setTimeout(r, ms)));

beforeEach(() => {
  localStorage.clear();
  const input = priyaPreviewInput();
  vi.mocked(loadState).mockResolvedValue(newUserState(input, schedule));
  save.mockResolvedValue(undefined);
  sync.mockResolvedValue({ upserted: 3, deleted: 0 });
  vi.mocked(rebalance).mockReturnValue({
    input,
    result: { schedule, diff: { moved: [], added: [], removed: [], protectedTouched: false } },
  });
});

afterEach(() => {
  cleanup();
  cancelGoogleSync();
  vi.clearAllMocks();
});

describe('Google auto-sync after an accepted rebalance', () => {
  it('syncs only after the accepted state was saved', async () => {
    setGoogleConnected('u1', true);
    let saved: () => void = () => {};
    save.mockImplementationOnce(() => new Promise<void>((r) => (saved = r)));
    await start();
    await acceptOne();
    await settle();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0].lastRebalance).toBeNull();
    expect(sync).not.toHaveBeenCalled();
    await act(async () => saved());
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it('does not sync when not connected, before accepting, or when saving fails', async () => {
    await start();
    await acceptOne();
    await settle();
    expect(save).toHaveBeenCalled();
    expect(sync).not.toHaveBeenCalled();

    setGoogleConnected('u1', true);
    await act(async () => {
      ref.app!.applyRebalance({ type: 'remove_event', eventId: 'e' });
    });
    await settle();
    expect(sync).not.toHaveBeenCalled();

    save.mockRejectedValueOnce(new Error('offline'));
    await act(async () => ref.app!.acceptRebalance());
    await settle();
    expect(ref.app!.saveStatus).toBe('error');
    expect(sync).not.toHaveBeenCalled();
    // The retry saves the accepted state, so now it syncs.
    await act(async () => ref.app!.retrySave());
    await settle();
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it('waits for the second save when Accept happens while an earlier save is running', async () => {
    setGoogleConnected('u1', true);
    let saved: () => void = () => {};
    save.mockImplementationOnce(() => new Promise<void>((r) => (saved = r)));
    await start();
    await act(async () => {
      ref.app!.applyRebalance({ type: 'remove_event', eventId: 'e' });
    });
    await settle();
    await act(async () => ref.app!.acceptRebalance());
    await act(async () => saved());
    expect(sync).not.toHaveBeenCalled();
    await settle();
    expect(save).toHaveBeenCalledTimes(2);
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it('a failing sync leaves the accepted plan alone and is remembered for Settings', async () => {
    setGoogleConnected('u1', true);
    sync.mockRejectedValueOnce(new ApiError('boom', { code: 'server', status: 500, endpoint: 'e' }));
    await start();
    await acceptOne();
    await settle();
    expect(ref.app!.state?.lastRebalance).toBeNull();
    expect(ref.app!.saveStatus).toBe('saved');
    expect(googleStatus('u1')).toMatchObject({ connected: true, last: { ok: false } });
  });

  it('never syncs in the demo', async () => {
    setGoogleConnected('u1', true);
    await start();
    await act(async () => {
      await ref.app!.startDemo();
    });
    await acceptOne();
    await settle();
    expect(save).not.toHaveBeenCalled();
    expect(sync).not.toHaveBeenCalled();
  });

  it('signing out cancels a running sync and ignores its result', async () => {
    setGoogleConnected('u1', true);
    let signal: AbortSignal | undefined;
    sync.mockImplementationOnce(
      (opts) =>
        new Promise((_, reject) => {
          signal = opts?.signal;
          signal?.addEventListener('abort', () => reject(new ApiError('x', { code: 'unauthorized', endpoint: 'e' })));
        }),
    );
    await start();
    await acceptOne();
    await settle();
    expect(sync).toHaveBeenCalledTimes(1);
    await act(async () => ref.app!.signOut());
    expect(signal?.aborted).toBe(true);
    expect(googleStatus('u1')).toEqual({ connected: true, syncing: false, last: null });
  });
});
