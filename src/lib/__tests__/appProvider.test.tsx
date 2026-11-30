import { act, cleanup, render, waitFor } from '@testing-library/react';
import type { Session } from '@supabase/supabase-js';
import { useLayoutEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Characterization tests for <AppProvider> / useApp(): debounced saving, flushing on hide,
// the demo never saving, and which consumers re-render when.

const authListener = vi.hoisted(() => ({ fn: null as null | ((event: string, session: unknown) => void) }));
const session = vi.hoisted(() => ({ user: { id: 'u1', email: 'a@b.c' }, access_token: 't' }));
vi.mock('../supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session } }),
      getUser: async () => ({ data: { user: session.user }, error: null }),
      onAuthStateChange: (fn: (event: string, session: unknown) => void) => {
        authListener.fn = fn;
        return { data: { subscription: { unsubscribe: () => (authListener.fn = null) } } };
      },
      signOut: vi.fn(async () => ({ error: null })),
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
vi.mock('../engine', async (importActual) => ({
  ...(await importActual<typeof import('../engine')>()),
  rebalance: vi.fn(),
}));

import { newUserState } from '../appReducer';
import { AppProvider, useApp, type AppContextValue } from '../appState';
import { rebalance } from '../engine';
import { flushEvents, forgetSavedState, loadState, saveState } from '../store';
import { supabase } from '../supabase';
import { priyaPreviewInput } from '../__preview__/fixture';

const schedule = { blocks: [], unplaced: [], options: [] };
const save = vi.mocked(saveState);

const ref: { app: AppContextValue | null } = { app: null };
function Grab() {
  const app = useApp();
  useLayoutEffect(() => {
    ref.app = app;
  });
  return null;
}

const renders = { actionsOnly: 0, status: 0, state: 0 };
function ActionsOnly() {
  const { updateState, updateInput } = useApp();
  void updateState;
  void updateInput;
  useLayoutEffect(() => {
    renders.actionsOnly++; // counts each commit of this component
  });
  return null;
}
function StatusReader() {
  const { saveStatus } = useApp();
  useLayoutEffect(() => {
    renders.status++; // counts each commit of this component
  });
  return <span data-testid="status">{saveStatus}</span>;
}
function StateReader() {
  const { state } = useApp();
  useLayoutEffect(() => {
    renders.state++; // counts each commit of this component
  });
  return <span data-testid="goals">{state?.input.goals.length ?? -1}</span>;
}

async function start(extra: React.ReactNode = null) {
  render(
    <AppProvider>
      <Grab />
      {extra}
    </AppProvider>,
  );
  await waitFor(() => expect(ref.app?.state).toBeTruthy());
}

const settle = (ms = 1000) => act(async () => new Promise<void>((r) => setTimeout(r, ms)));

beforeEach(() => {
  ref.app = null;
  renders.actionsOnly = 0;
  renders.status = 0;
  renders.state = 0;
  const input = priyaPreviewInput();
  vi.mocked(loadState).mockResolvedValue(newUserState(input, schedule));
  save.mockResolvedValue(undefined);
  vi.mocked(rebalance).mockImplementation((inp) => ({
    input: inp,
    result: { schedule, diff: { moved: [], added: [], removed: [], protectedTouched: false } },
  }));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
});

describe('AppProvider saving', () => {
  it('debounces several edits into one save of the latest state', async () => {
    await start();
    await act(async () => {
      ref.app!.updateInput((i) => ({ ...i, goals: [] }));
    });
    await act(async () => {
      ref.app!.updateState((s) => ({ ...s, upgradeIntentAt: '2026-11-01T00:00:00Z' }));
    });
    expect(save).not.toHaveBeenCalled();
    expect(ref.app!.saveStatus).toBe('pending');
    await settle();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0].input.goals).toEqual([]);
    expect(save.mock.calls[0][0].upgradeIntentAt).toBe('2026-11-01T00:00:00Z');
    expect(ref.app!.saveStatus).toBe('saved');
  });

  it('saves right away when the tab is hidden', async () => {
    await start();
    await act(async () => {
      ref.app!.updateInput((i) => ({ ...i, goals: [] }));
    });
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('saves right away on pagehide (tab closed)', async () => {
    await start();
    await act(async () => {
      ref.app!.updateInput((i) => ({ ...i, goals: [] }));
    });
    await act(async () => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('a change made while a save is running is saved once that save ends', async () => {
    let finish: () => void = () => {};
    save.mockImplementationOnce(() => new Promise<void>((r) => (finish = r)));
    await start();
    await act(async () => {
      ref.app!.updateInput((i) => ({ ...i, goals: [] }));
    });
    await settle();
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => {
      ref.app!.updateState((s) => ({ ...s, upgradeIntentAt: '2026-11-02T00:00:00Z' }));
    });
    await act(async () => finish());
    await settle();
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1][0].upgradeIntentAt).toBe('2026-11-02T00:00:00Z');
    expect(ref.app!.saveStatus).toBe('saved');
  });

  it('never saves in the demo', async () => {
    await start();
    await act(async () => {
      await ref.app!.startDemo();
    });
    expect(ref.app!.mode).toBe('demo');
    await act(async () => {
      ref.app!.updateInput((i) => ({ ...i, goals: [] }));
    });
    await settle();
    expect(save).not.toHaveBeenCalled();
  });

  it('hiding the tab also sends queued analytics events', async () => {
    await start();
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(vi.mocked(flushEvents)).toHaveBeenCalled();
  });

  it('signing out sends queued events while signed in, then forgets this device’s copy of the plan', async () => {
    await start();
    await act(async () => {
      await ref.app!.signOut();
    });
    const flushed = vi.mocked(flushEvents).mock.invocationCallOrder[0];
    const signedOut = vi.mocked(supabase!.auth.signOut).mock.invocationCallOrder[0];
    const forgot = vi.mocked(forgetSavedState).mock.invocationCallOrder[0];
    expect(flushed).toBeLessThan(signedOut);
    expect(signedOut).toBeLessThan(forgot);
    expect(ref.app!.mode).toBe('anonymous');
  });

  it('an update that returns the same state is not saved', async () => {
    await start();
    await act(async () => {
      ref.app!.updateState((s) => s);
      ref.app!.updateInput((i) => i);
    });
    await settle();
    expect(save).not.toHaveBeenCalled();
    expect(ref.app!.saveStatus).toBe('idle');
  });
});

describe('useApp()', () => {
  it('throws outside <AppProvider>', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Grab />)).toThrow(/inside <AppProvider>/);
    err.mockRestore();
  });

  it('a kept reference always reads the latest values', async () => {
    await start();
    const kept = ref.app!;
    await act(async () => {
      kept.updateInput((i) => ({ ...i, goals: [] }));
    });
    expect(kept.state?.input.goals).toEqual([]);
    expect(kept.saveStatus).toBe('pending');
    expect(kept.hasPlan).toBe(true);
  });

  it('spreading returns every field', async () => {
    await start();
    const copy = { ...ref.app! };
    expect(Object.keys(copy).sort()).toEqual(
      [
        'mode', 'ready', 'session', 'user', 'authAvailable', 'state', 'hasPlan', 'stateLoading', 'loadError',
        'saveStatus', 'saveError', 'demoStatus', 'canUndo', 'startDemo', 'exitDemo', 'signOut', 'reloadState',
        'createPlan', 'updateInput', 'updateState', 'setSchedule', 'applyRebalance', 'setRebalanceExplanation',
        'acceptRebalance', 'undoRebalance', 'retrySave', 'deleteData', 'exportData',
      ].sort(),
    );
    expect(copy.mode).toBe('signedIn');
    expect(copy.user?.id).toBe('u1');
    expect(typeof copy.updateState).toBe('function');
  });

  it('a rebalance right after an input edit keeps that edit', async () => {
    await start();
    await act(async () => {
      ref.app!.updateInput((i) => ({ ...i, goals: [] }));
      ref.app!.applyRebalance({ type: 'remove_event', eventId: 'e' });
    });
    expect(vi.mocked(rebalance).mock.calls[0][0].goals).toEqual([]);
    expect(ref.app!.state?.input.goals).toEqual([]);
    expect(ref.app!.canUndo).toBe(true);
  });

  it('shows state changes to components that read them', async () => {
    const { getByTestId } = render(
      <AppProvider>
        <Grab />
        <StateReader />
        <StatusReader />
      </AppProvider>,
    );
    await waitFor(() => expect(ref.app?.state).toBeTruthy());
    expect(Number(getByTestId('goals').textContent)).toBeGreaterThan(0);
    await act(async () => {
      ref.app!.updateInput((i) => ({ ...i, goals: [] }));
    });
    expect(getByTestId('goals').textContent).toBe('0');
    expect(getByTestId('status').textContent).toBe('pending');
    await settle();
    expect(getByTestId('status').textContent).toBe('saved');
  });

  it('only re-renders a component when a field it reads changes', async () => {
    await start(
      <>
        <ActionsOnly />
        <StatusReader />
        <StateReader />
      </>,
    );
    const before = { ...renders };
    await act(async () => {
      ref.app!.updateInput((i) => ({ ...i, goals: [] }));
    });
    await settle(); // SAVE_STARTED + SAVE_SUCCEEDED
    expect(save).toHaveBeenCalledTimes(1);
    // Actions are stable, so a component that only uses them doesn't re-render.
    expect(renders.actionsOnly - before.actionsOnly).toBe(0);
    // The edit itself, then pending → saving → saved.
    expect(renders.status - before.status).toBe(3);
    // The edit only: saving doesn't change `state`.
    expect(renders.state - before.state).toBe(1);
  });

  it('keeps `user` the same object when the session token refreshes', async () => {
    await start();
    const user = ref.app!.user;
    const refreshed = { ...session, access_token: 't2', user: { ...session.user } } as unknown as Session;
    await act(async () => {
      authListener.fn?.('TOKEN_REFRESHED', refreshed);
      await new Promise((r) => setTimeout(r, 5));
    });
    expect(ref.app!.session?.access_token).toBe('t2');
    expect(ref.app!.user).toBe(user);
  });
});
