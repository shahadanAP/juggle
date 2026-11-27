import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../lib/appState';
import { formatDate } from '../../lib/format';
import { readLocal, writeLocal } from '../../lib/localData';
import type { ISODate, UserState } from '../../types';
import { HomeDay } from './HomeDay';
import { WeeksStrip } from '../radar/WeeksStrip';
import { DueSoon } from './DueSoon';
import { InsightsCard } from '../insights/InsightsCard';
import { Banner, ButtonLink, Card, Icon } from '../ui';
import { CheckInForm } from './CheckInForm';
import { CheckInResult } from './CheckInResult';
import { NextUp } from './NextUp';
import { TodayBoundary } from './TodayBoundary';
import { TodayProgress } from './TodayProgress';
import {
  answerCounts,
  itemsOn,
  missedCheckins,
} from './todayModel';
import { useCheckIn } from './useCheckIn';
import { useNow } from './useNow';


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
  const { mode, user } = useApp();
  const { input, schedule } = state;
  const now = useNow();
  const flow = useCheckIn(state, now);
  const { today, tz, answers, blocks, open, checkedIn, pending, pendingCheckin, form, showForm, canCheckIn, error, note, accepted, openForm } = flow;
  const scope = mode === 'signedIn' ? (user?.id ?? null) : null;
  const [, refresh] = useState(0);

  const items = useMemo(() => itemsOn(input, schedule, today), [input, schedule, today]);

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

  function dismissReminder() {
    dismissedRuns.add(runId);
    writeLocal(scope, 'today:reminderOff', missed.runKey);
    refresh((n) => n + 1);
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


  const next = items.find((i) => Date.parse(i.end) > Date.parse(now));

  return (
    <section aria-labelledby="today-title" className="mb-8 overflow-hidden rounded-panel border border-line bg-paper-raised shadow-float">
      {/* What's on now or next, read in one glance, on the same ruled indigo band as Settings. */}
      <div className="on-brand planner-rule-blue relative overflow-hidden bg-brand-700 px-5 pt-5 pb-6 text-white sm:px-7 sm:pt-6 sm:pb-7">
        <span aria-hidden="true" className="absolute -top-14 -right-14 h-28 w-28 rounded-full bg-highlight sm:-top-10 sm:-right-10 sm:h-56 sm:w-56" />
        <div className="relative">
          <h2 id="today-title" className="meta text-brand-100">
            Today, {formatDate(today, tz)}
          </h2>
        </div>
        <div className="relative">
          <NextUp item={next} now={now} tz={tz} courses={input.courses} />
        </div>
        <div className="relative mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          {canCheckIn ? (
            <button
              type="button"
              onClick={() => openForm()}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-highlight px-5 font-semibold text-ink shadow-card transition-[background-color,transform] duration-150 ease-out hover:bg-highlight-soft active:scale-[0.97]"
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

        {/* Today's study, how busy the day is, then deadlines as countdown tiles, then the rest of the day. */}
        <WeeksStrip input={input} />
        <TodayProgress blocks={blocks} answers={answers} now={now} tz={tz} courses={input.courses} />
        <HomeDay input={input} items={items} date={today} now={now} tz={tz} courses={input.courses} />

        <DueSoon input={input} today={today} tz={tz} />
        <InsightsCard input={input} schedule={schedule} now={now} tz={tz} />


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
            canUndo={flow.canUndo}
            focus={flow.justSaved}
            onAccept={flow.accept}
            onEdit={flow.edit}
            onUndo={flow.undo}
          />
        ) : null}

        {showForm ? (
          <CheckInForm
            blocks={open}
            tz={tz}
            now={now}
            initial={form?.initial}
            error={error}
            onSave={flow.save}
            onCancel={flow.cancel}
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
