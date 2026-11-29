import { Fragment } from 'react';
import { Navigate } from 'react-router-dom';
import { ErrorState, LoadingState } from '../components/ui';
import { TodayCard } from '../components/today/TodayCard';
import { useApp, usePlanKey } from '../lib/appState';
import { Landing } from './Landing';

/** `/`: the landing page when there's no plan, otherwise a summary. Details live on their own tabs. */
export function Home() {
  const { ready, stateLoading, loadError, reloadState, state, mode } = useApp();
  const planKey = usePlanKey();
  if (!ready || stateLoading) return <LoadingState label="Loading your plan…" rows={4} />;
  if (loadError) {
    return <ErrorState title="Your plan didn't load" message={loadError} onRetry={() => void reloadState()} />;
  }
  // Signed in with no plan yet (just signed up): straight to setup, which starts with connecting D2L.
  if (!state) return mode === 'signedIn' ? <Navigate to="/start" replace /> : <Landing />;
  return (
    <Fragment key={planKey}>
      <TodayCard />
    </Fragment>
  );
}
