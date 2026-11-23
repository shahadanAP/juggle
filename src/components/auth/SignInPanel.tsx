import { useState, type FormEvent } from 'react';
import { isValidEmail, sendMagicLink, signInWithGoogle } from '../../lib/auth';
import { useApp } from '../../lib/appState';
import { Banner, Button, Card, Icon, TextInput } from '../ui';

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

/**
 * Email magic link + "Continue with Google". Shows calm inline errors, a sent state,
 * and an explanation when this build has no Supabase (sign-in off, demo still works).
 */
export function SignInPanel() {
  const { authAvailable } = useApp();
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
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

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isValidEmail(email)) {
      setEmailError('Enter an email address like name@ucalgary.ca.');
      return;
    }
    setEmailError(null);
    setSending(true);
    const result = await sendMagicLink(email);
    setSending(false);
    if (result.ok) setSentTo(email.trim());
    else setEmailError(result.message);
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

  return (
    <Card title="Sign in" description="Save your plan and use it on any device." headingLevel={2}>
      {sentTo ? (
        <div className="space-y-3">
          <Banner tone="success" title="Check your inbox">
            We sent a sign-in link to <span className="font-bold break-all text-ink">{sentTo}</span>. Open it on this
            device to continue.
          </Banner>
          <Button variant="ghost" size="sm" onClick={() => setSentTo(null)}>
            Use a different email
          </Button>
        </div>
      ) : (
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
          <Button type="submit" fullWidth loading={sending} loadingText="Sending link…" icon={<Icon name="mail" size={18} />}>
            Email me a sign-in link
          </Button>
        </form>
      )}

      <div className="my-4 flex items-center gap-3 text-xs font-bold text-ink-muted" aria-hidden="true">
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
    </Card>
  );
}
