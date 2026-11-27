// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VercelRequest } from '@vercel/node';
import { __setDbForTests } from '../_lib/db.js';
import handler, { matchRoute, pathSegments, ROUTES } from '../router.js';
import { fakeReq, fakeRes, fakeSupabase } from './_fakes.js';

beforeEach(() => {
  __setDbForTests(fakeSupabase().client);
});
afterEach(() => {
  __setDbForTests(null);
  vi.unstubAllEnvs();
});

const at = (path: string, init: Parameters<typeof fakeReq>[0] = {}) =>
  fakeReq({ ...init, query: { ...(init.query ?? {}), path } });

describe('integrations router: matching', () => {
  it('reads the rewrite path, an array path or the plain URL', () => {
    expect(pathSegments({ query: { path: 'cohort/abc/stats' }, url: '' } as unknown as VercelRequest)).toEqual(['cohort', 'abc', 'stats']);
    expect(pathSegments({ query: { path: ['buddy', 'tok'] }, url: '' } as unknown as VercelRequest)).toEqual(['buddy', 'tok']);
    expect(pathSegments({ query: {}, url: '/api/integrations/health?x=1' } as unknown as VercelRequest)).toEqual(['health']);
  });

  it('prefers fixed segments over a captured one', () => {
    expect(matchRoute(['calendar', 'token'])?.route.parts).toEqual(['calendar', 'token']);
    expect(matchRoute(['calendar', 'abc123'])?.params).toEqual({ token: 'abc123' });
    expect(matchRoute(['buddy', 'share'])?.route.parts).toEqual(['buddy', 'share']);
    expect(matchRoute(['cohort', 'c-1', 'stats'])?.params).toEqual({ id: 'c-1' });
    expect(matchRoute(['mcp'])?.route.parts).toEqual(['mcp']);
  });

  it('returns null for unknown or partial paths', () => {
    expect(matchRoute([])).toBeNull();
    expect(matchRoute(['router'])).toBeNull();
    expect(matchRoute(['cohort', 'c-1'])).toBeNull();
    expect(matchRoute(['stripe', 'webhook', 'extra'])).toBeNull();
  });

  it('only the Stripe webhook keeps the raw body', () => {
    expect(ROUTES.filter((r) => r.rawBody).map((r) => r.parts.join('/'))).toEqual(['stripe/webhook']);
  });

  it('every route module loads and exports a handler', async () => {
    for (const r of ROUTES) expect(typeof (await r.load()).default).toBe('function');
  }, 30_000); // the first import of every handler (Stripe, Google, MCP SDKs) is slow on a cold run
});

describe('integrations router: dispatch', () => {
  it('404s an unknown path', async () => {
    const out = fakeRes();
    await handler(at('nope'), out.res);
    expect(out.statusCode).toBe(404);
  });

  it('runs the matched handler', async () => {
    const out = fakeRes();
    await handler(at('health'), out.res);
    expect(out.statusCode).toBe(200);
    expect(out.body).toMatchObject({ ok: true });
  });

  it('fills JSON bodies from the stream for normal routes', async () => {
    // Without a sign-in the cohort handler answers 401, but only after the router ran it.
    const req = fakeReq({ method: 'POST', query: { path: 'cohort/create' } });
    Object.defineProperty(req, Symbol.asyncIterator, {
      value: async function* () {
        yield Buffer.from(JSON.stringify({ name: 'Group' }));
      },
    });
    const out = fakeRes();
    await handler(req, out.res);
    expect((req as { body?: unknown }).body).toEqual({ name: 'Group' });
    expect(req.query.path).toBeUndefined();
  });

  it('passes captured params on as query values', async () => {
    const req = at('calendar/not-a-real-token');
    const out = fakeRes();
    await handler(req, out.res);
    expect(req.query.token).toBe('not-a-real-token');
    expect(out.statusCode).toBe(404); // the feed handler's own "Calendar not found"
    expect(out.body).toEqual({ error: 'Calendar not found.' });
  });
});
