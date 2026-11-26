import { PipelineBoard } from '../components/pipeline/PipelineBoard';
import { PlanGate } from '../components/pipeline/PlanGate';

/** Pipeline `/pipeline` (Task 11, FR-12). The board lives in src/components/pipeline/. */
export function Pipeline() {
  return (
    <PlanGate
      kicker="Pipeline"
      title="Your applications"
      icon="briefcase"
      loadingLabel="Loading your applications…"
      noPlanText="Set up your semester, or try the demo, to track your applications next to your classes and shifts."
    >
      {(state) => <PipelineBoard state={state} />}
    </PlanGate>
  );
}
