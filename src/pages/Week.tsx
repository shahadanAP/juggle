import { ButtonLink, Card, EmptyState, ErrorState, LoadingState, PageHeader } from '../components/ui';
import { useApp } from '../lib/appState';

/**
 * This week `/week` (Phase 1 Tasks 4–5). PLACEHOLDER: the week agent replaces this file,
 * with components in src/components/week/.
 */
export function Week() {
  const { ready, stateLoading, loadError, reloadState, state } = useApp();
  if (!ready || stateLoading) return <LoadingState label="Loading your week…" />;
  if (loadError) return <ErrorState title="Your week didn't load" message={loadError} onRetry={() => void reloadState()} />;

  return (
    <div className="animate-rise">
      <PageHeader kicker="This week" title="Your week" />
      {state ? (
        <Card title="Coming soon" description="Your study blocks, classes, shifts and protected time will show here." />
      ) : (
        <EmptyState
          title="No plan yet"
          description="Set up your semester or try the demo to see a planned week."
          action={
            <>
              <ButtonLink to="/start">Build my plan</ButtonLink>
              <ButtonLink to="/" variant="secondary">
                Try the demo
              </ButtonLink>
            </>
          }
        />
      )}
    </div>
  );
}
