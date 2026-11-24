import { WhatIfScreen } from '../components/whatif/WhatIfScreen';
import { ButtonLink, EmptyState, ErrorState, LoadingState, PageHeader } from '../components/ui';
import { useApp, usePlanKey } from '../lib/appState';

/** What-if `/what-if` (Task 10). The screen lives in src/components/whatif/. */
export function WhatIf() {
  const { ready, stateLoading, loadError, reloadState, state } = useApp();
  const planKey = usePlanKey();
  if (!ready || stateLoading) return <LoadingState label="Loading your plan…" />;
  if (loadError) return <ErrorState title="Your plan didn't load" message={loadError} onRetry={() => void reloadState()} />;

  if (!state) {
    return (
      <div className="animate-rise">
        <PageHeader kicker="What if" title="Try a change first" />
        <EmptyState
          icon="compare"
          title="No plan yet"
          description="Set up your semester, or try the demo, to see what a change would do to your weeks."
          action={
            <>
              <ButtonLink to="/start">Build my plan</ButtonLink>
              <ButtonLink to="/" variant="secondary">
                Try the demo
              </ButtonLink>
            </>
          }
        />
      </div>
    );
  }

  return <WhatIfScreen key={planKey} state={state} />;
}
