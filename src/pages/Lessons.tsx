import { LessonsScreen } from '../components/lessons/LessonsScreen';
import { PlanGate } from '../components/pipeline/PlanGate';

/** `/lessons`: lecture PDFs in the plan, each with how hard it is and its study plan. */
export function Lessons() {
  return (
    <PlanGate title="Lessons" icon="book" noPlanText="Build a plan, then add your lectures to it." loadingLabel="Loading your lessons…">
      {(state) => <LessonsScreen state={state} />}
    </PlanGate>
  );
}
