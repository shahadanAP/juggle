import type { ISODate, PlannerInput } from '../../types';
import { DueAlertTile } from './DueAlertTile';
import { groupByDay, isClose } from './dueGroups';
import { DueTile } from './DueTile';
import { dueWithin } from './todayModel';

const DAYS_AHEAD = 14;
const DAYS_SHOWN = 4;
/** On wider screens the calm tiles share the row equally, so they line up with the tile above them. */
const WIDE_COLUMNS = ['', 'sm:grid-cols-1', 'sm:grid-cols-2', 'sm:grid-cols-3', 'sm:grid-cols-4'];

/**
 * The next few deadline days as tiles. Only the closest one can ask for attention (a full-width tile in a
 * warning colour, when it is within two days); several things due the same day share one tile.
 */
export function DueSoon({ input, today, tz }: { input: PlannerInput; today: ISODate; tz: string }) {
  const days = groupByDay(dueWithin(input, today, DAYS_AHEAD)).slice(0, DAYS_SHOWN);
  if (days.length === 0) return null;
  const alert = isClose(days[0].daysLeft);
  return (
    <section aria-labelledby="due-soon-title" className="mb-6">
      <h3 id="due-soon-title" className="meta mb-2 text-ink-muted">Due soon</h3>
      <ul className={`grid grid-cols-2 gap-2.5 ${WIDE_COLUMNS[days.length]}`}>
        {days.map((day, i) =>
          i === 0 && alert ? (
            <DueAlertTile key={day.daysLeft} day={day} courses={input.courses} tz={tz} wide={days.length % 2 === 1 && i === days.length - 1} />
          ) : (
            // An odd one out takes the whole row on a phone, so no tile sits beside a gap.
            <DueTile key={day.daysLeft} day={day} courses={input.courses} tz={tz} wide={days.length % 2 === 1 && i === days.length - 1} />
          ),
        )}
      </ul>
    </section>
  );
}
