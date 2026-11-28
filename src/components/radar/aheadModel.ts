// What's due across the whole term, grouped by month: the answer to "what is this week's bar actually
// made of, and what else is coming." Display only; the hours come from the same demand maths as the
// weekly chart (src/logic/demand.ts), so the two never disagree.
import { buildWorkItems } from '../../logic/demand.js';
import { DEFAULT_TIMEZONE, toLocalDate } from '../../lib/format';
import type { PlannerInput } from '../../types';
import { shortDay } from './chartText';

export interface AheadItem {
  id: string;
  kind: 'exam' | 'graded' | 'application';
  code: string; // course code, or the company
  title: string;
  date: string; // ISODate
  hours: number;
  done: boolean;
}

export interface AheadMonth {
  key: string; // 'YYYY-MM'
  label: string; // 'November 2026'
  items: AheadItem[];
  hours: number;
}

const hoursByTask = (input: PlannerInput): Map<string, number> => {
  const out = new Map<string, number>();
  for (const item of buildWorkItems(input)) {
    if (item.kind === 'prep' || item.kind === 'application') out.set(item.taskId, (out.get(item.taskId) ?? 0) + item.hours);
  }
  return out;
};

/** Every graded item and live application with a real date, oldest first, grouped by calendar month,
 * each with the prep hours the plan has set aside for it. Done items stay in the list (crossed off,
 * not hidden), so the term still reads as complete. */
export function buildAhead(input: PlannerInput): AheadMonth[] {
  const tz = input.profile.timezone || DEFAULT_TIMEZONE;
  const hours = hoursByTask(input);
  const items: AheadItem[] = [];

  for (const course of input.courses) {
    for (const d of course.deliverables) {
      if (!d.due || d.status === 'TBA') continue;
      items.push({
        id: d.id,
        kind: d.type === 'midterm' || d.type === 'final' ? 'exam' : 'graded',
        code: course.code,
        title: d.title,
        date: toLocalDate(d.due, tz),
        hours: hours.get(`prep:${d.id}`) ?? 0,
        done: d.status === 'done',
      });
    }
  }
  for (const a of input.applications) {
    if (!a.deadline || a.stage === 'rejected') continue;
    items.push({
      id: a.id,
      kind: 'application',
      code: a.company,
      title: a.role,
      date: toLocalDate(a.deadline, tz),
      hours: hours.get(`app:${a.id}`) ?? 0,
      done: a.stage !== 'researching' || !!a.submittedAt,
    });
  }
  items.sort((a, b) => a.date.localeCompare(b.date) || a.code.localeCompare(b.code));

  const byMonth = new Map<string, AheadItem[]>();
  for (const item of items) {
    const key = item.date.slice(0, 7);
    byMonth.set(key, [...(byMonth.get(key) ?? []), item]);
  }
  return [...byMonth].map(([key, list]) => ({
    key,
    label: shortDay(`${key}-01`, 'LLLL yyyy'),
    items: list,
    hours: list.reduce((s, i) => s + i.hours, 0),
  }));
}
