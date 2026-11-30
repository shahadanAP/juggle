import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { applicationStageFor, pendingFollowUps, type ApplicationAnswer } from '../../logic';
import { useApp } from '../../lib/appState';
import { formatDate } from '../../lib/format';
import { readLocal, writeLocal } from '../../lib/localData';
import type { ISODate, UserState } from '../../types';
import { Banner, Button, ButtonLink, Card, EmptyState, Icon } from '../ui';
import { CheckInForm } from './CheckInForm';
import { CheckInPrompt } from './CheckInPrompt';
import { CheckInResult } from './CheckInResult';
import { DueSummary } from './DueSummary';
import { WeeklyTutorialRow } from '../tutorials/WeeklyTutorialRow';
import { ConnectD2lRow } from './ConnectD2lRow';
import { D2lMarksRow } from './D2lMarksRow';
import { PastItemsRow } from './PastItemsRow';
import { D2lTrackRow } from './D2lTrackRow';
import { FollowUpRow } from './FollowUpCard';
import { NextUp } from './NextUp';
import { recruitingDone } from '../../logic';
import { TodayBoundary } from './TodayBoundary';
import {
  answerCounts,
  dueOn,
  itemsOn,
  missedCheckins,
} from './todayModel';
import { withSittings } from './dayPlan';
import { useCheckIn } from './useCheckIn';
import { useNow } from './useNow';


/** Reminders dismissed in this session (also remembered per device when signed in). */
const dismissedRuns = new Set<string>();

/** Home as a summary: what's on, what's due, the next week and the weeks ahead, plus the check-in (FR-24). */
/** "Good morning" / "Good afternoon" / "Good evening", by the student's own clock. */
function greetingFor(now: string, tz: string): string {
  const h = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: tz }).format(new Date(now))) % 24;
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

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
  const { mode, user, startDemo, demoStatus, updateInput } = useApp();
  const navigate = useNavigate();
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
    // Done applying (got the internship): stop asking about application deadlines.
    () => (recruitingDone(input) ? [] : pendingFollowUps(input, schedule, now, seenFollowUps).filter((a) => a.kind === 'application')),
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
        <ButtonLink to="/progress" variant="ghost" size="sm" className="mt-1 -ml-3.5">
          Look back on the term
        </ButtonLink>
      </Card>
    );
  }


  const next = items.find((i) => Date.parse(i.end) > Date.parse(now));
  // A brand-new plan: one clear first step instead of near-empty cards.
  const noCourses = input.courses.length === 0;
  const dueToday = dueOn(input, today).length > 0;
  async function tryDemo() {
    if (await startDemo()) navigate('/');
  }

  return (
    <section aria-labelledby="today-title" className="mb-8 space-y-5">
      {/* A greeting, then the one line that matters right now; the due-today card is the focal point. */}
      <header data-spotlight-ignore="true" className="on-brand planner-rule-blue relative overflow-hidden rounded-[28px] bg-brand-700 px-6 py-6 text-white shadow-[0_24px_48px_-28px_var(--color-brand-700)] sm:px-8 sm:py-7">
        <span aria-hidden="true" className="pointer-events-none absolute -top-14 -right-10 size-40 rounded-full bg-highlight sm:size-48" />
        <div className="relative pr-24 sm:pr-36">
        <p className="text-[13px] font-semibold tracking-wide text-brand-100 uppercase">{formatDate(today, tz)}</p>
        <h1 id="today-title" aria-label={`Today, ${formatDate(today, tz)}`} className="mt-1 font-display text-[34px] leading-[1.1] font-extrabold tracking-tight sm:text-[44px]">
          {greetingFor(now, tz)}
        </h1>
        <p className="mt-1.5 text-[17px] leading-snug text-brand-100">
          <NextUp item={next} now={now} tz={tz} courses={input.courses} bare />
        </p>
        </div>
      </header>

      {noCourses ? (
        <EmptyState
          title="Start with your courses"
          description="Add a course outline and Juggle finds every deadline. Takes about 2 minutes."
          action={
            <>
              <ButtonLink to="/start">Add a course</ButtonLink>
              {mode !== 'demo' ? (
                <Button variant="ghost" onClick={() => void tryDemo()} loading={demoStatus === 'loading'} loadingText="Loading demo…">
                  Try Priya&apos;s demo semester
                </Button>
              ) : null}
            </>
          }
        />
      ) : (
        <div className="calm">
          <DueSummary input={input} schedule={schedule} blocks={blocks} today={today} now={now} tz={tz} emphasized={dueToday} />
        </div>
      )}

      {/* Each section is its own card, so they read apart. */}
      <div className="calm space-y-4 empty:hidden">
        {showReminder ? (
          <Banner tone="info" className="mb-3" onDismiss={dismissReminder}>
            No check-ins for a couple of days, and that&apos;s fine. A quick one when it suits you keeps the plan realistic.
          </Banner>
        ) : null}

        {followUps.length > 0 ? <FollowUpRow asks={followUps} onAnswer={answerFollowUp} onDismiss={settleFollowUp} /> : null}

        <ConnectD2lRow />

        <D2lTrackRow state={state} now={Date.parse(now)} />

        <PastItemsRow state={state} now={Date.parse(now)} />

        <D2lMarksRow state={state} />

        <WeeklyTutorialRow />

        {canCheckIn ? (
          <CheckInPrompt
            titles={ready.length > 0 ? ready.map((b) => b.title) : flow.classesOpen.map((c) => `${c.code} class`)}
            again={checkedIn}
            onStart={() => openForm()}
          />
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
            classes={flow.classes}
            initialClasses={flow.classAnswers}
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
              Plan them in your calendar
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

    </section>
  );
}
