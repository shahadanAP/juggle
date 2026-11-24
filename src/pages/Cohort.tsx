import { useParams } from 'react-router-dom';
import { CohortScreen } from '../components/cohort/CohortScreen';
import { Button, ButtonLink, EmptyState, LoadingState } from '../components/ui';
import { useApp } from '../lib/appState';

/** `/cohort/:id`: the advisor's dashboard. Needs an account; nothing is loaded in the demo. */
export function Cohort() {
  const { id = '' } = useParams();
  const { ready, mode, user, exitDemo } = useApp();
  if (!ready) return <LoadingState label="Loading…" rows={2} />;
  if (mode === 'demo') {
    return (
      <EmptyState
        icon="users"
        title="Not part of the demo"
        description="The career-centre dashboard needs an advisor's account."
        action={
          <Button variant="secondary" onClick={exitDemo}>
            Exit demo
          </Button>
        }
      />
    );
  }
  if (mode !== 'signedIn' || !user) {
    return (
      <EmptyState
        icon="lock"
        title="Sign in to see this group"
        description="Only the advisor who created the group can open its dashboard."
        action={<ButtonLink to="/">Sign in</ButtonLink>}
      />
    );
  }
  return <CohortScreen key={`${user.id}:${id}`} id={id} />;
}
