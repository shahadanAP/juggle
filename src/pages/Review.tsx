import { ReviewScreen } from '../components/review/ReviewScreen';
import { ButtonLink, EmptyState, ErrorState, LoadingState, PageHeader } from '../components/ui';
import { useApp, usePlanKey } from '../lib/appState';

/** Weekly review `/review` (Task 9). The screen lives in src/components/review/. */
export function Review() {
  const { ready, stateLoading, loadError, reloadState, state } = useApp();
  const planKey = usePlanKey();
  if (!ready || stateLoading) return <LoadingState label="Loading your review…" />;
  if (loadError) return <ErrorState title="Your review didn't load" message={loadError} onRetry={() => void reloadState()} />;

  if (!state) {
    return (
      <div className="animate-rise">
        <PageHeader kicker="Weekly review" title="How did the week go?" />
        <EmptyState
          title="No plan yet"
          description="Set up your semester, or try the demo, to review your weeks here."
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

  return <ReviewScreen key={planKey} state={state} />;
}
