import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { isNotImplemented, retrospective } from '../../lib/engine';
import { formatDate, formatHours, todayIso } from '../../lib/format';
import type { Retrospective, UserState } from '../../types';
import { CountUp, Reveal, useInView } from '../motion';
import { ButtonLink, EmptyState, ErrorState, Icon, PageHeader } from '../ui';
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
      icon="star"
      title={over ? 'Your term' : 'Your term so far'}
      lead={`${formatDate(input.semesterStart, tz, { year: true })} to ${formatDate(input.semesterEnd, tz, { year: true })}. A record to learn from, not a report card.`}
    />
  );

  const data = view.data;
  if (!data) {
    return (
      <div>
        {header}
        <ErrorState title="Your look-back didn't load" message={view.error} onRetry={() => setAttempt((n) => n + 1)} />
      </div>
    );
  }

  if (data.plannedH <= 0 && data.doneH <= 0 && data.estimateAccuracy.length === 0) {
    return (
      <div>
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
  const reached = data.goals.filter((g) => g.hit).length;

  return (
    <div className="space-y-6">
      {header}
      <Reveal as="section" aria-labelledby="retro-hours" className="overflow-hidden rounded-panel border border-line bg-paper-raised shadow-card">
        <div className="planner-grid on-brand bg-brand-700 px-5 py-3 text-white sm:px-6">
          <h2 id="retro-hours" className="font-display text-lg font-semibold">
            Hours
          </h2>
        </div>
        <div className="grid items-center gap-6 p-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-8 sm:p-6">
          <CompletionRing pct={pct} />
          <div>
            <dl className="grid grid-cols-2 gap-4">
              <Stat label="Planned" value={data.plannedH} />
              <Stat label="Done" value={data.doneH} accent />
            </dl>
            <p className="mt-4 text-sm text-ink-soft">Only hours you checked in or reviewed count as done, so the real number may be higher.</p>
          </div>
        </div>
      </Reveal>

      <Reveal as="section" aria-labelledby="retro-goals" className="rounded-panel border border-line bg-paper-raised p-5 shadow-card sm:p-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="retro-goals" className="font-display text-lg font-semibold text-ink">
            Goals
          </h2>
          {data.goals.length > 0 ? (
            <p className="nums text-sm text-ink-soft">
              {reached} of {data.goals.length} reached
            </p>
          ) : null}
        </div>
        {data.goals.length === 0 ? (
          <p className="text-sm text-ink-soft">No goals were set this term.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {data.goals.map((g, i) => (
              <Reveal
                as="li"
                key={g.goalId}
                effect="pop"
                delay={Math.min(i, 3) * 60}
                className={`flex flex-col gap-3 rounded-card border p-4 ${g.hit ? 'border-ok-line bg-ok-bg/60' : 'border-line bg-paper-sunk/60'}`}
              >
                <div className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${g.hit ? 'bg-ok text-white' : 'bg-paper-raised text-ink-soft'}`}
                  >
                    <Icon name={g.hit ? 'star' : 'arrow-right'} size={20} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink">{g.title}</p>
                    <p className="text-sm text-ink-soft">{g.note}</p>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 self-start rounded-full border px-2.5 py-1 text-sm font-semibold whitespace-nowrap ${
                    g.hit ? 'border-ok-line bg-paper-raised text-ok' : 'border-line-strong bg-paper-raised text-ink-soft'
                  }`}
                >
                  <Icon name={g.hit ? 'check-circle' : 'tight'} size={16} />
                  {g.hit ? 'Reached' : over ? 'Not this term' : 'In progress'}
                </span>
              </Reveal>
            ))}
          </ul>
        )}
      </Reveal>

      <Reveal as="section" aria-labelledby="retro-estimates" className="rounded-panel border border-line bg-paper-raised p-5 shadow-card sm:p-6">
        <h2 id="retro-estimates" className="font-display text-lg font-semibold text-ink">
          Estimates
        </h2>
        <p className="mt-1 mb-4 text-sm text-ink-soft">How long work took, next to what Juggle planned.</p>
        {data.estimateAccuracy.length === 0 ? (
          <p className="text-sm text-ink-soft">
            Review a week and the comparison shows up here.{' '}
            <Link to="/review" className="inline-flex min-h-11 items-center font-medium text-brand-800 underline underline-offset-2">
              Weekly review
            </Link>
          </p>
        ) : (
          <ul className="space-y-5">
            {data.estimateAccuracy.map((e) => {
              const max = Math.max(e.plannedH, e.actualH, 0.01);
              return (
                <li key={e.key}>
                  <p className="font-semibold text-ink">{PACE_LABEL[e.key] ?? e.key}</p>
                  <p className="nums text-sm text-ink-soft">
                    Planned {formatHours(e.plannedH)}, took {formatHours(e.actualH)}. {accuracyWords(e.plannedH, e.actualH)}
                  </p>
                  {/* Two strokes, planned (grey) and how long it took (pen blue); the sentence above says it in words. */}
                  <div aria-hidden="true" className="mt-2 space-y-1">
                    <Bar share={e.plannedH / max} tone="bg-line-strong" label="Planned" />
                    <Bar share={e.actualH / max} tone="bg-brand-600" label="Took" />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Reveal>
    </div>
  );
}

function Stat({ label, value, accent = false }: { label: string; value: number; accent?: boolean }) {
  return (
    <div className="flex flex-col-reverse gap-1">
      <dt className="text-sm font-medium text-ink-soft">{label}</dt>
      <dd className={`font-display text-[40px] leading-none font-bold tracking-[-0.03em] ${accent ? 'text-brand-700' : 'text-ink'}`}>
        <CountUp value={value} format={(n) => formatHours(n >= value ? value : Math.round(n))} />
      </dd>
    </div>
  );
}

/** The share of planned hours done, as a ring that draws itself when it scrolls into view. */
function CompletionRing({ pct }: { pct: number }) {
  const [ref, inView] = useInView<HTMLDivElement>();
  const r = 52;
  const c = 2 * Math.PI * r;
  const share = Math.min(100, Math.max(0, pct)) / 100;
  return (
    <div ref={ref} role="img" aria-label={`${pct}% of planned hours done`} className="relative mx-auto h-36 w-36 shrink-0">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="60" cy="60" r={r} fill="none" stroke="var(--color-paper-sunk)" strokeWidth="12" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke="var(--color-brand-600)"
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={inView ? c * (1 - share) : c}
          style={{ transition: 'stroke-dashoffset 1100ms var(--ease-out) 150ms' }}
        />
      </svg>
      <span aria-hidden="true" className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-[34px] leading-none font-bold tracking-[-0.03em] text-ink">
          <CountUp value={pct} format={(n) => `${Math.round(n)}%`} />
        </span>
        <span className="mt-1 text-xs font-medium text-ink-soft">completed</span>
      </span>
    </div>
  );
}

/** One stroke of the planned / took pair; it draws in with its section. */
function Bar({ share, tone, label }: { share: number; tone: string; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-14 shrink-0 text-xs text-ink-muted">{label}</span>
      <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-paper-sunk">
        <span
          className={`fill-on-reveal block h-full w-full rounded-full ${tone}`}
          style={{ scale: `${Math.max(0.02, Math.min(1, share))} 1`, transformOrigin: 'left center' }}
        />
      </span>
    </div>
  );
}
