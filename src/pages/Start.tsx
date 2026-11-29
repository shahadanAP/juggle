import { useEffect, useState } from 'react';
import { ConnectD2lPanel } from '../components/onboarding/GetStarted';
import { SetupHero } from '../components/onboarding/SetupHero';
import { OnboardingWizard } from '../components/onboarding/OnboardingWizard';
import { ErrorState, LoadingState } from '../components/ui';
import { useApp } from '../lib/appState';
import { clearFreshSignIn, markD2lConnected, shouldAskToConnect, skipUntilNextSignIn } from '../lib/connectD2l';
import { track } from '../lib/store';

/**
 * Onboarding `/start`. A signed-in student who hasn't connected D2L starts with "First, connect D2L":
 * once the extension has read D2L, setup opens already knowing the term and every course, and the
 * Courses step drops out (goals → work → life → recruiting). "Skip" fills things in by hand instead,
 * and is asked again at the next sign-in.
 */
export function Start() {
  const { ready, stateLoading, loadError, reloadState, mode, user } = useApp();
  const scope = mode === 'signedIn' ? (user?.id ?? null) : null;
  // Read each render: the account can arrive after the first one.
  const [past, setPast] = useState(false);
  const askFirst = mode === 'signedIn' && shouldAskToConnect(scope) && !past;
  // Setup has opened once since signing in: Home is the home page from now on.
  useEffect(() => {
    if (mode === 'signedIn') clearFreshSignIn();
  }, [mode]);

  return (
    <div>
      {!ready || stateLoading ? (
        <div className="space-y-6">
          <SetupHero title="Build your plan" />
          <LoadingState label="Getting setup ready…" rows={3} />
        </div>
      ) : loadError ? (
        <div className="space-y-6">
          <SetupHero title="Build your plan" />
          <ErrorState title="Your saved plan didn't load" message={loadError} onRetry={() => void reloadState()} />
        </div>
      ) : askFirst ? (
        <div className="space-y-6">
          <SetupHero title="First, connect D2L" line="Your term, courses and due dates come in by themselves. No typing." />
          <ConnectD2lPanel
            onSnapshot={() => {
              markD2lConnected(scope);
              void track('get_started_done', { connected: true });
              setPast(true);
            }}
          >
            <button
              type="button"
              className="min-h-11 px-1 text-sm font-medium text-ink-muted underline decoration-line-strong underline-offset-4 transition-colors hover:text-ink"
              onClick={() => {
                skipUntilNextSignIn(scope);
                void track('get_started_done', { connected: false });
                setPast(true);
              }}
            >
              Skip, I&apos;ll fill it in by hand
            </button>
          </ConnectD2lPanel>
        </div>
      ) : (
        <OnboardingWizard />
      )}
    </div>
  );
}
