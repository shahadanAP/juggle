import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../lib/appState';
import { formatDate, formatTime, formatTimeRange, toLocalDate } from '../../lib/format';
import { readLocal, writeLocal } from '../../lib/localData';
import { track } from '../../lib/store';
import type { Course, ISODate, UserState } from '../../types';
import { courseColor, type CourseColor } from '../../lib/courseColor';
import { LogoMark } from '../brand/Logo';
import { Banner, Button, ButtonLink, Card, Icon } from '../ui';
import { ITEM_ICON, PROTECTED_STRIPES, blockCourse, classCourse } from '../week/itemStyle';
import { changeFor, rememberChange } from '../week/rebalanceChanges';
import { tzOf, type WeekItem } from '../week/weekModel';
import { describeChange, itemKindLabel, rebalanceErrorMessage } from '../week/weekText';
import { CheckInForm } from './CheckInForm';
import { CheckInResult } from './CheckInResult';
import { NextUp } from './NextUp';
import { shortTitle } from './nextUpText';
import { TodayBoundary } from './TodayBoundary';
import {
  addDays,
  answerCounts,
  answersFor,
  blocksOn,
  checkedInOn,
  checkinNow,
  dueOn,
  itemsOn,
  missedCheckins,
  type CheckInAnswer,
  type DueItem,
} from './todayModel';
import { useNow } from './useNow';

const ANSWER_WORD: Record<CheckInAnswer, string> = { done: 'Done', partly: 'Partly done', not_done: 'Not done' };
const SHOW_FIRST = 5;
/** A course's colour as a small dot (written out in full so Tailwind finds the classes). */
const DOT: Record<CourseColor, string> = {
  sky: 'bg-course-sky-fg',
  coral: 'bg-course-coral-fg',
  lilac: 'bg-course-lilac-fg',
  teal: 'bg-course-teal-fg',
  rose: 'bg-course-rose-fg',
};

/** Reminders dismissed in this session (also remembered per device when signed in). */
const dismissedRuns = new Set<string>();

/** Morning "Today" card + evening check-in (FR-24). Shown above the radar on Home. */
export function TodayCard() {
  return (
    <TodayBoundary>
      <TodayCardInner />
    </TodayBoundary>
  );
}

function TodayCardInner() {
  const { state } = useApp();
  return state ? <TodayView state={state} /> : null;
}

function TodayView({ state }: { state: UserState }) {
  const { mode, user, canUndo, applyRebalance, acceptRebalance, undoRebalance } = useApp();
  const { input, schedule } = state;
  const tz = tzOf(input);
  const now = useNow();
  const today = toLocalDate(now, tz);
  const scope = mode === 'signedIn' ? (user?.id ?? null) : null;

  const [form, setForm] = useState<{ initial: Record<string, CheckInAnswer> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [accepted, setAccepted] = useState<{ date: ISODate; line: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [, refresh] = useState(0);

  const items = useMemo(() => itemsOn(input, schedule, today), [input, schedule, today]);
  const dueToday = useMemo(() => dueOn(input, today), [input, today]);
  const dueTomorrow = useMemo(() => dueOn(input, addDays(today, 1)), [input, today]);
  const answers = useMemo(() => answersFor(input, today), [input, today]);
  const blocks = useMemo(() => blocksOn(schedule, today, tz), [schedule, today, tz]);
  const open = blocks.filter((b) => !b.done && !answers[b.id]);
  const checkedIn = checkedInOn(input, today);

  // The first day this student could have checked in on this device (a new plan is never nagged).
  const firstSeen = useMemo(() => readLocal<ISODate>(scope, 'today:firstSeen', today), [scope, today]);
  useEffect(() => {
    if (readLocal<ISODate | null>(scope, 'today:firstSeen', null) === null) writeLocal(scope, 'today:firstSeen', today);
  }, [scope, today]);

  const missed = useMemo(() => missedCheckins(input, schedule, today, firstSeen), [input, schedule, today, firstSeen]);
  const runId = `${scope ?? mode}|${missed.runKey}`;
  const reminderOff = dismissedRuns.has(runId) || readLocal(scope, 'today:reminderOff', '') === missed.runKey;
  const ended = today > input.semesterEnd;
  const showReminder = missed.count >= 2 && !reminderOff && !checkedIn && !form && !ended;

  const pending = state.lastRebalance;
  const remembered = changeFor(pending?.result);
  const pendingCheckin = remembered?.change.type === 'checkin' ? remembered.change.checkin : null;

  function dismissReminder() {
    dismissedRuns.add(runId);
    writeLocal(scope, 'today:reminderOff', missed.runKey);
    refresh((n) => n + 1);
  }

  function openForm(initial: Record<string, CheckInAnswer> = {}) {
    setError(null);
    setNote(null);
    setForm({ initial });
  }

  function save(results: Record<string, CheckInAnswer>) {
    const change = { type: 'checkin' as const, checkin: { date: today, results } };
    try {
      const result = applyRebalance(change, checkinNow(blocks, results, now));
      rememberChange(result, change, describeChange(change, input));
      setForm(null);
      setError(null);
      setNote(null);
      setAccepted(null);
      setJustSaved(true);
      void track('checkin_saved', { blocks: Object.keys(results).length });
    } catch (err) {
      setError(rebalanceErrorMessage(err));
    }
  }

  if (ended && blocks.length === 0) {
    return (
      <Card tone="quiet" className="mb-8" title="The term is over">
        <p className="text-sm text-ink-soft">Nothing is planned for today. Your semester look-back is ready when you are.</p>
        <ButtonLink to="/retro" variant="ghost" size="sm" className="mt-1 -ml-3.5">
          Look back on the term
        </ButtonLink>
      </Card>
    );
  }

  const showForm = form !== null && open.length > 0;
  const canCheckIn = open.length > 0 && !pendingCheckin && !showForm;

  const next = items.find((i) => Date.parse(i.end) > Date.parse(now));

  return (
    <section aria-labelledby="today-title" className="mb-8 overflow-hidden rounded-panel border border-line bg-paper-raised shadow-float">
      {/* What's on now or next, read in one glance, with the one action that matters. No coloured band:
          the large title and the single accent button carry the attention. */}
      <div className="relative border-b border-line px-5 pt-5 pb-6 sm:px-7 sm:pt-6 sm:pb-7">
        <div className="flex items-center justify-between gap-4">
          <h2 id="today-title" className="meta text-ink-muted">
            Today, {formatDate(today, tz)}
          </h2>
          <LogoMark size={32} animated={justSaved} className="hidden shrink-0 sm:block" />
        </div>
        <NextUp item={next} now={now} tz={tz} courses={input.courses} />
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          {canCheckIn ? (
            <button
              type="button"
              onClick={() => openForm()}
              className="inline-flex min-h-11 items-center gap-2 rounded-control bg-brand-700 px-5 font-semibold text-white shadow-card transition-[background-color,transform] duration-150 ease-out hover:bg-brand-800 active:scale-[0.97]"
            >
              <Icon name="check-circle" size={18} />
              {checkedIn ? 'Check in the rest' : 'Check in'}
            </button>
          ) : null}
          <a
            href="#crunch-radar"
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-800 underline decoration-brand-200 underline-offset-4 hover:decoration-brand-800"
          >
            Your weeks ahead
            <Icon name="arrow-right" size={16} className="rotate-90" />
          </a>
        </div>
      </div>

      <div className="p-4 sm:p-6">
        {showReminder ? (
          <Banner tone="info" className="mb-3" onDismiss={dismissReminder}>
            No check-ins for a couple of days, and that&apos;s fine. A quick one when it suits you keeps the plan realistic.
          </Banner>
        ) : null}

        {/* Deadlines first: they matter more than the rest of today's schedule. */}
        {dueToday.length > 0 || dueTomorrow.length > 0 ? (
          <div className="mb-5 grid gap-3 sm:grid-cols-2">
            <DueList title="Due today" items={dueToday} tz={tz} courses={input.courses} />
            <DueList title="Due tomorrow" items={dueTomorrow} tz={tz} courses={input.courses} />
          </div>
        ) : null}

        <DayList items={items} skipId={next?.id} tz={tz} now={now} answers={answers} courses={input.courses} />

        {schedule === null ? (
          <p className="mt-2 text-sm text-ink-soft">
            Study blocks aren&apos;t planned yet.{' '}
            <ButtonLink to="/week" variant="ghost" size="sm">
              Plan them on This week
            </ButtonLink>
          </p>
        ) : null}

        {pendingCheckin && pending ? (
          <CheckInResult
            input={input}
            checkin={pendingCheckin}
            result={pending.result}
            today={pendingCheckin.date}
            canUndo={canUndo}
            focus={justSaved}
            onAccept={(line) => {
              acceptRebalance();
              setJustSaved(false);
              setAccepted({ date: pendingCheckin.date, line });
            }}
            onEdit={
              pendingCheckin.date === today
                ? () => {
                    undoRebalance();
                    setJustSaved(false);
                    openForm(pendingCheckin.results);
                  }
                : undefined
            }
            onUndo={() => {
              undoRebalance();
              setJustSaved(false);
              setNote('Check-in undone. Your plan is back to how it was.');
            }}
          />
        ) : null}

        {showForm ? (
          <CheckInForm
            blocks={open}
            tz={tz}
            now={now}
            initial={form.initial}
            error={error}
            onSave={save}
            onCancel={() => setForm(null)}
          />
        ) : null}
        {showForm && pending ? (
          <p className="mt-3 text-sm text-ink-soft">
            A plan change is waiting for your OK on This week. Saving this check-in keeps that change.
          </p>
        ) : null}

        {note ? (
          <p role="status" className="mt-3 text-sm text-ink-soft">
            {note}
          </p>
        ) : null}

        {/* Only the result of a check-in shows here; the prompt itself is the button in the blue band. */}
        {!pendingCheckin && !showForm && checkedIn ? (
          <div className="mt-5 rounded-card bg-ok-bg/70 px-4 py-3">
            {checkedIn ? (
              <p className="min-w-0 text-sm text-ink">
                <span className="inline-flex items-center gap-1.5 font-semibold text-ok">
                  <Icon name="check-circle" size={18} />
                  Checked in today
                </span>
                <span className="text-ink-soft"> {answerCounts(answers)}</span>
                {accepted?.date === today ? <span className="block text-ink-soft">{accepted.line}</span> : null}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function statusWord(item: WeekItem, answers: Record<string, CheckInAnswer>): string | null {
  if (item.kind !== 'block') return null;
  const a = answers[item.block.id];
  if (item.block.done) return 'Done';
  return a ? ANSWER_WORD[a] : null;
}

function DayList({
  items,
  skipId,
  tz,
  now,
  answers,
  courses,
}: {
  items: WeekItem[];
  /** The item already shown large in the blue band. */
  skipId: string | undefined;
  tz: string;
  now: string;
  answers: Record<string, CheckInAnswer>;
  courses: Course[];
}) {
  const [showAll, setShowAll] = useState(false);
  if (items.length === 0) {
    return (
      <p className="flex items-center gap-3 rounded-card border border-dashed border-line-strong px-4 py-4 text-sm text-ink-soft">
        <Icon name="heart" size={18} className="shrink-0 text-course-rose-fg" />
        Nothing planned today.
      </p>
    );
  }
  // Only what's still ahead (minus the one already up top); the whole day is one tap away.
  const ahead = items.filter((i) => Date.parse(i.end) > Date.parse(now) && i.id !== skipId);
  const visible = showAll ? items : ahead.slice(0, SHOW_FIRST);
  return (
    <>
      {visible.length > 0 ? (
        <>
          <h3 className="meta mb-2 text-ink-muted">{showAll ? 'All of today' : 'Later today'}</h3>
          <ul aria-label="Today's plan" className="space-y-1.5">
            {visible.map((item) => (
              <DayRow key={item.id} item={item} tz={tz} now={now} status={statusWord(item, answers)} courses={courses} />
            ))}
          </ul>
        </>
      ) : null}
      {items.length > visible.length || showAll ? (
        <Button variant="ghost" size="sm" className="mt-1 -ml-3.5" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Show less' : `Whole day (${items.length})`}
        </Button>
      ) : null}
    </>
  );
}

/**
 * One line per thing: time, a course-colour dot, and the task. The course code sits in a small chip
 * and is never repeated in the title; non-study items say what they are (shift, class) in one word.
 */
function DayRow({ item, tz, now, status, courses }: { item: WeekItem; tz: string; now: string; status: string | null; courses: Course[] }) {
  const past = Date.parse(item.end) <= Date.parse(now);
  const live = !past && Date.parse(item.start) <= Date.parse(now);
  const course = item.kind === 'block' ? blockCourse(item.block, courses) : classCourse(item, courses);
  const isBlock = item.kind === 'block';
  const dot = isBlock ? (course ? DOT[courseColor(course.course.id, courses)] : 'bg-brand-700') : null;
  const icon = isBlock ? null : ITEM_ICON[item.kind];

  return (
    <li
      data-kind={item.kind}
      className={`flex items-center gap-3 rounded-control bg-paper-sunk px-3 py-2.5 ${live ? 'ring-2 ring-brand-700 ring-offset-1' : ''}`}
      style={item.kind === 'protected' ? { backgroundImage: PROTECTED_STRIPES } : undefined}
    >
      <span className="nums w-[6.25rem] shrink-0 text-[13px] whitespace-nowrap text-ink-muted sm:w-28 sm:text-sm">{formatTimeRange(item.start, item.end, tz)}</span>
      {dot ? <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} /> : null}
      {icon ? <Icon name={icon} size={16} className="shrink-0 text-ink-muted" /> : null}
      <span className={`min-w-0 flex-1 truncate font-semibold ${past ? 'text-ink-muted' : 'text-ink'}`}>
        {shortTitle(item, course?.course.code)}
        {isBlock ? null : <span className="font-normal text-ink-muted"> · {itemKindLabel(item)}{item.kind === 'shift' && item.projected ? ' · est.' : ''}</span>}
      </span>
      {course ? (
        <span className={`hidden shrink-0 rounded-full px-2 py-px text-xs font-bold min-[400px]:inline ${course.cls.fill} ${course.cls.text}`}>
          {course.course.code}
        </span>
      ) : null}
      {status ? (
        <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${status === 'Done' ? 'bg-ok-bg text-ok' : 'bg-paper-sunk text-ink-soft'}`}>
          {status === 'Done' ? <Icon name="check" size={12} /> : null}
          <span className="sr-only">: </span>
          {status}
        </span>
      ) : null}
    </li>
  );
}

function DueList({ title, items, tz, courses }: { title: string; items: DueItem[]; tz: string; courses: Course[] }) {
  if (items.length === 0) return null;
  return (
    <div className="min-w-0">
      <h3 className="meta mb-2 text-ink-muted">{title}</h3>
      <ul className="space-y-1.5">
        {items.map((d) => {
          const course = courses.find((c) => d.key.startsWith('d:') && c.deliverables.some((x) => `d:${x.id}` === d.key));
          // The course shows as a small dot, not a tinted box: colour labels, it doesn't shout.
          const dot = course ? DOT[courseColor(course.id, courses)] : 'bg-ink-muted';
          return (
            <li key={d.key} className="flex items-center gap-3 rounded-control bg-paper-sunk px-3 py-2.5">
              <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} />
              <span className="min-w-0 flex-1 font-semibold text-ink">{d.title}</span>
              <span className="nums shrink-0 text-sm text-ink-muted">{formatTime(d.due, tz)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
