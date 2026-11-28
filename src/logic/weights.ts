// How much each kind of work and each kind of change weighs. One place, so it can be tuned.
//
// Placing order: work with a hard deadline (exams, graded work, applications) comes first. Weekly
// reading and recruiting time are flexible: they may catch up the following week, so they yield to
// deadline work and are never allowed to crowd it out.

/** 1 = hard deadline, 2 = weekly reading, 3 = recruiting time. */
export type Tier = 1 | 2 | 3;

export function tierOf(taskId: string): Tier {
  const id = taskId.replace(/^(carry:)+/, '');
  if (id.startsWith('upkeep:')) return 2;
  return id.startsWith('buffer:') ? 3 : 1;
}

export const isFlexible = (taskId: string) => tierOf(taskId) > 1;

/** Flexible work that misses its week may use this many further days. */
export const CATCH_UP_DAYS = 7;

/** The cost of one hour of each compromise: suggestions that cost less come first. */
export const COST = {
  extraStudy: 1, // study above the daily limit
  outsideHours: 1.5, // study earlier or later than the preferred hours
  freeTime: 2, // below the weekly free-time reserve
  protectedMoved: 3, // protected time moved to another slot
  shiftSwap: 4, // needs the manager's agreement
} as const;
