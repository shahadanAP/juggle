// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bearer, requireCron, requireUser } from '../_lib/auth.js';
import { __setDbForTests } from '../_lib/db.js';
import { fakeReq, fakeSupabase } from './_fakes.js';

let db: ReturnType<typeof fakeSupabase>;

beforeEach(() => {
  db = fakeSupabase();
  __setDbForTests(db.client);
});
afterEach(() => {
  __setDbForTests(null);
  vi.unstubAllEnvs();
});

const auth = (value: string) => fakeReq({ headers: { authorization: value } });

describe('bearer', () => {
  it('reads the token and ignores other schemes', () => {
    expect(bearer(auth('Bearer abc'))).toBe('abc');
    expect(bearer(auth('Basic abc'))).toBeNull();
    expect(bearer(fakeReq())).toBeNull();
  });
});

describe('requireUser', () => {
  it('returns the user id for a valid token', async () => {
    db.setUser('user-1');
    await expect(requireUser(auth('Bearer jwt'))).resolves.toBe('user-1');
  });

  it('rejects a missing or invalid token with 401', async () => {
    await expect(requireUser(fakeReq())).rejects.toMatchObject({ status: 401 });
    db.setUser(null);
    await expect(requireUser(auth('Bearer bad'))).rejects.toMatchObject({ status: 401 });
  });
});

describe('requireCron', () => {
  it('accepts the right secret and rejects a wrong or missing one', () => {
    vi.stubEnv('CRON_SECRET', 'cron-secret-value');
    expect(() => requireCron(auth('Bearer cron-secret-value'))).not.toThrow();
    expect(() => requireCron(auth('Bearer cron-secret-valuX'))).toThrow(expect.objectContaining({ status: 401 }));
    expect(() => requireCron(auth('Bearer short'))).toThrow(expect.objectContaining({ status: 401 }));
    expect(() => requireCron(fakeReq())).toThrow(expect.objectContaining({ status: 401 }));
  });

  it('fails closed with 500 when CRON_SECRET is not set', () => {
    vi.stubEnv('CRON_SECRET', '');
    expect(() => requireCron(auth('Bearer '))).toThrow(expect.objectContaining({ status: 500 }));
  });
});
