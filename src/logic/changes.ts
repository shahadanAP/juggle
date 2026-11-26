// Applies one change event to a copy of the planner input. The original is never modified.
import type { ChangeEvent, ISODate, ISODateTime, OneOffEvent, PlannerInput, Shift } from '../types';
import { localDateOf, mondayOf, zoneOf } from './time.js';

function addEvent(input: PlannerInput, event: OneOffEvent): PlannerInput {
  const others = input.oneOffEvents.filter((e) => e.id !== event.id);
  return { ...input, oneOffEvents: [...others, event] };
}

function removeEvent(input: PlannerInput, eventId: string): PlannerInput {
  return { ...input, oneOffEvents: input.oneOffEvents.filter((e) => e.id !== eventId) };
}

const weekOf = (input: PlannerInput, instant: ISODateTime) => mondayOf(localDateOf(instant, zoneOf(input)));

/**
 * Adds one shift. Until that week's roster is confirmed it is stored as unconfirmed, so it comes on
 * top of the usual shifts instead of replacing them.
 */
function addShift(input: PlannerInput, shift: Shift): PlannerInput {
  const others = input.shifts.filter((s) => s.id !== shift.id);
  const week = weekOf(input, shift.start);
  const rostered = others.some((s) => s.confirmed && weekOf(input, s.start) === week);
  return { ...input, shifts: [...others, { ...shift, confirmed: rostered && shift.confirmed }] };
}

/** The real roster replaces every shift listed for that week. */
function confirmWeek(input: PlannerInput, weekStart: ISODate, roster: Shift[]): PlannerInput {
  const week = mondayOf(weekStart);
  const otherWeeks = input.shifts.filter((s) => weekOf(input, s.start) !== week);
  return { ...input, shifts: [...otherWeeks, ...roster.map((s) => ({ ...s, confirmed: true }))] };
}

export function applyChange(input: PlannerInput, change: ChangeEvent): PlannerInput {
  switch (change.type) {
    case 'add_event':
      return addEvent(input, change.event);
    case 'remove_event':
      return removeEvent(input, change.eventId);
    case 'add_shift':
      return addShift(input, change.shift);
    case 'confirm_week_shifts':
      return confirmWeek(input, change.weekStart, change.shifts);
    default:
      throw new Error(`not implemented: rebalance ${change.type}`);
  }
}
