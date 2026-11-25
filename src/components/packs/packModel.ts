import type { PlannerInput } from '../../types';

/** Whether an application for the same company and role is already in the plan. */
export function isInPlan(input: PlannerInput, item: { company: string; role: string }): boolean {
  const key = (a: { company: string; role: string }) => `${a.company.trim()}|${a.role.trim()}`.toLowerCase();
  return input.applications.some((a) => key(a) === key(item));
}
