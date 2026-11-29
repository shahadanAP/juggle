import { useEffect } from 'react';
import { LogoMark } from '../components/brand/Logo';
import { OnboardingWizard } from '../components/onboarding/OnboardingWizard';
import { ErrorState, LoadingState } from '../components/ui';
import { useApp } from '../lib/appState';
import { clearFreshSignIn } from '../lib/connectD2l';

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
 * Onboarding `/start`: goals → courses → work → life → recruiting → Build my plan. Connecting D2L
 * happens in the Courses step; once D2L has been read, the term and courses come straight in and
 * that step drops out.
 */
export function Start() {
  const { ready, stateLoading, loadError, reloadState, mode } = useApp();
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
      ) : (
        <OnboardingWizard />
      )}
    </div>
  );
}
