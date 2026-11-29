import { useNavigate } from 'react-router-dom';
import { GetStarted } from '../components/onboarding/GetStarted';
import { PageHeader } from '../components/ui';
import { useApp } from '../lib/appState';
import { skipUntilNextSignIn } from '../lib/connectD2l';
import { track } from '../lib/store';

/** `/connect`: "First, connect D2L" for a student who already has a plan (from Home's reminder). */
export function Connect() {
  const navigate = useNavigate();
  const { mode, user } = useApp();
  const scope = mode === 'signedIn' ? (user?.id ?? null) : null;
  return (
    <div>
      <PageHeader title="Connect D2L" icon="link" lead="Add Juggle for D2L once. After that, Juggle reads new due dates, lectures and hand-ins whenever you open D2L." />
      <GetStarted
        doneLabel="Back to my plan"
        onDone={(connected) => {
          if (!connected) skipUntilNextSignIn(scope);
          void track('get_started_done', { connected, where: 'connect' });
          navigate('/');
        }}
      />
    </div>
  );
}
