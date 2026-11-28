import { courseWork, type CourseWork } from '../../logic/courseLoad';
import { formatHours } from '../../lib/format';
import type { PlannerInput, ScheduleResult } from '../../types';
import { EmptyState, Icon } from '../ui';

/** One course, as a card: its mark, whether that mark is on track, and the one reason (if any) it
 * needs attention right now. Click opens every deliverable for the term. */
function Card({ row, rank, onOpen }: { row: CourseWork; rank: number; onOpen: () => void }) {
  const { course } = row;
  const struggling = row.neededPct !== null && row.neededPct > 100;
  const needsWork = rank === 0 && row.score > 0;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="pressable w-full rounded-card border border-line bg-paper-raised p-4 text-left shadow-card transition-colors hover:border-brand-300"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-display text-lg leading-tight font-extrabold text-ink">{course.code}</h3>
            <p className="truncate text-xs text-ink-muted">{course.name}</p>
          </div>
          <span className="shrink-0 text-right">
            <span className="nums block font-display text-2xl leading-none font-extrabold text-ink">
              {row.markPct === null ? '–' : `${Math.round(row.markPct)}%`}
            </span>
            <span className="block text-[11px] text-ink-muted">{row.markPct === null ? 'no marks yet' : 'so far'}</span>
          </span>
        </div>

        {/* At most one badge: the stronger signal (doing badly) wins over the softer one (needs work). */}
        {struggling ? (
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-over-bg px-2.5 py-1 text-xs font-bold text-over">
            <Icon name="alert" size={13} />
            Target out of reach
          </p>
        ) : needsWork ? (
          <p className="mt-2 inline-block rounded-full bg-highlight-soft px-2.5 py-1 text-xs font-bold text-ink">Needs the most work</p>
        ) : null}

        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-control bg-paper-sunk px-3 py-2">
            <dt className="text-xs font-semibold text-ink-muted">Next due</dt>
            <dd className="truncate font-bold text-ink">{row.next ? row.next.title : 'Nothing dated'}</dd>
            {row.next ? <dd className="nums text-xs text-ink-soft">{row.next.daysLeft === 0 ? 'today' : `in ${row.next.daysLeft} day${row.next.daysLeft === 1 ? '' : 's'}`}</dd> : null}
          </div>
          <div className="rounded-control bg-paper-sunk px-3 py-2">
            <dt className="text-xs font-semibold text-ink-muted">Planned study</dt>
            <dd className="nums font-bold text-ink">{formatHours(row.plannedH)}</dd>
            <dd className="text-xs text-ink-soft">next 3 weeks</dd>
          </div>
        </dl>
        {row.unplacedH > 0 ? (
          <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-over">
            <Icon name="alert" size={13} />
            {formatHours(row.unplacedH)} can&apos;t fit yet
          </p>
        ) : null}
      </button>
    </li>
  );
}

/** Every course as a card, most in need of work first. Click a card for every deliverable this term. */
export function CourseCardGrid({ input, schedule, now, onOpen }: { input: PlannerInput; schedule: ScheduleResult | null; now: string; onOpen: (courseId: string) => void }) {
  const rows = courseWork(input, schedule, Date.parse(now));
  if (rows.length === 0) {
    return <EmptyState icon="chart" title="No courses yet" description="Add your courses and their graded items to see each one's workload here." />;
  }
  return (
    <ul aria-label="Courses, most work first" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map((row, i) => (
        <Card key={row.course.id} row={row} rank={i} onOpen={() => onOpen(row.course.id)} />
      ))}
    </ul>
  );
}
