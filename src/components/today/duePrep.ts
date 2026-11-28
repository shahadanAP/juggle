// How ready a deadline is: the prep time on the plan for it, and how much of that is checked in as done.
import type { PlannerInput, ScheduleResult } from '../../types';
import type { DueItem } from './todayModel';

export interface DuePrep {
  /** Checked in as done ("partly" counts half). Time that went by unanswered never counts. */
  done: number;
  /** Still ahead on the plan. */
  ahead: number;
  /** All prep on the plan for it, past and ahead. */
  total: number;
}

const bare = (taskId: string) => taskId.replace(/^(carry:)+/, '').split('#')[0];

export function duePrep(due: DueItem, input: PlannerInput, schedule: ScheduleResult | null, now: string): DuePrep {
  const task = due.key.startsWith('a:') || due.key.startsWith('b:') ? `app:${due.key.slice(2)}` : `prep:${due.key.slice(2)}`;
  const answers = Object.assign({}, ...input.checkins.map((c) => c.results)) as Record<string, string>;
  const prep = { done: 0, ahead: 0, total: 0 };
  for (const b of schedule?.blocks ?? []) {
    if (bare(b.taskId) !== task) continue;
    const hours = (Date.parse(b.end) - Date.parse(b.start)) / 3_600_000;
    prep.total += hours;
    if (b.done || answers[b.id] === 'done') prep.done += hours;
    else if (answers[b.id] === 'partly') prep.done += hours / 2;
    if (!b.done && Date.parse(b.end) > Date.parse(now)) prep.ahead += hours;
  }
  return prep;
}
