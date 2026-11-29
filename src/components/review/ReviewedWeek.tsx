import { useState } from 'react';
import { formatHours, todayIso } from '../../lib/format';
import type { PlanBlock, PlannerInput, WeeklyReview } from '../../types';
import { CourseTabs } from '../portfolio/CourseTabs';
import { tzOf } from '../week/weekModel';
import { CoursePanel } from './CoursePanel';
import { courseGroups, taskGroups, type ReviewAnswer } from './reviewModel';
import type { SavedReview } from './reviewUndo';
import { SavedCard } from './SavedCard';

/** A saved review: the summary first (with what changed and Undo), then each course, read-only. */
export function ReviewedWeek({
  input,
  review,
  blocks,
  saved,
  onUndo,
}: {
  input: PlannerInput;
  review: WeeklyReview;
  blocks: PlanBlock[];
  saved: SavedReview | null;
  onUndo: () => void;
}) {
  const [picked, setPicked] = useState('summary');
  const cards = courseGroups(input, taskGroups(blocks));
  const card = cards.find((c) => c.id === picked);
  const count = (a: ReviewAnswer) => Object.values(review.results).filter((v) => v === a).length;
  const answered = Object.keys(review.results).length;
  const hours = Object.values(review.actualHours).reduce((s, h) => s + h, 0);

  return (
    <div className="space-y-2">
      <CourseTabs
        label="Courses"
        panelId="review-panel"
        selected={card?.id ?? 'summary'}
        onSelect={setPicked}
        tabs={[
          { id: 'summary', code: 'Summary', value: `${count('done')}/${answered}`, note: 'done', share: answered > 0 ? count('done') / answered : 0 },
          ...cards.map((c) => {
            const mine = c.groups.flatMap((g) => g.blocks);
            const done = mine.filter((b) => review.results[b.id] === 'done').length;
            return mine.length > 0
              ? { id: c.id, code: c.code, value: `${done}/${mine.length}`, note: 'done', share: done / mine.length }
              : { id: c.id, code: c.code, value: '–', note: 'no sessions', share: 0 };
          }),
        ]}
      />
      {card ? (
        <CoursePanel input={input} card={card} today={todayIso(tzOf(input))} answers={review.results} savedHours={review.actualHours} />
      ) : (
        <section id="review-panel" role="tabpanel" aria-labelledby="review-panel-summary" className="space-y-3 rounded-panel border border-line bg-paper-raised p-3 shadow-card sm:p-4">
          {saved ? <SavedCard saved={saved} input={input} onUndo={onUndo} /> : null}
          <div>
            <h2 className="font-display text-lg font-extrabold text-ink">{saved ? 'Your review' : 'This week is reviewed'}</h2>
            <p className="nums text-sm text-ink-soft">
              {count('done')} done, {count('partial')} partial, {count('skipped')} skipped, {formatHours(hours)} in total.
            </p>
            {blocks.length === 0 ? (
              <p className="mt-1 text-sm text-ink-soft">The blocks from this week aren&apos;t in your plan any more, but the review is kept.</p>
            ) : (
              <p className="mt-1 text-sm text-ink-muted">Pick a course above to see its sessions.</p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
