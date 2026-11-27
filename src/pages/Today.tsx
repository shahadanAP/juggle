import { PlanGate } from '../components/pipeline/PlanGate';
import { DueToday } from '../components/today/DueToday';

/** `/today`: only today, what is due and what is on the plan. */
export function Today() {
  return (
    <PlanGate title="Today" icon="bell" noPlanText="Build a plan to see what's due today." loadingLabel="Loading today…">
      {(state) => <DueToday input={state.input} schedule={state.schedule} />}
    </PlanGate>
  );
}
