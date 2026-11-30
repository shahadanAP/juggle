import { useMemo, useState } from 'react';
import { useApp } from '../../lib/appState';
import { formatHours, formatTime, nowIso } from '../../lib/format';
import { applyRoutine, readRoutine, type Routine } from '../../logic';
import type { PlannerInput, ScheduleResult, UserState, Weekday } from '../../types';
import { AnswerButtons } from '../flow/AnswerButtons';
import { QuestionCard } from '../flow/QuestionCard';
import { rebuildPlan } from '../pipeline/planRebuild';
import { Button } from '../ui';
import { slotInstance } from '../week/weekModel';

const DAY: Record<Weekday, string> = { MON: 'Mon', TUE: 'Tue', WED: 'Wed', THU: 'Thu', FRI: 'Fri', SAT: 'Sat', SUN: 'Sun' };
const unplaced = (s: ScheduleResult | null) => (s?.unplaced ?? []).reduce((sum, u) => sum + u.hours, 0);

interface Question {
  key: keyof Routine;
  ask: string;
  options: [Routine[keyof Routine], string][];
}

/** A few quick questions about real life, one at a time. The plan is rebuilt around the answers, and can be undone. */
export function RoutineCard({ state, applicationsOnly = false }: { state: UserState; applicationsOnly?: boolean }) {
  const { canUndo, updateInput, setSchedule } = useApp();
  const { input, schedule } = state;
  const [answers, setAnswers] = useState<Routine>(() => readRoutine(input));
  const [undo, setUndo] = useState<{ input: PlannerInput; schedule: ScheduleResult | null } | null>(null);
  const [touched, setTouched] = useState(false);
  const [now] = useState(nowIso);
  const [at, setAt] = useState(0);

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

  const questions: Question[] = applicationsOnly
    ? [{ key: 'applicationsPerWeek', ask: 'How many applications would you like to work on each week?', options: [[0, 'Not now'], [2, '2 a week'], [3, '3 a week'], [5, '5 a week']] }]
    : [
    { key: 'gymPerWeek', ask: 'Gym or sport?', options: [[0, 'Not now'], [2, '2 a week'], [3, '3 a week'], [4, '4 a week']] },
    ...(wanted > 0 ? [{ key: 'gymTime', ask: 'When do you like to train?', options: [['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Evening']] } satisfies Question] : []),
    { key: 'studyTime', ask: 'When do you study best?', options: [['morning', 'Mornings'], ['day', 'Daytime'], ['evening', 'Afternoons and evenings'], ['any', 'Any time']] },
    { key: 'applicationsPerWeek', ask: 'Internship applications?', options: [[0, 'Not now'], [2, '2 a week'], [3, '3 a week'], [5, '5 a week']] },
    ];
  const question = questions[at];
  const back = () => setAt(Math.max(0, at - 1));

  function revert() {
    if (!undo) return;
    updateInput(() => undo.input);
    setSchedule(undo.schedule);
    setAnswers(readRoutine(undo.input));
    setUndo(null);
    setAt(0);
  }

  return (
    <div className="space-y-3">
      {question ? (
        <QuestionCard
          step={question.key}
          done={at}
          total={questions.length}
          kicker="Your routine"
          question={question.ask}
          onBack={at > 0 ? back : undefined}
          onSkip={() => setAt(at + 1)}
          skipLabel="Next"
        >
          <AnswerButtons
            label={question.ask}
            options={question.options.map(([value, label]) => ({ value, label }))}
            value={answers[question.key]}
            onAnswer={(value) => {
              if (value !== answers[question.key]) {
                setAnswers((a) => ({ ...a, [question.key]: value }) as Routine);
                setTouched(true);
              }
              setAt(at + 1);
            }}
          />
        </QuestionCard>
      ) : (
        <QuestionCard
          step="result"
          done={questions.length}
          total={questions.length}
          kicker="Your routine"
          question={undo ? 'Your plan now fits your routine' : next ? 'Use this routine?' : 'Nothing to change'}
          onBack={back}
        >
          {wanted > 0 && gym.length > 0 ? (
            <p className="text-sm text-ink-soft">
              <span className="font-bold text-ink">Gym:</span> {gym.map((p) => `${DAY[p.day]} ${formatTime(slotInstance(p, '2026-01-05', input.profile.timezone).start, input.profile.timezone)}`).join(', ')}
              {gym.length < wanted ? ' (no other free hour at that time of day)' : ''}
            </p>
          ) : null}
          {answers.applicationsPerWeek === 0 && touched ? <p className="mt-2 text-sm text-ink-soft">No weekly recruiting time will be planned. Applications you added stay.</p> : null}
          {next ? (
            <>
              <p className="nums mt-3 text-ink">
                Work that doesn&apos;t fit yet: <span className="font-bold">{formatHours(unplaced(next.rebuilt.schedule))}</span>
                <span className="text-ink-muted"> (now {formatHours(unplaced(schedule))})</span>
              </p>
              <Button className="mt-4" onClick={apply} disabled={canUndo || next.rebuilt.stale}>
                Use this routine
              </Button>
            </>
          ) : null}
          {undo ? (
            <Button className="mt-4" variant="secondary" onClick={revert}>
              Undo
            </Button>
          ) : null}
        </QuestionCard>
      )}
    </div>
  );
}
