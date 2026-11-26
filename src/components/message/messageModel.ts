/** Pure helpers for the manager message: which weeks and shifts to offer, what goes to AI, and the template. */
import { computeWeeklyLoad } from '../../lib/engine';
import { formatDate, formatTimeRange, formatWeekLabel } from '../../lib/format';
import { STATUS_WORD } from '../../lib/status';
import type { DraftRequest, ISODate, ISODateTime, LoadStatus, PlannerInput } from '../../types';
import { semesterWeeks, shiftsForWeek, tzOf, weekNumberOf, type ProjectedShift } from '../week/weekModel';

export interface WeekChoice {
  weekStart: ISODate;
  label: string;
  status: LoadStatus | null;
}

/** This week and later, overloaded weeks first. `status` is null when the forecast isn't available. */
export function weekChoices(input: PlannerInput, currentWeek: ISODate): WeekChoice[] {
  const statuses = new Map<ISODate, LoadStatus>();
  try {
    for (const w of computeWeeklyLoad(input)) statuses.set(w.weekStart, w.status);
  } catch {
    // No forecast: the weeks are still listed in order.
  }
  const choices = semesterWeeks(input)
    .filter((w) => w >= currentWeek)
    .map((weekStart): WeekChoice => {
      const status = statuses.get(weekStart) ?? null;
      const base = formatWeekLabel(weekNumberOf(input, weekStart), weekStart);
      return { weekStart, status, label: status ? `${base} · ${STATUS_WORD[status]}` : base };
    });
  return [...choices.filter((c) => c.status === 'red'), ...choices.filter((c) => c.status !== 'red')];
}

/** The week to open on: the one asked for, else the first overloaded week that has shifts, else the first with shifts. */
export function defaultMessageWeek(input: PlannerInput, choices: WeekChoice[], asked: string | null, now: ISODateTime): ISODate | null {
  if (asked && choices.some((c) => c.weekStart === asked)) return asked;
  const withShifts = choices.filter((c) => upcomingShifts(input, c.weekStart, now).length > 0);
  return (withShifts[0] ?? choices[0])?.weekStart ?? null;
}

export function shiftKey(s: ProjectedShift): string {
  return `${s.jobLabel}|${s.start}`;
}

/** The week's shifts that haven't started yet. */
export function upcomingShifts(input: PlannerInput, weekStart: ISODate, now: ISODateTime): ProjectedShift[] {
  return shiftsForWeek(input, weekStart)
    .filter((s) => Date.parse(s.start) > Date.parse(now))
    .sort((a, b) => a.start.localeCompare(b.start));
}

/** "Sat, Nov 28 (10 am – 5 pm)". */
export function shiftText(s: ProjectedShift, tz: string): string {
  return `${formatDate(s.start, tz)} (${formatTimeRange(s.start, s.end, tz)})`;
}

export type Ask = 'swap' | 'shorten' | 'drop';

export const ASKS: { value: Ask; label: string }[] = [
  { value: 'swap', label: 'Swap with someone' },
  { value: 'shorten', label: 'Make it shorter' },
  { value: 'drop', label: 'Take it off my schedule' },
];

export interface MessageDetails {
  managerName: string;
  shifts: ProjectedShift[];
  ask: Ask;
  mentionSchool: boolean;
}

function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

const reasonOf = (d: MessageDetails) => (d.mentionSchool ? 'school deadlines that week' : 'a scheduling conflict');

/** Only the manager's name, the dates, the request and a one-line reason ever leave the browser. */
export function managerRequest(input: PlannerInput, d: MessageDetails): DraftRequest {
  const tz = tzOf(input);
  const context: Record<string, string> = {
    dates: joinList(d.shifts.map((s) => shiftText(s, tz))),
    request: ASKS.find((a) => a.value === d.ask)?.label ?? '',
    reason: reasonOf(d),
  };
  const name = d.managerName.trim();
  if (name) context.managerName = name;
  return { kind: 'manager_shift_change', context };
}

export function managerTemplate(input: PlannerInput, d: MessageDetails): { body: string } {
  const tz = tzOf(input);
  const many = d.shifts.length > 1;
  const dates = joinList(d.shifts.map((s) => shiftText(s, tz)));
  const it = many ? 'them' : 'it';
  const ask =
    d.ask === 'swap'
      ? `would it be possible to swap my ${many ? 'shifts' : 'shift'} on ${dates} with someone?`
      : d.ask === 'shorten'
        ? `would it be possible to shorten my ${many ? 'shifts' : 'shift'} on ${dates}?`
        : `would it be possible to take my ${many ? 'shifts' : 'shift'} on ${dates} off the schedule?`;
  const name = d.managerName.trim();
  return {
    body: [
      name ? `Hi ${name},` : 'Hi,',
      '',
      `${ask.charAt(0).toUpperCase()}${ask.slice(1)} I have ${reasonOf(d)}, and I wanted to ask as early as I could.`,
      '',
      `If it helps, I can ask around to cover ${it} or pick up a different shift. Thank you for considering it.`,
    ].join('\n'),
  };
}
