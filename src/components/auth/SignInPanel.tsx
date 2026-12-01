import { useState, type FormEvent } from 'react';
import { MIN_PASSWORD, isGoogleSignInOn, isValidEmail, newEmailProblem, passwordProblem, signInWithGoogle, signInWithPassword, signUpWithPassword } from '../../lib/auth';
import { useApp } from '../../lib/appState';
import { Banner, Button, Card, Icon, TextInput } from '../ui';
import { EmailCode } from './EmailCode';

function GoogleGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.2l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z" />
      <path fill="#FBBC05" d="M10.6 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.8l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.8-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.4 2.3-6.2 0-11.5-4.1-13.4-9.8l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}

type Mode = 'signIn' | 'signUp';

/**
 * Email + password: sign in, or create an account, then enter the emailed code (when Supabase sends one). "Continue
 * with Google" shows only once Google is set up. Calm inline errors, and an explanation when this
 * build has no Supabase (sign-in off, demo still works).
 */
export function SignInPanel() {
  const { authAvailable } = useApp();
  const [mode, setMode] = useState<Mode>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmSent, setConfirmSent] = useState<string | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);

  if (!authAvailable) {
    return (
      <Card title="Sign in" headingLevel={2}>
        <Banner tone="info">
          Sign-in isn&apos;t available in this build, so nothing can be saved here. The demo works without an account.
        </Banner>
      </Card>
    );
  }

  function switchTo(next: Mode) {
    setMode(next);
    setFormError(null);
    setEmailError(null);
    setPasswordError(null);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const badEmail = mode === 'signUp' ? newEmailProblem(email) : isValidEmail(email) ? null : 'Enter an email address like name@ucalgary.ca.';
    const badPassword = !password ? 'Enter a password.' : mode === 'signUp' ? passwordProblem(password) : null;
    setEmailError(badEmail);
    setPasswordError(badPassword);
    setFormError(null);
    if (badEmail || badPassword) return;
    setBusy(true);
    const result = mode === 'signUp' ? await signUpWithPassword(email, password) : await signInWithPassword(email, password);
    setBusy(false);
    // Signed in: the app moves on by itself when the session arrives.
    if (result.needsConfirm) setConfirmSent(email.trim());
    else if (!result.ok) setFormError(result.message);
  }

  async function onGoogle() {
    setGoogleError(null);
    setGoogleBusy(true);
    const result = await signInWithGoogle();
    // On success the page navigates away; only failures come back here.
    if (!result.ok) {
      setGoogleBusy(false);
      setGoogleError(result.message);
    }
  }

  const signUp = mode === 'signUp';
  return (
    <Card title={confirmSent ? 'Confirm your email' : signUp ? 'Create your account' : 'Sign in'} description="Save your plan and use it on any device" headingLevel={2}>
      {confirmSent ? (
        <EmailCode email={confirmSent} onBack={() => setConfirmSent(null)} />
      ) : (
        <>
          <form onSubmit={onSubmit} noValidate className="space-y-3">
            <TextInput
              label="Email"
              type="email"
              name="email"
              autoComplete="email"
              inputMode="email"
              placeholder="name@ucalgary.ca"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={emailError}
            />
            <TextInput
              label="Password"
              type={show ? 'text' : 'password'}
              name="password"
              autoComplete={signUp ? 'new-password' : 'current-password'}
              hint={signUp ? `At least ${MIN_PASSWORD} characters.` : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={passwordError}
            />
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink-soft">
              <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="size-4 accent-brand-700" />
              Show password
            </label>
            {formError ? (
              <p role="alert" className="flex items-start gap-1.5 text-sm font-medium text-ink">
                <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-tight" />
                <span>{formError}</span>
              </p>
            ) : null}
            <Button type="submit" fullWidth loading={busy} loadingText={signUp ? 'Creating account…' : 'Signing in…'} icon={<Icon name={signUp ? 'plus' : 'arrow-right'} size={18} />}>
              {signUp ? 'Create account' : 'Sign in'}
            </Button>
          </form>
          <p className="mt-3 text-center text-sm text-ink-soft">
            {signUp ? 'Already have an account? ' : 'New to Juggle? '}
            <button type="button" className="min-h-11 font-semibold text-brand-700 underline underline-offset-2" onClick={() => switchTo(signUp ? 'signIn' : 'signUp')}>
              {signUp ? 'Sign in' : 'Create an account'}
            </button>
          </p>
        </>
      )}

      {isGoogleSignInOn() ? (
        <>
          <div className="my-4 flex items-center gap-3 text-sm text-ink-muted" aria-hidden="true">
            <span className="h-px flex-1 bg-line" />
            or
            <span className="h-px flex-1 bg-line" />
          </div>
          <Button variant="secondary" fullWidth onClick={onGoogle} loading={googleBusy} loadingText="Opening Google…" icon={<GoogleGlyph />}>
            Continue with Google
          </Button>
          {googleError ? (
            <p role="alert" className="mt-2 text-sm text-ink-soft">
              {googleError}
            </p>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}
