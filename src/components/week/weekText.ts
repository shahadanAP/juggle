/**
 * Plain-text helpers for the week screen: labels, the rebalance diff lines, change summaries and
 * the unplaced-hours wording. Pure, so they're easy to test and reuse.
 */
import { isNotImplemented } from '../../lib/engine';
import { formatDate, formatDateTime, formatDayTime, formatTimeRange } from '../../lib/format';
import type { ChangeEvent, PlanBlock, PlannerInput, RebalanceResult } from '../../types';
import { tzOf, type WeekItem } from './weekModel';

const BLOCK_KIND: Record<PlanBlock['kind'], string> = { study: 'Study', application: 'Application', buffer: 'Recruiting' };

/** Text label for every item type (never colour alone). */
export function itemKindLabel(item: WeekItem): string {
  switch (item.kind) {
    case 'block':
      return BLOCK_KIND[item.block.kind];
    case 'class':
      return 'Class';
    case 'shift':
      return item.offCampus ? 'Shift' : 'Shift (on campus)';
    case 'protected':
      return 'Protected';
    case 'event':
      return 'Event';
  }
}

// ---------- rebalance ----------

export type DiffTag = 'MOVED' | 'ADDED' | 'REMOVED' | 'UNCHANGED';

export interface DiffLine {
  tag: DiffTag;
  key: string;
  /** The whole change as one plain line (for places that print text only). */
  text: string;
  /** What changed, e.g. "FNCE 341 midterm prep". */
  title?: string;
  /** Moved: the old time. */
  from?: string;
  /** Moved: the new time. Added / removed: the block's time. */
  to?: string;
}

/** The diff as plain lines: "FNCE 341 midterm prep · Thu 2 pm → Sat 9 am", plus the parts for the diff card. */
export function diffLines(result: RebalanceResult, input: PlannerInput): DiffLine[] {
  const tz = tzOf(input);
  const { diff } = result;
  return [
    ...diff.moved.map((m) => {
      const from = formatDayTime(m.from.start, tz);
      const to = formatDayTime(m.to.start, tz);
      return { tag: 'MOVED' as const, key: `m:${m.blockId}`, text: `${m.title} · ${from} → ${to}`, title: m.title, from, to };
    }),
    ...diff.added.map((b) => {
      const to = formatDayTime(b.start, tz);
      return { tag: 'ADDED' as const, key: `a:${b.id}`, text: `${b.title} · ${to}`, title: b.title, to };
    }),
    ...diff.removed.map((b) => {
      const to = formatDayTime(b.start, tz);
      return { tag: 'REMOVED' as const, key: `r:${b.id}`, text: `${b.title} · ${to}`, title: b.title, to };
    }),
  ];
}

/** "Sunday family time, Gym": the protected time that is never touched (shown with a lock icon). */
export function unchangedLine(input: PlannerInput): string {
  const labels = [...new Set(input.protectedBlocks.map((p) => p.label))];
  return labels.length > 0 ? labels.join(', ') : 'Your sleep hours';
}

/** One line describing a change ("You added RBC interview, Thu, Oct 22, 2 pm."). Pass the input from before the change. */
export function describeChange(change: ChangeEvent, input: PlannerInput): string {
  const tz = tzOf(input);
  switch (change.type) {
    case 'add_event':
      return `You added ${change.event.title}, ${formatDateTime(change.event.start, tz)}.`;
    case 'remove_event': {
      const ev = input.oneOffEvents.find((e) => e.id === change.eventId);
      return ev ? `You removed ${ev.title}.` : 'You removed an event.';
    }
    case 'add_shift':
      return `You added a ${change.shift.jobLabel} shift, ${formatDate(change.shift.start, tz)}, ${formatTimeRange(change.shift.start, change.shift.end, tz)}.`;
    case 'confirm_week_shifts':
      return `You confirmed your roster for the week of ${formatDate(change.weekStart, tz, { weekday: false })} (${change.shifts.length} ${
        change.shifts.length === 1 ? 'shift' : 'shifts'
      }).`;
    case 'checkin': {
      const answers = Object.values(change.checkin.classes ?? {});
      const missed = answers.filter((a) => a === 'missed').length;
      const cancelled = answers.filter((a) => a === 'cancelled').length;
      const extra = [
        missed > 0 ? `missed ${missed === 1 ? 'a class' : `${missed} classes`}, so Juggle planned catch-up time` : '',
        cancelled > 0 ? `had ${cancelled === 1 ? 'a class' : `${cancelled} classes`} cancelled` : '',
      ].filter(Boolean);
      return extra.length > 0 ? `You checked in on today’s plan and ${extra.join(' and ')}.` : 'You checked in on today’s plan.';
    }
    case 'edit_deliverable':
      return `You updated ${change.deliverable.title}.`;
  }
}

/** Plain message for a failed rebalance. */
export function rebalanceErrorMessage(err: unknown): string {
  if (isNotImplemented(err)) return "Replanning isn't available in this version yet. Your entries are still here.";
  return "Juggle couldn't replan with this change. Your entries are still here, so you can adjust them and try again.";
}

/** "Oct 29, 7:00 PM" → "Oct 29, 7 pm": the app's time style in reasons written by the planner. */
export function calmTimes(text: string): string {
  return text.replace(/\b(\d{1,2})(?::(\d{2}))?\s?(AM|PM)\b/g, (_, h: string, m: string | undefined, ap: string) =>
    `${h}${m && m !== '00' ? `:${m}` : ''} ${ap.toLowerCase()}`,
  );
}
