import { useState } from 'react';
import { useApp } from '../../lib/appState';
import { formatWeekLabel, todayIso } from '../../lib/format';
import type { ISODate, UserState } from '../../types';
import { Banner, Button, ButtonLink, EmptyState, Icon, PageHeader } from '../ui';
import { tzOf, weekNumberOf } from '../week/weekModel';
import { ReviewedWeek } from './ReviewedWeek';
import { ReviewForm } from './ReviewForm';
import { blocksInWeek, defaultReviewWeek, endedBlocks, reviewFor, reviewableWeeks } from './reviewModel';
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
  // This week's sessions show up once they are over; until then there is nothing to ask.
  const nothingEnded = !review && endedBlocks(schedule, weekStart, tz, Date.now()).length === 0;
  // Only a week still to review is worth offering: an old reviewed one isn't "last week".
  const earlier = weeks[at + 1] && !reviewFor(input, weeks[at + 1]) ? weeks[at + 1] : undefined;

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
            className="nums min-h-10 max-w-full min-w-0 rounded-control border border-line-strong bg-paper-raised px-2 text-sm font-semibold text-ink"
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
      {nothingEnded ? (
        <EmptyState
          title="Nothing to review yet"
          description="Sessions show up here once they're over."
          action={earlier ? <Button onClick={() => pick(earlier)}>Review {formatWeekLabel(weekNumberOf(input, earlier), earlier)}</Button> : <ButtonLink to="/week">Go to This week</ButtonLink>}
        />
      ) : review ? (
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

/** The shared page band; the week picker sits in its actions row. */
function Header({ children }: { children?: React.ReactNode }) {
  return <PageHeader kicker="Weekly review" title="How did the week go?" actions={children} className="mb-0" />;
}

function Step({ label, icon, to, onPick }: { label: string; icon: 'arrow-left' | 'arrow-right'; to: ISODate | undefined; onPick: (week: ISODate) => void }) {
  return (
    <button type="button" aria-label={label} disabled={!to} onClick={() => to && onPick(to)} className="grid size-10 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-paper-sunk disabled:opacity-30">
      <Icon name={icon} size={18} />
    </button>
  );
}
