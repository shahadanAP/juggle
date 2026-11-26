import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useApp } from '../../lib/appState';
import { keepCarried } from '../../lib/carry';
import { buildPlanSchedule, isNotImplemented, updatePace } from '../../lib/engine';
import { formatDate, formatHours, formatTimeRange, formatWeekLabel, nowIso, todayIso, weekStartOf } from '../../lib/format';
import { track } from '../../lib/store';
import type { ISODate, PlanBlock, PlannerInput, ScheduleResult, UserState, WeeklyReview } from '../../types';
import { Celebrate } from '../motion';
import { Banner, Button, ButtonLink, Card, EmptyState, ErrorState, Icon, PageHeader, Select, TextInput } from '../ui';
import { COURSE_CLASSES, courseColor, courseIdForTask } from '../../lib/courseColor';
import { ChoiceRow, type ChoiceRowProps } from '../today/ChoiceRow';
import { DiffList } from '../week/DiffList';
import { tzOf, weekNumberOf } from '../week/weekModel';
import { diffLines } from '../week/weekText';
import {
  PACE_LABEL,
  answeredHours,
  blocksInWeek,
  buildReview,
  countsHours,
  defaultReviewWeek,
  isSunday,
  keepsLocked,
  lockedForPace,
  markDone,
  paceChanges,
  paceWords,
  parseHours,
  prefillAnswers,
  reviewFor,
  reviewableWeeks,
  scheduleDiff,
  taskGroups,
  type ReviewAnswer,
  type TaskGroup,
} from './reviewModel';
import { rememberReview, savedReviewFor, type SavedReview } from './reviewUndo';

const OPTIONS: ChoiceRowProps<ReviewAnswer>['options'] = [
  { value: 'done', label: 'Done', icon: 'check-circle', tone: 'ok' },
  { value: 'partial', label: 'Partial', icon: 'tight', tone: 'tight' },
  { value: 'skipped', label: 'Skipped', icon: 'arrow-right', tone: 'neutral' },
];
const ANSWER_WORD: Record<ReviewAnswer, string> = { done: 'Done', partial: 'Partial', skipped: 'Skipped' };

const HEADER = (
  <PageHeader
    kicker="Weekly review"
    icon="check-circle"
    title="How did the week go?"
    lead="Tick off what happened and note the hours. Juggle uses it to make the next weeks' estimates fit you better."
  />
);

/** Weekly review + learned pace (`/review`, FR-10). Expects a plan; the page handles loading and "no plan yet". */
export function ReviewScreen({ state }: { state: UserState }) {
  const { updateState } = useApp();
  const { input, schedule } = state;
  const tz = tzOf(input);
  const today = todayIso(tz);
  const weeks = reviewableWeeks(input, schedule, today);
  const [picked, setPicked] = useState<ISODate | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const weekStart =
    picked && weeks.includes(picked) ? picked : defaultReviewWeek(weeks, today, (w) => reviewFor(input, w) !== null);

  if (!schedule || !weekStart) {
    return (
      <div>
        {HEADER}
        <EmptyState
          title="Nothing to review yet"
          description="Once you've had some study blocks in your plan, you can look back on the week here."
          action={<ButtonLink to="/week">Go to This week</ButtonLink>}
        />
      </div>
    );
  }

  const review = reviewFor(input, weekStart);
  const saved = savedReviewFor(state, weekStart);

  function undo(entry: SavedReview) {
    updateState((s) => ({ ...s, ...entry.before }));
    setNotice('Review undone. Your estimates and plan are back to how they were.');
  }

  return (
    <div className="space-y-6">
      {HEADER}
      <Select
        label="Week to review"
        value={weekStart}
        containerClassName="max-w-sm"
        options={weeks.map((w) => ({
          value: w,
          label: `${formatWeekLabel(weekNumberOf(input, w), w)}${reviewFor(input, w) ? ' (reviewed)' : ''}`,
        }))}
        onChange={(e) => {
          setPicked(e.target.value);
          setNotice(null);
        }}
      />
      {notice ? (
        <Banner tone="info" onDismiss={() => setNotice(null)}>
          {notice}
        </Banner>
      ) : null}
      {review ? (
        <>
          {saved ? <SavedCard saved={saved} input={input} onUndo={() => undo(saved)} /> : null}
          <ReviewedCard review={review} blocks={blocksInWeek(schedule, weekStart, tz)} tz={tz} justSaved={!!saved} />
        </>
      ) : (
        <ReviewForm
          key={weekStart}
          state={state}
          schedule={schedule}
          weekStart={weekStart}
          today={today}
          onSaved={() => {
            // Stay on this week even if the default would now be another one.
            setPicked(weekStart);
            setNotice(null);
          }}
        />
      )}
    </div>
  );
}

// ---------- the checklist ----------

function ReviewForm({
  state,
  schedule,
  weekStart,
  today,
  onSaved,
}: {
  state: UserState;
  schedule: ScheduleResult;
  weekStart: ISODate;
  today: ISODate;
  onSaved: () => void;
}) {
  const { updateState } = useApp();
  const { input } = state;
  const tz = tzOf(input);
  const blocks = useMemo(() => blocksInWeek(schedule, weekStart, tz), [schedule, weekStart, tz]);
  const groups = useMemo(() => taskGroups(blocks), [blocks]);
  const [answers, setAnswers] = useState<Record<string, ReviewAnswer | undefined>>(() => prefillAnswers(input, blocks));
  /** Only what the student typed; until then a task's hours follow its done and partial blocks. */
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);

  const thisWeek = weekStart === weekStartOf(today, tz);
  const answeredCount = blocks.filter((b) => answers[b.id]).length;
  const hoursFor = (g: TaskGroup) => typed[g.taskId] ?? String(Math.round((countsHours(g, answers) ? answeredHours(g, answers) : g.plannedH) * 10) / 10);
  const hours = Object.fromEntries(groups.map((g) => [g.taskId, hoursFor(g)]));
  const badHours = (g: TaskGroup) => countsHours(g, answers) && parseHours(hoursFor(g)) === null;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (answeredCount === 0 || groups.some(badHours)) {
      setTried(true);
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    const review = buildReview(weekStart, groups, answers, hours);
    try {
      const saved = saveReview(state, schedule, review);
      rememberReview(saved.input, saved.entry);
      // A change still waiting on This week is kept (Undo here brings it back, exactly).
      updateState((s) => ({ ...s, input: saved.input, schedule: saved.entry.schedule, lastRebalance: null }));
      void track('weekly_review_saved', { blocks: answeredCount, changed: saved.entry.changes.length });
      onSaved();
    } catch (err) {
      setError(
        isNotImplemented(err)
          ? "Learning from reviews isn't available in this version yet. Your answers are still here."
          : "Juggle couldn't save this review. Your answers are still here, so you can try again.",
      );
    }
  }

  return (
    <form ref={form} onSubmit={submit} noValidate className="space-y-4">
      {thisWeek && !isSunday(today) ? (
        <Banner tone="info">This week isn&apos;t over yet. Each week can be reviewed once, so Sunday is usually a better time.</Banner>
      ) : null}
      {state.lastRebalance ? (
        <p className="text-sm text-ink-soft">A plan change is waiting for your OK on This week. Saving a review keeps that change.</p>
      ) : null}
      <ReviewProgress answered={answeredCount} total={blocks.length} />

      {groups.map((g) => {
        const counted = countsHours(g, answers);
        const courseId = courseIdForTask(g.taskId, input.courses);
        const course = courseId ? input.courses.find((c) => c.id === courseId) : undefined;
        const cls = course ? COURSE_CLASSES[courseColor(course.id, input.courses)] : null;
        return (
          <Card
            key={g.taskId}
            title={g.title}
            className={`border-l-4 ${cls ? cls.stripe : 'border-l-brand-700'}`}
            actions={
              course && cls ? (
                <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${cls.chip}`}>{course.code}</span>
              ) : undefined
            }
          >
            <div className="space-y-4">
              {g.blocks.map((b) => (
                <ChoiceRow
                  key={b.id}
                  legend={
                    <>
                      <span className="sr-only">{g.title}, </span>
                      <span className="nums">
                        {formatDate(b.start, tz)}, {formatTimeRange(b.start, b.end, tz)}
                      </span>
                    </>
                  }
                  options={OPTIONS}
                  value={answers[b.id]}
                  error={tried && answeredCount === 0 ? 'Answer at least one block.' : undefined}
                  onChange={(v) => setAnswers((a) => ({ ...a, [b.id]: v }))}
                />
              ))}
              <TextInput
                label={
                  <>
                    Hours it took<span className="sr-only">: {g.title}</span>
                  </>
                }
                hint={
                  counted
                    ? `Planned for these blocks: ${formatHours(answeredHours(g, answers))}. Change it only if the work took more or less time.`
                    : 'Counted once a block is done or partial.'
                }
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step={0.5}
                className="nums max-w-32"
                value={hoursFor(g)}
                disabled={!counted}
                error={tried && badHours(g) ? 'Enter hours between 0 and 100.' : undefined}
                onChange={(e) => setTyped((h) => ({ ...h, [g.taskId]: e.target.value }))}
              />
            </div>
          </Card>
        );
      })}

      {error ? <ErrorState title="Your review wasn't saved" message={error} /> : null}
      {/* Stays in reach on a long list (above the phone's bottom navigation). */}
      <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 flex flex-wrap gap-2 rounded-card border border-line bg-paper-raised p-2 shadow-float sm:bottom-4">
        <Button type="submit" size="sm" icon={<Icon name="check" size={16} />}>
          Save review
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setAnswers((a) => ({ ...Object.fromEntries(blocks.map((b) => [b.id, 'done' as const])), ...definedOnly(a) }))}
        >
          Mark the rest done
        </Button>
      </div>
    </form>
  );
}

/** "3 of 7 blocks answered" with a bar that fills as you go. */
function ReviewProgress({ answered, total }: { answered: number; total: number }) {
  const share = total > 0 ? answered / total : 0;
  const all = total > 0 && answered === total;
  return (
    <div className="rounded-card border border-line bg-paper-raised p-4 shadow-card">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="nums text-sm text-ink-soft">
          <span className="font-display text-2xl font-bold text-ink">{answered}</span>{' '}
          of {total} blocks answered. Blank ones aren&apos;t counted.
        </p>
        {all ? (
          <span className="inline-flex items-center gap-1 text-sm font-semibold text-ok">
            <Icon name="check-circle" size={16} />
            All answered
          </span>
        ) : null}
      </div>
      <div
        role="progressbar"
        aria-label="Blocks answered"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={answered}
        className="mt-3 h-3 overflow-hidden rounded-full bg-paper-sunk"
      >
        <div
          className={`h-full w-full rounded-full ${all ? 'bg-ok' : 'bg-brand-600'}`}
          style={{ transformOrigin: 'left center', transform: `scaleX(${share})`, transition: 'transform 500ms var(--ease-out), background-color 200ms ease' }}
        />
      </div>
    </div>
  );
}

function definedOnly(answers: Record<string, ReviewAnswer | undefined>): Record<string, ReviewAnswer> {
  return Object.fromEntries(Object.entries(answers).filter((e): e is [string, ReviewAnswer] => e[1] !== undefined));
}

/** Runs `updatePace`, then replans the tasks whose estimate changed. Throws only when the pace step fails. */
function saveReview(state: UserState, schedule: ScheduleResult, review: WeeklyReview): { input: PlannerInput; entry: SavedReview } {
  const before = { input: state.input, schedule: state.schedule, lastRebalance: state.lastRebalance };
  const paced = updatePace(state.input, review, schedule);
  const input: PlannerInput = {
    ...paced,
    // The review itself is always kept, once.
    weeklyReviews: [...paced.weeklyReviews.filter((r) => r.weekStart !== review.weekStart), review],
  };
  const changes = paceChanges(state.input.pace, input.pace);
  const ticked = markDone(schedule, review.results);
  let next = ticked;
  let replan: SavedReview['replan'] = 'none';
  if (changes.length > 0) {
    try {
      const now = nowIso();
      const locked = lockedForPace(input, ticked, changes, now);
      const rebuilt = buildPlanSchedule(input, { from: now, locked });
      if (!keepsLocked(rebuilt, locked)) throw new Error('The rebuilt plan moved a locked block.');
      next = keepCarried(ticked, rebuilt, locked);
      replan = 'done';
    } catch {
      replan = 'failed';
    }
  }
  return {
    input,
    entry: {
      weekStart: review.weekStart,
      changes,
      replan,
      diff: replan === 'done' ? scheduleDiff(ticked, next) : null,
      schedule: next,
      before,
    },
  };
}

// ---------- after saving ----------

function SavedCard({ saved, input, onUndo }: { saved: SavedReview; input: PlannerInput; onUndo: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [saved]);
  const lines = saved.diff ? diffLines({ schedule: saved.schedule, diff: saved.diff }, input) : [];
  const changed = saved.changes.length > 0;
  return (
    <section aria-labelledby="review-saved" className="rounded-panel border border-ok-line bg-ok-bg/50 p-4 sm:p-6">
      <h2 ref={heading} id="review-saved" tabIndex={-1} className="flex items-center gap-3 font-display text-xl font-bold text-ink focus:outline-none">
        <span className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ok text-white">
          <Icon name="check" size={22} strokeWidth={2.6} />
          <Celebrate burst={1} />
        </span>
        {changed ? "Next week's estimates adjusted" : 'Review saved'}
      </h2>
      {changed ? (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2" aria-label="Estimates that changed">
          {saved.changes.map((c) => {
            const longer = c.to > c.from;
            return (
              <li key={c.key} className={`rounded-card px-4 py-3 text-ink ${longer ? 'bg-course-coral' : 'bg-course-teal'}`}>
                <span className="block font-display font-semibold">{PACE_LABEL[c.key]}:</span>{' '}
                <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                  <span className="text-ink-soft">{paceWords(c.from)}</span>{' '}
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full bg-paper-raised font-bold ${longer ? 'text-course-coral-fg' : 'text-course-teal-fg'}`}
                  >
                    →
                  </span>{' '}
                  <span className="font-semibold">{paceWords(c.to)}</span>
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-1 text-ink-soft">Your estimates already match, so nothing else changed.</p>
      )}
      {saved.replan === 'done' ? (
        <div className="mt-4">
          <h3 className="mb-2 text-sm font-semibold text-ink">In your plan</h3>
          <DiffList lines={lines} courses={input.courses} />
        </div>
      ) : null}
      {saved.replan === 'failed' ? (
        <p className="mt-3 text-sm text-ink-soft">
          The new estimates are saved, but your plan couldn&apos;t be rebuilt just now, so your blocks stay where they were.
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={onUndo} icon={<Icon name="arrow-left" size={16} />}>
          Undo
        </Button>
        <ButtonLink to="/week" variant="ghost" size="sm" icon={<Icon name="calendar" size={16} />}>
          See This week
        </ButtonLink>
      </div>
    </section>
  );
}

function ReviewedCard({ review, blocks, tz, justSaved }: { review: WeeklyReview; blocks: PlanBlock[]; tz: string; justSaved: boolean }) {
  const groups = taskGroups(blocks).filter((g) => g.blocks.some((b) => review.results[b.id]));
  const count = (a: ReviewAnswer) => Object.values(review.results).filter((v) => v === a).length;
  const hours = Object.values(review.actualHours).reduce((s, h) => s + h, 0);
  return (
    <Card
      title={justSaved ? 'Your review' : 'This week is reviewed'}
      description={`${count('done')} done, ${count('partial')} partial, ${count('skipped')} skipped, ${formatHours(hours)} in total.`}
    >
      {groups.length === 0 ? (
        <p className="text-sm text-ink-soft">The blocks from this week aren&apos;t in your plan any more, but the review is kept.</p>
      ) : (
        <ul className="divide-y divide-line">
          {groups.map((g) => (
            <li key={g.taskId} className="py-2.5">
              <p className="font-medium text-ink">
                {g.title}
                {review.actualHours[g.taskId] !== undefined ? (
                  <span className="nums font-normal text-ink-soft">
                    {' '}
                    · {formatHours(review.actualHours[g.taskId])} (planned {formatHours(answeredHours(g, review.results))})
                  </span>
                ) : null}
              </p>
              <ul className="nums mt-0.5 text-sm text-ink-soft">
                {g.blocks.map((b) =>
                  review.results[b.id] ? (
                    <li key={b.id}>
                      {formatDate(b.start, tz)}, {formatTimeRange(b.start, b.end, tz)}: {ANSWER_WORD[review.results[b.id]]}
                    </li>
                  ) : null,
                )}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
