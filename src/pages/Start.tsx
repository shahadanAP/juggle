import { LogoMark } from '../components/brand/Logo';
import { OnboardingWizard } from '../components/onboarding/OnboardingWizard';
import { ErrorState, LoadingState } from '../components/ui';
import { useApp } from '../lib/appState';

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

/** Onboarding `/start` (Task 2): goals → courses → work → life → recruiting → Build my plan. */
export function Start() {
  const { ready, stateLoading, loadError, reloadState } = useApp();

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
