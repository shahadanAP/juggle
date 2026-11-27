import { PlanGate } from '../components/pipeline/PlanGate';
import { StudyScreen } from '../components/study/StudyScreen';

/** `/study`: choose a study method and shape the plan around it. */
export function Study() {
  return (
    <PlanGate title="Study style" icon="sparkle" noPlanText="Build a plan, then choose how you like to study." loadingLabel="Loading your study style…">
      {(state) => <StudyScreen state={state} />}
    </PlanGate>
  );
}
