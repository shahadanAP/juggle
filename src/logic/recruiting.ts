// "I got the internship": the student says recruiting is over. Nothing is deleted: the application
// board stays as it was. From that day the planner stops adding application prep and the weekly
// recruiting time, and saying "start again" brings both back.
import type { ISODate, PlannerInput } from '../types/index.js';

export interface RecruitingDone {
  /** The day the student said they're done applying. */
  doneAt: ISODate;
  /** Optional: where, e.g. "RBC summer analyst". */
  note?: string;
}

export type PlannerInputWithRecruiting = PlannerInput & { recruiting?: RecruitingDone };

/** When the student stopped applying, or null while they're still recruiting. */
export function recruitingDone(input: PlannerInput): RecruitingDone | null {
  return (input as PlannerInputWithRecruiting).recruiting ?? null;
}

export function withRecruitingDone(input: PlannerInput, doneAt: ISODate, note?: string): PlannerInput {
  const trimmed = note?.trim();
  return { ...input, recruiting: { doneAt, ...(trimmed ? { note: trimmed } : {}) } } as PlannerInputWithRecruiting;
}

export function withRecruitingOpen(input: PlannerInput): PlannerInput {
  const { recruiting: _gone, ...rest } = input as PlannerInputWithRecruiting;
  void _gone;
  return rest as PlannerInput;
}
