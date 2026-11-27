import { useApp } from '../lib/appState';
import { PlanGate } from '../components/pipeline/PlanGate';
import { DueToday } from '../components/today/DueToday';
import { TodaySkeleton } from '../components/today/TodaySkeleton';

/** `/today`: only today, what is due and what is on the plan. */
export function Today() {
  const { ready, stateLoading } = useApp();
  if (!ready || stateLoading) return <TodaySkeleton />;
  return (
    <PlanGate title="Today" icon="bell" noPlanText="Build a plan to see what's due today." loadingLabel="Loading today…">
      {(state) => <DueToday input={state.input} schedule={state.schedule} />}
    </PlanGate>
  );
}
