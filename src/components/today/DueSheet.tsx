import { useEffect, useState } from 'react';
import { formatDate, formatHours, formatTime, formatTimeRange } from '../../lib/format';
import { STAGE_LABEL } from '../pipeline/pipelineModel';
import { ButtonLink } from '../ui';
import { Sheet } from '../week/Sheet';
import type { PlannerInput } from '../../types';
import { AssignmentChecklist } from './AssignmentChecklist';
import { gradeNote, type DueDetail } from './dueDetails';
import { timeLeft } from './dueText';

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-control bg-paper-sunk p-3">
      <dt className="text-xs font-semibold text-ink-muted">{label}</dt>
      <dd className="nums mt-0.5 font-bold break-words text-ink">{value}</dd>
    </div>
  );
}

/** Everything about one deadline: the facts, the time still planned for it, and what it means for the grade. */
export function DueSheet({ detail, input, now, tz, onClose }: { detail: DueDetail; input: PlannerInput; now: string; tz: string; onClose: () => void }) {
  const { application: app, course } = detail;
  // Worked out after the first paint: the grade engine may report back to the app while it runs.
  const [grade, setGrade] = useState<ReturnType<typeof gradeNote>>();
  useEffect(() => {
    let live = true;
    void Promise.resolve().then(() => live && setGrade(course ? gradeNote(course, input) : undefined));
    return () => {
      live = false;
    };
  }, [course, input]);
  // "Midterm" as a title already says the type.
  const showType = !detail.title.toLowerCase().startsWith(detail.typeLabel.toLowerCase());
  return (
    <Sheet
      title={detail.title}
      description={course ? `${course.code} · ${course.name}` : (app?.role ?? 'Application')}
      onClose={onClose}
      footer={
        <div className="flex flex-wrap gap-2">
          <ButtonLink to={app ? '/pipeline' : '/courses'} size="sm">{app ? 'Open applications' : 'Open course'}</ButtonLink>
          <ButtonLink to="/week" size="sm" variant="secondary">See your week</ButtonLink>
        </div>
      }
    >
      <dl className="grid grid-cols-2 gap-2">
        {showType ? <Fact label="Type" value={detail.typeLabel} /> : null}
        <Fact label="Time left" value={timeLeft(detail.due.due, now)} />
        <Fact label="Due" value={`${formatDate(detail.due.due, tz)}, ${formatTime(detail.due.due, tz)}`} />
        {detail.weightPct !== undefined ? <Fact label="Worth" value={`${detail.weightPct}% of the course`} /> : null}
        {detail.sharePct !== undefined ? <Fact label="Your share" value={`${detail.sharePct}% of the work`} /> : null}
        {app ? <Fact label="Stage" value={STAGE_LABEL[app.stage]} /> : null}
        {app ? <Fact label="Time needed" value={formatHours(app.hours)} /> : null}
      </dl>

      <h3 className="meta mt-5 mb-2 text-ink-muted">Time still planned for it</h3>
      {detail.blocks.length > 0 ? (
        <ul className="space-y-1.5">
          {detail.blocks.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-3 rounded-control border border-line px-3 py-2 text-sm">
              <span className="font-semibold text-ink">{formatDate(b.start, tz)}</span>
              <span className="nums text-ink-soft">{formatTimeRange(b.start, b.end, tz)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-soft">Nothing more is planned before it is due.</p>
      )}

      {course && detail.due.key.startsWith('d:') ? <AssignmentChecklist input={input} deliverableId={detail.due.key.slice(2)} /> : null}

      {grade ? (
        <div className="mt-5 rounded-card bg-brand-50 p-4">
          <h3 className="meta text-brand-800">Your grade</h3>
          <p className="mt-1 font-bold text-ink">{grade.title}</p>
          {grade.detail ? <p className="mt-1 text-sm text-ink-soft">{grade.detail}</p> : null}
        </div>
      ) : null}
      {app?.notes ? <p className="mt-4 text-sm whitespace-pre-line text-ink-soft">{app.notes}</p> : null}
      {app?.url && /^https?:\/\//i.test(app.url) ? (
        <p className="mt-3 text-sm">
          <a href={app.url} target="_blank" rel="noopener noreferrer" className="font-semibold break-all text-brand-800 underline">Open the job posting</a>
        </p>
      ) : null}
    </Sheet>
  );
}
