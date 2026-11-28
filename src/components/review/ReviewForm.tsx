import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useApp } from '../../lib/appState';
import { isNotImplemented } from '../../lib/engine';
import { todayIso, weekStartOf } from '../../lib/format';
import { track } from '../../lib/store';
import type { ISODate, ScheduleResult, UserState } from '../../types';
import { CourseTabs } from '../portfolio/CourseTabs';
import { Button, ErrorState, Icon } from '../ui';
import { tzOf } from '../week/weekModel';
import { CoursePanel } from './CoursePanel';
import {
  answeredHours,
  blocksInWeek,
  buildReview,
  courseGroups,
  countsHours,
  isSunday,
  parseHours,
  prefillAnswers,
  taskGroups,
  type ReviewAnswer,
  type TaskGroup,
} from './reviewModel';
import { rememberReview } from './reviewUndo';
import { saveReview } from './saveReview';

/** The week still to review: a card per course, its sessions underneath, one Save for the week. */
export function ReviewForm({ state, schedule, weekStart, onSaved }: { state: UserState; schedule: ScheduleResult; weekStart: ISODate; onSaved: () => void }) {
  const { updateState } = useApp();
  const { input } = state;
  const tz = tzOf(input);
  const today = todayIso(tz);
  const blocks = useMemo(() => blocksInWeek(schedule, weekStart, tz), [schedule, weekStart, tz]);
  const groups = useMemo(() => taskGroups(blocks), [blocks]);
  const cards = courseGroups(input, groups);
  const [answers, setAnswers] = useState<Record<string, ReviewAnswer | undefined>>(() => prefillAnswers(input, blocks));
  /** Only what the student typed; until then a task's hours follow its done and partial blocks. */
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [picked, setPicked] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const card = cards.find((c) => c.id === picked) ?? cards.find((c) => c.groups.length > 0) ?? cards[0];

  const answeredCount = blocks.filter((b) => answers[b.id]).length;
  const hoursFor = (g: TaskGroup) => typed[g.taskId] ?? String(Math.round((countsHours(g, answers) ? answeredHours(g, answers) : g.plannedH) * 10) / 10);
  const badHours = (g: TaskGroup) => countsHours(g, answers) && parseHours(hoursFor(g)) === null;
  const cardBlocks = card.groups.flatMap((g) => g.blocks);

  /** Fills only what is still blank. */
  const markDoneIn = (ids: string[]) =>
    setAnswers((a) => ({ ...a, ...Object.fromEntries(ids.filter((id) => !a[id]).map((id) => [id, 'done' as const])) }));

  function submit(e: FormEvent) {
    e.preventDefault();
    const bad = groups.find(badHours);
    if (answeredCount === 0 || bad) {
      setTried(true);
      // Jump to the course with the problem, then to the field.
      if (bad) setPicked(cards.find((c) => c.groups.includes(bad))?.id ?? null);
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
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

  return (
    <form ref={form} onSubmit={submit} noValidate className="space-y-2">
      <CourseTabs
        label="Courses"
        panelId="review-panel"
        selected={card.id}
        onSelect={setPicked}
        tabs={cards.map((c) => {
          const all = c.groups.flatMap((g) => g.blocks);
          const done = all.filter((b) => answers[b.id]).length;
          return all.length > 0
            ? { id: c.id, code: c.code, value: `${done}/${all.length}`, note: 'answered', share: done / all.length }
            : { id: c.id, code: c.code, value: '–', note: 'no sessions', share: 0 };
        })}
      />
      <CoursePanel
        input={input}
        card={card}
        today={today}
        answers={answers}
        onAnswer={(b, v) => setAnswers((a) => ({ ...a, [b.id]: v }))}
        hoursFor={(g) => ({
          value: hoursFor(g),
          error: tried && badHours(g) ? 'Enter hours between 0 and 100.' : undefined,
          onChange: (text) => setTyped((h) => ({ ...h, [g.taskId]: text })),
        })}
      />
      {error ? <ErrorState title="Your review wasn't saved" message={error} /> : null}
      {weekStart === weekStartOf(today, tz) && !isSunday(today) ? (
        <p className="text-sm text-ink-soft">This week isn&apos;t over yet. Each week can be reviewed once, so Sunday is usually a better time.</p>
      ) : null}
      {state.lastRebalance ? (
        <p className="text-sm text-ink-soft">A plan change is waiting for your OK on This week. Saving a review keeps that change.</p>
      ) : null}
      {/* Stays in reach on a phone (above the bottom navigation). */}
      <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-line bg-paper-raised p-2 shadow-float lg:bottom-3">
        <div className="min-w-44 flex-1 px-1">
          <p className="nums text-sm text-ink-soft">
            <strong className="text-ink">
              {answeredCount} of {blocks.length}
            </strong>{' '}
            sessions answered.<span className="max-sm:hidden"> Blank ones aren&apos;t counted.</span>
          </p>
          <div role="progressbar" aria-label="Sessions answered" aria-valuemin={0} aria-valuemax={blocks.length} aria-valuenow={answeredCount} className="mt-1 h-1.5 overflow-hidden rounded-full bg-paper-sunk">
            <div className="h-full rounded-full bg-brand-600 transition-[width] duration-300" style={{ width: `${blocks.length > 0 ? (answeredCount / blocks.length) * 100 : 0}%` }} />
          </div>
          {tried && answeredCount === 0 ? (
            <p role="alert" className="mt-1 text-sm font-medium text-over">
              Answer at least one block.
            </p>
          ) : null}
        </div>
        {cardBlocks.some((b) => !answers[b.id]) ? (
          <Button size="sm" variant="ghost" onClick={() => markDoneIn(cardBlocks.map((b) => b.id))} icon={<Icon name="check" size={16} />}>
            All done in {card.code}
          </Button>
        ) : null}
        <Button size="sm" variant="secondary" onClick={() => markDoneIn(blocks.map((b) => b.id))}>
          Mark the rest done
        </Button>
        <Button type="submit" size="sm" icon={<Icon name="check" size={16} />}>
          Save review
        </Button>
      </div>
    </form>
  );
}
