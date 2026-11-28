import { PlanGate } from '../components/pipeline/PlanGate';
import { ShiftCheckScreen } from '../components/shiftCheck/ShiftCheckScreen';

/** Shift check `/shift-check` (ROADMAP §1): can I take the shift my manager asked about? */
export function ShiftCheck() {
  return (
    <PlanGate
      kicker="Shift check"
      title="Can I take this shift?"
      icon="briefcase"
      loadingLabel="Loading your plan…"
      noPlanText="Set up your semester, or try the demo, to check a shift against your classes and study plan."
    >
      {(state) => <ShiftCheckScreen state={state} />}
    </PlanGate>
  );
}
