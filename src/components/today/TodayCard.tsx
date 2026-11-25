import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../lib/appState';
import { formatDate, formatTime, formatTimeRange, toLocalDate } from '../../lib/format';
import { readLocal, writeLocal } from '../../lib/localData';
import { track } from '../../lib/store';
import type { ISODate, UserState } from '../../types';
import { Banner, Button, ButtonLink, Card, Icon } from '../ui';
import { changeFor, rememberChange } from '../week/rebalanceChanges';
import { tzOf, type WeekItem } from '../week/weekModel';
import { describeChange, itemKindLabel, rebalanceErrorMessage } from '../week/weekText';
import { CheckInForm } from './CheckInForm';
import { CheckInResult } from './CheckInResult';
import { TodayBoundary } from './TodayBoundary';
import {
  addDays,
  answerCounts,
  answersFor,
  blocksOn,
  checkedInOn,
  checkinNow,
  dueOn,
  isEvening,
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
  const evening = isEvening(now, tz);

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

  return (
    <section
      aria-labelledby="today-title"
      className="mb-8 rounded-card border border-line bg-paper-raised p-4 shadow-card sm:p-5"
    >
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="today-title" className="text-xl leading-snug font-semibold text-ink">
          Today, {formatDate(today, tz)}
        </h2>
        <a href="#crunch-radar" className="inline-flex min-h-11 items-center text-sm font-medium text-brand-800 underline underline-offset-2">
          To the radar
        </a>
      </div>

      {showReminder ? (
        <Banner
          tone="info"
          className="mb-3"
          onDismiss={dismissReminder}
        >
          No check-ins for a couple of days, and that&apos;s fine. A quick one when it suits you keeps the plan realistic.
        </Banner>
      ) : null}

      <DayList items={items} tz={tz} now={now} answers={answers} />

      {schedule === null ? (
        <p className="mt-2 text-sm text-ink-soft">
          Study blocks aren&apos;t planned yet.{' '}
          <ButtonLink to="/week" variant="ghost" size="sm">
            Plan them on This week
          </ButtonLink>
        </p>
      ) : null}

      <DueList title="Due today" items={dueToday} tz={tz} />
      <DueList title="Due tomorrow" items={dueTomorrow} tz={tz} />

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

      {!pendingCheckin && !showForm ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line pt-4">
          {checkedIn ? (
            <p className="min-w-0 text-sm text-ink">
              <span className="inline-flex items-center gap-1.5 font-medium text-ok">
                <Icon name="check-circle" size={18} />
                Checked in today
              </span>
              <span className="text-ink-soft"> {answerCounts(answers)}</span>
              {accepted?.date === today ? <span className="block text-ink-soft">{accepted.line}</span> : null}
            </p>
          ) : (
            <p className="min-w-0 text-sm text-ink-soft">
              {blocks.length === 0
                ? 'No study blocks today, so there is nothing to check in.'
                : open.length === 0
                  ? "Today's blocks are all done."
                  : evening
                    ? 'How did today go? It takes about 30 seconds.'
                    : 'Check in any time today. It takes about 30 seconds.'}
            </p>
          )}
          {canCheckIn ? (
            <Button
              size="sm"
              variant={evening && !checkedIn ? 'primary' : 'secondary'}
              onClick={() => openForm()}
              icon={<Icon name="check-circle" size={16} />}
            >
              {checkedIn ? 'Check in the rest' : 'Check in'}
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function statusWord(item: WeekItem, answers: Record<string, CheckInAnswer>): string | null {
  if (item.kind !== 'block') return null;
  const a = answers[item.block.id];
  if (item.block.done) return 'Done';
  return a ? ANSWER_WORD[a] : null;
}

function DayList({ items, tz, now, answers }: { items: WeekItem[]; tz: string; now: string; answers: Record<string, CheckInAnswer> }) {
  const [showAll, setShowAll] = useState(false);
  if (items.length === 0) {
    return <p className="rounded-control border border-dashed border-line-strong px-3 py-3 text-sm text-ink-muted">Nothing planned today.</p>;
  }
  // What's on now and next first; the rest of the day is one tap away.
  const ahead = items.filter((i) => Date.parse(i.end) > Date.parse(now));
  const visible = showAll ? items : ahead.slice(0, SHOW_FIRST);
  return (
    <>
      {visible.length === 0 ? <p className="text-sm text-ink-soft">Nothing more planned today.</p> : (
        <ul aria-label="Today's plan" className="divide-y divide-line">
          {visible.map((item) => {
            const past = Date.parse(item.end) <= Date.parse(now);
            const status = statusWord(item, answers);
            return (
              <li key={item.id} className="flex items-baseline gap-3 py-2" data-kind={item.kind}>
                <span className={`nums w-28 shrink-0 text-sm ${past ? 'text-ink-muted' : 'text-ink-soft'}`}>
                  {formatTimeRange(item.start, item.end, tz)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block leading-snug font-medium break-words ${past ? 'text-ink-soft' : 'text-ink'}`}>
                    {item.kind === 'protected' ? <Icon name="lock" size={14} className="mr-1 inline -translate-y-px text-ink-muted" /> : null}
                    {item.title}
                  </span>
                  <span className="text-xs text-ink-muted">
                    {itemKindLabel(item)}
                    {item.kind === 'shift' && item.projected ? ' · est.' : ''}
                    {status ? (
                      <span className="font-medium text-ink-soft">
                        {' '}
                        · {status === 'Done' ? <Icon name="check" size={12} className="mr-0.5 inline -translate-y-px" /> : null}
                        {status}
                      </span>
                    ) : null}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {items.length > ahead.length || ahead.length > SHOW_FIRST ? (
        <Button variant="ghost" size="sm" className="-ml-3.5" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Show what is next' : `Show the whole day (${items.length})`}
        </Button>
      ) : null}
    </>
  );
}

function DueList({ title, items, tz }: { title: string; items: DueItem[]; tz: string }) {
  if (items.length === 0) return null;
  return (
    <div className="mt-4">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      <ul className="mt-2 space-y-1">
        {items.map((d) => (
          <li key={d.key} className="flex items-start gap-2 text-sm text-ink">
            <Icon name="bell" size={16} className="mt-0.5 shrink-0 text-ink-muted" />
            <span>
              {d.title} <span className="nums text-ink-soft">· {formatTime(d.due, tz)}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
