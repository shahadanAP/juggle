import { useEffect, useState } from 'react';
import { LogoMark } from '../components/brand/Logo';
import { ConnectD2lPanel } from '../components/onboarding/GetStarted';
import { OnboardingWizard } from '../components/onboarding/OnboardingWizard';
import { Button, Card, ErrorState, Icon, LoadingState } from '../components/ui';
import { useApp } from '../lib/appState';
import { clearFreshSignIn, markD2lConnected, shouldAskToConnect, skipUntilNextSignIn } from '../lib/connectD2l';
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
      <WelcomeHeader />
      {!ready || stateLoading ? (
        <LoadingState label="Getting setup ready…" rows={3} />
      ) : loadError ? (
        <ErrorState title="Your saved plan didn't load" message={loadError} onRetry={() => void reloadState()} />
      ) : askFirst ? (
        <Card
          title="First, connect D2L"
          description="Juggle reads your term, courses and due dates from D2L, so you don't type them in. Add Juggle for D2L to Chrome (about a minute, the video shows each click), then open D2L. Setup carries on by itself."
        >
          <ConnectD2lPanel
            onSnapshot={() => {
              markD2lConnected(scope);
              void track('get_started_done', { connected: true });
              setPast(true);
            }}
          >
            <Button
              variant="ghost"
              icon={<Icon name="arrow-right" size={16} />}
              onClick={() => {
                skipUntilNextSignIn(scope);
                void track('get_started_done', { connected: false });
                setPast(true);
              }}
            >
              Skip, I&apos;ll fill it in by hand
            </Button>
          </ConnectD2lPanel>
        </Card>
      ) : (
        <OnboardingWizard />
      )}
    </div>
  );
}
