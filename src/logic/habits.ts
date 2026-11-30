// A few life habits, turned into the plan's own terms: gym time becomes protected time, the study
// time of day becomes the study window, and an internship search becomes a career goal (which plans
// weekly recruiting time). Pure: returns a changed copy of the input.
import type { Goal, HHMM, PlannerInput, ProtectedBlock, Weekday, WeeklySlot } from '../types/index.js';

export type TimeOfDay = 'morning' | 'afternoon' | 'evening';

export interface Routine {
  gymPerWeek: 0 | 2 | 3 | 4;
  gymTime: TimeOfDay;
  studyTime: 'morning' | 'day' | 'evening' | 'any';
  /** Internship applications aimed for each week; 0 = not looking right now. */
  applicationsPerWeek: 0 | 2 | 3 | 5;
}

export const STUDY_WINDOWS: Record<Routine['studyTime'], [HHMM, HHMM]> = {
  morning: ['07:00', '15:00'],
  day: ['09:00', '18:00'],
  evening: ['12:00', '23:00'],
  any: ['08:00', '22:00'],
};

const GYM_WINDOWS: Record<TimeOfDay, [number, number]> = { morning: [7 * 60, 11 * 60], afternoon: [12 * 60, 17 * 60], evening: [17 * 60, 22 * 60] };
/** Days to try, best spread first. */
const GYM_DAYS: Record<2 | 3 | 4, Weekday[]> = { 2: ['TUE', 'FRI'], 3: ['MON', 'WED', 'FRI'], 4: ['MON', 'TUE', 'THU', 'SAT'] };
const ALL_DAYS: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const SESSION = 60;

export const GYM_ID = 'habit:gym';
export const APPLY_GOAL_ID = 'habit:apply';

const toMin = (t: HHMM) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` as HHMM;

/** The first free hour in the window on `day`, clear of classes, usual shifts and protected time. */
function freeHour(busy: WeeklySlot[], day: Weekday, [from, to]: [number, number]): number | null {
  const taken = busy
    .filter((s) => s.day === day)
    .map((s) => [toMin(s.start), toMin(s.end) > toMin(s.start) ? toMin(s.end) : 24 * 60]);
  for (let start = from; start + SESSION <= to; start += 30) {
    if (taken.every(([a, b]) => start + SESSION <= a || start >= b)) return start;
  }
  return null;
}

/** Weekly gym blocks. Fewer than asked when there truly is no free hour in that part of the day. */
export function gymBlocks(input: PlannerInput, perWeek: 2 | 3 | 4, time: TimeOfDay): ProtectedBlock[] {
  const busy: WeeklySlot[] = [
    // A term-long routine works around the term's classes, not a short block-week course.
    ...input.courses.flatMap((c) => c.classMeetings.filter((s) => !s.from && !s.until)),
    ...input.shiftPatterns,
    ...input.protectedBlocks.filter((p) => !p.id.startsWith(GYM_ID)),
  ];
  const days = [...GYM_DAYS[perWeek], ...ALL_DAYS.filter((d) => !GYM_DAYS[perWeek].includes(d))];
  const out: ProtectedBlock[] = [];
  for (const day of days) {
    if (out.length === perWeek) break;
    const start = freeHour(busy, day, GYM_WINDOWS[time]);
    if (start !== null) out.push({ id: `${GYM_ID}:${day}`, day, start: toTime(start), end: toTime(start + SESSION), label: 'Gym' });
  }
  return out.sort((a, b) => ALL_DAYS.indexOf(a.day) - ALL_DAYS.indexOf(b.day));
}

function careerGoal(input: PlannerInput, perWeek: number): Goal {
  const used = new Set(input.goals.filter((g) => g.id !== APPLY_GOAL_ID).map((g) => g.priority));
  const priority = ([1, 2, 3, 4] as const).find((p) => !used.has(p)) ?? 4;
  return {
    id: APPLY_GOAL_ID,
    type: 'career',
    title: `${perWeek} internship applications a week`,
    target: `${perWeek} a week`,
    priority,
    endDate: input.semesterEnd,
  };
}

/**
 * The input with the routine applied. Not looking for internships removes career goals (so no weekly
 * recruiting time is planned); applications already added stay.
 */
export function applyRoutine(input: PlannerInput, routine: Routine): PlannerInput {
  const others = input.protectedBlocks.filter((p) => !p.id.startsWith(GYM_ID));
  const gym = routine.gymPerWeek ? gymBlocks(input, routine.gymPerWeek, routine.gymTime) : [];
  const goals = routine.applicationsPerWeek
    ? [...input.goals.filter((g) => g.id !== APPLY_GOAL_ID), careerGoal(input, routine.applicationsPerWeek)]
    : input.goals.filter((g) => g.type !== 'career');
  const [preferredStudyStart, preferredStudyEnd] = STUDY_WINDOWS[routine.studyTime];
  return { ...input, profile: { ...input.profile, preferredStudyStart, preferredStudyEnd }, protectedBlocks: [...others, ...gym], goals };
}

/** The routine the input already describes, as the starting answers. */
export function readRoutine(input: PlannerInput): Routine {
  const gym = input.protectedBlocks.filter((p) => p.id.startsWith(GYM_ID));
  const count = ([4, 3, 2] as const).find((n) => gym.length >= n) ?? 0;
  const startMin = gym.length ? toMin(gym[0].start) : 17 * 60;
  const gymTime: TimeOfDay = startMin < 11 * 60 ? 'morning' : startMin < 17 * 60 ? 'afternoon' : 'evening';
  const { preferredStudyStart: s, preferredStudyEnd: e } = input.profile;
  const studyTime = (Object.keys(STUDY_WINDOWS) as Routine['studyTime'][]).find((k) => STUDY_WINDOWS[k][0] === s && STUDY_WINDOWS[k][1] === e) ?? 'any';
  const goal = input.goals.find((g) => g.id === APPLY_GOAL_ID);
  const perWeek = goal ? (([2, 3, 5] as const).find((n) => goal.target.startsWith(String(n))) ?? 3) : input.goals.some((g) => g.type === 'career') ? 3 : 0;
  return { gymPerWeek: count, gymTime, studyTime, applicationsPerWeek: perWeek };
}
