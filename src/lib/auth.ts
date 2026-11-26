/**
 * Sign-in helpers (FR-01 / FR-22). They return a plain result instead of throwing,
 * so the landing page can show a calm inline message.
 */
import { supabase } from './supabase';

export type AuthResult = { ok: true } | { ok: false; message: string };

const UNAVAILABLE = "Sign-in isn't available in this build. You can still try the demo.";

export function isAuthAvailable(): boolean {
  return supabase !== null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(email.trim());
}

/** Sends a magic sign-in link. The link returns to this site's origin. */
export async function sendMagicLink(email: string): Promise<AuthResult> {
  if (!supabase) return { ok: false, message: UNAVAILABLE };
  const trimmed = email.trim();
  if (!isValidEmail(trimmed)) return { ok: false, message: 'Enter an email address like name@ucalgary.ca.' };
  try {
    const { error } = await supabase.auth.signInWithOtp({
      email: trimmed,
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) {
      if (error.status === 429) {
        return { ok: false, message: 'Too many sign-in emails just now. Wait a minute, then try again.' };
      }
      return { ok: false, message: "We couldn't send the sign-in email. Check the address and try again." };
    }
    return { ok: true };
  } catch {
    return { ok: false, message: "Can't reach the sign-in service. Check your connection and try again." };
  }
}

const GOOGLE_NOT_READY = "Google sign-in isn't set up yet. Use the email link for now.";

/**
 * Starts Google sign-in. On success the browser leaves for Google's consent screen.
 * We first check the provider answers with a redirect: when Google isn't enabled on the Supabase
 * project, the authorize URL returns an error page, and we show a calm inline message instead.
 */
export async function signInWithGoogle(): Promise<AuthResult> {
  if (!supabase) return { ok: false, message: UNAVAILABLE };
  try {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin, skipBrowserRedirect: true },
    });
    if (error || !data.url) return { ok: false, message: GOOGLE_NOT_READY };
    try {
      const probe = await fetch(data.url, { redirect: 'manual' });
      if (probe.type !== 'opaqueredirect' && probe.status >= 400) return { ok: false, message: GOOGLE_NOT_READY };
    } catch {
      // Couldn't check (e.g. offline or CORS). Let the redirect decide.
    }
    window.location.assign(data.url);
    return { ok: true };
  } catch {
    return { ok: false, message: GOOGLE_NOT_READY };
  }
}
