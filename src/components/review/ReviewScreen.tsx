import { useState } from 'react';
import { useApp } from '../../lib/appState';
import { formatWeekLabel, todayIso } from '../../lib/format';
import type { ISODate, UserState } from '../../types';
import { Banner, ButtonLink, EmptyState, Icon } from '../ui';
import { tzOf, weekNumberOf } from '../week/weekModel';
import { ReviewedWeek } from './ReviewedWeek';
import { ReviewForm } from './ReviewForm';
import { blocksInWeek, defaultReviewWeek, reviewFor, reviewableWeeks } from './reviewModel';
import { savedReviewFor, type SavedReview } from './reviewUndo';

/** Weekly review + learned pace (`/review`, FR-10). Expects a plan; the page handles loading and "no plan yet". */
export function ReviewScreen({ state }: { state: UserState }) {
  const { updateState } = useApp();
  const { input, schedule } = state;
  const tz = tzOf(input);
  const today = todayIso(tz);
  const weeks = reviewableWeeks(input, schedule, today);
  const [picked, setPicked] = useState<ISODate | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const weekStart =
    picked && weeks.includes(picked) ? picked : defaultReviewWeek(weeks, today, (w) => reviewFor(input, w) !== null);

  const pick = (week: ISODate) => {
    setPicked(week);
    setNotice(null);
  };

  if (!schedule || !weekStart) {
    return (
      <div>
        <div className="mb-4">
          <Header />
        </div>
        <EmptyState
          title="Nothing to review yet"
          description="Once you've had some study blocks in your plan, you can look back on the week here."
          action={<ButtonLink to="/week">Go to This week</ButtonLink>}
        />
      </div>
    );
  }

  const review = reviewFor(input, weekStart);
  const saved = savedReviewFor(state, weekStart);
  const at = weeks.indexOf(weekStart);

  function undo(entry: SavedReview) {
    updateState((s) => ({ ...s, ...entry.before }));
    setNotice('Review undone. Your estimates and plan are back to how they were.');
  }

  return (
    // Slightly into the page margins on a laptop, so a course fits without scrolling.
    <div className="space-y-2 lg:-mt-5 lg:-mb-10">
      <Header>
        <div className="flex items-center gap-1">
          {/* Weeks are newest first: "earlier" is the next one in the list. */}
          <Step label="Earlier week" icon="arrow-left" to={weeks[at + 1]} onPick={pick} />
          <select
            aria-label="Week to review"
            value={weekStart}
            onChange={(e) => pick(e.target.value)}
            className="nums min-h-10 max-w-full min-w-0 rounded-control bg-paper-raised px-2 text-sm font-semibold text-ink"
          >
            {weeks.map((w) => (
              <option key={w} value={w}>
                {`${formatWeekLabel(weekNumberOf(input, w), w)}${reviewFor(input, w) ? ' (reviewed)' : ''}`}
              </option>
            ))}
          </select>
          <Step label="Later week" icon="arrow-right" to={weeks[at - 1]} onPick={pick} />
        </div>
      </Header>
      {notice ? (
        <Banner tone="info" onDismiss={() => setNotice(null)}>
          {notice}
        </Banner>
      ) : null}
      {review ? (
        <ReviewedWeek
          key={weekStart}
          input={input}
          review={review}
          blocks={blocksInWeek(schedule, weekStart, tz)}
          saved={saved}
          onUndo={() => saved && undo(saved)}
        />
      ) : (
        <ReviewForm
          key={weekStart}
          state={state}
          schedule={schedule}
          weekStart={weekStart}
          // Stay on this week even if the default would now be another one.
          onSaved={() => pick(weekStart)}
        />
      )}
    </div>
  );
}

function Header({ children }: { children?: React.ReactNode }) {
  return (
    <header className="on-brand planner-rule-blue relative overflow-hidden rounded-card bg-brand-700 px-4 py-2.5 text-white sm:px-5">
      <span aria-hidden="true" className="pointer-events-none absolute -top-12 -right-6 size-24 rounded-full bg-highlight" />
      <div className="relative flex flex-wrap items-center gap-x-4 gap-y-2 pr-14">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-3">
          <p className="meta text-brand-100">Weekly review</p>
          <h1 className="font-display text-lg leading-tight font-extrabold tracking-[-0.02em] sm:text-xl">How did the week go?</h1>
        </div>
        {children ? <div className="sm:ml-auto">{children}</div> : null}
      </div>
    </header>
  );
}

function Step({ label, icon, to, onPick }: { label: string; icon: 'arrow-left' | 'arrow-right'; to: ISODate | undefined; onPick: (week: ISODate) => void }) {
  return (
    <button type="button" aria-label={label} disabled={!to} onClick={() => to && onPick(to)} className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-white/15 disabled:opacity-30">
      <Icon name={icon} size={18} />
    </button>
  );
}
