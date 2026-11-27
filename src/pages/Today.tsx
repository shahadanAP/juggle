import { PlanGate } from '../components/pipeline/PlanGate';
import { DueToday } from '../components/today/DueToday';

/** `/today`: what is due today, and what comes after it. */
export function Today() {
  return (
    <PlanGate title="Today" icon="bell" noPlanText="Build a plan to see what's due today." loadingLabel="Loading today…">
      {(state) => <DueToday input={state.input} />}
    </PlanGate>
  );
}
