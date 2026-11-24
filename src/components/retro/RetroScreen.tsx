import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { isNotImplemented, retrospective } from '../../lib/engine';
import { formatDate, formatHours, todayIso } from '../../lib/format';
import type { Retrospective, UserState } from '../../types';
import { ButtonLink, Card, EmptyState, ErrorState, Icon, PageHeader } from '../ui';
import { PACE_LABEL, accuracyWords } from '../review/reviewModel';
import { tzOf } from '../week/weekModel';

const EMPTY_SCHEDULE = { blocks: [], unplaced: [], options: [] };

/** Semester retrospective (`/retro`, FR-18). Expects a plan; the page handles loading and "no plan yet". */
export function RetroScreen({ state }: { state: UserState }) {
  const { input, schedule } = state;
  const tz = tzOf(input);
  const [attempt, setAttempt] = useState(0);
  const over = todayIso(tz) > input.semesterEnd;

  const view = useMemo<{ data: Retrospective | null; error: string | null }>(() => {
    void attempt; // a retry recomputes
    try {
      return { data: retrospective(input, schedule ?? EMPTY_SCHEDULE), error: null };
    } catch (err) {
      return {
        data: null,
        error: isNotImplemented(err)
          ? "The look-back isn't available in this version yet. Your plan is safe."
          : 'Something went wrong putting your look-back together. Your plan is safe. Try again.',
      };
    }
  }, [input, schedule, attempt]);

  const header = (
    <PageHeader
      kicker="Semester look-back"
      title={over ? 'Your term' : 'Your term so far'}
      lead={`${formatDate(input.semesterStart, tz, { year: true })} to ${formatDate(input.semesterEnd, tz, { year: true })}. A record to learn from, not a report card.`}
    />
  );

  const data = view.data;
  if (!data) {
    return (
      <div className="animate-rise">
        {header}
        <ErrorState title="Your look-back didn't load" message={view.error} onRetry={() => setAttempt((n) => n + 1)} />
      </div>
    );
  }

  if (data.plannedH <= 0 && data.doneH <= 0 && data.estimateAccuracy.length === 0) {
    return (
      <div className="animate-rise">
        {header}
        <EmptyState
          icon="star"
          title="Nothing to look back on yet"
          description="As you check in and review your weeks, your hours and goals show up here."
          action={
            <>
              <ButtonLink to="/">Go to Today</ButtonLink>
              <ButtonLink to="/review" variant="secondary">
                Weekly review
              </ButtonLink>
            </>
          }
        />
      </div>
    );
  }

  const pct = Number.isFinite(data.completionPct) ? Math.round(data.completionPct) : 0;

  return (
    <div className="animate-rise space-y-5">
      {header}
      <Card title="Hours">
        <dl className="nums grid grid-cols-3 gap-3">
          <Stat label="Planned" value={formatHours(data.plannedH)} />
          <Stat label="Done" value={formatHours(data.doneH)} />
          <Stat label="Completed" value={`${pct}%`} />
        </dl>
        <div role="img" aria-label={`${pct}% of planned hours done`} className="mt-4 h-3 overflow-hidden rounded-full bg-paper-sunk">
          <div className="h-full rounded-full bg-brand-700" style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
        </div>
        <p className="mt-2 text-sm text-ink-soft">Only hours you checked in or reviewed count as done, so the real number may be higher.</p>
      </Card>

      <Card title="Goals">
        {data.goals.length === 0 ? (
          <p className="text-sm text-ink-soft">No goals were set this term.</p>
        ) : (
          <ul className="divide-y divide-line">
            {data.goals.map((g) => (
              <li key={g.goalId} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-ink">{g.title}</p>
                  <p className="text-sm text-ink-soft">{g.note}</p>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm font-bold whitespace-nowrap ${
                    g.hit ? 'border-ok-line bg-ok-bg text-ok' : 'border-line-strong bg-paper-sunk text-ink-soft'
                  }`}
                >
                  <Icon name={g.hit ? 'check-circle' : 'tight'} size={16} />
                  {g.hit ? 'Reached' : over ? 'Not this term' : 'In progress'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Estimates" description="How long work took, next to what Juggle planned.">
        {data.estimateAccuracy.length === 0 ? (
          <p className="text-sm text-ink-soft">
            Review a week and the comparison shows up here.{' '}
            <Link to="/review" className="inline-flex min-h-11 items-center font-bold text-brand-800 underline underline-offset-2">
              Weekly review
            </Link>
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {data.estimateAccuracy.map((e) => (
              <li key={e.key} className="py-2.5 first:pt-0 last:pb-0">
                <p className="font-bold text-ink">{PACE_LABEL[e.key] ?? e.key}</p>
                <p className="nums text-sm text-ink-soft">
                  Planned {formatHours(e.plannedH)}, took {formatHours(e.actualH)}. {accuracyWords(e.plannedH, e.actualH)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="font-display text-2xl font-semibold text-ink">{value}</dd>
    </div>
  );
}
