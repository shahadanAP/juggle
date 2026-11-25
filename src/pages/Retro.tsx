import { RetroScreen } from '../components/retro/RetroScreen';
import { ButtonLink, EmptyState, ErrorState, LoadingState, PageHeader } from '../components/ui';
import { useApp } from '../lib/appState';

/** Semester look-back `/retro` (Task 19). The screen lives in src/components/retro/. */
export function Retro() {
  const { ready, stateLoading, loadError, reloadState, state } = useApp();
  if (!ready || stateLoading) return <LoadingState label="Loading your look-back…" />;
  if (loadError) return <ErrorState title="Your look-back didn't load" message={loadError} onRetry={() => void reloadState()} />;

  if (!state) {
    return (
      <div className="animate-rise">
        <PageHeader kicker="Semester look-back" title="Your term so far" />
        <EmptyState
          title="No plan yet"
          description="Set up your semester, or try the demo. Your hours and goals show up here as the term goes on."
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

  return <RetroScreen state={state} />;
}
