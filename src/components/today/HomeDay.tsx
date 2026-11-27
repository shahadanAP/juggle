import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatTime } from '../../lib/format';
import type { Course, ISODate, PlannerInput } from '../../types';
import { ButtonLink, Icon } from '../ui';
import type { WeekItem } from '../week/weekModel';
import { DayRibbon } from './DayRibbon';
import { dayRange, focusIndex, mergeRuns } from './dayPlan';
import { dueName } from './dueGroups';
import { runText } from './runText';
import { dueOn } from './todayModel';

/**
 * Home's view of the day: the same ribbon as the Today screen. Tapping a block names it underneath;
 * the whole day (and every detail) is one tap away on Today.
 */
export function HomeDay({ input, items, date, now, tz, courses }: { input: PlannerInput; items: WeekItem[]; date: ISODate; now: string; tz: string; courses: Course[] }) {
  const navigate = useNavigate();
  const runs = mergeRuns(items.filter((i) => i.kind !== 'protected'));
  const [picked, setPicked] = useState<number | null>(null);
  if (runs.length === 0) return null;
  const selected = picked ?? focusIndex(runs, now);
  const pins = dueOn(input, date).map((d) => {
    const { course, title } = dueName({ ...d, daysLeft: 0 }, courses);
    return { key: d.key, due: d.due, name: `${course ? `${course.code} ` : ''}${title}` };
  });
  const shown = selected === null ? null : runText(runs[selected], courses, tz);

  return (
    <section aria-labelledby="home-day-title" className="mb-6">
      <div className="flex items-baseline justify-between gap-3">
        <h3 id="home-day-title" className="meta text-ink-muted">Your day</h3>
        <ButtonLink to="/today" size="sm" variant="ghost" className="-mr-3">
          Whole day ({runs.length})
          <Icon name="arrow-right" size={14} className="ml-1 inline" />
        </ButtonLink>
      </div>
      <DayRibbon
        runs={runs}
        range={dayRange(runs, date, tz, now)}
        now={now}
        tz={tz}
        courses={courses}
        pins={pins}
        selected={selected}
        onSelect={setPicked}
        onOpenPins={() => navigate('/today')}
      />
      {shown && selected !== null ? (
        <p aria-live="polite" className="nums mt-1 truncate text-sm text-ink-soft">
          <span className="font-semibold text-ink">{formatTime(runs[selected].start, tz)}</span> {shown.title}
          <span className="text-ink-muted"> · {[shown.code && shown.code !== shown.title ? shown.code : shown.kind, shown.length].join(' · ')}</span>
        </p>
      ) : null}
    </section>
  );
}
