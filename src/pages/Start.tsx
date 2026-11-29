import { useState } from 'react';
import { LogoMark } from '../components/brand/Logo';
import { GetStarted } from '../components/onboarding/GetStarted';
import { OnboardingWizard } from '../components/onboarding/OnboardingWizard';
import { ErrorState, LoadingState } from '../components/ui';
import { useApp } from '../lib/appState';
import { shouldAskToConnect, skipUntilNextSignIn } from '../lib/connectD2l';
import { track } from '../lib/store';

/** A slim welcome, so the question being asked is on screen. */
function WelcomeHeader() {
  return (
    <header className="animate-rise mb-4 flex items-center justify-between gap-4 rounded-card bg-brand-700 px-4 py-3 text-white sm:px-6">
      <div className="min-w-0">
        <h1 className="font-display text-xl leading-tight font-extrabold tracking-[-0.02em] text-white sm:text-2xl">Build your plan</h1>
        <p className="text-sm text-brand-100">About 10 minutes. Your answers are kept as you go.</p>
      </div>
      <LogoMark size={32} tone="onBrand" animated className="shrink-0" />
    </header>
  );
}

/**
 * Onboarding `/start`: a signed-in student who hasn't connected D2L starts with "First, connect D2L"
 * (video, download, live status), on every sign-in until it's connected; then goals → courses →
 * work → life → recruiting → Build my plan.
 */
export function Start() {
  const { ready, stateLoading, loadError, reloadState, mode, user } = useApp();
  const scope = mode === 'signedIn' ? (user?.id ?? null) : null;
  // Read each render: the account can arrive after the first one.
  const [dismissed, setDismissed] = useState(false);
  const showIntro = mode === 'signedIn' && shouldAskToConnect(scope) && !dismissed;

  return (
    <div>
      <WelcomeHeader />
      {!ready || stateLoading ? (
        <LoadingState label="Getting setup ready…" rows={3} />
      ) : loadError ? (
        <ErrorState title="Your saved plan didn't load" message={loadError} onRetry={() => void reloadState()} />
      ) : showIntro ? (
        <GetStarted
          onDone={(connected) => {
            if (!connected) skipUntilNextSignIn(scope);
            setDismissed(true);
            void track('get_started_done', { connected });
          }}
        />
      ) : (
        <OnboardingWizard />
      )}
    </div>
  );
}
