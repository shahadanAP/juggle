import { TYPE } from '../today/dueDetails';
import { courseStatus, gradeMessage } from '../grades/gradeText';
import { formatDate, formatHours } from '../../lib/format';
import { gradeOutlook, targetPct } from '../../logic/gradePlan';
import type { Course, Deliverable, PlannerInput, ScheduleResult } from '../../types';
import { Button, Icon } from '../ui';

const byDue = (a: Deliverable, b: Deliverable) => (a.due ?? '9999').localeCompare(b.due ?? '9999');

/** Prep hours already planned for one deliverable, from the schedule's own blocks — not a guess. */
function prepHoursFor(schedule: ScheduleResult | null, deliverableId: string): number {
  if (!schedule) return 0;
  const taskId = `prep:${deliverableId}`;
  return schedule.blocks.filter((b) => b.taskId === taskId).reduce((sum, b) => sum + (Date.parse(b.end) - Date.parse(b.start)) / 3_600_000, 0);
}

function Row({ d, schedule }: { d: Deliverable; schedule: ScheduleResult | null }) {
  const type = TYPE[d.type];
  const hours = prepHoursFor(schedule, d.id);
  return (
    <li className="flex items-start gap-3 rounded-card border border-line bg-paper-raised p-3">
      <span aria-hidden="true" className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-paper-sunk text-ink-soft">
        <Icon name={type.icon} size={16} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-bold text-ink">{d.title}</p>
        <p className="text-xs text-ink-muted">
          {type.label}
          {d.weightPct > 0 ? ` · ${d.weightPct}% of grade` : ''}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-sm font-semibold text-ink">
          {d.status === 'TBA' || !d.due ? 'No date yet' : formatDate(d.due)}
        </p>
        <p className="nums text-xs text-ink-muted">
          {d.status === 'done' ? 'Done' : hours > 0 ? `${formatHours(hours)} planned` : 'Not planned yet'}
        </p>
      </div>
    </li>
  );
}

/** Every deliverable for one course, across the whole semester, with the plan's own prep hours
 * against each — so "what does this course actually demand" is answered in one list, not eyeballed
 * across Radar, Grades and Week separately. */
export function CourseDetail({ input, schedule, course, onClose }: { input: PlannerInput; schedule: ScheduleResult | null; course: Course; onClose: () => void }) {
  const target = targetPct(input, course);
  const outlook = gradeOutlook(course, input.grades, target);
  const status = courseStatus(course, input.grades, target);
  const message = gradeMessage(course, status, input.grades);
  const items = [...course.deliverables].sort(byDue);
  const totalPlanned = items.reduce((sum, d) => sum + prepHoursFor(schedule, d.id), 0);

  return (
    <div className="rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="meta text-ink-muted">{course.code}</p>
          <h2 className="font-display text-xl leading-tight font-extrabold text-ink">{course.name}</h2>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose} icon={<Icon name="arrow-left" size={16} />}>
          All courses
        </Button>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-control bg-paper-sunk px-3 py-2">
          <p className="text-xs font-semibold text-ink-muted">So far</p>
          <p className="nums font-display text-xl font-extrabold text-ink">{outlook.currentPct === null ? '–' : `${Math.round(outlook.currentPct)}%`}</p>
        </div>
        <div className="rounded-control bg-paper-sunk px-3 py-2">
          <p className="text-xs font-semibold text-ink-muted">Target</p>
          <p className="nums font-display text-xl font-extrabold text-ink">{course.targetBand} {target}%</p>
        </div>
        <div className="rounded-control bg-paper-sunk px-3 py-2 col-span-2 sm:col-span-1">
          <p className="text-xs font-semibold text-ink-muted">{message.kind === 'needed' ? 'Need on the rest' : 'Outlook'}</p>
          <p className={`font-display text-sm font-extrabold ${message.kind === 'unreachable' ? 'text-over' : 'text-ink'}`}>{message.figure ?? message.title}</p>
        </div>
        <div className="rounded-control bg-paper-sunk px-3 py-2">
          <p className="text-xs font-semibold text-ink-muted">Prep planned</p>
          <p className="nums font-display text-xl font-extrabold text-ink">{formatHours(totalPlanned)}</p>
        </div>
      </div>

      <h3 className="mt-5 text-sm font-semibold text-ink">Every deliverable this term</h3>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-ink-soft">No graded items yet. Add them from the course outline.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {items.map((d) => (
            <Row key={d.id} d={d} schedule={schedule} />
          ))}
        </ul>
      )}
    </div>
  );
}
