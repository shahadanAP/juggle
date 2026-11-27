import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../lib/appState';
import { formatDate, formatTime, formatTimeRange, toLocalDate } from '../../lib/format';
import { readLocal, writeLocal } from '../../lib/localData';
import { track } from '../../lib/store';
import type { Course, ISODate, UserState } from '../../types';
import { COURSE_CLASSES, courseColor } from '../../lib/courseColor';
import { LogoMark } from '../brand/Logo';
import { Banner, Button, ButtonLink, Card, Icon } from '../ui';
import { BLOCK_ICON, ITEM_ICON, PROTECTED_STRIPES, blockCourse, classCourse } from '../week/itemStyle';
import { changeFor, rememberChange } from '../week/rebalanceChanges';
import { tzOf, type WeekItem } from '../week/weekModel';
import { describeChange, itemKindLabel, rebalanceErrorMessage } from '../week/weekText';
import { CheckInForm } from './CheckInForm';
import { CheckInResult } from './CheckInResult';
import { NextUp } from './NextUp';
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
      {/* The pen-blue band: what's on now or next, read in one glance, with the one action that matters. */}
      <div className="on-brand relative bg-brand-700 px-5 pt-5 pb-6 text-white sm:px-7 sm:pt-6 sm:pb-7">
        <div className="flex items-center justify-between gap-4">
          <h2 id="today-title" className="meta text-brand-200">
            Today, {formatDate(today, tz)}
          </h2>
          <LogoMark size={32} tone="onBrand" animated={justSaved} className="hidden shrink-0 sm:block" />
        </div>
        <NextUp item={next} now={now} tz={tz} courses={input.courses} />
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          {canCheckIn ? (
            <button
              type="button"
              onClick={() => openForm()}
              className="inline-flex min-h-11 items-center gap-2 rounded-control bg-highlight px-5 font-semibold text-ink shadow-card transition-transform duration-150 ease-out active:scale-[0.97]"
            >
              <Icon name="check-circle" size={18} />
              {checkedIn ? 'Check in the rest' : 'Check in'}
            </button>
          ) : null}
          <a
            href="#crunch-radar"
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-white underline decoration-white/40 underline-offset-4 hover:decoration-white"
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

        <DayList items={items} tz={tz} now={now} answers={answers} courses={input.courses} />

        {schedule === null ? (
          <p className="mt-2 text-sm text-ink-soft">
            Study blocks aren&apos;t planned yet.{' '}
            <ButtonLink to="/week" variant="ghost" size="sm">
              Plan them on This week
            </ButtonLink>
          </p>
        ) : null}

        {dueToday.length > 0 || dueTomorrow.length > 0 ? (
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <DueList title="Due today" items={dueToday} tz={tz} courses={input.courses} />
            <DueList title="Due tomorrow" items={dueTomorrow} tz={tz} courses={input.courses} />
          </div>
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
  tz,
  now,
  answers,
  courses,
}: {
  items: WeekItem[];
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
  // What's on now and next first; the rest of the day is one tap away.
  const ahead = items.filter((i) => Date.parse(i.end) > Date.parse(now));
  const visible = showAll ? items : ahead.slice(0, SHOW_FIRST);
  return (
    <>
      {visible.length === 0 ? (
        <p className="text-sm text-ink-soft">Nothing more planned today.</p>
      ) : (
        <ul aria-label="Today's plan" className="space-y-2">
          {visible.map((item) => (
            <DayRow key={item.id} item={item} tz={tz} now={now} status={statusWord(item, answers)} courses={courses} />
          ))}
        </ul>
      )}
      {items.length > ahead.length || ahead.length > SHOW_FIRST ? (
        <Button variant="ghost" size="sm" className="mt-1 -ml-3.5" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Show what is next' : `Show the whole day (${items.length})`}
        </Button>
      ) : null}
    </>
  );
}

/** One thing on today's plan: study blocks in their course colour, everything else neutral with its own icon. */
function DayRow({ item, tz, now, status, courses }: { item: WeekItem; tz: string; now: string; status: string | null; courses: Course[] }) {
  const past = Date.parse(item.end) <= Date.parse(now);
  const live = !past && Date.parse(item.start) <= Date.parse(now);
  const course = item.kind === 'block' ? blockCourse(item.block, courses) : classCourse(item, courses);
  const isBlock = item.kind === 'block';
  // Past items fade to plain paper (not opacity, so their text keeps its contrast).
  const surface = past
    ? `border border-line bg-paper ${isBlock ? `border-l-4 ${course ? course.cls.stripe : 'border-l-brand-200'}` : ''}`
    : isBlock
    ? course
      ? `border-l-4 ${course.cls.stripe} ${course.cls.fill}`
      : 'border-l-4 border-l-brand-700 bg-brand-50'
    : item.kind === 'protected'
      ? 'border border-line bg-paper-sunk'
      : 'border border-line bg-paper-raised';
  const icon = isBlock ? (course ? null : BLOCK_ICON[item.block.kind]) : ITEM_ICON[item.kind];

  return (
    <li
      data-kind={item.kind}
      className={`flex items-center gap-3 rounded-control px-3 py-2.5 ${surface} ${live ? 'ring-2 ring-brand-700 ring-offset-1' : ''}`}
      style={item.kind === 'protected' ? { backgroundImage: PROTECTED_STRIPES } : undefined}
    >
      <span className="nums w-[5.5rem] shrink-0 text-sm font-medium text-ink-soft sm:w-28">
        {formatTimeRange(item.start, item.end, tz)}
      </span>
      {icon ? (
        <span
          aria-hidden="true"
          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${isBlock ? 'bg-paper-raised text-brand-700' : 'bg-paper-sunk text-ink-soft'}`}
        >
          <Icon name={icon} size={16} />
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          {isBlock && course ? (
            <span className={`rounded-full bg-paper-raised/80 px-2 py-px text-xs font-bold ${course.cls.text}`}>{course.course.code}</span>
          ) : null}
          {item.kind === 'class' && course ? <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${course.cls.fill} ring-2 ring-current ${course.cls.text}`} /> : null}
          <span className={`leading-snug font-semibold break-words ${past ? 'text-ink-soft' : 'text-ink'}`}>{item.title}</span>
        </span>
        <span className="mt-0.5 block text-xs text-ink-soft">
          {itemKindLabel(item)}
          {item.kind === 'shift' && item.projected ? ' · est.' : ''}
          {live ? <span className="font-semibold text-brand-800"> · On now</span> : null}
        </span>
      </span>
      {status ? (
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
            status === 'Done' ? 'bg-ok-bg text-ok' : 'bg-paper-raised text-ink-soft'
          }`}
        >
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
      <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
        <Icon name="bell" size={16} className="shrink-0 text-brand-700" />
        {title}
      </h3>
      <ul className="mt-2 space-y-1.5">
        {items.map((d) => {
          const course = courses.find((c) => d.key.startsWith('d:') && c.deliverables.some((x) => `d:${x.id}` === d.key));
          const tone = course ? COURSE_CLASSES[courseColor(course.id, courses)].chip : 'bg-paper-sunk text-ink';
          return (
            <li key={d.key} className={`flex items-start gap-2 rounded-control px-3 py-2 text-sm font-medium ${tone}`}>
              <Icon name={course ? 'star' : 'mail'} size={16} className="mt-0.5 shrink-0" />
              <span>
                {d.title} <span className="nums font-normal text-ink-soft">· {formatTime(d.due, tz)}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
