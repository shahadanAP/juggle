/**
 * PREVIEW ONLY. Stand-ins for the Phase 2–4 functions of src/logic (Abdul) and src/playbooks (Prajnya).
 * Same rules as mocks.ts: loaded by engine.ts in dev only, used only while the real function throws
 * "not implemented". Simplified; never import this from screens.
 */
import { DateTime } from 'luxon';
import type {
  ApplicationTask,
  ChangeEvent,
  Course,
  Deliverable,
  DeliverableType,
  GradeEntry,
  GradeStatus,
  ISODate,
  ISODateTime,
  PaceKey,
  PipelineStage,
  PlannerInput,
  RecruitingPack,
  Retrospective,
  ScheduleResult,
  WeeklyReview,
  WhatIfResult,
} from '../../types';
import { computeWeeklyLoad, rebalance } from './mocks';

const iso = (dt: DateTime): ISODateTime => dt.toUTC().toISO({ suppressMilliseconds: true }) ?? '';
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const round1 = (n: number) => Math.round(n * 10) / 10;
const hours = (start: ISODateTime, end: ISODateTime) => DateTime.fromISO(end).diff(DateTime.fromISO(start), 'hours').hours;

/** Which pace multiplier a task belongs to. */
function paceKeyOf(input: PlannerInput, taskId: string): PaceKey | null {
  for (const c of input.courses) {
    for (const d of c.deliverables) if (taskId === d.id || taskId.endsWith(`:${d.id}`)) return d.type;
  }
  if (input.applications.some((a) => taskId === a.id || taskId.endsWith(`:${a.id}`))) return 'application';
  if (taskId.startsWith('upkeep')) return 'upkeep';
  return null;
}

// ---------- logic ----------

export function updatePace(input: PlannerInput, review: WeeklyReview, schedule: ScheduleResult): PlannerInput {
  const weekStart = DateTime.fromISO(review.weekStart, { zone: input.profile.timezone });
  const weekEnd = weekStart.plus({ weeks: 1 });
  const planned = new Map<string, number>();
  for (const b of schedule.blocks) {
    const t = DateTime.fromISO(b.start);
    if (t >= weekStart && t < weekEnd) planned.set(b.taskId, (planned.get(b.taskId) ?? 0) + hours(b.start, b.end));
  }
  const totals = new Map<PaceKey, { planned: number; actual: number }>();
  for (const [taskId, actual] of Object.entries(review.actualHours)) {
    const key = paceKeyOf(input, taskId);
    const p = planned.get(taskId) ?? 0;
    if (!key || p <= 0) continue;
    const t = totals.get(key) ?? { planned: 0, actual: 0 };
    totals.set(key, { planned: t.planned + p, actual: t.actual + actual });
  }
  const pace = { ...input.pace };
  for (const [key, t] of totals) {
    if (t.actual === t.planned) continue;
    const old = pace[key] ?? 1;
    pace[key] = Math.round(clamp(0.7 * old + 0.3 * old * (t.actual / t.planned), 0.6, 1.8) * 100) / 100;
  }
  return {
    ...input,
    pace,
    weeklyReviews: [...input.weeklyReviews.filter((r) => r.weekStart !== review.weekStart), review],
  };
}

export function whatIf(input: PlannerInput, current: ScheduleResult, change: ChangeEvent, now: ISODateTime): WhatIfResult {
  const { input: next, result } = rebalance(structuredClone(input), structuredClone(current), change, now);
  return { before: computeWeeklyLoad(input), after: computeWeeklyLoad(next), diff: result.diff };
}

// ---------- playbooks ----------

const escapeText = (s: string) => s.replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n');
const icsTime = (t: ISODateTime) => DateTime.fromISO(t).toUTC().toFormat("yyyyMMdd'T'HHmmss'Z'");

export function toICS(schedule: ScheduleResult, _input: PlannerInput): string {
  const events = schedule.blocks.flatMap((b) => [
    'BEGIN:VEVENT',
    `UID:${b.id}@juggle`,
    `DTSTAMP:${icsTime(b.start)}`,
    `DTSTART:${icsTime(b.start)}`,
    `DTEND:${icsTime(b.end)}`,
    `SUMMARY:${escapeText(b.title)}`,
    'END:VEVENT',
  ]);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Juggle//Group 11//EN', ...events, 'END:VCALENDAR', ''].join('\r\n');
}

const BAND: Record<Course['targetBand'], number> = { A: 85, B: 75, C: 65 };

export function gradeStatus(course: Course, grades: GradeEntry[]): GradeStatus {
  let done = 0;
  let points = 0;
  let total = 0;
  for (const d of course.deliverables) {
    total += d.weightPct;
    const g = grades.find((x) => x.deliverableId === d.id);
    if (!g) continue;
    done += d.weightPct;
    points += (d.weightPct * g.scorePct) / 100;
  }
  const remaining = total - done;
  const target = BAND[course.targetBand];
  const needed = remaining > 0 ? round1((((target * total) / 100 - points) / remaining) * 100) : null;
  const current = done > 0 ? round1((points / done) * 100) : null;
  return {
    courseId: course.id,
    currentPct: current,
    weightDonePct: done,
    neededOnRemainingPct: needed,
    onTrack: current === null ? true : current >= target,
  };
}

export function moveStage(app: ApplicationTask, stage: PipelineStage, now: ISODateTime): ApplicationTask {
  if (stage !== 'applied') return { ...app, stage };
  return { ...app, stage, submittedAt: app.submittedAt ?? now };
}

export function followUpsDue(apps: ApplicationTask[], today: ISODate): ApplicationTask[] {
  const cutoff = DateTime.fromISO(today).minus({ days: 7 }).endOf('day');
  return apps.filter(
    (a) =>
      a.stage === 'applied' &&
      !!a.submittedAt &&
      DateTime.fromISO(a.submittedAt) <= cutoff &&
      !/follow[- ]?up/i.test(a.notes ?? ''),
  );
}

interface IcsEvent {
  uid: string;
  title: string;
  start: ISODateTime;
  end: ISODateTime;
}

export function parseICS(text: string): IcsEvent[] {
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const out: IcsEvent[] = [];
  let cur: Record<string, string> | null = null;
  const when = (v: string) => iso(v.length === 8 ? DateTime.fromFormat(v, 'yyyyMMdd') : DateTime.fromISO(v));
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') {
      cur = {};
    } else if (line === 'END:VEVENT' && cur) {
      const start = cur.DTSTART ? when(cur.DTSTART) : '';
      if (start) {
        out.push({ uid: cur.UID ?? start, title: cur.SUMMARY ?? 'Untitled', start, end: cur.DTEND ? when(cur.DTEND) : start });
      }
      cur = null;
    } else if (cur) {
      const i = line.indexOf(':');
      if (i > 0) cur[line.slice(0, i).split(';')[0]] = line.slice(i + 1);
    }
  }
  return out;
}

function guessType(title: string): DeliverableType {
  const t = title.toLowerCase();
  if (t.includes('quiz')) return 'quiz';
  if (t.includes('midterm')) return 'midterm';
  if (t.includes('final')) return 'final';
  if (t.includes('case')) return 'case_report';
  if (t.includes('project')) return 'project';
  return 'assignment';
}

export function deliverablesFromCalendar(events: IcsEvent[], courses: Course[]): Deliverable[] {
  const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return events.flatMap((e): Deliverable[] => {
    const course = courses.find((c) => norm(e.title).includes(norm(c.code)));
    if (!course) return [];
    return [
      { id: `d2l:${e.uid}`, courseId: course.id, title: e.title, type: guessType(e.title), due: e.end, weightPct: 0, status: 'scheduled' },
    ];
  });
}

export function recruitingPacks(): RecruitingPack[] {
  const at = (d: string) => iso(DateTime.fromISO(`${d}T23:59`, { zone: 'America/Edmonton' }));
  return [
    {
      id: 'sample',
      title: 'Sample pack (example dates, not real)',
      items: [
        { company: 'Example Bank', role: 'Summer Analyst', deadline: at('2026-12-04'), sourceUrl: 'https://example.com/careers' },
        { company: 'Example Energy', role: 'Finance Intern', deadline: at('2026-12-09'), sourceUrl: 'https://example.com/students' },
        { company: 'Example Audit', role: 'Audit Co-op', deadline: at('2026-12-11'), sourceUrl: 'https://example.com/jobs' },
      ],
    },
  ];
}

export function applyPack(input: PlannerInput, packId: string): PlannerInput {
  const pack = recruitingPacks().find((p) => p.id === packId);
  if (!pack) return input;
  const key = (a: { company: string; role: string }) => `${a.company}|${a.role}`.toLowerCase();
  const have = new Set(input.applications.map(key));
  const added = pack.items
    .filter((i) => !have.has(key(i)))
    .map(
      (i, n): ApplicationTask => ({
        id: `pack:${packId}:${n}`,
        company: i.company,
        role: i.role,
        deadline: i.deadline,
        hours: 2.5,
        stage: 'researching',
        url: i.sourceUrl,
        source: 'pack',
      }),
    );
  return { ...input, applications: [...input.applications, ...added] };
}

export function retrospective(input: PlannerInput, schedule: ScheduleResult): Retrospective {
  const now = DateTime.now();
  const past = schedule.blocks.filter((b) => b.done || DateTime.fromISO(b.end) < now);
  const plannedH = round1(past.reduce((s, b) => s + hours(b.start, b.end), 0));
  const doneH = round1(past.filter((b) => b.done).reduce((s, b) => s + hours(b.start, b.end), 0));
  const applied = input.applications.filter((a) => a.stage !== 'researching').length;
  return {
    plannedH,
    doneH,
    completionPct: plannedH > 0 ? Math.round((doneH / plannedH) * 100) : 0,
    goals: input.goals.map((g) => {
      const n = Number(g.target.match(/\d+/)?.[0] ?? 0);
      const hit = g.type === 'career' ? applied >= n : g.type === 'personal';
      const note = g.type === 'career' ? `${applied} of ${n} applications sent.` : hit ? 'Kept free all term.' : 'Still open.';
      return { goalId: g.id, title: g.title, hit, note };
    }),
    estimateAccuracy: [],
  };
}
