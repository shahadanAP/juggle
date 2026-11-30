import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../lib/appState';
import { getExtensionStatus } from '../../lib/d2l/extension';
import type { D2lSnapshot, UserState } from '../../types';
import { d2lMarks, newMarks } from '../grades/marksModel';
import { readMarksSeen } from '../grades/marksSeen';
import { plural } from '../imports/rows';
import { ButtonLink, Icon } from '../ui';
import { tzOf } from '../week/weekModel';

/** Home: one quiet line when D2L has marks the plan doesn't. Only with reading marks turned on. */
export function D2lMarksRow({ state }: { state: UserState }) {
  const { mode, user } = useApp();
  const scope = mode === 'signedIn' ? (user?.id ?? null) : null;
  const [snapshot, setSnapshot] = useState<D2lSnapshot | null>(null);

  useEffect(() => {
    if (!scope) return;
    let live = true;
    void getExtensionStatus().then((s) => {
      if (live) setSnapshot(s?.marks && s.snapshot?.grades ? s.snapshot : null);
    });
    return () => {
      live = false;
    };
  }, [scope]);

  const count = useMemo(() => (snapshot && scope ? newMarks(d2lMarks(snapshot, state.input, tzOf(state.input)), readMarksSeen(scope)).length : 0), [snapshot, scope, state.input]);
  if (count === 0) return null;
  return (
    <div className="flex min-h-12 items-center gap-3 rounded-card border border-line bg-paper-raised px-4 py-2 shadow-card">
      <Icon name="chart" size={18} className="shrink-0 text-brand-700" />
      <p className="min-w-0 flex-1 text-sm text-ink">From D2L: {plural(count, 'new mark')}.</p>
      <ButtonLink to="/courses" size="sm" variant="secondary">
        Review
      </ButtonLink>
    </div>
  );
}
