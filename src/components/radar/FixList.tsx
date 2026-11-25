import { Banner, Button, ButtonLink, Icon } from '../ui';
import { formatHours, formatWeekLabel } from '../../lib/format';
import type { FixSuggestion, ISODate, ScheduleResult, WeekLoad } from '../../types';
import { fixKey, isActionableFix, pinnedHoursInWeek } from './applyFix';

export type FixStatus =
  | { kind: 'applied'; hours: number; undoable: boolean }
  | { kind: 'undone' }
  | { kind: 'error'; message: string };

export interface FixListProps {
  id?: string;
  fixes: FixSuggestion[];
  /** Null when suggestFixes failed. */
  error: string | null;
  weeksByStart: Map<ISODate, WeekLoad>;
  currentWeekStart: ISODate;
  schedule: ScheduleResult | null;
  tz: string;
  statusByKey: Record<string, FixStatus | undefined>;
  onApply: (fix: FixSuggestion) => void;
  onUndo: (fix: FixSuggestion) => void;
}

function targetLabel(fix: FixSuggestion, weeksByStart: Map<ISODate, WeekLoad>): string {
  const w = weeksByStart.get(fix.toWeekStart);
  return w ? formatWeekLabel(w.weekNumber, w.weekStart) : `the week of ${fix.toWeekStart}`;
}

function Guidance({ text }: { text: string }) {
  return (
    <li className="rounded-control border border-line bg-paper px-3 py-3">
      <p className="text-sm text-ink">{text}</p>
      <p className="mt-1 text-sm text-ink-soft">
        This week lists the unplaced hours with ranked options, like trimming a goal or asking to swap a shift.
      </p>
      <ButtonLink to="/week" variant="ghost" size="sm" className="mt-1 -ml-3.5" icon={<Icon name="calendar" size={16} />}>
        See options on This week
      </ButtonLink>
    </li>
  );
}

/** The "See fixes" panel for one red week: each suggestion with Apply, plus Undo right after. */
export function FixList({
  id,
  fixes,
  error,
  weeksByStart,
  currentWeekStart,
  schedule,
  tz,
  statusByKey,
  onApply,
  onUndo,
}: FixListProps) {
  if (error) {
    return (
      <div id={id} className="mt-3">
        <Banner tone="warning" title="Fixes didn't load">
          {error} The forecast above is still accurate.
        </Banner>
      </div>
    );
  }

  return (
    <div id={id} className="mt-3 border-t border-line pt-4">
      <h4 className="text-sm font-semibold text-ink">Ways to start earlier</h4>
      {fixes.length === 0 ? (
        <ul className="mt-2">
          <Guidance text="No earlier week has room for this week's prep." />
        </ul>
      ) : (
        <ul className="mt-2 space-y-2">
          {fixes.map((fix) => {
            const key = fixKey(fix);
            const passed = fix.toWeekStart < currentWeekStart;
            if (!isActionableFix(fix) || passed) {
              return <Guidance key={key} text={passed ? `${fix.text} That week has passed.` : fix.text} />;
            }
            const status = statusByKey[key];
            const pinned = pinnedHoursInWeek(schedule, fix.taskId, fix.toWeekStart, tz);
            const target = targetLabel(fix, weeksByStart);
            const targetWeek = weeksByStart.get(fix.toWeekStart);
            const targetShort = targetWeek ? `Week ${targetWeek.weekNumber}` : 'that week';
            const justApplied = status?.kind === 'applied';
            return (
              <li key={key} className="rounded-control border border-line bg-paper px-3 py-3">
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-ink">{fix.text}</p>
                    <p className="nums mt-0.5 text-sm text-ink-soft">
                      Moves {formatHours(fix.hoursMoved)} into {target}
                    </p>
                  </div>
                  {pinned > 0 && !justApplied ? (
                    <p className="nums inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ok">
                      <Icon name="check-circle" size={18} />
                      {formatHours(pinned)} pinned in {targetShort}
                    </p>
                  ) : !justApplied ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onApply(fix)}
                      aria-label={`Apply: ${fix.text}`}
                      icon={<Icon name="check" size={16} />}
                    >
                      Apply
                    </Button>
                  ) : null}
                </div>
                {status?.kind === 'applied' ? (
                  <Banner
                    tone="success"
                    className="mt-3"
                    action={
                      status.undoable ? (
                        <Button variant="ghost" size="sm" onClick={() => onUndo(fix)} icon={<Icon name="refresh" size={16} />}>
                          Undo
                        </Button>
                      ) : undefined
                    }
                  >
                    Moved {formatHours(status.hours)} into {target} and pinned it, so it won&apos;t be moved again.
                    {status.hours < fix.hoursMoved - 1e-6 ? ' That week only had room for part of it.' : ''}
                  </Banner>
                ) : null}
                {status?.kind === 'undone' ? (
                  <p role="status" className="mt-2 text-sm text-ink-soft">
                    Undone. Your plan is back to how it was.
                  </p>
                ) : null}
                {status?.kind === 'error' ? (
                  <Banner tone="warning" className="mt-3">
                    {status.message}
                  </Banner>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
