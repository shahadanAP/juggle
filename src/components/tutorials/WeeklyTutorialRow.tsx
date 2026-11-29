import { useState } from 'react';
import { useApp } from '../../lib/appState';
import { readLocal, writeLocal } from '../../lib/localData';
import { IconButton } from '../onboarding/cells';
import { Button, Icon } from '../ui';
import { TutorialVideo } from './TutorialVideo';
import { WEEKLY } from './tutorials';

const SEEN = 'today:weeklyTutorialSeen';

/**
 * Home, for a signed-in student until they dismiss it: one quiet line, "How a week with Juggle works",
 * that opens the one-minute video on using the extension week to week.
 */
export function WeeklyTutorialRow() {
  const { mode, user } = useApp();
  const scope = mode === 'signedIn' ? (user?.id ?? null) : null;
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  if (!scope || hidden || readLocal<boolean>(scope, SEEN, false)) return null;
  const dismiss = () => {
    writeLocal(scope, SEEN, true);
    setHidden(true);
  };
  return (
    <div className="rounded-card border border-line bg-paper-raised px-4 py-2 shadow-card">
      <div className="flex min-h-12 items-center gap-3">
        <Icon name="sparkle" size={18} className="shrink-0 text-brand-700" />
        <p className="min-w-0 flex-1 text-sm text-ink">How a week with Juggle works: what to do when new things come up on D2L.</p>
        {!open ? (
          <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
            Watch (1 min)
          </Button>
        ) : null}
        <IconButton label="Hide this" onClick={dismiss}>
          <Icon name="x" size={18} />
        </IconButton>
      </div>
      {open ? <TutorialVideo tutorial={WEEKLY} className="pb-3" /> : null}
    </div>
  );
}
