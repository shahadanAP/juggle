import { WeekScreen } from '../components/week';
import { ButtonLink, EmptyState, ErrorState, LoadingState, PageHeader } from '../components/ui';
import { useApp, usePlanKey } from '../lib/appState';

/** This week `/week` (Phase 1 Tasks 4–5). The screen lives in src/components/week/. */
export function Week() {
  const { ready, stateLoading, loadError, reloadState, state } = useApp();
  const planKey = usePlanKey();
  if (!ready || stateLoading) return <LoadingState label="Loading your week…" />;
  if (loadError) return <ErrorState title="Your week didn't load" message={loadError} onRetry={() => void reloadState()} />;

  if (!state) {
    return (
      <div className="animate-rise">
        <PageHeader kicker="This week" title="Your week" />
        <EmptyState
          title="No plan yet"
          description="Set up your semester, or try the demo, to see your study blocks, classes and shifts for the week."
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

  return <WeekScreen key={planKey} state={state} />;
}
