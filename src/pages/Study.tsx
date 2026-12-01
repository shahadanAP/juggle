import { PlanGate } from '../components/pipeline/PlanGate';
import { PaidOnly } from '../components/plan/PaidOnly';
import { StudyScreen } from '../components/study/StudyScreen';

/** `/study`: choose a study method and shape the plan around it. */
export function Study() {
  return (
    <PlanGate title="Study style" icon="sparkle" noPlanText="Build a plan, then choose how you like to study." loadingLabel="Loading your study style…">
      {(state) => (
        <PaidOnly title="Study style" text="Pick how you study, and see how much to study each day and why. Your plan is arranged to match.">
          <StudyScreen state={state} />
        </PaidOnly>
      )}
    </PlanGate>
  );
}
