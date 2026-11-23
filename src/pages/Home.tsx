import { ErrorState, LoadingState } from '../components/ui';
import { useApp } from '../lib/appState';
import { Landing } from './Landing';
import { Radar } from './Radar';

/** `/`: the landing page when there's no plan, otherwise the Crunch Radar. */
export function Home() {
  const { ready, stateLoading, loadError, reloadState, state } = useApp();
  if (!ready || stateLoading) return <LoadingState label="Loading your plan…" rows={4} />;
  if (loadError) {
    return <ErrorState title="Your plan didn't load" message={loadError} onRetry={() => void reloadState()} />;
  }
  return state ? <Radar /> : <Landing />;
}
