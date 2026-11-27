import { useMemo, useState } from 'react';
import { useApp } from '../../lib/appState';
import { formatHours, formatTime, nowIso } from '../../lib/format';
import { applyRoutine, readRoutine, type Routine } from '../../logic';
import type { PlannerInput, ScheduleResult, UserState, Weekday } from '../../types';
import { rebuildPlan } from '../pipeline/planRebuild';
import { Banner, Button, Card } from '../ui';
import { slotInstance } from '../week/weekModel';
import { ChipQuestion } from './ChipQuestion';

const DAY: Record<Weekday, string> = { MON: 'Mon', TUE: 'Tue', WED: 'Wed', THU: 'Thu', FRI: 'Fri', SAT: 'Sat', SUN: 'Sun' };
const unplaced = (s: ScheduleResult | null) => (s?.unplaced ?? []).reduce((sum, u) => sum + u.hours, 0);

/** Three quick questions about real life. The plan is rebuilt around the answers, and can be undone. */
export function RoutineCard({ state }: { state: UserState }) {
  const { canUndo, updateInput, setSchedule } = useApp();
  const { input, schedule } = state;
  const [answers, setAnswers] = useState<Routine>(() => readRoutine(input));
  const [undo, setUndo] = useState<{ input: PlannerInput; schedule: ScheduleResult | null } | null>(null);
  const [touched, setTouched] = useState(false);
  const [now] = useState(nowIso);
  const set = <K extends keyof Routine>(key: K) => (value: Routine[K]) => {
    setAnswers((a) => ({ ...a, [key]: value }));
    setTouched(true);
  };

  const next = useMemo(() => {
    if (!touched) return null;
    const changed = applyRoutine(input, answers);
    return { input: changed, rebuilt: rebuildPlan(changed, schedule, now, { release: (b) => !b.pinned }) };
  }, [touched, input, answers, schedule, now]);
  const gym = (next?.input ?? input).protectedBlocks.filter((p) => p.label === 'Gym');
  const wanted = answers.gymPerWeek;

  function apply() {
    if (!next) return;
    setUndo({ input, schedule });
    updateInput(() => next.input);
    setSchedule(next.rebuilt.schedule);
    setTouched(false);
  }

  return (
    <Card title="Your routine">
      <div className="space-y-5">
        <ChipQuestion question="Gym or sport?" value={answers.gymPerWeek} onChange={set('gymPerWeek')} options={[[0, 'Not now'], [2, '2 a week'], [3, '3 a week'], [4, '4 a week']]} />
        {wanted > 0 ? (
          <ChipQuestion question="When do you like to train?" value={answers.gymTime} onChange={set('gymTime')} options={[['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Evening']]} />
        ) : null}
        <ChipQuestion question="When do you study best?" value={answers.studyTime} onChange={set('studyTime')} options={[['morning', 'Mornings'], ['day', 'Daytime'], ['evening', 'Afternoons and evenings'], ['any', 'Any time']]} />
        <ChipQuestion question="Looking for an internship?" value={answers.applicationsPerWeek} onChange={set('applicationsPerWeek')} options={[[0, 'Not now'], [2, '2 applications a week'], [3, '3 a week'], [5, '5 a week']]} />
      </div>

      {wanted > 0 && gym.length > 0 ? (
        <p className="mt-4 text-sm text-ink-soft">
          <span className="font-bold text-ink">Gym:</span> {gym.map((p) => `${DAY[p.day]} ${formatTime(slotInstance(p, '2026-01-05', input.profile.timezone).start, input.profile.timezone)}`).join(', ')}
          {gym.length < wanted ? ' (no other free hour at that time of day)' : ''}
        </p>
      ) : null}
      {answers.applicationsPerWeek === 0 && touched ? <p className="mt-2 text-sm text-ink-soft">No weekly recruiting time will be planned. Applications you added stay.</p> : null}
      {next ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-control bg-brand-50 p-3">
          <p className="nums flex-1 text-sm text-ink">
            Work that doesn&apos;t fit yet: <span className="font-bold">{formatHours(unplaced(next.rebuilt.schedule))}</span>
            <span className="text-ink-muted"> (now {formatHours(unplaced(schedule))})</span>
          </p>
          <Button size="sm" onClick={apply} disabled={canUndo || next.rebuilt.stale}>Use this routine</Button>
        </div>
      ) : null}
      {undo ? (
        <Banner
          tone="success"
          className="mt-4"
          title="Your plan now fits your routine"
          action={
            <Button size="sm" variant="secondary" onClick={() => { updateInput(() => undo.input); setSchedule(undo.schedule); setAnswers(readRoutine(undo.input)); setUndo(null); }}>
              Undo
            </Button>
          }
        />
      ) : null}
    </Card>
  );
}
