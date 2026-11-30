import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newUserState } from '../appReducer';
import { priyaPreviewInput } from '../__preview__/fixture';

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.useRealTimers();
  vi.resetModules();
  vi.doUnmock('../supabase');
});

async function storeWith(supabase: unknown) {
  vi.doMock('../supabase', () => ({ supabase }));
  return import('../store');
}

interface Overrides {
  insert?: () => unknown;
  session?: unknown;
  upsertError?: unknown;
  /** The saved row: what `select(...)` finds (`null` = no row). */
  row?: { state: unknown; updated_at: string } | null;
  selectError?: unknown;
}

/** A fake browser Supabase client that records requests and keeps one user_state row. */
function fakeSupabase(o: Overrides = {}) {
  const calls: { table: string; op: string; arg?: unknown }[] = [];
  let row = o.row === undefined ? null : o.row;
  let stamp = 0;
  const client = {
    auth: {
      getSession: async () => ({ data: { session: o.session === undefined ? { user: { id: 'u1' } } : o.session }, error: null }),
    },
    from(table: string) {
      return {
        insert: (arg: unknown) => {
          calls.push({ table, op: 'insert', arg });
          return o.insert ? o.insert() : Promise.resolve({ error: null });
        },
        upsert: (arg: { state: unknown }) => {
          calls.push({ table, op: 'upsert', arg });
          // The server keeps its own text form of updated_at.
          if (!o.upsertError) row = { state: structuredClone(arg.state), updated_at: `2026-11-30T10:00:0${stamp++}.123456+00:00` };
          const result = { data: o.upsertError ? null : { updated_at: row!.updated_at }, error: o.upsertError ?? null };
          return { select: () => ({ maybeSingle: () => Promise.resolve(result) }) };
        },
        delete: () => ({
          eq: (col: string, val: string) => {
            calls.push({ table, op: 'delete', arg: [col, val] });
            row = null;
            return Promise.resolve({ error: null });
          },
        }),
        select: (cols: string) => ({
          eq: () => ({
            maybeSingle: () => {
              calls.push({ table, op: 'select', arg: cols });
              if (o.selectError) return Promise.resolve({ data: null, error: o.selectError });
              if (!row) return Promise.resolve({ data: null, error: null });
              return Promise.resolve({ data: cols === 'updated_at' ? { updated_at: row.updated_at } : { state: structuredClone(row.state), updated_at: row.updated_at }, error: null });
            },
          }),
        }),
      };
    },
    /** Another device or a server job changed the row. */
    changeRow(state: unknown) {
      row = { state, updated_at: '2026-12-01T00:00:00.000001+00:00' };
    },
  };
  return { client, calls };
}

describe('store with no Supabase (demo builds)', () => {
  it('handles null gracefully', async () => {
    const store = await storeWith(null);
    await expect(store.loadState()).resolves.toBeNull();
    await expect(store.deleteMyData()).resolves.toBeUndefined();
    await expect(store.saveState(newUserState(priyaPreviewInput()))).rejects.toThrow('not available');
    store.setTrackingEnabled(true);
    await expect(store.track('x')).resolves.toBeUndefined();
    await expect(store.flushEvents()).resolves.toBeUndefined();
  });
});

describe('track', () => {
  it('is a no-op unless tracking is enabled (demo / anonymous)', async () => {
    const { client, calls } = fakeSupabase();
    const store = await storeWith(client);
    store.setTrackingEnabled(false);
    await store.track('demo_started');
    await store.flushEvents();
    expect(calls).toEqual([]);
  });

  it('queues events and sends them together in one insert', async () => {
    const { client, calls } = fakeSupabase();
    const store = await storeWith(client);
    store.setTrackingEnabled(true);
    await store.track('rebalance_applied', { moved: 2 });
    await store.track('rebalance_accepted');
    expect(calls).toEqual([]); // nothing sent yet
    await store.flushEvents();
    expect(calls).toEqual([
      {
        table: 'events',
        op: 'insert',
        arg: [
          { user_id: 'u1', name: 'rebalance_applied', props: { moved: 2 } },
          { user_id: 'u1', name: 'rebalance_accepted', props: null },
        ],
      },
    ]);
    await store.flushEvents();
    expect(calls).toHaveLength(1); // nothing left to send
  });

  it('sends on its own after a short wait, or once 20 events are waiting', async () => {
    vi.useFakeTimers();
    const { client, calls } = fakeSupabase();
    const store = await storeWith(client);
    store.setTrackingEnabled(true);
    await store.track('radar_viewed');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toHaveLength(1);
    for (let i = 0; i < 20; i++) await store.track('block_moved');
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(2);
    expect((calls[1].arg as unknown[]).length).toBe(20);
  });

  it('drops events of an account that is no longer signed in', async () => {
    const session = { user: { id: 'u1' } };
    const { client, calls } = fakeSupabase({ session });
    const store = await storeWith(client);
    store.setTrackingEnabled(true);
    await store.track('x');
    session.user.id = 'u2';
    await store.flushEvents();
    expect(calls).toEqual([]);
  });

  it('never throws or rejects, even when Supabase throws', async () => {
    const { client } = fakeSupabase({
      insert: () => {
        throw new Error('boom');
      },
    });
    const store = await storeWith(client);
    store.setTrackingEnabled(true);
    await expect(store.track('x')).resolves.toBeUndefined();
    await expect(store.flushEvents()).resolves.toBeUndefined();
  });
});

describe('saveState / loadState / deleteMyData', () => {
  it('upserts the row for the signed-in user', async () => {
    const { client, calls } = fakeSupabase();
    const store = await storeWith(client);
    const state = newUserState(priyaPreviewInput());
    await store.saveState(state);
    expect(calls[0].op).toBe('upsert');
    expect(calls[0].arg).toMatchObject({ user_id: 'u1', state });
    // A version stamp precise to the microsecond, so two devices never share one.
    expect((calls[0].arg as { updated_at: string }).updated_at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/);
  });

  it('does not send a state identical to the last one saved', async () => {
    const { client, calls } = fakeSupabase();
    const store = await storeWith(client);
    const state = newUserState(priyaPreviewInput());
    await store.saveState(state);
    await store.saveState(structuredClone(state));
    expect(calls.filter((c) => c.op === 'upsert')).toHaveLength(1);
    await store.saveState({ ...state, upgradeIntentAt: '2026-11-01T00:00:00Z' });
    expect(calls.filter((c) => c.op === 'upsert')).toHaveLength(2);
  });

  it('sends an older version again after a save that failed (it may have reached the server)', async () => {
    const opts: Overrides = {};
    const { client, calls } = fakeSupabase(opts);
    const store = await storeWith(client);
    const state = newUserState(priyaPreviewInput());
    await store.saveState(state);
    opts.upsertError = { message: 'network lost' };
    await expect(store.saveState({ ...state, upgradeIntentAt: '2026-11-01T00:00:00Z' })).rejects.toThrow("Couldn't save");
    opts.upsertError = undefined;
    await store.saveState(state);
    expect(calls.filter((c) => c.op === 'upsert')).toHaveLength(3);
  });

  it('throws a plain StoreError when saving fails or the user is signed out', async () => {
    const failing = await storeWith(fakeSupabase({ upsertError: { message: 'db down' } }).client);
    await expect(failing.saveState(newUserState(priyaPreviewInput()))).rejects.toThrow("Couldn't save");
    vi.resetModules();
    const signedOut = await storeWith(fakeSupabase({ session: null }).client);
    await expect(signedOut.saveState(newUserState(priyaPreviewInput()))).rejects.toThrow('signed out');
  });

  it('a failed save is sent again (nothing is skipped until the server has it)', async () => {
    const o: Overrides = { upsertError: { message: 'down' } };
    const { client, calls } = fakeSupabase(o);
    const store = await storeWith(client);
    const state = newUserState(priyaPreviewInput());
    await expect(store.saveState(state)).rejects.toThrow("Couldn't save");
    delete o.upsertError;
    await store.saveState(state);
    expect(calls.filter((c) => c.op === 'upsert')).toHaveLength(2);
  });

  it('loads null for a new account and validates the saved shape', async () => {
    const empty = await storeWith(fakeSupabase().client);
    await expect(empty.loadState()).resolves.toBeNull();
    vi.resetModules();
    const state = newUserState(priyaPreviewInput());
    const saved = await storeWith(fakeSupabase({ row: { state, updated_at: '2026-11-30T09:00:00+00:00' } }).client);
    await expect(saved.loadState()).resolves.toEqual(state);
    vi.resetModules();
    localStorage.clear();
    const junk = await storeWith(fakeSupabase({ row: { state: { foo: 1 }, updated_at: 'x' } }).client);
    await expect(junk.loadState()).rejects.toThrow('damaged');
  });

  it('opening the app again downloads only updated_at when the server still has this device’s version', async () => {
    const state = newUserState(priyaPreviewInput());
    const { client, calls } = fakeSupabase();
    let store = await storeWith(client);
    await store.saveState(state);
    vi.resetModules(); // a new visit: the module memory is gone, localStorage stays
    store = await storeWith(client);
    await expect(store.loadState()).resolves.toEqual(state);
    expect(calls.filter((c) => c.op === 'select').map((c) => c.arg)).toEqual(['updated_at']);
    // And an unchanged state isn't saved again after that load.
    await store.saveState(structuredClone(state));
    expect(calls.filter((c) => c.op === 'upsert')).toHaveLength(1);
  });

  it('downloads the whole plan when another device or the server changed it', async () => {
    const state = newUserState(priyaPreviewInput());
    const { client, calls } = fakeSupabase();
    let store = await storeWith(client);
    await store.saveState(state);
    const elsewhere = { ...state, upgradeIntentAt: '2026-12-01T00:00:00Z' };
    client.changeRow(elsewhere);
    vi.resetModules();
    store = await storeWith(client);
    await expect(store.loadState()).resolves.toEqual(elsewhere);
    expect(calls.filter((c) => c.op === 'select').map((c) => c.arg)).toEqual(['updated_at', 'state, updated_at']);
  });

  it('a load that fails is an error, never the local copy', async () => {
    const state = newUserState(priyaPreviewInput());
    const ok = fakeSupabase();
    const store = await storeWith(ok.client);
    await store.saveState(state);
    vi.resetModules();
    const offline = await storeWith(fakeSupabase({ selectError: { message: 'offline' } }).client);
    await expect(offline.loadState()).rejects.toThrow("Couldn't load");
  });

  it('sign-out forgets the local copy', async () => {
    const state = newUserState(priyaPreviewInput());
    const { client, calls } = fakeSupabase();
    let store = await storeWith(client);
    await store.saveState(state);
    expect(localStorage.getItem('juggle:server-copy')).toContain('"u1"');
    store.forgetSavedState();
    expect(localStorage.getItem('juggle:server-copy')).toBeNull();
    vi.resetModules();
    store = await storeWith(client);
    await store.loadState();
    expect(calls.filter((c) => c.op === 'select').map((c) => c.arg)).toEqual(['state, updated_at']);
  });

  it('another account on the same device never gets the copy', async () => {
    const state = newUserState(priyaPreviewInput());
    const first = fakeSupabase();
    let store = await storeWith(first.client);
    await store.saveState(state);
    vi.resetModules();
    const other = fakeSupabase({ session: { user: { id: 'u2' } } });
    store = await storeWith(other.client);
    await expect(store.loadState()).resolves.toBeNull();
    expect(other.calls.map((c) => c.arg)).toEqual(['state, updated_at']);
  });

  it('deletes only the user_state row of the signed-in user, then saves the same plan again', async () => {
    const { client, calls } = fakeSupabase();
    const store = await storeWith(client);
    const state = newUserState(priyaPreviewInput());
    await store.saveState(state);
    await store.deleteMyData();
    expect(calls[1]).toEqual({ table: 'user_state', op: 'delete', arg: ['user_id', 'u1'] });
    expect(localStorage.getItem('juggle:server-copy')).toBeNull();
    await store.saveState(state);
    expect(calls.filter((c) => c.op === 'upsert')).toHaveLength(2);
  });

  it('buildExport wraps the state with metadata', async () => {
    const store = await storeWith(null);
    const state = newUserState(priyaPreviewInput());
    expect(store.buildExport(state, '2026-11-23T00:00:00Z')).toEqual({ app: 'Juggle', version: 1, exportedAt: '2026-11-23T00:00:00Z', state });
  });
});
