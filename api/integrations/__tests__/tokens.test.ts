// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { __setDbForTests } from '../_lib/db.js';
import { createToken, newToken, rotateToken, verifyToken } from '../_lib/tokens.js';
import { fakeSupabase } from './_fakes.js';

let db: ReturnType<typeof fakeSupabase>;
const good = 'a'.repeat(43);

beforeEach(() => {
  db = fakeSupabase();
  __setDbForTests(db.client);
});
afterEach(() => __setDbForTests(null));

describe('newToken', () => {
  it('is 43 url-safe characters and unique', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      const t = newToken();
      expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
      seen.add(t);
    }
    expect(seen.size).toBe(1000);
  });
});

describe('verifyToken', () => {
  it('returns the owner for an active token of the right kind', async () => {
    db.queue({ data: { user_id: 'u1', kind: 'ics', revoked: false }, error: null });
    expect(await verifyToken(good, 'ics')).toBe('u1');
  });

  it('rejects the wrong kind, a revoked token and an unknown token', async () => {
    db.queue(
      { data: { user_id: 'u1', kind: 'buddy', revoked: false }, error: null },
      { data: { user_id: 'u1', kind: 'ics', revoked: true }, error: null },
      { data: null, error: null },
    );
    expect(await verifyToken(good, 'ics')).toBeNull();
    expect(await verifyToken(good, 'ics')).toBeNull();
    expect(await verifyToken(good, 'ics')).toBeNull();
  });

  it('rejects malformed tokens without touching the database', async () => {
    for (const t of ['', 'short', `${good}x`, `${'a'.repeat(42)}!`, undefined, 42]) {
      expect(await verifyToken(t, 'ics')).toBeNull();
    }
    expect(db.calls).toHaveLength(0);
  });

  it('throws on a database error', async () => {
    db.queue({ data: null, error: { message: 'down' } });
    await expect(verifyToken(good, 'ics')).rejects.toThrow('Database error.');
  });
});

describe('createToken / rotateToken', () => {
  it('inserts a new token row', async () => {
    const t = await createToken('u1', 'buddy', 'Priya');
    const insert = db.calls[0].ops.find((o) => o.op === 'insert');
    expect(insert?.args[0]).toEqual({ token: t, user_id: 'u1', kind: 'buddy', display_name: 'Priya' });
  });

  it('revokes old tokens before creating a new one', async () => {
    await rotateToken('u1', 'ics');
    expect(db.calls.map((c) => c.ops[0].op)).toEqual(['update', 'insert']);
    expect(db.calls[0].ops[0].args[0]).toEqual({ revoked: true });
  });
});
