import { useState } from 'react';
import { formatTime } from '../../lib/format';
import type { Course, ISODate, PlanBlock, PlannerInput, ScheduleResult } from '../../types';
import { ButtonLink, Icon } from '../ui';
import type { WeekItem } from '../week/weekModel';
import { DayRibbon } from './DayRibbon';
import { dayRange, focusIndex, mergeRuns, studyLine } from './dayPlan';
import { dueDetail } from './dueDetails';
import { DuePicker } from './DuePicker';
import { DueSheet } from './DueSheet';
import { runText } from './runText';
import { dueOn, type CheckInAnswer } from './todayModel';

/**
 * Home's view of the day: the same ribbon as the Today screen, headed by today's study in one line.
 * Tapping a block names it underneath; a deadline pin opens its details here; the whole day is one
 * tap away on Today.
 */
export function HomeDay({
  input,
  schedule,
  items,
  blocks,
  answers,
  date,
  now,
  tz,
  courses,
}: {
  input: PlannerInput;
  schedule: ScheduleResult | null;
  items: WeekItem[];
  blocks: PlanBlock[];
  answers: Record<string, CheckInAnswer>;
  date: ISODate;
  now: string;
  tz: string;
  courses: Course[];
}) {
  const runs = mergeRuns(items.filter((i) => i.kind !== 'protected'));
  const [picked, setPicked] = useState<number | null>(null);
  const [openKeys, setOpenKeys] = useState<string[] | null>(null);
  if (runs.length === 0) return null;
  const selected = picked ?? focusIndex(runs, now);
  const details = dueOn(input, date).map((d) => dueDetail(d, input, schedule, now));
  const pins = details.map((d) => ({ key: d.due.key, due: d.due.due, name: `${d.course ? `${d.course.code} ` : ''}${d.title}` }));
  const shown = selected === null ? null : runText(runs[selected], courses, tz);
  const open = openKeys?.length === 1 ? details.find((d) => d.due.key === openKeys[0]) : undefined;
  const choosing = openKeys && openKeys.length > 1 ? details.filter((d) => openKeys.includes(d.due.key)) : null;
  const study = studyLine(blocks, answers, now, tz);

  return (
    <section aria-labelledby="home-day-title" className="mb-6">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 id="home-day-title" className="meta text-ink-muted">Your day</h3>
          {study ? <p className="nums mt-0.5 text-sm font-semibold text-ink">{study}</p> : null}
        </div>
        <ButtonLink to="/today" size="sm" variant="ghost" className="-mr-3 shrink-0">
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
        onOpenPins={setOpenKeys}
        answers={answers}
      />
      {shown && selected !== null ? (
        <p aria-live="polite" className="nums mt-1 text-sm text-ink-soft">
          <span className="font-semibold text-ink">{formatTime(runs[selected].start, tz)}</span> {shown.title}
          <span className="block text-ink-muted">{[shown.code && shown.code !== shown.title ? shown.code : shown.kind, shown.length].join(' · ')}</span>
        </p>
      ) : null}
      {open ? <DueSheet detail={open} input={input} now={now} tz={tz} onClose={() => setOpenKeys(null)} /> : null}
      {choosing ? (
        <DuePicker title={`Due at ${formatTime(choosing[0].due.due, tz)}`} details={choosing} onPick={(key) => setOpenKeys([key])} onClose={() => setOpenKeys(null)} />
      ) : null}
    </section>
  );
}
