import { useEffect, useState } from 'react';
import { useApp } from '../../lib/appState';
import { markD2lConnected, shouldAskToConnect, skipUntilNextSignIn } from '../../lib/connectD2l';
import { getExtensionStatus } from '../../lib/d2l/extension';
import { Button, ButtonLink, Icon } from '../ui';

/**
 * Home, for a signed-in student who hasn't connected D2L yet: asked on every sign-in until they do.
 * "Not now" lasts until the next sign-in. If the extension has already read D2L here, it's noted
 * and the row never shows.
 */
export function ConnectD2lRow() {
  const { mode, user } = useApp();
  const scope = mode === 'signedIn' ? (user?.id ?? null) : null;
  const [hidden, setHidden] = useState(false);
  const [checked, setChecked] = useState(false);
  const ask = shouldAskToConnect(scope);

  useEffect(() => {
    if (!ask) return;
    let live = true;
    void getExtensionStatus().then((s) => {
      if (!live) return;
      if (s?.snapshot) {
        markD2lConnected(scope);
        setHidden(true);
      }
      setChecked(true);
    });
    return () => {
      live = false;
    };
  }, [ask, scope]);

  if (!ask || hidden || !checked) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-card border-2 border-brand-200 bg-brand-50 px-4 py-3 shadow-card">
      <Icon name="link" size={20} className="shrink-0 text-brand-700" />
      <p className="min-w-48 flex-1 text-sm text-ink">
        <span className="font-semibold">Connect D2L</span> so Juggle keeps your due dates, lectures and hand-ins up to date. It takes 2 minutes.
      </p>
      <ButtonLink to="/connect" size="sm">
        Connect D2L
      </ButtonLink>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          skipUntilNextSignIn(scope);
          setHidden(true);
        }}
      >
        Not now
      </Button>
    </div>
  );
}
