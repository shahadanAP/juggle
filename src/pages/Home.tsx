import { Fragment } from 'react';
import { ErrorState, LoadingState } from '../components/ui';
import { SundayReviewLink } from '../components/review/SundayReviewLink';
import { TodayCard } from '../components/today/TodayCard';
import { useApp, usePlanKey } from '../lib/appState';
import { Landing } from './Landing';

/** `/`: the landing page when there's no plan, otherwise today at a glance. The full radar is `/radar`. */
export function Home() {
  const { ready, stateLoading, loadError, reloadState, state } = useApp();
  const planKey = usePlanKey();
  if (!ready || stateLoading) return <LoadingState label="Loading your plan…" rows={4} />;
  if (loadError) {
    return <ErrorState title="Your plan didn't load" message={loadError} onRetry={() => void reloadState()} />;
  }
  if (!state) return <Landing />;
  return (
    <Fragment key={planKey}>
      <TodayCard />
      <SundayReviewLink />
    </Fragment>
  );
}
