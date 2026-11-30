import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AheadList } from '../components/radar/AheadList';
import { buildAhead, type AheadMonth } from '../components/radar/aheadModel';
import { FixList, type FixStatus } from '../components/radar/FixList';
import { WorkCapBanner } from '../components/radar/RadarParts';
import { fixKey, movedBlocksKept, planFixMove } from '../components/radar/applyFix';
import { fixesByWeek, summarize } from '../components/radar/radarUtils';
import { SemesterChart } from '../components/radar/SemesterChart';
import { buildSemester } from '../components/radar/semesterModel';
import { TermHeadline } from '../components/radar/TermHeadline';
import { TierSummary } from '../components/radar/TierSummary';
import { WeekDetail } from '../components/radar/WeekDetail';
import { ButtonLink, EmptyState, ErrorState, Icon, LoadingState, PageHeader } from '../components/ui';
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
import { DEFAULT_TIMEZONE, nowIso, todayIso, weekStartOf } from '../lib/format';
// Analytics only (never throws). Proposed: expose `track` from useApp() or a lib/analytics module.
import { track } from '../lib/store';
import type { FixSuggestion, ISODate, PlannerInput, ScheduleResult, WeekLoad } from '../types';

const NO_MONTHS: AheadMonth[] = [];
/** The term grouped by month, built once per plan input (switching views back and forth is free). */
const aheadCache = new WeakMap<PlannerInput, AheadMonth[]>();
function aheadFor(input: PlannerInput): AheadMonth[] {
  let months = aheadCache.get(input);
  if (!months) {
    months = buildAhead(input);
    aheadCache.set(input, months);
  }
  return months;
}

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
 * Crunch Radar (`/radar`): the whole term at a glance. A one-line answer (heavy weeks ahead, next
 * exam, how full the term is), one chart of how full each week is with its deadlines counted, and the
 * picked week underneath, with "See fixes" for overloaded weeks ahead.
 *
 * Apply a fix: the moved prep chunks are pinned into free time in the earlier week (see
 * components/radar/applyFix.ts), then the schedule is rebuilt with every current block locked
 * (`buildPlanSchedule(input, { from: now, locked })`) and saved with `setSchedule`. The previous
 * schedule is kept on an undo stack in this screen, so the latest Apply can be undone at once.
 * The planner input is never changed, so Undo restores the plan exactly.
 *
 * `/radar?week=YYYY-MM-DD` (Home's "See fixes") picks that week, opens its fixes and scrolls to them.
 */
export function Radar() {
  const { ready, stateLoading, loadError, reloadState, state, setSchedule } = useApp();
  const usingMocks = useSyncExternalStore(subscribeMockUsage, isUsingMocks, () => false);
  const [attempt, setAttempt] = useState(0);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const asked = params.get('week');
  const [picked, setPicked] = useState<ISODate | null>(asked);
  const [openWeeks, setOpenWeeks] = useState<ReadonlySet<ISODate>>(() => new Set(asked ? [asked] : []));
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
    // Only this week onwards: prep can't be moved into a week that has already passed.
    const open = weeks.filter((w) => w.weekStart >= currentWeekStart);
    if (!input || !open.some((w) => w.status === 'red')) return { byWeek: new Map(), error: null };
    try {
      return { byWeek: fixesByWeek(suggestFixes(input, open)), error: null };
    } catch {
      return { byWeek: new Map(), error: "Suggestions aren't available right now." };
    }
  }, [input, weeks, currentWeekStart]);

  const capMessages = useMemo(() => {
    // Only weeks that can still change: a warning about a past week is noise.
    const open = weeks.filter((w) => w.weekStart >= currentWeekStart);
    if (open.length === 0) return [];
    try {
      return workCapMessages(open);
    } catch {
      return []; // the picked week still shows its hours
    }
  }, [weeks, currentWeekStart]);

  const weeksByStart = useMemo(() => new Map(weeks.map((w) => [w.weekStart, w])), [weeks]);
  const summary = useMemo(() => summarize(weeks, currentWeekStart), [weeks, currentWeekStart]);
  const semester = useMemo(
    () => (input && weeks.length > 0 ? buildSemester(input, weeks, currentWeekStart) : null),
    [input, weeks, currentWeekStart],
  );
  const [chartView, setChartView] = useState<'load' | 'ahead'>('load');
  // "What's ahead" reruns the demand maths, so it waits until that view is opened (once per plan).
  const ahead = chartView === 'ahead' && input ? aheadFor(input) : NO_MONTHS;

  // Analytics: once per visit, after the forecast is shown.
  const viewed = useRef(false);
  useEffect(() => {
    if (viewed.current || weeks.length === 0) return;
    viewed.current = true;
    void track('radar_viewed', { weeks: weeks.length, overloaded: summary.red.length });
  }, [weeks, summary.red.length]);

  // Bring the week that was asked for into view, once.
  const scrolled = useRef(false);
  useEffect(() => {
    if (scrolled.current || !asked || weeks.length === 0) return;
    scrolled.current = true;
    requestAnimationFrame(() => document.querySelector(`[data-week="${asked}"]`)?.scrollIntoView?.({ block: 'start' }));
  }, [asked, weeks]);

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

  // The shared slim band, so the chart is on screen straight away.
  const header = <PageHeader kicker="Crunch Radar" title="Your semester, week by week" className="mb-4 sm:mb-5" />;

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

  if (!semester) {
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

  // The week asked for or tapped; otherwise the first heavy week ahead, so the problem shows first.
  const list = semester.weeks;
  const at = Math.max(
    0,
    [picked, list.find((w) => w.status === 'red' && w.timing !== 'past')?.weekStart, currentWeekStart, list.at(-1)?.weekStart]
      .map((start) => list.findIndex((w) => w.weekStart === start))
      .find((i) => i >= 0) ?? 0,
  );
  const week = list[at];
  const canFix = week.status === 'red' && week.timing !== 'past';
  const open = openWeeks.has(week.weekStart);

  return (
    <div>
      {header}
      {previewHint}
      <div className="calm space-y-4 sm:space-y-5">
        <section aria-labelledby="radar-term-title" className="space-y-5 rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <TermHeadline semester={semester} today={todayIso(tz)} />
            <div role="group" aria-label="How to see the term" className="flex shrink-0 rounded-full bg-paper-sunk p-1">
              {(
                [
                  ['load', 'Load by week'],
                  ['ahead', "What's ahead"],
                ] as const
              ).map(([id, label]) => (
                <button key={id} type="button" aria-pressed={chartView === id} onClick={() => setChartView(id)} className={`min-h-9 rounded-full px-3 text-xs font-semibold whitespace-nowrap ${chartView === id ? 'bg-brand-700 text-white' : 'text-ink-soft hover:text-ink'}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          {chartView === 'load' ? (
            <>
              <TierSummary weeks={semester.weeks} selected={week.weekStart} onSelect={setPicked} />
              <div className="h-2" aria-hidden="true" />
              <SemesterChart
                semester={semester}
                selected={week.weekStart}
                onSelect={setPicked}
                onOpen={(start) => navigate(start === currentWeekStart ? '/week' : `/week?week=${start}`)}
              />
              {semester.undated > 0 ? (
                <p className="text-xs text-ink-muted">{semester.undated} graded {semester.undated === 1 ? 'item has' : 'items have'} no date yet.</p>
              ) : null}
            </>
          ) : (
            <AheadList months={ahead} />
          )}
        </section>

        <WeekDetail
          week={week}
          tz={tz}
          onPrevious={at > 0 ? () => setPicked(list[at - 1].weekStart) : undefined}
          onNext={at < list.length - 1 ? () => setPicked(list[at + 1].weekStart) : undefined}
          onToggleFixes={canFix ? () => toggleWeek(week.weekStart) : undefined}
          fixesOpen={open}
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

        <WorkCapBanner messages={capMessages} />

      </div>
    </div>
  );
}
