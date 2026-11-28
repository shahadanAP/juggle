import { useEffect, useMemo, useState } from 'react';
import { applicationStageFor, pendingFollowUps, type ApplicationAnswer } from '../../logic';
import { useApp } from '../../lib/appState';
import { formatDate } from '../../lib/format';
import { readLocal, writeLocal } from '../../lib/localData';
import type { ISODate, UserState } from '../../types';
import { WeeksStrip } from '../radar/WeeksStrip';
import { Banner, ButtonLink, Card, Icon } from '../ui';
import { CheckInForm } from './CheckInForm';
import { CheckInPrompt } from './CheckInPrompt';
import { CheckInResult } from './CheckInResult';
import { DueSummary } from './DueSummary';
import { ExamNeedTile } from './ExamNeedTile';
import { FollowUpCard } from './FollowUpCard';
import { NextDays } from './NextDays';
import { NextUp } from './NextUp';
import { TodayBoundary } from './TodayBoundary';
import {
  answerCounts,
  itemsOn,
  missedCheckins,
} from './todayModel';
import { withSittings } from './dayPlan';
import { useCheckIn } from './useCheckIn';
import { useNow } from './useNow';


/** Reminders dismissed in this session (also remembered per device when signed in). */
const dismissedRuns = new Set<string>();

/** Home as a summary: what's on, what's due, the next week and the weeks ahead, plus the check-in (FR-24). */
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
  const { mode, user, updateInput } = useApp();
  const { input, schedule } = state;
  const now = useNow();
  const flow = useCheckIn(state, now);
  const { today, tz, answers, blocks, open, checkedIn, pending, pendingCheckin, form, showForm, canCheckIn,
    ready, error, note, accepted, openForm } = flow;
  const scope = mode === 'signedIn' ? (user?.id ?? null) : null;
  const [, refresh] = useState(0);

  const items = useMemo(() => withSittings(itemsOn(input, schedule, today), input, today), [input, schedule, today]);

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

  // Applications whose deadline passed while still "Researching": the one thing the plan can't know
  // on its own. Each id, once answered or dismissed here, is never asked about again on this device.
  const seenFollowUps = useMemo(() => new Set(readLocal<string[]>(scope, 'today:followUpsSeen', [])), [scope]);
  const followUps = useMemo(
    () => pendingFollowUps(input, schedule, now, seenFollowUps).filter((a) => a.kind === 'application'),
    [input, schedule, now, seenFollowUps],
  );

  function settleFollowUp(id: string) {
    writeLocal(scope, 'today:followUpsSeen', [...seenFollowUps, id]);
    refresh((n) => n + 1);
  }

  function answerFollowUp(id: string, answer: ApplicationAnswer) {
    const appId = id.replace(/^application:/, '');
    const stage = applicationStageFor(answer);
    if (stage) {
      updateInput((prev) => ({ ...prev, applications: prev.applications.map((a) => (a.id === appId ? { ...a, stage, submittedAt: now } : a)) }));
    }
    settleFollowUp(id);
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
    <section aria-labelledby="today-title" className="mb-8 space-y-5">
      {/* A slim band: the date and what's on, in the theme's indigo without taking over the page. */}
      <header className="on-brand planner-rule-blue relative overflow-hidden rounded-card bg-brand-700 px-4 py-3 text-white sm:px-6">
        <span aria-hidden="true" className="pointer-events-none absolute -top-10 -right-8 size-24 rounded-full bg-highlight sm:-top-14 sm:-right-6 sm:size-32" />
        <div className="relative pr-14 sm:pr-24">
          <h1 id="today-title" className="meta text-brand-100">
            Today, {formatDate(today, tz)}
          </h1>
          <NextUp item={next} now={now} tz={tz} courses={input.courses} />
        </div>
      </header>

      <div className="calm">
        <DueSummary input={input} schedule={schedule} blocks={blocks} today={today} now={now} tz={tz} />
      </div>
      <ExamNeedTile input={input} today={today} tz={tz} />

      {/* Each section is its own card, so they read apart. */}
      <div className="calm space-y-4 empty:hidden">
        {showReminder ? (
          <Banner tone="info" className="mb-3" onDismiss={dismissReminder}>
            No check-ins for a couple of days, and that&apos;s fine. A quick one when it suits you keeps the plan realistic.
          </Banner>
        ) : null}

        {followUps.length > 0 ? <FollowUpCard asks={followUps} onAnswer={answerFollowUp} onDismiss={settleFollowUp} /> : null}

        {canCheckIn ? <CheckInPrompt titles={ready.map((b) => b.title)} again={checkedIn} onStart={() => openForm()} /> : null}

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


        {schedule === null ? (
          <p className="mt-2 text-sm text-ink-soft">
            Study blocks aren&apos;t planned yet.{' '}
            <ButtonLink to="/week" variant="ghost" size="sm">
              Plan them on This week
            </ButtonLink>
          </p>
        ) : null}

        {/* After saving: what was checked in today. */}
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

      <div className="calm">
        <NextDays input={input} schedule={schedule} today={today} now={now} tz={tz} />
      </div>
      <WeeksStrip input={input} schedule={schedule} />
    </section>
  );
}
