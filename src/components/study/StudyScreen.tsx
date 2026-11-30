import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApp } from '../../lib/appState';
import { nowIso } from '../../lib/format';
import { getStudyMethod, loadStudyMethod, setStudyMethod } from '../../lib/studyPrefs';
import { STUDY_RULES, type StudyMethodId } from '../../logic';
import type { ScheduleResult, UserState } from '../../types';
import { PlanChangeNotice } from '../pipeline/PlanGate';
import { rebuildPlan } from '../pipeline/planRebuild';
import { Banner, Button, ButtonLink, Card, PageHeader } from '../ui';
import { tzOf } from '../week/weekModel';
import { MethodPicker } from './MethodPicker';
import { MethodPreview } from './MethodPreview';
import { methodInfo } from './methods';
import { RoutineCard } from './RoutineCard';
import { TemplatesCard } from './TemplatesCard';
import { weekShape } from './shape';

/** Choose a study method, see what it does to the week, and use it. Always undoable. */
export function StudyScreen({ state }: { state: UserState }) {
  const { mode, user, canUndo, setSchedule } = useApp();
  const { input, schedule } = state;
  const tz = tzOf(input);
  const scope = mode === 'signedIn' ? (user?.id ?? null) : null;
  const [searchParams] = useSearchParams();
  const [current, setCurrent] = useState<StudyMethodId>(getStudyMethod);
  const [chosen, setChosen] = useState<StudyMethodId>(current);
  const [undo, setUndo] = useState<{ method: StudyMethodId; schedule: ScheduleResult } | null>(null);
  const [now] = useState(nowIso);
  const [view, setView] = useState<'method' | 'templates' | 'routine'>('method');
  const doneRef = useRef<HTMLDivElement>(null);
  // "Use …" goes away once the method is in use: move focus to the confirmation (with its Undo).
  const undoKey = undo ? undo.method : null;
  useEffect(() => {
    if (undoKey) doneRef.current?.focus();
  }, [undoKey]);

  // The preference is loaded when the active account changes. Keep this screen in sync too,
  // including when it stays mounted while the user switches between demo and account mode.
  useEffect(() => {
    loadStudyMethod(scope);
    const method = getStudyMethod();
    setCurrent(method);
    setChosen(method);
    setUndo(null);
  }, [scope]);

  useEffect(() => {
    if (searchParams.get('view') === 'routine') setView('routine');
  }, [searchParams]);

  // The plan as the chosen method would lay it out: everything not pinned, done or started is replanned.
  const preview = useMemo(
    () => (schedule && chosen !== current ? rebuildPlan(input, schedule, now, { release: (b) => !b.pinned, method: STUDY_RULES[chosen] }) : null),
    [input, schedule, now, chosen, current],
  );
  const shown = preview?.schedule ?? schedule;

  function apply() {
    if (!schedule || !preview?.schedule) return;
    setUndo({ method: current, schedule });
    setStudyMethod(chosen, scope);
    setSchedule(preview.schedule);
    setCurrent(chosen);
  }

  function revert() {
    if (!undo) return;
    setStudyMethod(undo.method, scope);
    setSchedule(undo.schedule);
    setCurrent(undo.method);
    setChosen(undo.method);
    setUndo(null);
    // The Undo button goes away with the banner: put focus on the method that is back in use.
    const method = undo.method;
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-method="${method}"]`)?.focus());
  }

  return (
    <div className="space-y-4">
      <PageHeader kicker="Study style" title="Study your way" className="mb-0" />
      <div role="group" aria-label="What to set up" className="mx-auto flex w-fit rounded-full bg-paper-sunk p-1">
        {(
          [
            ['method', 'Study method'],
            ['templates', 'Templates'],
            ['routine', 'My routine'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            onClick={() => setView(id)}
            className={`min-h-10 rounded-full px-4 text-sm font-semibold ${view === id ? 'bg-brand-700 text-white' : 'text-ink-soft hover:text-ink'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <PlanChangeNotice />
      {view === 'routine' ? <RoutineCard state={state} applicationsOnly={searchParams.get('view') === 'routine'} /> : null}
      {view === 'templates' ? (
        <TemplatesCard
          state={state}
          scope={scope}
          onMethod={(id) => {
            setCurrent(id);
            setChosen(id);
          }}
        />
      ) : null}
      {view === 'method' ? (
        <>
          {undo ? (
            <div ref={doneRef} tabIndex={-1} className="rounded-control focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700">
              <Banner tone="success" title={`Your plan now uses ${methodInfo(current).name}`} action={<Button size="sm" variant="secondary" onClick={revert}>Undo</Button>}>
                Pinned, started and finished sessions didn&apos;t move.
              </Banner>
            </div>
          ) : null}
          <MethodPicker chosen={chosen} current={current} onChoose={setChosen} />
          {schedule && shown ? (
            <Card title={chosen === current ? 'Your next 7 days' : `Your next 7 days with ${methodInfo(chosen).name}`}>
              <MethodPreview next={weekShape(shown, now, tz)} now={chosen !== current ? weekShape(schedule, now, tz) : undefined} tz={tz} />
              {preview?.stale ? <p className="mt-3 text-sm text-ink-soft">Planning isn&apos;t available right now, so nothing would change.</p> : null}
              <div className="mt-4 flex flex-wrap gap-2">
                {chosen !== current ? (
                  <Button onClick={apply} disabled={canUndo || !preview?.schedule || preview.stale}>Use {methodInfo(chosen).name}</Button>
                ) : null}
                {shown.unplaced.length ? null : <ButtonLink to="/week" variant="secondary">See your week</ButtonLink>}
              </div>
            </Card>
          ) : (
            <Banner tone="info" title="No study plan yet">Open your week once so Juggle can plan it, then come back.</Banner>
          )}
        </>
      ) : null}
    </div>
  );
}
