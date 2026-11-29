import { Link } from 'react-router-dom';
import { formatDate, formatHours, hoursBetween } from '../../lib/format';
import { gradeOutlook, targetPct } from '../../logic/gradePlan';
import type { ISODate, PlannerInput } from '../../types';
import { pct } from '../grades/gradeText';
import { tzOf } from '../week/weekModel';
import { ANSWERS, loggedHours, nextDue, type CourseGroup, type ReviewAnswer } from './reviewModel';

const BAR: Record<ReviewAnswer, string> = { done: 'bg-brand-700', partial: 'bg-brand-300', skipped: 'bg-ink-muted/50' };

/** Three facts about the picked card: this week, what's next, and how it's going so far. */
export function CourseProgress({
  input,
  group,
  today,
  answers,
}: {
  input: PlannerInput;
  group: CourseGroup;
  today: ISODate;
  answers: Record<string, ReviewAnswer | undefined>;
}) {
  const blocks = group.groups.flatMap((g) => g.blocks);
  const hoursOf = (list: typeof blocks) => list.reduce((s, b) => s + hoursBetween(b.start, b.end), 0);
  const worked = blocks.filter((b) => answers[b.id] === 'done' || answers[b.id] === 'partial');
  const next = nextDue(input, group, today);
  const course = group.course;
  const grade = course ? gradeOutlook(course, input.grades, targetPct(input, course)) : null;
  const sent = input.applications.filter((a) => a.stage !== 'researching' || a.submittedAt).length;

  return (
    <dl className="grid gap-2 sm:grid-cols-3">
      <Fact label="This week" value={blocks.length > 0 ? `${formatHours(hoursOf(worked))} of ${formatHours(hoursOf(blocks))}` : 'Nothing planned'}>
        {blocks.length > 0 ? (
          <>
            <span aria-hidden="true" className="mt-1 flex h-2 gap-0.5 overflow-hidden rounded-full">
              {blocks.map((b) => (
                <span key={b.id} className={`h-full ${answers[b.id] ? BAR[answers[b.id] as ReviewAnswer] : 'bg-line'}`} style={{ flexGrow: hoursBetween(b.start, b.end), flexBasis: 0 }} />
              ))}
            </span>
            <span className="mt-1 block truncate">
              {ANSWERS.map((a) => `${blocks.filter((b) => answers[b.id] === a.value).length} ${a.label.toLowerCase()}`).join(' · ')}
            </span>
          </>
        ) : null}
      </Fact>
      <Fact label="Next due" value={next ? next.title : 'Nothing dated'}>
        {next ? `${formatDate(next.at, tzOf(input))}${next.weightPct ? ` · ${pct(next.weightPct)} of grade` : ''}` : null}
      </Fact>
      {course && grade ? (
        <Fact label="Mark so far" value={grade.currentPct === null ? 'No marks yet' : pct(grade.currentPct)}>
          {pct(grade.gradedWeight)} graded · {formatHours(loggedHours(input, group.id))} logged ·{' '}
          <Link to="/courses" className="font-semibold text-brand-700 underline">
            Grades
          </Link>
        </Fact>
      ) : (
        <Fact label={group.id === 'applications' ? 'Sent' : 'Logged so far'} value={group.id === 'applications' ? `${sent} of ${input.applications.length}` : formatHours(loggedHours(input, group.id))}>
          {group.id === 'applications' ? `${formatHours(loggedHours(input, group.id))} logged` : null}
        </Fact>
      )}
    </dl>
  );
}

function Fact({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-card bg-paper-sunk px-3 py-2">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="nums truncate font-display text-lg leading-tight font-extrabold text-ink" title={value}>
        {value}
      </dd>
      {children ? <dd className="nums text-xs text-ink-soft">{children}</dd> : null}
    </div>
  );
}
