import { afterEach, describe, expect, it, vi } from 'vitest';
import { newUserState } from '../appReducer';
import { priyaPreviewInput } from '../__preview__/fixture';

afterEach(() => {
  vi.resetModules();
  vi.doUnmock('../supabase');
});

async function storeWith(supabase: unknown) {
  vi.doMock('../supabase', () => ({ supabase }));
  return import('../store');
}

function fakeSupabase(overrides: { insert?: () => unknown; session?: unknown; upsertError?: unknown; maybeSingle?: () => unknown } = {}) {
  const calls: { table: string; op: string; arg?: unknown }[] = [];
  const client = {
    auth: {
      getSession: async () => ({ data: { session: overrides.session === undefined ? { user: { id: 'u1' } } : overrides.session }, error: null }),
    },
    from(table: string) {
      return {
        insert: (arg: unknown) => {
          calls.push({ table, op: 'insert', arg });
          return overrides.insert ? overrides.insert() : Promise.resolve({ error: null });
        },
        upsert: (arg: unknown) => {
          calls.push({ table, op: 'upsert', arg });
          return Promise.resolve({ error: overrides.upsertError ?? null });
        },
        delete: () => ({
          eq: (col: string, val: string) => {
            calls.push({ table, op: 'delete', arg: [col, val] });
            return Promise.resolve({ error: null });
          },
        }),
        select: () => ({
          eq: () => ({
            maybeSingle: () => (overrides.maybeSingle ? overrides.maybeSingle() : Promise.resolve({ data: null, error: null })),
          }),
        }),
      };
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
  });
});

describe('track', () => {
  it('is a no-op unless tracking is enabled (demo / anonymous)', async () => {
    const { client, calls } = fakeSupabase();
    const store = await storeWith(client);
    store.setTrackingEnabled(false);
    await store.track('demo_started');
    expect(calls).toEqual([]);
  });

  it('inserts an event for the signed-in user', async () => {
    const { client, calls } = fakeSupabase();
    const store = await storeWith(client);
    store.setTrackingEnabled(true);
    await store.track('rebalance_applied', { moved: 2 });
    expect(calls).toEqual([{ table: 'events', op: 'insert', arg: { user_id: 'u1', name: 'rebalance_applied', props: { moved: 2 } } }]);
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
  });

  it('throws a plain StoreError when saving fails or the user is signed out', async () => {
    const failing = await storeWith(fakeSupabase({ upsertError: { message: 'db down' } }).client);
    await expect(failing.saveState(newUserState(priyaPreviewInput()))).rejects.toThrow("Couldn't save");
    vi.resetModules();
    const signedOut = await storeWith(fakeSupabase({ session: null }).client);
    await expect(signedOut.saveState(newUserState(priyaPreviewInput()))).rejects.toThrow('signed out');
  });

  it('loads null for a new account and validates the saved shape', async () => {
    const empty = await storeWith(fakeSupabase().client);
    await expect(empty.loadState()).resolves.toBeNull();
    vi.resetModules();
    const state = newUserState(priyaPreviewInput());
    const saved = await storeWith(fakeSupabase({ maybeSingle: () => Promise.resolve({ data: { state }, error: null }) }).client);
    await expect(saved.loadState()).resolves.toEqual(state);
    vi.resetModules();
    const junk = await storeWith(fakeSupabase({ maybeSingle: () => Promise.resolve({ data: { state: { foo: 1 } }, error: null }) }).client);
    await expect(junk.loadState()).rejects.toThrow('damaged');
  });

  it('deletes only the user_state row of the signed-in user', async () => {
    const { client, calls } = fakeSupabase();
    const store = await storeWith(client);
    await store.deleteMyData();
    expect(calls).toEqual([{ table: 'user_state', op: 'delete', arg: ['user_id', 'u1'] }]);
  });

  it('buildExport wraps the state with metadata', async () => {
    const store = await storeWith(null);
    const state = newUserState(priyaPreviewInput());
    expect(store.buildExport(state, '2026-11-23T00:00:00Z')).toEqual({ app: 'Juggle', version: 1, exportedAt: '2026-11-23T00:00:00Z', state });
  });
});
