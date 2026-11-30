// Everything Juggle knows about the student, as plain text for the chat's AI to read as data. Worked
// out here by Juggle's own code (load, grades, adherence…), so the AI only reports numbers, never
// makes them up. Anything the app doesn't have is said to be missing, so the AI can say it doesn't know.
import { DESTINATIONS } from '../../lib/nav';
import { classesOn, computeWeeklyLoad, dayAdherence, pendingFollowUps, projectByCourse, projectCapacity, projectSemester, readRoutine, termAdherence, termIsOver } from '../../logic';
import { checklistOf, checklistProgress } from '../../logic/checklist';
import { classHoursInWeek } from '../../logic/classes';
import { courseWork } from '../../logic/courseLoad';
import { gradeOutlook, targetCheck, cutoffsFor, targetPct } from '../../logic/gradePlan';
import { addDays, termWeeks } from '../../logic/time';
import { weakAreas, typeWord } from '../../logic/weakAreas';
import { retrospective } from '../../playbooks';
import { toLocalDate } from '../../lib/format';
import { termProgress } from '../../lib/joinLate';
import type { ISODateTime, UserState } from '../../types';
import { at, range } from './rescueText';

const h = (n: number) => `${Math.round(n * 10) / 10} h`;
const pct = (n: number | null) => (n === null ? 'n/a' : `${Math.round(n)}%`);
const slot = (s: { day: string; start: string; end: string; recurrence?: string; from?: string; until?: string }) =>
  `${s.day} ${s.start}-${s.end}${s.recurrence === 'biweekly' ? ' (every 2nd week)' : ''}${s.from || s.until ? ` (only ${s.from ?? 'term start'} to ${s.until ?? 'term end'}, not the rest of term)` : ''}`;

/** Tabs inside a screen, by the names on their buttons (highlighting one opens it). */
const TABS: Record<string, string> = {
  '/deadlines': 'Week by week, Mind map, Exams (exam spacing, clashes and exams with no date yet)',
  '/progress': 'Overview (also the semester look-back: hours, goals, estimates), Stats (inside Stats: Overview, By course, Assessments, Time & life, Campus & career; the semester hour totals are under Stats → Overview and Time & life)',
  '/week': 'Day, Week, Month, Year',
  '/rescue': 'Calendar, Deadlines and progress',
};

/**
 * What each screen is for, so the AI can explain the one open and point to others. Which one is open
 * is said in the plan data's "Right now" part (aiActions.ts), so this list reads the same on every
 * screen and is billed at the cached price on the next chat turn.
 */
export function screensText(): string[] {
  return [
    'Screens in Juggle (path | name | what it shows). The student can be offered a button to open one:',
    ...DESTINATIONS.map((d) => `- ${d.to} | ${d.label} | ${d.hint}${TABS[d.to] ? ` | tabs: ${TABS[d.to]}` : ''}`),
  ];
}

export function appFacts(state: UserState, now: ISODateTime, tz: string): string {
  const { input, schedule } = state;
  const nowMs = Date.parse(now);
  const out: string[] = [];
  const section = (title: string, lines: string[], empty = 'none in the app') => out.push('', title, ...(lines.length ? lines.map((l) => `- ${l}`) : [`- ${empty}`]));
  const safe = <T,>(f: () => T, fallback: T): T => {
    try {
      return f();
    } catch {
      return fallback;
    }
  };

  const progress = termProgress({ start: input.semesterStart, end: input.semesterEnd }, toLocalDate(now, tz));
  out.push(`Term: ${input.semesterStart} to ${input.semesterEnd} (now in week ${progress.week} of ${progress.weeks}). Break weeks: ${input.breakWeeks.join(', ') || 'none'}.`);
  out.push(...screensText());

  const p = input.profile;
  section('Profile:', [
    `sleep ${p.sleepStart}-${p.sleepEnd}; study usually starts ${p.preferredStudyStart}; at most ${p.maxFlexHoursPerDay} h of study a day`,
    `weekly: ${p.livingTimeH} h living time, ${p.socialReserveH} h free time kept clear, ${p.commuteH} h commute`,
    p.intlWorkCap ? 'international student: off-campus work is capped at 24 h a week' : 'no work-hour cap',
  ]);
  section('Goals (priority 1 = most important):', input.goals.map((g) => `P${g.priority} ${g.type}: ${g.title} (target ${g.target}, by ${g.endDate})`));

  // Whole term (Progress → Stats).
  const proj = safe(() => projectSemester(input), null);
  const capacity = safe(() => projectCapacity(input), 0);
  if (proj) {
    const items = input.courses.flatMap((c) => c.deliverables);
    const count = (types: string[]) => items.filter((d) => d.status !== 'TBA' && types.includes(d.type)).length;
    const contact = safe(() => termWeeks(input).reduce((sum, w) => sum + classHoursInWeek(input, w), 0), 0);
    section('Whole semester (from Progress → Stats):', [
      `study and work Juggle plans for the term: ${h(proj.totalWorkH)} in all = ${h(proj.prep)} assignments and exams + ${h(proj.upkeep)} weekly course work + ${h(proj.application)} applications + ${h(proj.buffer)} catch-up buffer`,
      `free hours for study over the term: ${h(capacity)}, so the plan uses ${capacity > 0 ? Math.round((proj.totalWorkH / capacity) * 100) : 0}% of it`,
      `class (contact) hours over the term: ${h(contact)}`,
      `life over the term: ${h(proj.personal.sleep)} sleep, ${h(proj.personal.living)} meals and chores, ${h(proj.personal.social)} free time kept clear, ${h(proj.personal.commute)} commute, ${h(proj.personal.gym)} gym, ${h(proj.personal.other)} other protected time`,
      `assessments: ${count(['assignment', 'project', 'case_report'])} assignments and projects, ${count(['quiz'])} quizzes, ${count(['midterm'])} midterms, ${count(['final'])} finals, ${items.filter((d) => d.status === 'TBA').length} with no date yet; ${items.filter((d) => d.status === 'done').length} marked done`,
      `applications Juggle has room for this term: ${proj.applicationCount}`,
      termIsOver(input, now) ? 'the term is over' : '',
    ].filter(Boolean));
  }

  // Courses with marks, targets and workload (Courses screen).
  const byCourse = safe(() => projectByCourse(input), []);
  const work = safe(() => courseWork(input, schedule, nowMs), []);
  section(
    'Courses, most in need of attention first (key | code | name | difficulty | target | classes | term workload | next 3 weeks | marks | outlook):',
    (work.length ? work.map((w) => w.course) : input.courses).map((c) => {
      const target = targetPct(input, c);
      const o = gradeOutlook(c, input.grades, target);
      const check = targetCheck(c, input.grades, cutoffsFor(input, c.id));
      const w = byCourse.find((x) => x.course.id === c.id);
      const cw = work.find((x) => x.course.id === c.id);
      const marks = o.currentPct === null ? 'no marks entered' : `${pct(o.currentPct)} average on ${pct((o.gradedWeight / Math.max(1, o.totalWeight)) * 100)} of the course graded`;
      const need = o.neededPct === null ? 'nothing left to grade' : `needs ${pct(o.neededPct)} on the rest; with 0 on the rest ${pct(check.securedPct)}, with 100 ${pct(check.bestPct)}`;
      const verdict = { secured: 'target secured', 'on-track': 'on track', reachable: 'reachable but above current pace', 'out-of-reach': 'target out of reach' }[check.verdict];
      const suggest = check.suggest ? `; a better target would be ${check.suggest.band} (${pct(check.suggest.pct)})` : '';
      // courseWork's reasons only repeat these numbers in other words ("6 h can't be placed yet"), so they're left out.
      const due = cw?.next ? (cw.next.daysLeft === 0 ? 'due today' : `in ${cw.next.daysLeft} day${cw.next.daysLeft === 1 ? '' : 's'}`) : '';
      const next3 = cw ? `${h(cw.plannedH)} planned, ${h(cw.doneH)} done this term, ${h(cw.unplacedH)} not placed; ${cw.open} deadlines left${cw.tba ? ` (${cw.tba} undated)` : ''}${cw.next ? `, next: ${cw.next.title} ${due}` : ''}` : 'n/a';
      return `course:${c.code.replace(/\s+/g, '-')} | ${c.code} | ${c.name} | ${c.difficulty} | ${c.targetBand} (${target}%) | ${c.classMeetings.map(slot).join(', ') || 'no class times'} | ${w ? `${h(w.total)} (${Math.round(w.share * 100)}% of all course work)` : 'n/a'} | ${next3} | ${marks} | ${verdict}, ${need}${suggest}`;
    }),
  );
  section(
    'Weak areas (courses under their target by marks):',
    safe(() => weakAreas(input), []).map((w) => `${w.course.code}: ${pct(w.avgPct)} vs target ${pct(w.targetPct)} (${Math.round(w.gap)} points under)${w.weakest ? `; weakest at ${typeWord(w.weakest.type)} (${pct(w.weakest.avgPct)})` : ''}`),
    'none, or no marks entered yet',
  );
  section(
    'Marks entered (course | item | weight | score):',
    input.grades.flatMap((g) => {
      const c = input.courses.find((x) => x.deliverables.some((d) => d.id === g.deliverableId));
      const d = c?.deliverables.find((x) => x.id === g.deliverableId);
      return c && d ? [`${c.code} | ${d.title} | ${d.weightPct}% | ${pct(g.scorePct)}`] : [];
    }),
    'no marks entered yet',
  );

  // Checklists on deliverables.
  section(
    'Checklists on deadlines (course | item | steps done):',
    input.courses.flatMap((c) => c.deliverables.flatMap((d) => {
      const list = checklistOf(input, d.id);
      if (!list?.length) return [];
      const p = checklistProgress(list);
      return [`${c.code} | ${d.title} | ${p.done} of ${p.total}${list.filter((i) => !i.done).length ? `; left: ${list.filter((i) => !i.done).slice(0, 5).map((i) => i.text).join(', ')}` : ''}`];
    })),
  );

  // Lecture materials (Lessons screen).
  const lessons = input.lessons ?? [];
  section(
    'Lecture materials imported per course (course | lessons | pages | words | average difficulty 1-5 | study hours | done):',
    input.courses.flatMap((c) => {
      const mine = lessons.filter((l) => l.courseId === c.id);
      if (!mine.length) return [`${c.code} | no lessons imported`];
      const sum = (f: (l: (typeof mine)[number]) => number) => mine.reduce((s, l) => s + f(l), 0);
      return [`${c.code} | ${mine.length} | ${sum((l) => l.pages)} | ${sum((l) => l.words)} | ${(sum((l) => l.level) / mine.length).toFixed(1)} | ${h(sum((l) => l.hours))} | ${mine.filter((l) => l.status === 'done').length}`];
    }),
  );
  section(
    'Lessons coming up (week | course | title | difficulty | hours | topics):',
    lessons
      .filter((l) => l.status === 'planned' && Date.parse(`${l.week}T23:59:59Z`) + 6 * 86_400_000 >= nowMs)
      .slice(0, 20)
      .map((l) => `${l.week} | ${input.courses.find((c) => c.id === l.courseId)?.code ?? '?'} | ${l.title} | ${l.level} | ${h(l.hours)} | ${l.topics.slice(0, 4).join(', ') || '-'}`),
  );

  // How busy each week is (Crunch Radar).
  const weeks = safe(() => computeWeeklyLoad(input), []).filter((w) => Date.parse(`${w.weekStart}T00:00:00Z`) + 7 * 86_400_000 > nowMs);
  section(
    'Weeks ahead (key, = week of | week no. | free hours for study | hours of work needed | load | status | main items | days with 2+ things due | work hours):',
    weeks.slice(0, 10).map((w) => `week:${w.weekStart} | ${w.weekNumber} | ${h(w.capacityH)} | ${h(w.demandH)} | ${Math.round(w.load * 100)}% | ${w.status === 'red' ? 'crunch (over capacity)' : w.status === 'amber' ? 'tight' : 'fine'}${w.confidence === 'estimated' ? ', shifts estimated' : ''} | ${w.topItems.join(', ') || '-'} | ${w.sameDayFlags.join(', ') || '-'} | ${h(w.offCampusH)}${w.overWorkCap ? ' (over the 24 h cap)' : ''}`),
  );
  if (weeks.length) {
    const ahead = weeks.slice(0, 10);
    const freest = [...ahead].sort((a, b) => a.load - b.load)[0];
    const busiest = [...ahead].sort((a, b) => b.load - a.load)[0];
    out.push(`- Lightest week ahead: week of ${freest.weekStart} (${Math.round(freest.load * 100)}% load). Busiest: week of ${busiest.weekStart} (${Math.round(busiest.load * 100)}% load).`);
  }

  // Keeping up.
  const term = safe(() => termAdherence(input, schedule, now), null);
  const days = safe(() => dayAdherence(input, schedule, now), []).slice(-7);
  section(
    'Keeping up with the plan:',
    [
      term && term.pct !== null ? `whole term so far (Progress screen, counts check-ins and reviews): ${pct(term.pct * 100)} of planned study done (${h(term.countedH)} of ${h(term.plannedH)} over ${term.daysTracked} days)` : 'no finished study days to judge yet',
      days.length ? `last days: ${days.map((d) => `${d.date} ${d.pct === null ? '-' : pct(d.pct * 100)}`).join(', ')}` : '',
      `daily check-ins done: ${input.checkins.length}; weekly reviews: ${input.weeklyReviews.length}`,
      Object.keys(input.pace).length ? `learned pace (1 = as estimated, above 1 = takes longer): ${Object.entries(input.pace).map(([k, v]) => `${k} ${v}`).join(', ')}` : 'no learned pace yet',
    ].filter(Boolean),
  );
  const asks = safe(() => pendingFollowUps(input, schedule, now, new Set()), []);
  section(
    `Planned sessions and applications nobody has said were done yet: ${asks.length}. Most recent:`,
    asks.slice(-6).reverse().map((f) => `${f.title} (${at(f.closedAt, tz, 'ccc LLL d')})`),
  );
  const retro = schedule ? safe(() => retrospective(input, schedule), null) : null;
  if (retro) section('Term review so far (Progress screen, counts only sessions marked done):', [`${pct(retro.completionPct)} of planned study done (${h(retro.doneH)} of ${h(retro.plannedH)})`, ...retro.goals.map((g) => `goal "${g.title}": ${g.hit ? 'hit' : 'not hit yet'}${g.note ? ` (${g.note})` : ''}`)]);
  section('Work that doesn’t fit in the saved plan (falling behind):', (schedule?.unplaced ?? []).map((u) => `${u.title}: ${h(u.hours)}, ${u.reason}`), 'everything fits');

  // Work, routine and events.
  const routine = safe(() => readRoutine(input), null);
  if (routine) section('Routine (Study style and Settings):', [`studies best: ${routine.studyTime}`, `gym ${routine.gymPerWeek} times a week (${routine.gymTime})`, `aims for ${routine.applicationsPerWeek} applications a week`]);
  section('Usual work shifts:', input.shiftPatterns.map((s) => `${s.jobLabel} ${slot(s)}${s.offCampus ? ' (off campus)' : ''}`));
  section(
    'Shifts in the next 14 days:',
    input.shifts.filter((s) => Date.parse(s.end) > nowMs && Date.parse(s.start) < nowMs + 14 * 86_400_000).map((s) => `${s.jobLabel} ${at(s.start, tz, 'ccc LLL d')} ${range(s.start, s.end, tz)}${s.confirmed ? '' : ' (estimated)'}`),
  );
  section('Protected time (never used for study):', input.protectedBlocks.map((b) => `${b.label} ${slot(b)}`));
  section('Events coming up:', input.oneOffEvents.filter((e) => Date.parse(e.end) > nowMs).slice(0, 15).map((e) => `${e.title} ${at(e.start, tz, 'ccc LLL d')} ${range(e.start, e.end, tz)}`));

  // Saved study plan, day by day.
  const blocks = (schedule?.blocks ?? []).filter((b) => Date.parse(b.end) > nowMs && Date.parse(b.start) < nowMs + 7 * 86_400_000);
  const byDay = new Map<string, string[]>();
  for (const b of blocks) {
    const day = at(b.start, tz, 'ccc LLL d');
    byDay.set(day, [...(byDay.get(day) ?? []), `${range(b.start, b.end, tz)} ${b.title}${b.done ? ' (done)' : ''}`]);
  }
  section('Saved study plan, next 7 days:', [...byDay].map(([day, list]) => `${day}: ${list.join('; ')}`), 'no study blocks saved');
  const today = toLocalDate(now, tz);
  section(
    'Classes, next 7 days:',
    Array.from({ length: 7 }, (_, i) => addDays(today, i)).flatMap((date) => {
      const list = safe(() => classesOn(input, date), []);
      return list.length ? [`${at(`${date}T12:00:00`, tz, 'ccc LLL d')}: ${list.map((c) => `${c.course.code} ${c.slot.start}-${c.slot.end}`).join(', ')}`] : [];
    }),
  );

  // Applications.
  section(
    'Internship and job applications (key | company | role | stage | deadline | apply by | submitted):',
    input.applications.map((a) => `app:${a.id} | ${a.company} | ${a.role} | ${a.stage} | ${a.deadline ? at(a.deadline, tz, 'LLL d') : '-'} | ${a.applyBy ?? '-'} | ${a.submittedAt ? 'yes' : 'no'}`),
  );

  out.push('', 'Not in the app (say you don’t know, and point to where to check): lecture content itself beyond the measurements above, class averages, instructors, grades not entered, anything outside Juggle.');
  return out.join('\n');
}
