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
export function DueSoon({
  input,
  today,
  tz,
  from = 0,
  title = 'Due soon',
}: {
  input: PlannerInput;
  today: ISODate;
  tz: string;
  /** Skip anything due in fewer than this many days (1 leaves today's out). */
  from?: number;
  title?: string;
}) {
  const due = dueWithin(input, today, DAYS_AHEAD).filter((d) => d.daysLeft >= from);
  const days = groupByDay(due).slice(0, DAYS_SHOWN);
  if (days.length === 0) return null;
  const alert = isClose(days[0].daysLeft);
  const calm = days.length - (alert ? 1 : 0);
  return (
    <section aria-labelledby="due-soon-title" className="mb-6">
      <h3 id="due-soon-title" className="meta mb-2 text-ink-muted">{title}</h3>
      <ul className={`grid grid-cols-2 gap-2.5 ${WIDE_COLUMNS[calm]}`}>
        {days.map((day, i) =>
          i === 0 && alert ? (
            <DueAlertTile key={day.daysLeft} day={day} courses={input.courses} tz={tz} />
          ) : (
            // An odd one out takes the whole row on a phone, so no tile sits beside a gap.
            <DueTile key={day.daysLeft} day={day} courses={input.courses} tz={tz} wide={calm % 2 === 1 && i === days.length - 1} />
          ),
        )}
      </ul>
    </section>
  );
}
