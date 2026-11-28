import type { ISODate, PlannerInput } from '../../types';
import { capFirst } from '../today/nextUpText';
import { tzOf } from '../week/weekModel';
import { CourseProgress } from './CourseProgress';
import type { CourseGroup, ReviewAnswer } from './reviewModel';
import { TaskLane } from './TaskLane';

/** A saved review for one course: its facts, then one lane per task with that week's sessions. */
export function CoursePanel({
  input,
  card,
  today,
  answers,
  savedHours,
}: {
  input: PlannerInput;
  card: CourseGroup;
  today: ISODate;
  answers: Record<string, ReviewAnswer | undefined>;
  savedHours: Record<string, number>;
}) {
  const code = card.course ? `${card.course.code} ` : '';
  /** The card already says which course it is, so its tasks drop the code. */
  const short = (title: string) => (code && title.startsWith(code) ? capFirst(title.slice(code.length)) : title);
  return (
    <section id="review-panel" role="tabpanel" aria-labelledby={`review-panel-${card.id}`} className="space-y-2 rounded-panel border border-line bg-paper-raised p-3 shadow-card">
      <h2 className="sr-only">
        {card.code} {card.course?.name}
      </h2>
      <CourseProgress input={input} group={card} today={today} answers={answers} />
      {card.groups.length === 0 ? (
        <p className="py-4 text-center text-sm text-ink-muted">No sessions planned for this week.</p>
      ) : (
        <div className="grid items-start gap-2 md:grid-cols-[repeat(auto-fit,minmax(18rem,1fr))]">
          {card.groups.map((g) => (
            <TaskLane key={g.taskId} group={g} heading={short(g.title)} tz={tzOf(input)} answers={answers} loggedH={savedHours[g.taskId]} />
          ))}
        </div>
      )}
    </section>
  );
}
