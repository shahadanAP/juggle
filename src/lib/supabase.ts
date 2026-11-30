import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/** Browsers allow about 64 KB of keep-alive request bodies in flight; analytics batches are far smaller. */
const KEEPALIVE_MAX = 60_000;

function urlOf(input: RequestInfo | URL): string {
  return typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
}

/**
 * fetch, except that analytics inserts are sent with `keepalive`, so the batch flushed when the
 * tab is hidden or closed still arrives. Every other request is untouched (saves are too big for
 * keepalive). If a browser refuses keepalive here, the insert is sent normally.
 */
export const fetchForSupabase: typeof fetch = (input, init) => {
  const body = init?.body;
  let analytics = false;
  try {
    analytics = init?.method === 'POST' && typeof body === 'string' && body.length < KEEPALIVE_MAX && new URL(urlOf(input)).pathname.endsWith('/rest/v1/events');
  } catch {
    analytics = false;
  }
  if (!analytics) return fetch(input, init);
  return fetch(input, { ...init, keepalive: true }).catch(() => fetch(input, init));
};

/**
 * The browser Supabase client, or null when the env vars are missing.
 * Null is expected in "Try the demo" mode and local dev without a .env, so callers must handle it.
 */
function createSupabase(): SupabaseClient | null {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    console.warn(
      '[juggle] Supabase is not configured: VITE_SUPABASE_URL and/or VITE_SUPABASE_ANON_KEY are missing. ' +
        'Sign-in and saving are off; "Try the demo" still works. Copy .env.example to .env to enable them.',
    );
    return null;
  }
  try {
    return createClient(url, anonKey, { global: { fetch: fetchForSupabase } });
  } catch (err) {
    console.warn('[juggle] Could not create the Supabase client. Running without it.', err);
    return null;
  }
}

export const supabase: SupabaseClient | null = createSupabase();
