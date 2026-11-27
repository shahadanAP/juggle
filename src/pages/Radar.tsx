import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { FixList, type FixStatus } from '../components/radar/FixList';
import { RadarLegend, RadarSummary, WorkCapBanner } from '../components/radar/RadarParts';
import { fixKey, movedBlocksKept, planFixMove } from '../components/radar/applyFix';
import { dueItemsByDate, fixesByWeek, plural, summarize, weekTiming } from '../components/radar/radarUtils';
import { WeekRow } from '../components/radar/WeekRow';
import { Button, ButtonLink, EmptyState, ErrorState, Icon, LoadingState, PageHeader } from '../components/ui';
import { useApp } from '../lib/appState';
import { keepCarried } from '../lib/carry';
import {
  buildPlanSchedule,
  computeWeeklyLoad,
  isNotImplemented,
  isUsingMocks,
  subscribeMockUsage,
  suggestFixes,
  workCapMessages,
} from '../lib/engine';
import { DEFAULT_TIMEZONE, formatWeekLabel, nowIso, todayIso, weekStartOf } from '../lib/format';
// Analytics only (never throws). Proposed: expose `track` from useApp() or a lib/analytics module.
import { track } from '../lib/store';
import type { FixSuggestion, ISODate, ScheduleResult, WeekLoad } from '../types';

/** Weeks shown before "Show all": a month ahead is what a student plans around. */
const AHEAD_FIRST = 4;

interface UndoEntry {
  key: string;
  prev: ScheduleResult | null;
}

function forecastErrorMessage(err: unknown): string {
  if (isNotImplemented(err)) {
    return "The week-by-week forecast isn't switched on in this version yet. Your plan is safe. Try again a little later.";
  }
  return 'Something went wrong working out your weeks. Your plan is safe. Try again.';
}

/**
 * Crunch Radar (`/`, home once there's a plan). One row per week from `computeWeeklyLoad`, with
 * status (icon + word), load bar, hours, "est.", same-day flags (bolt icon), and for upcoming red weeks the top
 * items plus "See fixes" from `suggestFixes`.
 *
 * Apply a fix: the moved prep chunks are pinned into free time in the earlier week (see
 * components/radar/applyFix.ts), then the schedule is rebuilt with every current block locked
 * (`buildPlanSchedule(input, { from: now, locked })`) and saved with `setSchedule`. The previous
 * schedule is kept on an undo stack in this screen, so the latest Apply can be undone at once.
 * The planner input is never changed, so Undo restores the plan exactly.
 *
 * `scrollToCurrent`: bring the current week into view on load. Home turns it off, because the Today card
 * sits above and would be scrolled away (earlier weeks are folded, so the current week is the first row).
 */
export function Radar({ scrollToCurrent = true, embedded = false }: { scrollToCurrent?: boolean; /** On Home, under the Today card: a smaller heading, so it reads as a section of the page. */ embedded?: boolean }) {
  const { ready, stateLoading, loadError, reloadState, state, setSchedule } = useApp();
  const usingMocks = useSyncExternalStore(subscribeMockUsage, isUsingMocks, () => false);
  const [attempt, setAttempt] = useState(0);
  const [showPast, setShowPast] = useState(false);
  const [showAllAhead, setShowAllAhead] = useState(false);
  const [openWeeks, setOpenWeeks] = useState<ReadonlySet<ISODate>>(() => new Set());
  const [statusByKey, setStatusByKey] = useState<Record<string, FixStatus | undefined>>({});
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);

  const input = state?.input ?? null;
  const schedule = state?.schedule ?? null;
  const tz = input?.profile.timezone || DEFAULT_TIMEZONE;
  const currentWeekStart = useMemo(() => weekStartOf(todayIso(tz), tz), [tz]);
  const isEmpty = !input || input.courses.length === 0 || input.courses.every((c) => c.deliverables.length === 0);

  const forecast = useMemo<{ weeks: WeekLoad[]; error: string | null }>(() => {
    void attempt; // a retry recomputes
    if (!input || isEmpty) return { weeks: [], error: null };
    try {
      return { weeks: computeWeeklyLoad(input), error: null };
    } catch (err) {
      return { weeks: [], error: forecastErrorMessage(err) };
    }
  }, [input, isEmpty, attempt]);
  const weeks = forecast.weeks;

  const fixes = useMemo<{ byWeek: Map<ISODate, FixSuggestion[]>; error: string | null }>(() => {
    if (!input || weeks.length === 0 || !weeks.some((w) => w.status === 'red')) return { byWeek: new Map(), error: null };
    try {
      return { byWeek: fixesByWeek(suggestFixes(input, weeks)), error: null };
    } catch {
      return { byWeek: new Map(), error: "Suggestions aren't available right now." };
    }
  }, [input, weeks]);

  const capMessages = useMemo(() => {
    if (weeks.length === 0) return [];
    try {
      return workCapMessages(weeks);
    } catch {
      return []; // the per-week note on each row still shows the hours
    }
  }, [weeks]);

  const dueByDate = useMemo(() => (input ? dueItemsByDate(input) : new Map<ISODate, string[]>()), [input]);
  const weeksByStart = useMemo(() => new Map(weeks.map((w) => [w.weekStart, w])), [weeks]);
  const summary = useMemo(() => summarize(weeks, currentWeekStart), [weeks, currentWeekStart]);
  const pastWeeks = useMemo(() => weeks.filter((w) => w.weekStart < currentWeekStart), [weeks, currentWeekStart]);
  const aheadWeeks = summary.ahead;
  const semesterOver = weeks.length > 0 && aheadWeeks.length === 0;

  // Analytics: once per visit, after the forecast is shown.
  const viewed = useRef(false);
  useEffect(() => {
    if (viewed.current || weeks.length === 0) return;
    viewed.current = true;
    void track('radar_viewed', { weeks: weeks.length, overloaded: summary.red.length });
  }, [weeks, summary.red.length]);

  // Bring the current week into view on load.
  const currentRow = useRef<HTMLLIElement | null>(null);
  const scrolled = useRef(false);
  useEffect(() => {
    if (!scrollToCurrent || scrolled.current || !currentRow.current) return;
    scrolled.current = true;
    currentRow.current.scrollIntoView?.({ block: 'nearest' });
  }, [weeks, scrollToCurrent]);

  const toggleWeek = useCallback((weekStart: ISODate) => {
    setOpenWeeks((prev) => {
      const next = new Set(prev);
      if (next.has(weekStart)) next.delete(weekStart);
      else next.add(weekStart);
      return next;
    });
  }, []);

  const onApply = useCallback(
    (fix: FixSuggestion) => {
      if (!input) return;
      const key = fixKey(fix);
      const target = weeksByStart.get(fix.toWeekStart);
      const now = nowIso();
      try {
        const base = schedule ?? buildPlanSchedule(input, { from: now });
        const result = planFixMove(input, base, fix, {
          now,
          targetWeekNumber: target?.weekNumber ?? 1,
          targetWeekLabel: target ? `Week ${target.weekNumber}` : undefined,
        });
        if (!result.ok) {
          setStatusByKey((s) => ({ ...s, [key]: { kind: 'error', message: result.reason } }));
          return;
        }
        const next = keepCarried(base, buildPlanSchedule(input, { from: now, locked: result.plan.locked }), []);
        if (!movedBlocksKept(next, result.plan.moved)) throw new Error('The rebuilt plan dropped the moved prep.');
        setSchedule(next);
        setUndoStack((stack) => [...stack, { key, prev: schedule }]);
        setStatusByKey((s) => ({ ...s, [key]: { kind: 'applied', hours: result.plan.hoursMoved, undoable: true } }));
        void track('fix_applied', { hours: result.plan.hoursMoved });
      } catch {
        setStatusByKey((s) => ({
          ...s,
          [key]: { kind: 'error', message: "Couldn't apply this fix. Your plan hasn't changed." },
        }));
      }
    },
    [input, schedule, weeksByStart, setSchedule],
  );

  const onUndo = useCallback(
    (fix: FixSuggestion) => {
      const key = fixKey(fix);
      const top = undoStack[undoStack.length - 1];
      if (!top || top.key !== key) return;
      setSchedule(top.prev);
      setUndoStack((stack) => stack.slice(0, -1));
      setStatusByKey((s) => ({ ...s, [key]: { kind: 'undone' } }));
    },
    [undoStack, setSchedule],
  );

  const seeFixes = useCallback((weekStart: ISODate) => {
    setShowAllAhead(true);
    setOpenWeeks((prev) => new Set(prev).add(weekStart));
    requestAnimationFrame(() => document.querySelector(`[data-week="${weekStart}"]`)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }));
  }, []);

  // Only the most recent Apply can be undone (undoing an older one would also undo later ones).
  const topKey = undoStack[undoStack.length - 1]?.key;
  const statusForRender = useMemo(() => {
    const out: Record<string, FixStatus | undefined> = {};
    for (const [k, v] of Object.entries(statusByKey)) {
      out[k] = v?.kind === 'applied' ? { ...v, undoable: k === topKey } : v;
    }
    return out;
  }, [statusByKey, topKey]);

  if (!ready || stateLoading) return <LoadingState label="Loading your forecast…" rows={4} />;
  if (loadError) {
    return <ErrorState title="Your plan didn't load" message={loadError} onRetry={() => void reloadState()} />;
  }

  const header = embedded ? (
    <header className="mb-5">
      <p className="meta mb-1.5 text-brand-700">Crunch Radar</p>
      <h1 className="font-display text-2xl leading-tight font-extrabold tracking-[-0.02em] text-ink">Your semester, week by week</h1>
    </header>
  ) : (
    <PageHeader kicker="Crunch Radar" icon="chart" title="Your semester, week by week" />
  );

  const previewHint =
    import.meta.env.DEV && usingMocks ? (
      <p className="mb-6 flex items-start gap-2 rounded-control border border-dashed border-line-strong bg-paper-sunk px-3 py-2 text-sm text-ink-soft">
        <Icon name="info" size={16} className="mt-0.5 shrink-0 text-ink-muted" />
        <span>
          <span className="font-medium text-ink">Preview data</span>: some planning code isn&apos;t merged yet, so these
          weeks come from sample estimates (dev builds only).
        </span>
      </p>
    ) : null;

  if (isEmpty || !input) {
    return (
      <div>
        {header}
        <EmptyState
          title="No weeks to forecast yet"
          description="Add your courses with their deadlines and your usual shifts, and Juggle will show how full each week looks."
          action={<ButtonLink to="/start">Add courses</ButtonLink>}
        />
      </div>
    );
  }

  if (forecast.error) {
    return (
      <div>
        {header}
        <ErrorState title="Your forecast didn't load" message={forecast.error} onRetry={() => setAttempt((n) => n + 1)} />
      </div>
    );
  }

  if (weeks.length === 0) {
    return (
      <div>
        {header}
        <EmptyState
          title="No weeks to forecast yet"
          description="Check your term dates, then Juggle can show how full each week looks."
          action={<ButtonLink to="/start">Check term dates</ButtonLink>}
        />
      </div>
    );
  }

  const pastOpen = showPast || semesterOver;
  const hasJob = input.shiftPatterns.length > 0 || input.shifts.length > 0;

  const firstAhead = aheadWeeks[0]?.weekStart;
  const renderRow = (week: WeekLoad, i: number) => {
    const timing = weekTiming(week.weekStart, currentWeekStart);
    const canFix = week.status === 'red' && timing !== 'past';
    const open = openWeeks.has(week.weekStart);
    return (
      <WeekRow
        key={week.weekStart}
        ref={timing === 'current' ? currentRow : undefined}
        week={week}
        timing={timing}
        tz={tz}
        dueByDate={dueByDate}
        fixesOpen={open}
        onToggleFixes={canFix ? () => toggleWeek(week.weekStart) : undefined}
        showMessageLink={canFix && hasJob}
        labelLine={week.weekStart === firstAhead}
        courses={input.courses}
        revealDelay={Math.min(i, 3) * 70}
        fixPanel={
          canFix && open ? (
            <FixList
              fixes={fixes.byWeek.get(week.weekStart) ?? []}
              error={fixes.error}
              weeksByStart={weeksByStart}
              currentWeekStart={currentWeekStart}
              schedule={schedule}
              tz={tz}
              statusByKey={statusForRender}
              onApply={onApply}
              onUndo={onUndo}
            />
          ) : null
        }
      />
    );
  };

  return (
    <div>
      {header}
      {previewHint}
      <div className="space-y-6">
        {/* On Home the weeks-ahead card above already gives this answer. */}
        {embedded ? null : <RadarSummary summary={summary} semesterOver={semesterOver} onSeeFixes={seeFixes} />}
        <WorkCapBanner messages={capMessages} />

        <section aria-labelledby="radar-weeks-title">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="radar-weeks-title" className="font-display text-xl font-semibold tracking-[-0.01em] text-ink">
              Week by week
            </h2>
            <details className="group text-sm">
              <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 font-medium text-brand-800">
                <Icon name="info" size={16} />
                What the colours mean
              </summary>
              <div className="mt-2 rounded-card bg-paper-sunk/60 p-3">
                <RadarLegend />
              </div>
            </details>
          </div>

          {pastWeeks.length > 0 && !semesterOver ? (
            <button
              type="button"
              onClick={() => setShowPast((v) => !v)}
              aria-expanded={pastOpen}
              aria-controls="radar-past-weeks"
              className="-ml-2 mb-2 inline-flex min-h-11 items-center gap-2 rounded-control px-2 text-sm font-medium text-ink-soft transition-colors hover:bg-paper-sunk"
            >
              <Icon name="arrow-right" size={16} className={`transition-transform duration-150 ease-out ${pastOpen ? 'rotate-90' : ''}`} />
              {pastOpen ? 'Hide earlier weeks' : `Show ${plural(pastWeeks.length, 'earlier week')}`}
            </button>
          ) : null}
          <div id="radar-past-weeks">
            {pastOpen && pastWeeks.length > 0 ? (
              <ol aria-label="Earlier weeks" className="mb-3 space-y-3">
                {pastWeeks.map(renderRow)}
              </ol>
            ) : null}
          </div>

          {aheadWeeks.length > 0 ? (
            <ol aria-label="This week and the weeks ahead" className="space-y-3">
              {(showAllAhead ? aheadWeeks : aheadWeeks.slice(0, AHEAD_FIRST)).map(renderRow)}
            </ol>
          ) : null}
          {aheadWeeks.length > AHEAD_FIRST ? (
            <Button variant="ghost" size="sm" className="mt-2 -ml-3.5" aria-expanded={showAllAhead} onClick={() => setShowAllAhead((v) => !v)}>
              {showAllAhead ? 'Show fewer weeks' : `Show all ${aheadWeeks.length} weeks ahead`}
            </Button>
          ) : null}
        </section>

        {aheadWeeks.length > 0 ? (
          <p className="nums text-center text-sm text-ink-muted">
            Last week of term: {formatWeekLabel(weeks[weeks.length - 1].weekNumber, weeks[weeks.length - 1].weekStart)}
          </p>
        ) : null}
      </div>
    </div>
  );
}
