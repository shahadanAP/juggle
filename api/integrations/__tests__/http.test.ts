// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpError, allowMethods, handleError, requireEnv } from '../_lib/http.js';
import { fakeReq, fakeRes } from './_fakes.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('allowMethods', () => {
  it('passes an allowed method', () => {
    const out = fakeRes();
    expect(allowMethods(fakeReq({ method: 'GET' }), out.res, ['GET'])).toBe(true);
    expect(out.body).toBeUndefined();
  });

  it('sends 405 with an Allow header otherwise', () => {
    const out = fakeRes();
    expect(allowMethods(fakeReq({ method: 'DELETE' }), out.res, ['GET', 'POST'])).toBe(false);
    expect(out.statusCode).toBe(405);
    expect(out.headers.allow).toBe('GET, POST');
  });
});

describe('handleError', () => {
  it('passes through an HttpError', () => {
    const out = fakeRes();
    handleError(out.res, new HttpError(404, 'Not found.'));
    expect(out.statusCode).toBe(404);
    expect(out.body).toEqual({ error: 'Not found.' });
  });

  it('hides unknown error messages from the response and the log', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const out = fakeRes();
    handleError(out.res, new Error('secret token abc123 for priya@example.com'));
    expect(out.statusCode).toBe(500);
    expect(JSON.stringify(out.body)).not.toContain('abc123');
    expect(log.mock.calls.flat().join(' ')).not.toContain('abc123');
  });
});

describe('requireEnv', () => {
  it('returns a set value and throws a plain 500 for a missing one', () => {
    vi.stubEnv('JUGGLE_TEST_VAR', 'x');
    expect(requireEnv('JUGGLE_TEST_VAR')).toBe('x');
    vi.stubEnv('JUGGLE_TEST_VAR', '');
    expect(() => requireEnv('JUGGLE_TEST_VAR')).toThrow(HttpError);
  });
});
