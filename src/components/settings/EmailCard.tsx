import { useApp } from '../../lib/appState';
import type { NotificationPrefs } from '../../types';
import { ButtonLink, Card, Toggle } from '../ui';
import { SectionTitle } from './shared';

const KINDS: { key: Exclude<keyof NotificationPrefs, 'email'>; label: string; text: string }[] = [
  { key: 'crunch', label: 'Overloaded weeks', text: 'When a week ahead newly turns overloaded.' },
  { key: 'deadlines', label: 'Deadlines', text: 'When something is due in 3 days.' },
  { key: 'weeklyReview', label: 'Weekly review', text: 'A Sunday reminder to look back at the week.' },
];

/** Email toggles (`profile.notifications`). At most one email a day. */
export function EmailCard() {
  const { mode, state, updateInput } = useApp();
  const prefs = state?.input.profile.notifications;

  function set(patch: Partial<NotificationPrefs>) {
    updateInput((input) => ({
      ...input,
      profile: { ...input.profile, notifications: { ...input.profile.notifications, ...patch } },
    }));
  }

  return (
    <Card
      title={
        <SectionTitle icon="mail" tone="sky">
          Emails
        </SectionTitle>
      }
      description="At most one email a day. Every email has an unsubscribe link.">
      {!prefs ? (
        <>
          <p className="max-w-prose text-sm text-ink-soft">
            {mode === 'signedIn'
              ? 'Email choices appear here once you have a plan.'
              : 'Emails need an account and a plan. Sign in, then choose what you want to hear about.'}
          </p>
          <div className="mt-3">
            <ButtonLink to={mode === 'signedIn' ? '/start' : '/'} variant="secondary" size="sm">
              {mode === 'signedIn' ? 'Build my plan' : 'Sign in to use this'}
            </ButtonLink>
          </div>
        </>
      ) : (
        <>
          {mode === 'signedIn' ? null : (
            <p className="mb-3 max-w-prose text-sm text-ink-soft">
              {mode === 'demo'
                ? "You can try these in the demo. Nothing is saved and no email is sent."
                : "You're not signed in, so no email is sent. Sign in to save these choices."}
            </p>
          )}
          <Toggle
            label="Email me"
            description={prefs.email ? 'On. Choose what you want to hear about.' : 'Off. Juggle sends you no emails.'}
            checked={prefs.email}
            onChange={(email) => set({ email })}
          />
          <fieldset className="mt-4 border-t border-line pt-4" aria-describedby={prefs.email ? undefined : 'email-off-note'}>
            <legend className="sr-only">What to email me about</legend>
            {prefs.email ? null : (
              <p id="email-off-note" className="mb-2 text-sm text-ink-muted">
                Turn on &ldquo;Email me&rdquo; to change these. Your choices are kept.
              </p>
            )}
            <div className="space-y-4">
              {KINDS.map((k) => (
                <Toggle
                  key={k.key}
                  label={k.label}
                  description={k.text}
                  checked={prefs[k.key]}
                  disabled={!prefs.email}
                  onChange={(on) => set({ [k.key]: on })}
                />
              ))}
            </div>
          </fieldset>
        </>
      )}
    </Card>
  );
}
