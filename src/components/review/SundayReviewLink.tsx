import { useApp } from '../../lib/appState';
import { toLocalDate, weekStartOf } from '../../lib/format';
import { ButtonLink, Card, Icon } from '../ui';
import { TodayBoundary } from '../today/TodayBoundary';
import { useNow } from '../today/useNow';
import { tzOf } from '../week/weekModel';
import { blocksInWeek, isSunday, reviewFor } from './reviewModel';

/** On Sundays, a link to the weekly review (until this week is reviewed). Shown on Home. */
export function SundayReviewLink() {
  return (
    <TodayBoundary>
      <SundayCard />
    </TodayBoundary>
  );
}

function SundayCard() {
  const { state } = useApp();
  const now = useNow();
  if (!state) return null;
  const tz = tzOf(state.input);
  const today = toLocalDate(now, tz);
  const week = weekStartOf(today, tz);
  if (!isSunday(today) || reviewFor(state.input, week) || blocksInWeek(state.schedule, week, tz).length === 0) return null;
  return (
    <Card
      className="mb-8"
      title="Weekly review"
      description="A couple of minutes to look back on the week, so next week's estimates fit you better."
      actions={
        <ButtonLink to="/review" size="sm" variant="secondary" icon={<Icon name="check-circle" size={16} />}>
          Review this week
        </ButtonLink>
      }
    />
  );
}
