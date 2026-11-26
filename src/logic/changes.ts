// Applies one change event to a copy of the planner input. The original is never modified.
import type { ChangeEvent, OneOffEvent, PlannerInput } from '../types';

function addEvent(input: PlannerInput, event: OneOffEvent): PlannerInput {
  const others = input.oneOffEvents.filter((e) => e.id !== event.id);
  return { ...input, oneOffEvents: [...others, event] };
}

function removeEvent(input: PlannerInput, eventId: string): PlannerInput {
  return { ...input, oneOffEvents: input.oneOffEvents.filter((e) => e.id !== eventId) };
}

export function applyChange(input: PlannerInput, change: ChangeEvent): PlannerInput {
  switch (change.type) {
    case 'add_event':
      return addEvent(input, change.event);
    case 'remove_event':
      return removeEvent(input, change.eventId);
    default:
      throw new Error(`not implemented: rebalance ${change.type}`);
  }
}
