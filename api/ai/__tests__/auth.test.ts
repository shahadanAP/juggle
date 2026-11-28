// @vitest-environment node
// A bad token must be a 401, and only a real outage may count as "Supabase can't be reached".
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCaller, requireUser } from '../_lib/auth.js';
import { DbError, verifyAccessToken } from '../_lib/db.js';
import { HttpError } from '../_lib/http.js';
import { fakeReq } from './_fakes.js';

const { getUser } = vi.hoisted(() => ({ getUser: vi.fn() }));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ auth: { getUser } }) }));

const withToken = (token: string) => fakeReq({ headers: { authorization: `Bearer ${token}` } });

beforeEach(() => {
  process.env.SUPABASE_URL = 'https://fake.supabase.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fake-service-role';
  getUser.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('verifyAccessToken', () => {
  it('returns the user id for a valid token', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
    await expect(verifyAccessToken('good')).resolves.toBe('user-1');
  });

  it.each([
    ['an error with no status', { message: 'invalid JWT' }],
    ['a 401', { name: 'AuthApiError', status: 401, message: 'invalid JWT' }],
    ['a 403', { name: 'AuthApiError', status: 403, message: 'bad_jwt' }],
  ])('treats %s as a bad token (null)', async (_label, error) => {
    getUser.mockResolvedValue({ data: { user: null }, error });
    await expect(verifyAccessToken('bad')).resolves.toBeNull();
  });

  it.each([
    ['a network failure', { name: 'AuthRetryableFetchError', status: 0, message: 'fetch failed' }],
    ['a 503', { name: 'AuthApiError', status: 503, message: 'unavailable' }],
  ])('treats %s as an outage (DbError)', async (_label, error) => {
    getUser.mockResolvedValue({ data: { user: null }, error });
    await expect(verifyAccessToken('x')).rejects.toBeInstanceOf(DbError);
  });

  it('treats a thrown error as an outage', async () => {
    getUser.mockRejectedValue(new TypeError('fetch failed'));
    await expect(verifyAccessToken('x')).rejects.toBeInstanceOf(DbError);
  });
});

describe('getCaller / requireUser', () => {
  it('rejects a bad token with 401 in both modes', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { message: 'invalid JWT' } });
    await expect(getCaller(withToken('bad'), { failOpen: true })).rejects.toMatchObject({ status: 401 });
    await expect(requireUser(withToken('bad'))).rejects.toBeInstanceOf(HttpError);
  });

  it('fails open only when asked: an outage is an uncounted caller for syllabus/explain', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { name: 'AuthRetryableFetchError', status: 0 } });
    await expect(getCaller(withToken('x'), { failOpen: true })).resolves.toBeNull();
    await expect(requireUser(withToken('x'))).rejects.toBeInstanceOf(DbError);
  });
});
