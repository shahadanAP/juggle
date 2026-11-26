import { InterviewScreen } from '../components/interview/InterviewScreen';
import { PlanGate } from '../components/pipeline/PlanGate';
import { useApp } from '../lib/appState';

/** Mock interview `/interview?role=…&company=…` (Task 14, FR-09). The screen lives in src/components/interview/. */
export function Interview() {
  const { mode, user } = useApp();
  return (
    <PlanGate
      kicker="Mock interview"
      title="Practise your answers"
      icon="mic"
      loadingLabel="Loading your practice…"
      noPlanText="Set up your semester, or try the demo, to practise interview answers and plan time for it."
    >
      {/* A different account (or the demo) starts fresh, with its own scores. */}
      {(state) => <InterviewScreen key={mode === 'signedIn' ? user?.id : 'demo'} state={state} />}
    </PlanGate>
  );
}
