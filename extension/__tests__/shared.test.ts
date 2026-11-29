import { describe, expect, it } from 'vitest';
import type { D2lSnapshot } from '../../src/types';
import { isSignInPage, isStale } from '../src/shared';

const NOW = Date.parse('2026-11-28T18:00:00Z');
const snap = (readAt: string, files: D2lSnapshot['files'] = []): D2lSnapshot => ({ version: 1, host: 'd', readAt, api: { lp: '1', le: '1' }, courses: [], items: [], files, skipped: [] });

describe('isStale', () => {
  it('reads when never read, after 6 hours, or when an older version left no PDF list', () => {
    expect(isStale({}, NOW)).toBe(true);
    expect(isStale({ snapshot: snap('2026-11-28T17:00:00Z') }, NOW)).toBe(false);
    expect(isStale({ snapshot: snap('2026-11-28T11:00:00Z') }, NOW)).toBe(true);
    expect(isStale({ snapshot: { ...snap('2026-11-28T17:00:00Z'), files: undefined } }, NOW)).toBe(true);
  });
});

describe('isSignInPage', () => {
  const page = (o: Partial<Parameters<typeof isSignInPage>[0]>) => isSignInPage({ ok: true, redirected: false, url: 'https://d2l.ucalgary.ca/d2l/api/x', contentType: 'application/json', ...o });
  it('spots a redirect to D2L or single sign-on login, or an HTML page in place of data', () => {
    expect(page({})).toBe(false);
    expect(page({ redirected: true, url: 'https://d2l.ucalgary.ca/d2l/login?target=x' })).toBe(true);
    expect(page({ redirected: true, url: 'https://login.microsoftonline.com/abc' })).toBe(true);
    expect(page({ contentType: 'text/html; charset=utf-8' })).toBe(true);
    expect(page({ ok: false, contentType: 'text/html' })).toBe(false); // an error page keeps its status
    expect(page({ contentType: 'application/pdf' })).toBe(false);
  });
});
