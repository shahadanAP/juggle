import { projectByCourse, projectCapacity, projectSemester, termAdherence, termIsOver } from '../../logic';
import { formatHours, formatPercent } from '../../lib/format';
import type { PlannerInput, ScheduleResult } from '../../types';
import { EmptyState, Icon, type IconName } from '../ui';
import { DayStrip } from './DayStrip';

type Slice = { key: string; label: string; hours: number; icon: IconName };

// A single sequential ramp, darkest = biggest, so the same step always means the same rank whether
// there are 2 slices or 6 — nothing flattens into one leftover gray past the third.
const RAMP = ['bg-brand-800', 'bg-brand-600', 'bg-brand-500', 'bg-brand-300', 'bg-brand-200', 'bg-line-strong'];
const toneFor = (rank: number) => RAMP[Math.min(rank, RAMP.length - 1)];

/** Thin segmented bar: one whole split into parts, read beside the list of figures that names them —
 * so the bar shows the shape at a glance and the numbers sit right next to it, not inside it. */
function SegmentedBar({ slices, total }: { slices: Slice[]; total: number }) {
  if (total <= 0) return null;
  return (
    <div aria-hidden="true" className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full">
      {slices.map((s, i) =>
        s.hours > 0 ? <span key={s.key} className={`h-full ${toneFor(i)}`} style={{ width: `${(s.hours / total) * 100}%` }} /> : null,
      )}
    </div>
  );
}

function SliceRow({ s, total, rank }: { s: Slice; total: number; rank: number }) {
  const tone = toneFor(rank);
  return (
    <li className="flex items-center gap-2.5 py-1 text-sm">
      <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${tone}`} />
      <Icon name={s.icon} size={14} className="shrink-0 text-ink-muted" />
      <span className="min-w-0 flex-1 truncate text-ink-soft">{s.label}</span>
      <span className="nums shrink-0 font-semibold text-ink">{formatHours(s.hours)}</span>
      {total > 0 ? <span className="nums w-10 shrink-0 text-right text-xs text-ink-muted">{formatPercent(s.hours / total)}</span> : null}
    </li>
  );
}

/** Meter list: one named row per course, a bar and a figure, all aligned — so the course that asks
 * the most work is visibly the longest bar, not just the top of a sorted list. */
function CourseMeters({ byCourse }: { byCourse: ReturnType<typeof projectByCourse> }) {
  if (byCourse.length === 0 || byCourse.every((c) => c.total <= 0)) return null;
  const max = Math.max(1, ...byCourse.map((c) => c.total));
  return (
    <div>
      <p className="text-sm font-semibold text-ink">By course</p>
      <ul className="mt-2 space-y-2">
        {byCourse.map((c) => (
          <li key={c.course.id} className="flex items-center gap-3">
            <span className="w-20 shrink-0 truncate text-xs font-bold text-ink" title={c.course.code}>
              {c.course.code}
            </span>
            <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-paper-sunk">
              <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.max((c.total / max) * 100, c.total > 0 ? 3 : 0)}%` }} />
            </div>
            <span className="nums w-16 shrink-0 text-right text-xs font-semibold text-ink-soft">{formatHours(c.total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Stats: one headline number first — how closely the plan is being followed — then the shape of the
 * term's workload (one bar, not eight equal tiles), which course asks the most, and the recent days.
 * Everything below the headline is a supporting visual, not another thing to read word by word.
 */
export function StatsPanel({ input, schedule, now }: { input: PlannerInput; schedule: ScheduleResult | null; now: string }) {
  const projection = projectSemester(input);
  const capacity = projectCapacity(input);
  const byCourse = projectByCourse(input);
  const term = termAdherence(input, schedule, now);
  const over = termIsOver(input, now);
  const fit = capacity > 0 ? Math.min(1, projection.totalWorkH / capacity) : 0;

  // Biggest first, in both the bar and the list below it, so the longest/darkest segment always
  // matches the top row — a reader never has to cross-reference color against an unordered list.
  const bySize = (a: Slice, b: Slice) => b.hours - a.hours;

  const workSlices: Slice[] = (
    [
      { key: 'prep', label: 'Assignments & exams', hours: projection.prep, icon: 'tight' },
      { key: 'upkeep', label: 'Weekly course work', hours: projection.upkeep, icon: 'calendar' },
      { key: 'application', label: 'Applications', hours: projection.application, icon: 'briefcase' },
      { key: 'buffer', label: 'Catch-up buffer', hours: projection.buffer, icon: 'refresh' },
    ] satisfies Slice[]
  )
    .filter((s) => s.hours > 0)
    .sort(bySize);

  const lifeSlices: Slice[] = (
    [
      { key: 'sleep', label: 'Sleep', hours: projection.personal.sleep, icon: 'clock' },
      { key: 'living', label: 'Meals & chores', hours: projection.personal.living, icon: 'home' },
      { key: 'gym', label: 'Gym', hours: projection.personal.gym, icon: 'bolt' },
      { key: 'social', label: 'Free time kept clear', hours: projection.personal.social, icon: 'sparkle' },
      { key: 'commute', label: 'Commute', hours: projection.personal.commute, icon: 'arrow-right' },
      { key: 'other', label: 'Other protected time', hours: projection.personal.other, icon: 'heart' },
    ] satisfies Slice[]
  )
    .filter((s) => s.hours > 0)
    .sort(bySize);

  return (
    <div className="space-y-4">
      {/* The one number this screen leads with: how closely the plan is actually being followed. */}
      <section aria-labelledby="stats-pace" className="rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-6">
        <h2 id="stats-pace" className="meta text-ink-muted">
          {over ? 'How closely you followed the plan' : 'How closely you’re following the plan'}
        </h2>
        {term.pct === null ? (
          <EmptyState icon="chart" title="Nothing to show yet" description="Once a planned study block's day has passed, how much of it you did shows up here." />
        ) : (
          <>
            <p className="nums mt-1 font-display text-5xl leading-none font-extrabold text-ink sm:text-6xl">{formatPercent(term.pct)}</p>
            <p className="mt-2 text-sm text-ink-soft">
              {formatHours(term.countedH)} of {formatHours(term.plannedH)} planned hours counted done, over {term.daysTracked} day{term.daysTracked === 1 ? '' : 's'} so far.
            </p>
            <div className="mt-4 border-t border-line pt-4">
              <DayStrip input={input} schedule={schedule} now={now} />
            </div>
          </>
        )}
      </section>

      {/* The shape of the term's workload: one bar, then the figures beside it, not eight equal tiles. */}
      <section aria-labelledby="stats-term" className="rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-6">
        <h2 id="stats-term" className="meta text-ink-muted">
          {over ? 'How the semester broke down' : 'What this semester adds up to'}
        </h2>
        <p className="nums mt-1 font-display text-3xl leading-none font-extrabold text-ink">{formatHours(projection.totalWorkH)} <span className="font-display text-base font-semibold text-ink-soft">of study, course work and applications</span></p>

        <div className="mt-4">
          <SegmentedBar slices={workSlices} total={projection.totalWorkH} />
          <ul className="mt-2">
            {workSlices.map((s, i) => (
              <SliceRow key={s.key} s={s} total={projection.totalWorkH} rank={i} />
            ))}
          </ul>
        </div>

        <div className="mt-3 flex items-center justify-between text-xs text-ink-muted">
          <span>against {formatHours(capacity)} free over the term</span>
          <span className={`nums font-bold ${fit >= 0.95 ? 'text-over' : 'text-ink-soft'}`}>{formatPercent(fit)} full</span>
        </div>
        {projection.applicationCount > 0 ? (
          <p className="mt-1 text-xs text-ink-muted">Counts {projection.applicationCount} application{projection.applicationCount === 1 ? '' : 's'} currently in your plan.</p>
        ) : null}

        {byCourse.length > 1 ? (
          <div className="mt-5 border-t border-line pt-4">
            <CourseMeters byCourse={byCourse} />
          </div>
        ) : null}
      </section>

      {/* Life outside study: shown so the plan reads as a whole week, not just the workload. */}
      {lifeSlices.length > 0 ? (
        <section aria-labelledby="stats-life" className="rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-6">
          <h2 id="stats-life" className="meta text-ink-muted">
            Life, over the term
          </h2>
          <div className="mt-3">
            <SegmentedBar slices={lifeSlices} total={lifeSlices.reduce((s, x) => s + x.hours, 0)} />
            <ul className="mt-2">
              {lifeSlices.map((s, i) => (
                <SliceRow key={s.key} s={s} total={lifeSlices.reduce((sum, x) => sum + x.hours, 0)} rank={i} />
              ))}
            </ul>
          </div>
        </section>
      ) : null}
    </div>
  );
}
