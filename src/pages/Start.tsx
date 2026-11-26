import { LogoMark } from '../components/brand/Logo';
import { OnboardingWizard } from '../components/onboarding/OnboardingWizard';
import { ErrorState, LoadingState } from '../components/ui';
import { useApp } from '../lib/appState';

/** The welcome at the top of setup: a pen-blue band with the juggling logo. */
function WelcomeHeader() {
  return (
    <header className="planner-grid animate-rise mb-8 overflow-hidden rounded-panel bg-brand-700 px-5 py-6 text-white shadow-float sm:px-8 sm:py-8">
      <div className="flex items-start gap-4 sm:items-center sm:gap-5">
        <span className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/20 sm:h-16 sm:w-16">
          <LogoMark size={38} tone="onBrand" animated />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-brand-100">Set up</p>
          <h1 className="mt-0.5 font-display text-[32px] leading-[1.05] font-bold tracking-[-0.02em] text-white sm:text-[40px]">Build your plan</h1>
          <p className="mt-2 max-w-prose text-brand-100">
            Goals, courses, work, life and recruiting. About 10 minutes, and your answers are kept as you go.
          </p>
        </div>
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
