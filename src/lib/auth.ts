/**
 * Sign-in helpers (FR-01 / FR-22). They return a plain result instead of throwing,
 * so the landing page can show a calm inline message.
 */
import { forgetSkips } from './connectD2l';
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

// Domains set aside for examples and tests: mail to them can only bounce.
const FAKE_DOMAIN = /@(?:.*\.)?(?:example\.(?:com|org|net)|test\.com|[^@]+\.(?:test|example|invalid|local|localhost))$/i;

/** Why an address can't be used for a new account, or null when it's fine. The emailed code does the real check. */
export function newEmailProblem(email: string): string | null {
  if (!isValidEmail(email)) return 'Enter an email address like name@ucalgary.ca.';
  return FAKE_DOMAIN.test(email.trim()) ? 'Use an email you can open. We send a code to it.' : null;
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

export const MIN_PASSWORD = 8;

/** Why a password can't be used yet, or null when it's fine. */
export function passwordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  return null;
}

type AuthErrorLike = { status?: number; code?: string; message?: string };

function passwordError(error: AuthErrorLike, mode: 'signIn' | 'signUp'): string {
  const code = error.code ?? '';
  const text = (error.message ?? '').toLowerCase();
  if (error.status === 429 || code === 'over_request_rate_limit') return 'Too many tries just now. Wait a minute, then try again.';
  if (code === 'user_already_exists' || text.includes('already registered')) return 'That email already has an account. Sign in instead.';
  if (code === 'weak_password' || text.includes('password should')) return `Pick a longer password: at least ${MIN_PASSWORD} characters.`;
  if (code === 'invalid_credentials' || text.includes('invalid login')) return "That email and password don't match. Check them, or create an account.";
  if (code === 'email_not_confirmed') return 'Confirm your email first. Enter the code we sent you.';
  if (code === 'signup_disabled') return "New accounts aren't open right now.";
  return mode === 'signUp' ? "We couldn't create the account. Try again in a minute." : "We couldn't sign you in. Try again in a minute.";
}

/** Signs in with email and password. The app picks up the new session by itself. */
export async function signInWithPassword(email: string, password: string): Promise<AuthResult & { needsConfirm?: boolean }> {
  if (!supabase) return { ok: false, message: UNAVAILABLE };
  const trimmed = email.trim();
  if (!isValidEmail(trimmed)) return { ok: false, message: 'Enter an email address like name@ucalgary.ca.' };
  if (!password) return { ok: false, message: 'Enter your password.' };
  try {
    const { error } = await supabase.auth.signInWithPassword({ email: trimmed, password });
    if (error) return { ok: false, message: passwordError(error, 'signIn'), needsConfirm: error.code === 'email_not_confirmed' };
    forgetSkips(); // a fresh sign-in asks about D2L again if it isn't connected
    return { ok: true };
  } catch {
    return { ok: false, message: "Can't reach the sign-in service. Check your connection and try again." };
  }
}

/**
 * Creates an account. With email confirmation on in Supabase, `needsConfirm` says a code was emailed
 * and has to be entered first; with it off, the student is signed straight in.
 */
export async function signUpWithPassword(email: string, password: string): Promise<AuthResult & { needsConfirm?: boolean }> {
  if (!supabase) return { ok: false, message: UNAVAILABLE };
  const trimmed = email.trim();
  const bad = newEmailProblem(trimmed);
  if (bad) return { ok: false, message: bad };
  const weak = passwordProblem(password);
  if (weak) return { ok: false, message: weak };
  try {
    const { data, error } = await supabase.auth.signUp({ email: trimmed, password, options: { emailRedirectTo: window.location.origin } });
    if (error) return { ok: false, message: passwordError(error, 'signUp') };
    // An existing confirmed address comes back with no identities and no session.
    if (data.user && data.user.identities?.length === 0) return { ok: false, message: passwordError({ code: 'user_already_exists' }, 'signUp') };
    forgetSkips();
    return data.session ? { ok: true } : { ok: true, needsConfirm: true };
  } catch {
    return { ok: false, message: "Can't reach the sign-in service. Check your connection and try again." };
  }
}

/** The emailed code, digits only (Supabase sends 6 to 10). */
export function cleanCode(text: string): string {
  return text.replace(/\D/g, '').slice(0, 10);
}

/** Confirms a new account with the emailed code, which also signs in. */
export async function confirmEmail(email: string, code: string): Promise<AuthResult> {
  if (!supabase) return { ok: false, message: UNAVAILABLE };
  const token = cleanCode(code);
  if (token.length < 6) return { ok: false, message: 'Enter the code from the email.' };
  try {
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token, type: 'signup' });
    if (!error) {
      forgetSkips();
      return { ok: true };
    }
    if (error.status === 429) return { ok: false, message: 'Too many tries just now. Wait a minute, then try again.' };
    return { ok: false, message: "That code isn't right or has expired. Check it, or send a new one." };
  } catch {
    return { ok: false, message: "Can't reach the sign-in service. Check your connection and try again." };
  }
}

/** Emails a new code. */
export async function resendCode(email: string): Promise<AuthResult> {
  if (!supabase) return { ok: false, message: UNAVAILABLE };
  try {
    const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: window.location.origin } });
    if (!error) return { ok: true };
    if (error.status === 429) return { ok: false, message: 'A code was just sent. Wait a minute, then try again.' };
    return { ok: false, message: "We couldn't send the code. Check the address and try again." };
  } catch {
    return { ok: false, message: "Can't reach the sign-in service. Check your connection and try again." };
  }
}

/** Google sign-in is offered only once its credentials are set up (VITE_GOOGLE_SIGN_IN=on). */
export function isGoogleSignInOn(): boolean {
  return import.meta.env.VITE_GOOGLE_SIGN_IN === 'on';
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
    forgetSkips(); // back from Google in this tab: setup opens once, and D2L is asked about
    window.location.assign(data.url);
    return { ok: true };
  } catch {
    return { ok: false, message: GOOGLE_NOT_READY };
  }
}
