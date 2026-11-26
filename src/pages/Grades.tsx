import { GradesScreen } from '../components/grades/GradesScreen';
import { PlanGate } from '../components/pipeline/PlanGate';

/** Grades `/grades` (Task 12, FR-13). The screen lives in src/components/grades/. */
export function Grades() {
  return (
    <PlanGate
      kicker="Grades"
      title="Where each course stands"
      icon="chart"
      loadingLabel="Loading your courses…"
      noPlanText="Set up your semester, or try the demo, to enter marks and see what each target needs."
    >
      {(state) => <GradesScreen state={state} />}
    </PlanGate>
  );
}
