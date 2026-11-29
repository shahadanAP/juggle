import { Fragment, useMemo } from 'react';
import { Navigate } from 'react-router-dom';
import { ErrorState, LoadingState } from '../components/ui';
import { HomeAtAGlance } from '../components/today/HomeAtAGlance';
import { TodayBoundary } from '../components/today/TodayBoundary';
import { TodayCard } from '../components/today/TodayCard';
import { weeksAhead } from '../components/radar/weeksAhead';
import { useApp, usePlanKey } from '../lib/appState';
import type { UserState } from '../types';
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
  return <HomePlan key={planKey} state={state} />;
}

function HomePlan({ state }: { state: UserState }) {
  // Share the forecast with the Home pace card and the week strip, so its workload calculation runs once.
  const weeks = useMemo(() => weeksAhead(state.input), [state.input]);
  return (
    <Fragment>
      <TodayBoundary>
        <TodayCard />
        <HomeAtAGlance input={state.input} schedule={state.schedule} weeks={weeks} />
      </TodayBoundary>
    </Fragment>
  );
}
