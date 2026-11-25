import { OnboardingWizard } from '../components/onboarding/OnboardingWizard';
import { ErrorState, LoadingState, PageHeader } from '../components/ui';
import { useApp } from '../lib/appState';

/** Onboarding `/start` (Task 2): goals → courses → work → life → recruiting → Build my plan. */
export function Start() {
  const { ready, stateLoading, loadError, reloadState } = useApp();

  return (
    <div className="animate-rise">
      <PageHeader kicker="Set up" title="Build your plan" lead="Goals, courses, work, life and recruiting. About 10 minutes, and your answers are kept as you go." />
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
