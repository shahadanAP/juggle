import { LogoMark } from '../components/brand/Logo';
import { OnboardingWizard } from '../components/onboarding/OnboardingWizard';
import { ErrorState, LoadingState } from '../components/ui';
import { useApp } from '../lib/appState';

/** The welcome at the top of setup: a pen-blue band with the juggling logo. */
function WelcomeHeader() {
  return (
    <header className="animate-rise mb-8 overflow-hidden rounded-panel bg-brand-700 px-5 py-7 text-white shadow-float sm:px-8 sm:py-9">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="meta text-brand-200">Set up</p>
          <h1 className="mt-2 font-display text-[36px] leading-[1.02] font-black tracking-[-0.035em] text-white sm:text-[52px]">Build your plan</h1>
          <p className="mt-3 max-w-prose text-lg text-brand-100">
            Goals, courses, work, life and recruiting. About 10 minutes, and your answers are kept as you go.
          </p>
        </div>
        <LogoMark size={48} tone="onBrand" animated className="hidden shrink-0 sm:block" />
      </div>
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
