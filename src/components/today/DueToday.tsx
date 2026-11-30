import { useMemo, useState } from 'react';
import { formatDate, formatTime } from '../../lib/format';
import type { UserState } from '../../types';
import { ButtonLink, Icon } from '../ui';
import { Sheet } from '../week/Sheet';
import { CheckInForm } from './CheckInForm';
import { CheckInResult } from './CheckInResult';
import { DayList } from './DayList';
import { DayDone } from './DayDone';
import { DayRibbon } from './DayRibbon';
import { dayRange, focusIndex, mergeRuns, readyToCheckIn, studyProgress, unanswered, withSittings } from './dayPlan';
import { dueDetail } from './dueDetails';
import { duePrep } from './duePrep';
import { DuePicker } from './DuePicker';
import { DueSheet } from './DueSheet';
import { DueTiles } from './DueTiles';
import { NowCard } from './NowCard';
import { TodayBanner } from './TodayBanner';
import { dueOn, itemsOn } from './todayModel';
import { useCheckIn } from './useCheckIn';
import { useNow } from './useNow';

function headline(due: number, left: number, planned: number, allDone: boolean): string {
  if (due === 0 && planned === 0) return 'A free day';
  const sessions = left > 0 ? `${left} ${left === 1 ? 'session' : 'sessions'} left today` : allDone ? 'all done' : 'nothing left today';
  return [due > 0 ? `${due} due today` : 'Nothing due today', planned === 0 ? null : sessions].filter(Boolean).join(' · ');
}

/**
 * The Today screen: the whole day as one ribbon (tap or drag to look at any part of it), the one
 * thing in focus, and today's deadlines as tiles (later ones live on Home and the Radar). Two columns on a desktop.
 */
export function DueToday({ state }: { state: UserState }) {
  const { input, schedule } = state;
  const now = useNow();
  const flow = useCheckIn(state, now);
  const { today, tz, answers, blocks } = flow;
  // The day's plan is rebuilt only when the plan, the day or the minute changes: dragging along the
  // ribbon re-renders this screen at every run it passes.
  const items = useMemo(() => dueOn(input, today), [input, today]);
  // Classes, shifts, study and events. Protected time is yours, so it isn't planned work.
  const runs = useMemo(
    () => mergeRuns(withSittings(itemsOn(input, schedule, today), input, today).filter((i) => i.kind !== 'protected')),
    [input, schedule, today],
  );
  const range = useMemo(() => dayRange(runs, today, tz, now), [runs, today, tz, now]);
  const progress = studyProgress(blocks, answers);
  const anyEnded = blocks.some((b) => Date.parse(b.end) <= Date.parse(now));
  const details = useMemo(() => items.map((d) => dueDetail(d, input, schedule, now)), [items, input, schedule, now]);
  const preps = useMemo(() => items.map((d) => duePrep(d, input, schedule, now)), [items, input, schedule, now]);

  const [picked, setPicked] = useState<string | null>(null);
  const [backToNow, setBackToNow] = useState(false);
  const pick = (i: number) => {
    setPicked(runs[i].key);
    setBackToNow(false);
  };
  const [openKeys, setOpenKeys] = useState<string[] | null>(null);
  const anchor = focusIndex(runs, now);
  const pickedIndex = picked === null ? -1 : runs.findIndex((r) => r.key === picked);
  const selected = pickedIndex >= 0 ? pickedIndex : anchor;
  const left = runs.filter((r) => Date.parse(r.end) > Date.parse(now)).length;
  const open = openKeys?.length === 1 ? details.find((d) => d.due.key === openKeys[0]) : undefined;
  const choosing = openKeys && openKeys.length > 1 ? details.filter((d) => openKeys.includes(d.due.key)) : null;
  const toCheckIn = runs.reduce((n, r) => n + unanswered(r, answers, now), 0);
  const checkIn = flow.canCheckIn ? () => flow.openForm() : undefined;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <TodayBanner
        kicker={formatDate(today, tz)}
        title={headline(items.length, left, runs.length, progress.total > 0 && progress.fraction >= 1)}
        progress={progress}
        anyEnded={anyEnded}
      />

      <section aria-labelledby="today-day-title" className="rounded-panel border border-line bg-paper-raised px-3 pt-1 pb-2 shadow-card sm:px-5 sm:pb-3">
        <h2 id="today-day-title" className="sr-only">
          Your day
        </h2>
        <DayRibbon
          runs={runs}
          range={range}
          now={now}
          tz={tz}
          courses={input.courses}
          pins={details.map((d) => ({
            key: d.due.key,
            due: d.due.due,
            name: `${d.course ? `${d.course.code} ` : ''}${d.title}`,
          }))}
          selected={selected}
          onSelect={pick}
          onOpenPins={setOpenKeys}
          answers={answers}
        />
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-6">
        <div className="min-w-0 space-y-3">
          {flow.pendingCheckin && flow.pending ? (
            <CheckInResult
              input={input}
              checkin={flow.pendingCheckin}
              result={flow.pending.result}
              today={flow.pendingCheckin.date}
              canUndo={flow.canUndo}
              focus={flow.justSaved}
              onAccept={flow.accept}
              onEdit={flow.edit}
              onUndo={flow.undo}
            />
          ) : null}
          {flow.note ? (
            <p role="status" className="text-sm text-ink-soft">
              {flow.note}
            </p>
          ) : null}
          {selected !== null ? (
            <NowCard
              key={runs[selected].key}
              run={runs[selected]}
              now={now}
              tz={tz}
              courses={input.courses}
              answers={answers}
              isNext={selected === runs.findIndex((r) => Date.parse(r.start) > Date.parse(now))}
              onBack={
                anchor !== null && selected !== anchor
                  ? () => {
                      setPicked(null);
                      setBackToNow(true);
                    }
                  : undefined
              }
              takeFocus={backToNow && selected === anchor}
              onCheckIn={readyToCheckIn(runs[selected], answers, now) > 0 ? checkIn : undefined}
            />
          ) : (
            <DayDone planned={runs.length > 0} allDone={progress.total > 0 && progress.fraction >= 1} toCheckIn={toCheckIn} onCheckIn={checkIn} />
          )}
          <DayList runs={runs} now={now} tz={tz} courses={input.courses} selected={selected} onSelect={pick} />
        </div>
        <div className="min-w-0 space-y-5">
          {details.length > 0 ? (
            <DueTiles details={details} preps={preps} now={now} tz={tz} onOpen={(key) => setOpenKeys([key])} />
          ) : (
            <section aria-label="Due today" className="flex items-center gap-3 rounded-card border border-dashed border-line-strong p-4">
              <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-ok-bg text-ok">
                <Icon name="check" size={18} />
              </span>
              <p className="min-w-0 flex-1 text-sm text-ink-soft">Nothing is due today.</p>
              <ButtonLink to="/week" size="sm" variant="ghost" className="-mr-2">
                This week
              </ButtonLink>
            </section>
          )}
        </div>
      </div>

      {flow.showForm ? (
        <Sheet title="Check in" description="How did today's study go?" onClose={flow.cancel}>
          <CheckInForm
            blocks={flow.open}
            classes={flow.classes}
            initialClasses={flow.classAnswers}
            tz={tz}
            now={now}
            initial={flow.form?.initial}
            error={flow.error}
            onSave={flow.save}
            onCancel={flow.cancel}
          />
        </Sheet>
      ) : null}

      {open ? <DueSheet detail={open} input={input} now={now} tz={tz} onClose={() => setOpenKeys(null)} /> : null}
      {choosing ? (
        <DuePicker
          title={`Due at ${formatTime(choosing[0].due.due, tz)}`}
          details={choosing}
          onPick={(key) => setOpenKeys([key])}
          onClose={() => setOpenKeys(null)}
        />
      ) : null}
    </div>
  );
}
