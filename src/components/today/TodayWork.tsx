import type { Course } from '../../types';
import type { WeekItem } from '../week/weekModel';
import type { CheckInAnswer } from './todayModel';
import { WorkRow } from './WorkRow';

const ANSWER: Record<CheckInAnswer, string> = { done: 'Done', partly: 'Partly done', not_done: 'Not done' };

/** Study blocks say how they went, once answered. A block that is over is never assumed done. */
function statusOf(item: WeekItem, answers: Record<string, CheckInAnswer>, over: boolean): string | undefined {
  if (item.kind !== 'block') return undefined;
  if (item.block.done) return 'Done';
  const answer = answers[item.block.id];
  if (answer) return ANSWER[answer];
  return over ? 'Not checked in' : undefined;
}

/** Today's work in time order: what is left first; what is over is folded away so it doesn't distract. */
export function TodayWork({ items, answers, now, tz, courses }: { items: WeekItem[]; answers: Record<string, CheckInAnswer>; now: string; tz: string; courses: Course[] }) {
  const at = Date.parse(now);
  const left = items.filter((i) => Date.parse(i.end) > at);
  const over = items.filter((i) => Date.parse(i.end) <= at);
  const row = (item: WeekItem, isOver: boolean) => (
    // An answer can't be about a block that hasn't started yet.
    <WorkRow key={item.id} item={item} tz={tz} courses={courses} onNow={!isOver && Date.parse(item.start) <= at}
      status={statusOf(item, Date.parse(item.start) <= at ? answers : {}, isOver)} />
  );
  return (
    <section aria-labelledby="today-work-title">
      <h2 id="today-work-title" className="meta mb-2 text-ink-muted">Your work today</h2>
      {left.length > 0 ? (
        <ul aria-label="Left today" className="space-y-2.5">{left.map((i) => row(i, false))}</ul>
      ) : (
        <p className="rounded-card border border-dashed border-line-strong p-4 text-ink-muted">
          {over.length > 0 ? 'Nothing left on your plan today.' : 'Nothing planned today.'}
        </p>
      )}
      {over.length > 0 ? (
        <details className="mt-3">
          <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-brand-800">Earlier today ({over.length})</summary>
          <ul aria-label="Earlier today" className="space-y-2.5">{over.map((i) => row(i, true))}</ul>
        </details>
      ) : null}
    </section>
  );
}
