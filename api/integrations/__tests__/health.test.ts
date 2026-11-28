// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __setDbForTests } from '../_lib/db.js';
import handler from '../_routes/health.js';
import { fakeReq, fakeRes, fakeSupabase } from './_fakes.js';

let db: ReturnType<typeof fakeSupabase>;

beforeEach(() => {
  db = fakeSupabase();
  __setDbForTests(db.client);
});
afterEach(() => {
  __setDbForTests(null);
  vi.unstubAllEnvs();
});

describe('GET /api/integrations/health', () => {
  it('returns 200 when the database answers', async () => {
    const out = fakeRes();
    await handler(fakeReq(), out.res);
    expect(out.statusCode).toBe(200);
    expect(out.body).toMatchObject({ ok: true, db: 'ok' });
    expect(out.headers['cache-control']).toBe('no-store');
    expect(db.calls[0].table).toBe('user_state');
  });

  it('returns 503 when the database errors', async () => {
    db.queue({ data: null, error: { message: 'connection refused' } });
    const out = fakeRes();
    await handler(fakeReq(), out.res);
    expect(out.statusCode).toBe(503);
    expect(out.body).toMatchObject({ ok: false, db: 'error' });
    expect(JSON.stringify(out.body)).not.toContain('refused');
  });

  it('returns 503 when Supabase is not configured', async () => {
    __setDbForTests(null);
    vi.stubEnv('SUPABASE_URL', '');
    const out = fakeRes();
    await handler(fakeReq(), out.res);
    expect(out.statusCode).toBe(503);
  });

  it('rejects other methods', async () => {
    const out = fakeRes();
    await handler(fakeReq({ method: 'POST' }), out.res);
    expect(out.statusCode).toBe(405);
  });
});
