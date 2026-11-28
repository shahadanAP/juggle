import { courseWork, HORIZON_WEEKS, type CourseWork } from '../../logic/courseLoad';
import { formatHours } from '../../lib/format';
import type { PlannerInput, ScheduleResult } from '../../types';
import { ButtonLink, Icon } from '../ui';
import { MarksInsight } from './MarksInsight';
import { shortDay } from '../radar/chartText';

const due = (n: CourseWork['next']) => (n ? `${n.title}, ${shortDay(n.date, 'ccc LLL d')}` : null);
const daysWord = (d: number) => (d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`);

function Card({ row, rank, most }: { row: CourseWork; rank: number; most: number }) {
  const { course, next } = row;
  const share = most > 0 ? Math.min(1, row.plannedH / most) : 0;
  const behind = row.neededPct !== null && row.neededPct > 100;
  return (
    <li data-course={course.id} className="rounded-card border border-line bg-paper-raised p-4 shadow-card">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className={`nums grid size-8 shrink-0 place-items-center rounded-full font-display text-sm font-extrabold ${rank === 1 ? 'bg-brand-700 text-white' : 'bg-paper-sunk text-ink-soft'}`}>
          {rank}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-lg leading-tight font-extrabold text-ink">
            {course.code}
            {rank === 1 && row.score > 0 ? <span className="ml-2 rounded-full bg-highlight-soft px-2 py-0.5 align-middle text-xs font-bold text-ink">Needs the most work</span> : null}
          </h3>
          <p className="truncate text-sm text-ink-muted">{course.name}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="nums font-display text-2xl leading-none font-extrabold text-ink">{formatHours(row.plannedH)}</p>
          <p className="text-xs text-ink-muted">next {HORIZON_WEEKS} weeks</p>
        </div>
      </div>
      <div aria-hidden="true" className="mt-3 h-2 overflow-hidden rounded-full bg-paper-sunk">
        <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.max(share * 100, row.plannedH > 0 ? 4 : 0)}%` }} />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <div className="rounded-control bg-paper-sunk px-3 py-2">
          <dt className="text-xs font-semibold text-ink-muted">Next due</dt>
          <dd className="font-bold text-ink">{next ? due(next) : 'Nothing dated'}</dd>
          {next ? <dd className="nums text-xs text-ink-soft">{daysWord(next.daysLeft)}{next.weightPct ? `, ${next.weightPct}% of grade` : ''}</dd> : null}
        </div>
        <div className="rounded-control bg-paper-sunk px-3 py-2">
          <dt className="text-xs font-semibold text-ink-muted">Study done</dt>
          <dd className="nums font-bold text-ink">{formatHours(row.doneH)}</dd>
          <dd className="nums text-xs text-ink-soft">{formatHours(row.classH)} class a week</dd>
        </div>
        <div className="rounded-control bg-paper-sunk px-3 py-2">
          <dt className="text-xs font-semibold text-ink-muted">Still ahead</dt>
          <dd className="nums font-bold text-ink">{row.open} deadline{row.open === 1 ? '' : 's'}</dd>
          {row.tba > 0 ? <dd className="text-xs text-ink-soft">{row.tba} with no date yet</dd> : null}
        </div>
        <div className="rounded-control bg-paper-sunk px-3 py-2">
          <dt className="text-xs font-semibold text-ink-muted">Your mark</dt>
          <dd className="nums font-bold text-ink">{row.markPct === null ? 'None yet' : `${Math.round(row.markPct)}%`}</dd>
          <dd className="nums text-xs text-ink-soft">
            {behind ? `Aim: ${row.targetPct}%, out of reach` : row.neededPct !== null ? `Need ${Math.max(0, Math.round(row.neededPct))}% for ${row.targetPct}%` : `Aim: ${row.targetPct}%`}
          </dd>
        </div>
      </dl>
      {row.unplacedH > 0 ? (
        <p className="mt-3 flex items-center gap-1.5 text-sm font-semibold text-over">
          <Icon name="alert" size={15} />
          {formatHours(row.unplacedH)} of this course&apos;s work doesn&apos;t fit in your week yet.
        </p>
      ) : null}
    </li>
  );
}

/** Every course side by side and ranked, so it is clear which one needs the most work right now. */
export function CourseWorkload({ input, schedule, now }: { input: PlannerInput; schedule: ScheduleResult | null; now: string }) {
  const rows = courseWork(input, schedule, Date.parse(now));
  if (rows.length === 0) return <p className="rounded-card bg-paper-sunk p-4 text-center text-sm text-ink-muted">No courses yet. Add some in your plan.</p>;
  const top = rows[0];
  const most = Math.max(...rows.map((r) => r.plannedH));
  return (
    <section aria-labelledby="by-course-title" className="space-y-3">
      <div className="rounded-card bg-brand-50 p-4">
        <h2 id="by-course-title" className="meta text-brand-800">Course by course</h2>
        {top.score > 0 ? (
          <>
            <p className="mt-1 font-display text-xl font-extrabold text-ink">{top.course.code} needs the most work</p>
            <p className="mt-0.5 text-sm text-ink-soft">{top.reasons.join(', ')}.</p>
          </>
        ) : (
          <p className="mt-1 font-display text-xl font-extrabold text-ink">Nothing is piling up right now</p>
        )}
      </div>
      <MarksInsight input={input} schedule={schedule} now={now} />
      <ol aria-label="Courses, most work first" className="space-y-3">
        {rows.map((r, i) => (
          <Card key={r.course.id} row={r} rank={i + 1} most={most} />
        ))}
      </ol>
      <ButtonLink to="/grades" variant="secondary" size="sm" icon={<Icon name="chart" size={16} />}>
        Open grades
      </ButtonLink>
    </section>
  );
}
