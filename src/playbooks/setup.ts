// Task 1 (FR-02, FR-03): goal templates, defaults and playbooks.
import { DateTime } from 'luxon';
import type { ApplicationTask, Goal, ISODate, PlannerInput, Profile } from '../types/index.js';
import type { GoalTemplate } from './types.js';
import { DEFAULT_TZ, targetNumber, tzOf, utcIso } from './time.js';

export function goalTemplates(): GoalTemplate[] {
  return [
    {
      key: 'internship-applications',
      type: 'career',
      title: '10 internship applications by Nov 30',
      target: '10 applications',
      description:
        'Juggle adds 10 application slots spread out before Nov 30 and plans about 2.5 h for each one in the week before its deadline.',
      defaultPriority: 1,
    },
    {
      key: 'gpa',
      type: 'academic',
      title: '3.7+ GPA this term',
      target: '3.7 GPA',
      description:
        'Juggle gives your courses more prep time and tracks your marks so you can see what you need on the rest of each course.',
      defaultPriority: 2,
    },
    {
      key: 'work-hours',
      type: 'work',
      title: '12–15 work hours a week',
      target: '15 hours a week',
      description: 'Juggle plans around your shifts and tells you ahead of time when a week has more work than this.',
      defaultPriority: 3,
    },
    {
      key: 'sunday-family',
      type: 'personal',
      title: 'Sunday family time',
      target: '4 hours every Sunday',
      description: 'Juggle marks this time as protected and never plans study blocks in it.',
      defaultPriority: 4,
    },
  ];
}

export function defaultProfile(): Profile {
  return {
    timezone: DEFAULT_TZ,
    sleepStart: '23:00',
    sleepEnd: '07:00',
    livingTimeH: 21,
    socialReserveH: 7,
    commuteH: 5,
    slack: 0.1,
    maxFlexHoursPerDay: 6,
    intlWorkCap: false,
    preferredStudyStart: '08:00',
    preferredStudyEnd: '22:00',
    notifications: { email: true, crunch: true, deadlines: true, weeklyReview: true },
  };
}

export function emptyPlannerInput(term: { start: ISODate; end: ISODate; breakWeeks: ISODate[] }): PlannerInput {
  return {
    semesterStart: term.start,
    semesterEnd: term.end,
    breakWeeks: [...term.breakWeeks],
    profile: defaultProfile(),
    goals: [],
    courses: [],
    shiftPatterns: [],
    shifts: [],
    protectedBlocks: [],
    applications: [],
    oneOffEvents: [],
    checkins: [],
    weeklyReviews: [],
    pace: {},
    grades: [],
  };
}

const PLACEHOLDER_HOURS = 2.5;
const MAX_PLAYBOOK_APPS = 100;

function isPlaceholder(app: ApplicationTask): boolean {
  return app.source === 'playbook' || app.id.startsWith('playbook:');
}

/** A placeholder the student has started using (moved on the board or named the company). */
function isTouched(app: ApplicationTask): boolean {
  return app.stage !== 'researching' || app.company !== 'TBD';
}

/**
 * For each career goal with a number N in its target, makes sure there are N applications by
 * adding placeholders with deadlines spread evenly from `today` to the goal's end date.
 * The student's own applications are never changed or removed. Running it twice gives the same result.
 */
export function applyPlaybooks(input: PlannerInput, today: ISODate): PlannerInput {
  const tz = tzOf(input);
  const careerGoals = input.goals.filter((g) => g.type === 'career');
  const own = input.applications.filter((a) => !isPlaceholder(a));
  const goalPrefixes = careerGoals.map((g) => `playbook:${g.id}:`);
  // Placeholders that belong to no current career goal stay as they are only if the student touched them.
  const orphans = input.applications.filter(
    (a) => isPlaceholder(a) && !goalPrefixes.some((p) => a.id.startsWith(p)) && isTouched(a),
  );

  const placeholders: ApplicationTask[] = [];
  for (const goal of careerGoals) {
    placeholders.push(...placeholdersFor(goal, input.applications, own.length, today, tz));
  }
  return { ...input, applications: [...own, ...orphans, ...placeholders] };
}

function placeholdersFor(
  goal: Goal,
  apps: ApplicationTask[],
  ownCount: number,
  today: ISODate,
  tz: string,
): ApplicationTask[] {
  const raw = targetNumber(goal.target);
  if (raw === null) return [];
  const target = Math.min(MAX_PLAYBOOK_APPS, Math.floor(raw));
  const prefix = `playbook:${goal.id}:`;
  const touched = apps.filter((a) => a.id.startsWith(prefix) && isTouched(a));
  const need = target - ownCount - touched.length;
  if (need <= 0) return touched;

  const usedNumbers = new Set(touched.map((a) => Number(a.id.slice(prefix.length))));
  const start = DateTime.fromISO(today, { zone: tz }).startOf('day');
  const end = DateTime.fromISO(goal.endDate, { zone: tz }).startOf('day');
  const spanDays = start.isValid && end.isValid ? Math.max(0, Math.round(end.diff(start, 'days').days)) : 0;

  const added: ApplicationTask[] = [];
  let n = ownCount + touched.length;
  for (let k = 1; k <= need; k++) {
    do n++;
    while (usedNumbers.has(n));
    const offset = Math.round((spanDays * k) / need);
    const day = (spanDays > 0 ? start.plus({ days: offset }) : end.isValid ? end : start).set({ hour: 23, minute: 59 });
    added.push({
      id: `${prefix}${n}`,
      company: 'TBD',
      role: `Application ${n} of ${target}`,
      deadline: utcIso(day),
      hours: PLACEHOLDER_HOURS,
      stage: 'researching',
      submittedAt: null,
      source: 'playbook',
    });
  }
  return [...touched, ...added];
}
