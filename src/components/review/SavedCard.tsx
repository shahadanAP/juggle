import { useEffect, useRef } from 'react';
import type { PlannerInput } from '../../types';
import { Celebrate } from '../motion';
import { Button, ButtonLink, Icon } from '../ui';
import { DiffList } from '../week/DiffList';
import { diffLines } from '../week/weekText';
import { PACE_LABEL, paceWords } from './reviewModel';
import type { SavedReview } from './reviewUndo';

/** What saving the review changed, in words, with Undo. */
export function SavedCard({ saved, input, onUndo }: { saved: SavedReview; input: PlannerInput; onUndo: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [saved]);
  const lines = saved.diff ? diffLines({ schedule: saved.schedule, diff: saved.diff }, input) : [];
  const changed = saved.changes.length > 0;
  return (
    <section aria-labelledby="review-saved" className="rounded-card border border-ok-line bg-ok-bg/50 p-3 sm:p-4">
      <h2 ref={heading} id="review-saved" tabIndex={-1} className="flex items-center gap-3 font-display text-xl font-bold text-ink focus:outline-none">
        <span className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ok text-white">
          <Icon name="check" size={22} strokeWidth={2.6} />
          <Celebrate burst={1} />
        </span>
        {changed ? "Next week's estimates adjusted" : 'Review saved'}
      </h2>
      {changed ? (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2" aria-label="Estimates that changed">
          {saved.changes.map((c) => (
              <li key={c.key} className="rounded-card border border-line bg-paper-raised px-4 py-2.5 text-ink">
                <span className="block font-display font-semibold">{PACE_LABEL[c.key]}:</span>{' '}
                <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                  <span className="text-ink-soft">{paceWords(c.from)}</span>{' '}
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-brand-50 font-bold text-brand-700">→</span>{' '}
                  <span className="font-semibold">{paceWords(c.to)}</span>
                </span>
              </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-ink-soft">Your estimates already match, so nothing else changed.</p>
      )}
      {saved.replan === 'done' ? (
        <div className="mt-4">
          <h3 className="mb-2 text-sm font-semibold text-ink">In your plan</h3>
          <div className="lg:max-h-44 lg:overflow-y-auto">
            <DiffList lines={lines} courses={input.courses} />
          </div>
        </div>
      ) : null}
      {saved.replan === 'failed' ? (
        <p className="mt-3 text-sm text-ink-soft">
          The new estimates are saved, but your plan couldn&apos;t be rebuilt just now, so your blocks stay where they were.
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={onUndo} icon={<Icon name="arrow-left" size={16} />}>
          Undo
        </Button>
        <ButtonLink to="/week" variant="ghost" size="sm" icon={<Icon name="calendar" size={16} />}>
          See This week
        </ButtonLink>
      </div>
    </section>
  );
}
