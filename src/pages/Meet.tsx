import { PlanGate } from '../components/pipeline/PlanGate';
import { MeetScreen } from '../components/meet/MeetScreen';

/** `/meet`: share when you are free, and find a time for a group project. */
export function Meet() {
  return (
    <PlanGate title="Find a time to meet" icon="users" noPlanText="Build a plan first, so Juggle knows when you are free." loadingLabel="Loading…">
      {(state) => <MeetScreen state={state} />}
    </PlanGate>
  );
}
