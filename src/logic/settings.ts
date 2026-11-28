// What a student lets Juggle change to make room, and the one-week changes they applied. Saved with
// the rest of the plan input under `room`. Kept in src/logic for now: a proposal for src/types once
// the group agrees.
import type { HHMM, ISODate, PlannerInput, Weekday } from '../types/index.js';
import type { DayRules } from './rules.js';

export interface Flexibility {
  extraDayHours: number; // study hours above maxFlexHoursPerDay on a busy day
  extraWindowH: number; // hours earlier and later than the preferred study hours
  useFreeTime: boolean; // true = suggestions may shrink free time, down to the floor in rules.ts
}

/** A change for one week, applied by the student from a suggestion. */
export type PlanChange =
  | { type: 'more_study'; weekStart: ISODate; extraDayHours: number; extraWindowH: number }
  | { type: 'move_protected'; weekStart: ISODate; blockId: string; day: Weekday; start: HHMM; end: HHMM }
  | { type: 'less_free'; weekStart: ISODate; share: number }; // keep only this share of the week's free time

export interface RoomSettings {
  flexibility?: Partial<Flexibility>;
  /** Ids of protected blocks the student marked "Can move". Everything else stays locked. */
  movable?: string[];
  changes?: PlanChange[];
  /** The student's own values for the daily rules (see rules.ts). */
  rules?: Partial<DayRules>;
}

export type PlannerInputWithRoom = PlannerInput & { room?: RoomSettings };

export const DEFAULT_FLEXIBILITY: Flexibility = { extraDayHours: 2, extraWindowH: 1, useFreeTime: true };

export const roomOf = (input: PlannerInput): RoomSettings => (input as PlannerInputWithRoom).room ?? {};

export const flexibilityOf = (input: PlannerInput): Flexibility => ({ ...DEFAULT_FLEXIBILITY, ...roomOf(input).flexibility });

/** A copy of the input with these settings merged into `room`. */
export function withRoom(input: PlannerInput, room: RoomSettings): PlannerInput {
  const next: PlannerInputWithRoom = { ...input, room: { ...roomOf(input), ...room } };
  return next;
}

export const changesIn = (input: PlannerInput, weekStart: ISODate): PlanChange[] =>
  (roomOf(input).changes ?? []).filter((c) => c.weekStart === weekStart);
