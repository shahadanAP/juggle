import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApp } from '../../lib/appState';
import { buildPlanSchedule, isNotImplemented } from '../../lib/engine';
import { formatWeekLabel, nowIso, todayIso } from '../../lib/format';
import { track } from '../../lib/store';
import type { ISODate, ISODateTime, PlannerInput, ScheduleResult, UserState } from '../../types';
import { Celebrate } from '../motion';
import { Banner, Button, ErrorState, Icon, LoadingState, PageHeader } from '../ui';
import { hasForm } from './changeForms';
import { RebalanceCard } from './RebalanceCard';
import { changeFor } from './rebalanceChanges';
import { SomethingCameUp, type SomethingCameUpHandle } from './SomethingCameUp';
import { UnplacedCard } from './UnplacedCard';
import { WeekTimetable } from './WeekTimetable';
import {
  defaultWeek,
  itemsByDay,
  itemsForWeek,
  semesterWeeks,
  tzOf,
  weekHasConfirmedShifts,
  weekNumberOf,
} from './weekModel';

type Notice = { tone: 'success' | 'info'; text: string };

/**
 * This week (`/week`): the week's plan with classes, shifts and protected time, pinning,
 * unplaced hours, and "Something came up" → Rebalance card (Accept / Edit / Undo).
 * Expects a plan (`state` non-null); the page handles loading and "no plan yet".
 */
export function WeekScreen({ state }: { state: UserState }) {
  const { setSchedule } = useApp();
  const { input, schedule } = state;
  const [buildError, setBuildError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const latestInput = useRef(input);
  useEffect(() => {
    latestInput.current = input;
  });

  // A plan without a schedule yet: build one (loading state while it runs).
  const needsSchedule = schedule === null;
  useEffect(() => {
    if (!needsSchedule) return;
    const t = setTimeout(() => {
      try {
        setSchedule(buildPlanSchedule(latestInput.current, { from: nowIso() }));
      } catch (err) {
        setBuildError(
          isNotImplemented(err)
            ? "Planning study time isn't available in this version yet. Your classes and shifts are saved."
            : "Juggle couldn't plan your study time. Your data is safe; try again.",
        );
      }
    }, 0);
    return () => clearTimeout(t);
  }, [needsSchedule, attempt, setSchedule]);

  if (buildError) {
    return (
      <div>
        <PageHeader kicker="This week" title="Your week" />
        <ErrorState title="Your week couldn't be planned" message={buildError} onRetry={() => {
            setBuildError(null);
            setAttempt((n) => n + 1);
          }}
        />
      </div>
    );
  }
  if (!schedule) return <LoadingState label="Planning your week…" rows={4} />;
  return <WeekView state={state} input={input} schedule={schedule} />;
}

function WeekView({ state, input, schedule }: { state: UserState; input: PlannerInput; schedule: ScheduleResult }) {
  const { setSchedule, canUndo, acceptRebalance, undoRebalance, setRebalanceExplanation } = useApp();
  const tz = tzOf(input);
  const today = todayIso(tz);
  const weeks = semesterWeeks(input);
  const current = defaultWeek(input, today);
  const [weekStart, setWeekStart] = useState<ISODate>(current);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [cheer, setCheer] = useState(0);
  const noticeRef = useRef<HTMLDivElement>(null);
  const sheet = useRef<SomethingCameUpHandle>(null);
  const [params, setParams] = useSearchParams();

  // "Something came up" from the sidebar, Home or search lands here as /week?add=1: open the form.
  useEffect(() => {
    if (params.get('add') !== '1') return;
    setParams((p) => {
      p.delete('add');
      return p;
    }, { replace: true });
    sheet.current?.open();
  }, [params, setParams]);

  const index = weeks.indexOf(weekStart);
  const weekNumber = weekNumberOf(input, weekStart);
  const days = useMemo(() => itemsByDay(itemsForWeek(input, schedule, weekStart), weekStart, tz), [input, schedule, weekStart, tz]);
  const confirmed = weekHasConfirmedShifts(input, weekStart);
  const estimated = !confirmed && input.shiftPatterns.length > 0;
  const isBreak = input.breakWeeks.includes(weekStart);

  const pending = state.lastRebalance;
  const remembered = changeFor(pending?.result);
  const diff = pending?.result.diff;
  const movedFrom = useMemo(() => new Map<string, ISODateTime>((diff?.moved ?? []).map((m) => [m.blockId, m.from.start])), [diff]);
  const addedIds = useMemo(() => new Set((diff?.added ?? []).map((b) => b.id)), [diff]);

  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);

  function togglePin(blockId: string) {
    const block = schedule.blocks.find((b) => b.id === blockId);
    if (!block) return;
    const pinned = !block.pinned;
    setSchedule({ ...schedule, blocks: schedule.blocks.map((b) => (b.id === blockId ? { ...b, pinned } : b)) });
    if (pinned) void track('block_pinned', { kind: block.kind });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        kicker={weekStart === current ? 'This week' : 'Your week'}
        icon="calendar"
        title={formatWeekLabel(weekNumber, weekStart)}
        lead={isBreak ? 'Break week: no classes.' : undefined}
        actions={<SomethingCameUp ref={sheet} weekStart={weekStart} onApplied={() => setNotice(null)} />}
        className="mb-2!"
      />

      <nav aria-label="Weeks" className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:items-center">
        <Button
          variant="secondary"
          size="sm"
          className="whitespace-nowrap"
          disabled={index <= 0}
          onClick={() => setWeekStart(weeks[index - 1])}
          aria-label="Previous week"
          icon={<Icon name="arrow-left" size={16} />}
        >
          Previous<span className="hidden sm:inline">&nbsp;week</span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="whitespace-nowrap"
          disabled={weekStart === current}
          onClick={() => setWeekStart(current)}
        >
          This week
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="flex-row-reverse whitespace-nowrap"
          disabled={index < 0 || index >= weeks.length - 1}
          onClick={() => setWeekStart(weeks[index + 1])}
          aria-label="Next week"
          icon={<Icon name="arrow-right" size={16} />}
        >
          Next<span className="hidden sm:inline">&nbsp;week</span>
        </Button>
      </nav>

      {notice ? (
        <div ref={noticeRef} tabIndex={-1} className="relative focus:outline-none">
          {notice.tone === 'success' ? (
            <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-6 z-10 h-0 w-0">
              <Celebrate burst={cheer} />
            </span>
          ) : null}
          <Banner tone={notice.tone} onDismiss={() => setNotice(null)}>
            {notice.text}
          </Banner>
        </div>
      ) : null}

      {pending ? (
        <RebalanceCard
          input={input}
          goals={input.goals}
          result={pending.result}
          change={remembered?.change ?? null}
          summary={remembered?.summary ?? null}
          explanation={pending.explanation}
          canUndo={canUndo}
          onExplained={setRebalanceExplanation}
          onAccept={() => {
            acceptRebalance();
            setNotice({ tone: 'success', text: 'Plan updated.' });
            setCheer((n) => n + 1);
          }}
          onUndo={() => {
            undoRebalance();
            setNotice({ tone: 'info', text: 'Back to your previous plan.' });
          }}
          onEdit={
            remembered && !hasForm(remembered.change)
              ? null
              : () => {
                  const change = remembered?.change;
                  if (!change) return;
                  undoRebalance();
                  setNotice(null);
                  sheet.current?.open(change);
                }
          }
        />
      ) : null}

      {pending ? (
        <p className="text-sm text-ink-soft">
          Blocks marked <span className="font-medium text-brand-800">Moved</span> or <span className="font-medium text-brand-800">New</span>{' '}
          changed with this update. Pinning is paused until you accept or undo it.
        </p>
      ) : null}

      <WeekTimetable
        input={input}
        schedule={schedule}
        days={days}
        tz={tz}
        today={today}
        movedFrom={movedFrom}
        addedIds={addedIds}
        pinDisabled={!!pending}
        onTogglePin={togglePin}
      />

      {estimated ? (
        <Banner
          tone="info"
          title="Shifts this week are estimates"
          action={
            <Button size="sm" variant="secondary" onClick={() => sheet.current?.openKind('confirm_week_shifts')}>
              Confirm roster
            </Button>
          }
        >
          Shifts marked est. come from your usual week. Confirm them when your roster is out.
        </Banner>
      ) : null}

      <UnplacedCard input={input} schedule={schedule} weekStart={weekStart} />
    </div>
  );
}
