import { useState, type FormEvent } from 'react';
import { useApp } from '../../lib/appState';
import { isNotImplemented } from '../../lib/engine';
import { formatDate, formatHours, formatTimeRange, todayIso, weekStartOf } from '../../lib/format';
import { track } from '../../lib/store';
import type { ISODate, ScheduleResult, UserState } from '../../types';
import { AnswerButtons } from '../flow/AnswerButtons';
import { NumberAnswer } from '../flow/NumberAnswer';
import { QuestionCard } from '../flow/QuestionCard';
import { CourseTabs } from '../portfolio/CourseTabs';
import { capFirst } from '../today/nextUpText';
import { Button, ErrorState, Icon } from '../ui';
import { tzOf } from '../week/weekModel';
import { CourseProgress } from './CourseProgress';
import {
  ANSWERS,
  answeredHours,
  buildReview,
  countsHours,
  courseGroups,
  endedBlocks,
  isSunday,
  parseHours,
  prefillAnswers,
  reviewSteps,
  taskGroups,
  type CourseGroup,
  type ReviewAnswer,
  type TaskGroup,
} from './reviewModel';
import { rememberReview } from './reviewUndo';
import { saveReview } from './saveReview';

const END = 'end';

/** The week still to review, one question at a time: each session, then the hours each task took. */
export function ReviewForm({ state, schedule, weekStart, onSaved }: { state: UserState; schedule: ScheduleResult; weekStart: ISODate; onSaved: () => void }) {
  const { updateState } = useApp();
  const { input } = state;
  const tz = tzOf(input);
  const today = todayIso(tz);
  // Only sessions that are over: nothing asks how a session went before it has happened.
  const [now] = useState(() => Date.now());
  const blocks = endedBlocks(schedule, weekStart, tz, now);
  const groups = taskGroups(blocks);
  const cards = courseGroups(input, groups);
  const [answers, setAnswers] = useState<Record<string, ReviewAnswer | undefined>>(() => prefillAnswers(input, blocks));
  /** Only what the student typed; until then a task's hours follow its done and partial blocks. */
  const [typed, setTyped] = useState<Record<string, string>>({});
  /** The question on screen; starts at the first session with no answer yet. */
  const [at, setAt] = useState<string>(() => {
    const first = reviewSteps(cards, answers).find((s) => s.kind === 'session' && !answers[s.block.id]);
    return first?.key ?? END;
  });
  /** A card with nothing to ask, picked to look at its progress. */
  const [looking, setLooking] = useState<string | null>(null);
  const [details, setDetails] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const steps = reviewSteps(cards, answers);
  const index = steps.findIndex((s) => s.key === at);
  const step = looking ? undefined : steps[index];
  const card = cards.find((c) => c.id === looking) ?? step?.card;
  const answeredCount = blocks.filter((b) => answers[b.id]).length;
  const hoursFor = (g: TaskGroup) => typed[g.taskId] ?? String(Math.round((countsHours(g, answers) ? answeredHours(g, answers) : g.plannedH) * 10) / 10);
  const badHours = (g: TaskGroup) => countsHours(g, answers) && parseHours(hoursFor(g)) === null;

  const go = (key: string) => {
    setAt(key);
    setLooking(null);
    setProblem(null);
  };
  /** The question after this one, given the answers as they are about to be (they decide which hours are asked). */
  const after = (key: string, next = answers) => {
    const list = reviewSteps(cards, next);
    return list[list.findIndex((s) => s.key === key) + 1]?.key ?? END;
  };
  const back = () => go((index >= 0 ? steps[index - 1] : steps.at(-1))?.key ?? at);

  function pickCard(id: string) {
    const mine = steps.filter((s) => s.card.id === id);
    const next = mine.find((s) => s.kind === 'session' && !answers[s.block.id]) ?? mine[0];
    if (next) go(next.key);
    else {
      setLooking(id);
      setDetails(false);
    }
  }

  const filled = (ids: string[]) => ({ ...answers, ...Object.fromEntries(ids.filter((id) => !answers[id]).map((id) => [id, 'done' as const])) });

  /** Marks this course's blank sessions done and moves on to the next course. */
  function restOfCourseDone(of: CourseGroup) {
    const next = filled(of.groups.flatMap((g) => g.blocks.map((b) => b.id)));
    setAnswers(next);
    const list = reviewSteps(cards, next);
    const lastOfCourse = list.map((s) => s.card.id).lastIndexOf(of.id);
    go(list[lastOfCourse + 1]?.key ?? END);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (step?.kind === 'hours') {
      if (badHours(step.group)) setProblem('Enter hours between 0 and 100.');
      else go(after(step.key));
      return;
    }
    if (looking || step) return; // Save belongs to the last screen only
    const bad = groups.find(badHours);
    if (bad) {
      go(`h:${bad.taskId}`);
      setProblem('Enter hours between 0 and 100.');
      return;
    }
    if (answeredCount === 0) {
      setProblem('Answer at least one block.');
      return;
    }
    const review = buildReview(weekStart, groups, answers, Object.fromEntries(groups.map((g) => [g.taskId, hoursFor(g)])));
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

  const short = (c: CourseGroup, title: string) => (c.course && title.startsWith(`${c.course.code} `) ? capFirst(title.slice(c.course.code.length + 1)) : title);
  const aboutCourse = card ? (
    <Button size="sm" variant="ghost" aria-expanded={details} onClick={() => setDetails((d) => !d)}>
      {details ? 'Hide' : 'Show'} {card.code} progress
    </Button>
  ) : null;

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <CourseTabs
        label="Courses"
        panelId="review-panel"
        selected={card?.id ?? ''}
        onSelect={pickCard}
        tabs={cards.map((c) => {
          const all = c.groups.flatMap((g) => g.blocks);
          const done = all.filter((b) => answers[b.id]).length;
          return all.length > 0
            ? { id: c.id, code: c.code, value: `${done}/${all.length}`, note: 'answered', share: done / all.length }
            : { id: c.id, code: c.code, value: '–', note: 'no sessions', share: 0 };
        })}
      />
      <div id="review-panel" role="tabpanel" aria-labelledby={card ? `review-panel-${card.id}` : undefined} className="space-y-3">
        {looking && card ? (
          <QuestionCard step={looking} done={0} total={1} kicker={card.code} question="Nothing planned this week" onBack={() => go(at)}>
            <div className="text-left">
              <CourseProgress input={input} group={card} today={today} answers={answers} />
            </div>
          </QuestionCard>
        ) : step?.kind === 'session' ? (
          <QuestionCard
            step={step.key}
            done={index}
            total={steps.length}
            kicker={step.card.code}
            question={short(step.card, step.group.title)}
            detail={`${formatDate(step.block.start, tz)} · ${formatTimeRange(step.block.start, step.block.end, tz)}`}
            onBack={index > 0 ? back : undefined}
            onSkip={() => go(after(step.key))}
            skipLabel={answers[step.block.id] ? 'Next' : 'Skip this question'}
            extra={
              <Button size="sm" variant="ghost" onClick={() => restOfCourseDone(step.card)}>
                Mark all {step.card.code} sessions done
              </Button>
            }
          >
            <p className="mb-2 text-sm font-semibold text-ink-soft">How did it go?</p>
            <AnswerButtons
              label={`${step.group.title}, ${formatDate(step.block.start, tz)}`}
              options={ANSWERS}
              value={answers[step.block.id]}
              onAnswer={(value) => {
                const next = { ...answers, [step.block.id]: value };
                setAnswers(next);
                go(after(step.key, next));
              }}
            />
          </QuestionCard>
        ) : step?.kind === 'hours' ? (
          <QuestionCard
            step={step.key}
            done={index}
            total={steps.length}
            kicker={step.card.code}
            question="How many hours did it take?"
            detail={`${short(step.card, step.group.title)} · planned ${formatHours(answeredHours(step.group, answers))}`}
            onBack={back}
          >
            <NumberAnswer
              label={`Hours it took: ${step.group.title}`}
              unit="h"
              step={0.5}
              max={100}
              value={hoursFor(step.group)}
              error={problem}
              onChange={(text) => {
                setProblem(null);
                setTyped((h) => ({ ...h, [step.group.taskId]: text }));
              }}
            />
            <Button type="submit" className="mt-4" icon={<Icon name="arrow-right" size={16} />}>
              Next
            </Button>
          </QuestionCard>
        ) : (
          <QuestionCard
            step={END}
            done={steps.length}
            total={steps.length}
            kicker={`${answeredCount} of ${blocks.length} sessions answered`}
            question="Save this week?"
            onBack={steps.length > 0 ? back : undefined}
            extra={
              answeredCount < blocks.length ? (
                <Button size="sm" variant="ghost" onClick={() => setAnswers(filled(blocks.map((b) => b.id)))}>
                  Mark the rest done
                </Button>
              ) : undefined
            }
          >
            <dl className="grid grid-cols-3 gap-2">
              {ANSWERS.map((a) => (
                <div key={a.value} className="flex flex-col-reverse rounded-card bg-paper-sunk py-2">
                  <dt className="text-xs text-ink-muted">{a.label}</dt>
                  <dd className="nums font-display text-3xl font-extrabold text-ink">{blocks.filter((b) => answers[b.id] === a.value).length}</dd>
                </div>
              ))}
            </dl>
            {problem ? (
              <p role="alert" className="mt-3 text-sm font-medium text-over">
                {problem}
              </p>
            ) : null}
            {weekStart === weekStartOf(today, tz) && !isSunday(today) ? (
              <p className="mt-3 text-sm text-ink-soft">This week isn&apos;t over yet, and a week can be reviewed once.</p>
            ) : null}
            {state.lastRebalance ? <p className="mt-2 text-sm text-ink-soft">Saving keeps the plan change waiting on This week.</p> : null}
            <Button type="submit" className="mt-4" icon={<Icon name="check" size={16} />}>
              Save review
            </Button>
          </QuestionCard>
        )}
        {error ? <ErrorState title="Your review wasn't saved" message={error} /> : null}
        {card && !looking ? (
          <div className="mx-auto max-w-xl text-center">
            {aboutCourse}
            {details ? (
              <div className="mt-2 text-left">
                <CourseProgress input={input} group={card} today={today} answers={answers} />
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </form>
  );
}
