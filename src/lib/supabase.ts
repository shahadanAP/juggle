import { createClient, type SupabaseClient } from '@supabase/supabase-js';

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
    return createClient(url, anonKey);
  } catch (err) {
    console.warn('[juggle] Could not create the Supabase client. Running without it.', err);
    return null;
  }
}

export const supabase: SupabaseClient | null = createSupabase();
