import { MessageScreen } from '../components/message/MessageScreen';
import { PlanGate } from '../components/pipeline/PlanGate';

/** Message your manager `/message?week=YYYY-MM-DD` (Task 13, FR-15). The screen lives in src/components/message/. */
export function Message() {
  return (
    <PlanGate
      kicker="Message your manager"
      title="Ask about a shift"
      icon="message"
      loadingLabel="Loading your shifts…"
      noPlanText="Set up your semester, or try the demo, to draft a message about one of your shifts."
    >
      {(state) => <MessageScreen state={state} />}
    </PlanGate>
  );
}
