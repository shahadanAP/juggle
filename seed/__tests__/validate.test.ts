// Checks every seed file against the shared contract (src/types/index.ts) and the term rules.
//
// Why a zod schema and not just `const x: PlannerInput = json`? TypeScript widens JSON strings to
// `string`, so 'MON' or 'midterm' would never type-check against the literal unions. Instead the
// schema below is held to PlannerInput by the compiler (see `Equals` checks): if Shahadan changes
// the types, `npm run typecheck` fails here until the schema is updated. At runtime the schema
// rejects missing fields, wrong values and unknown extra fields in the JSON.
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { DateTime } from 'luxon';
import type { PlannerInput } from '../../src/types';
import referenceJson from '../reference.json';
import priyaJson from '../priya.json';
import samJson from '../sam.json';
import cohortJson from '../cohort.json';

// ---------- schema mirroring src/types/index.ts ----------

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const isoDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/, 'UTC ISO string ending in Z');
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const weekday = z.enum(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']);
const deliverableType = z.enum(['quiz', 'assignment', 'case_report', 'project', 'midterm', 'final']);
const pipelineStage = z.enum(['researching', 'applied', 'interview', 'offer', 'rejected']);
const paceKey = z.enum(['quiz', 'assignment', 'case_report', 'project', 'midterm', 'final', 'upkeep', 'application']);

const slotFields = {
  day: weekday,
  start: hhmm,
  end: hhmm,
  recurrence: z.enum(['weekly', 'biweekly']).optional(),
  from: isoDate.optional(),
  until: isoDate.optional(),
};

const profile = z.strictObject({
  timezone: z.string().min(1),
  sleepStart: hhmm,
  sleepEnd: hhmm,
  livingTimeH: z.number().min(0),
  socialReserveH: z.number().min(0),
  commuteH: z.number().min(0),
  slack: z.number().min(0).max(1),
  maxFlexHoursPerDay: z.number().positive(),
  intlWorkCap: z.boolean(),
  preferredStudyStart: hhmm,
  preferredStudyEnd: hhmm,
  notifications: z.strictObject({
    email: z.boolean(),
    crunch: z.boolean(),
    deadlines: z.boolean(),
    weeklyReview: z.boolean(),
  }),
});

const goal = z.strictObject({
  id: z.string().min(1),
  type: z.enum(['academic', 'career', 'work', 'personal']),
  title: z.string().min(1),
  target: z.string().min(1),
  priority: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  endDate: isoDate,
});

const deliverable = z.strictObject({
  id: z.string().min(1),
  courseId: z.string().min(1),
  title: z.string().min(1),
  type: deliverableType,
  due: isoDateTime.nullable(),
  weightPct: z.number().min(0).max(100),
  status: z.enum(['scheduled', 'TBA', 'done']),
  userSharePct: z.number().min(0).max(100).optional(),
  softDeadline: z.boolean().optional(),
});

const course = z.strictObject({
  id: z.string().min(1),
  code: z.string().min(1),
  name: z.string().min(1),
  credits: z.number().positive(),
  difficulty: z.enum(['easy', 'normal', 'hard']),
  targetBand: z.enum(['A', 'B', 'C']),
  classMeetings: z.array(z.strictObject(slotFields)),
  deliverables: z.array(deliverable),
});

const shiftPattern = z.strictObject({
  ...slotFields,
  jobLabel: z.string().min(1),
  offCampus: z.boolean(),
  onCallPct: z.number().min(0).max(100).optional(),
});

const shift = z.strictObject({
  id: z.string().min(1),
  jobLabel: z.string().min(1),
  offCampus: z.boolean(),
  start: isoDateTime,
  end: isoDateTime,
  confirmed: z.boolean(),
});

const protectedBlock = z.strictObject({
  ...slotFields,
  id: z.string().min(1),
  label: z.string().min(1),
});

const application = z.strictObject({
  id: z.string().min(1),
  company: z.string().min(1),
  role: z.string().min(1),
  deadline: isoDateTime,
  hours: z.number().positive(),
  stage: pipelineStage,
  url: z.url().optional(),
  notes: z.string().optional(),
  submittedAt: isoDateTime.nullable().optional(),
  source: z.enum(['manual', 'paste', 'url', 'playbook', 'pack']).optional(),
  applyBy: isoDate.optional(),
  summary: z.string().optional(),
  materials: z.array(z.string().min(1)).optional(),
});

const oneOffEvent = z.strictObject({
  id: z.string().min(1),
  title: z.string().min(1),
  start: isoDateTime,
  end: isoDateTime,
});

const plannerInputSchema = z.strictObject({
  semesterStart: isoDate,
  semesterEnd: isoDate,
  breakWeeks: z.array(isoDate),
  profile,
  goals: z.array(goal),
  courses: z.array(course),
  shiftPatterns: z.array(shiftPattern),
  shifts: z.array(shift),
  protectedBlocks: z.array(protectedBlock),
  applications: z.array(application),
  oneOffEvents: z.array(oneOffEvent),
  checkins: z.array(z.strictObject({
    date: isoDate,
    results: z.record(z.string(), z.enum(['done', 'partly', 'not_done'])),
    classes: z.record(z.string(), z.enum(['went', 'missed', 'cancelled'])).optional(),
  })),
  weeklyReviews: z.array(z.strictObject({
    weekStart: isoDate,
    results: z.record(z.string(), z.enum(['done', 'partial', 'skipped'])),
    actualHours: z.record(z.string(), z.number().min(0)),
  })),
  pace: z.partialRecord(paceKey, z.number().min(0.6).max(1.8)),
  grades: z.array(z.strictObject({ deliverableId: z.string().min(1), scorePct: z.number().min(0).max(100) })),
  lessons: z
    .array(
      z.strictObject({
        id: z.string().min(1),
        courseId: z.string().min(1),
        title: z.string().min(1),
        module: z.string(),
        week: isoDate,
        kind: z.enum(['slides', 'reading', 'scanned']),
        pages: z.number().int().min(0),
        words: z.number().int().min(0),
        level: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
        hours: z.number().min(0),
        reasons: z.array(z.string()),
        topics: z.array(z.string()),
        approach: z.string().nullable(),
        sessions: z.array(z.strictObject({ label: z.string().min(1), minutes: z.number().min(0) })),
        status: z.enum(['planned', 'done']),
      }),
    )
    .optional(),
  noClassDays: z.array(z.strictObject({ date: isoDate, label: z.string().min(1) })).optional(),
});

// Compile-time proof that the schema and the shared type are the same shape, in both directions.
type Equals<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
const schemaMatchesPlannerInput: Equals<z.infer<typeof plannerInputSchema>, PlannerInput> = true;

const cohortSchema = z.strictObject({
  cohortId: z.string().min(1),
  members: z.array(z.strictObject({ onTrack: z.boolean(), crunchWeeks: z.array(isoDate) })),
});

// ---------- helpers ----------

const students: [string, unknown][] = [
  ['reference.json', referenceJson],
  ['priya.json', priyaJson],
  ['sam.json', samJson],
];

const parse = (raw: unknown): PlannerInput => plannerInputSchema.parse(raw);
const local = (iso: string, zone: string) => DateTime.fromISO(iso, { zone: 'utc' }).setZone(zone);
const termBounds = (s: PlannerInput) => ({
  from: DateTime.fromISO(s.semesterStart, { zone: s.profile.timezone }).startOf('day'),
  to: DateTime.fromISO(s.semesterEnd, { zone: s.profile.timezone }).endOf('day'),
});
const isMonday = (d: string) => DateTime.fromISO(d).weekday === 1;
const hoursBetween = (start: string, end: string) =>
  DateTime.fromISO(end).diff(DateTime.fromISO(start), 'hours').hours;
const slotHours = (s: { start: string; end: string }) => {
  const toH = (t: string) => Number(t.slice(0, 2)) + Number(t.slice(3)) / 60;
  const h = toH(s.end) - toH(s.start);
  return h > 0 ? h : h + 24;
};
/** Monday (ISO date) of the local week that contains a UTC timestamp. */
const weekOf = (iso: string, zone: string) => local(iso, zone).startOf('week').toISODate();

// ---------- tests that apply to every student ----------

it('the zod schema is held to PlannerInput by the compiler', () => {
  expect(schemaMatchesPlannerInput).toBe(true);
});

describe.each(students)('%s', (_file, raw) => {
  it('matches the PlannerInput shape exactly (no missing, wrong or extra fields)', () => {
    const result = plannerInputSchema.safeParse(raw);
    expect(result.success ? [] : result.error.issues).toEqual([]);
  });

  const s = parse(raw);
  const { from, to } = termBounds(s);
  const zone = s.profile.timezone;
  const inTerm = (iso: string) => {
    const t = local(iso, zone);
    return t >= from && t <= to;
  };

  it('uses the Fall 2026 term dates', () => {
    expect(s.semesterStart).toBe('2026-08-31');
    expect(s.semesterEnd).toBe('2026-12-18');
    expect(s.breakWeeks).toEqual(['2026-11-09']);
    expect(zone).toBe('America/Edmonton');
  });

  it('starts on a Monday, and every break week and weekly review is a Monday inside the term', () => {
    expect(isMonday(s.semesterStart)).toBe(true);
    for (const d of [...s.breakWeeks, ...s.weeklyReviews.map((r) => r.weekStart)]) {
      expect(isMonday(d), d).toBe(true);
      expect(d >= s.semesterStart && d <= s.semesterEnd, d).toBe(true);
    }
  });

  it('has unique ids across every kind of item', () => {
    const ids = [
      ...s.goals.map((g) => g.id),
      ...s.courses.map((c) => c.id),
      ...s.courses.flatMap((c) => c.deliverables.map((d) => d.id)),
      ...s.shifts.map((x) => x.id),
      ...s.protectedBlocks.map((p) => p.id),
      ...s.applications.map((a) => a.id),
      ...s.oneOffEvents.map((e) => e.id),
    ];
    const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
    expect(dupes).toEqual([]);
  });

  it('has every due date, deadline, shift and event inside the term', () => {
    const outside = [
      ...s.courses.flatMap((c) => c.deliverables).filter((d) => d.due !== null && !inTerm(d.due)).map((d) => d.id),
      ...s.applications.filter((a) => !inTerm(a.deadline)).map((a) => a.id),
      ...s.shifts.filter((x) => !inTerm(x.start) || !inTerm(x.end)).map((x) => x.id),
      ...s.oneOffEvents.filter((e) => !inTerm(e.start) || !inTerm(e.end)).map((e) => e.id),
      ...s.checkins.filter((c) => c.date < s.semesterStart || c.date > s.semesterEnd).map((c) => c.date),
    ];
    expect(outside).toEqual([]);
  });

  it('has shifts and events that end after they start', () => {
    for (const x of [...s.shifts, ...s.oneOffEvents]) {
      expect(hoursBetween(x.start, x.end), x.id).toBeGreaterThan(0);
    }
  });

  it('links deliverables and grades to real courses and deliverables', () => {
    for (const c of s.courses) for (const d of c.deliverables) expect(d.courseId, d.id).toBe(c.id);
    const done = new Set(s.courses.flatMap((c) => c.deliverables).filter((d) => d.status === 'done').map((d) => d.id));
    for (const g of s.grades) expect(done.has(g.deliverableId), g.deliverableId).toBe(true);
  });

  it('uses due: null only for TBA items or items with no date (like participation)', () => {
    for (const d of s.courses.flatMap((c) => c.deliverables)) {
      if (d.status === 'TBA') expect(d.due, d.id).toBeNull();
      if (d.status === 'done') expect(d.due, d.id).not.toBeNull();
    }
  });

  it('has course weights that add up to 100%', () => {
    for (const c of s.courses) {
      expect(c.deliverables.reduce((sum, d) => sum + d.weightPct, 0), c.code).toBe(100);
    }
  });

  it('marks submitted applications with a submitted stage', () => {
    for (const a of s.applications) {
      if (a.submittedAt) expect(a.stage, a.id).not.toBe('researching');
    }
  });
});

// ---------- the scenario each student is meant to show ----------

describe('reference student (PRD)', () => {
  const s = parse(referenceJson);
  const classH = s.courses.flatMap((c) => c.classMeetings).reduce((a, m) => a + slotHours(m), 0);
  const shiftH = s.shiftPatterns.reduce((a, p) => a + slotHours(p), 0);
  const protectedH = s.protectedBlocks.reduce((a, p) => a + slotHours(p), 0);
  const sleepH = 7 * slotHours({ start: s.profile.sleepStart, end: s.profile.sleepEnd });

  it('has the PRD capacity inputs, which work out to 40.5 h', () => {
    expect([sleepH, classH, shiftH, protectedH]).toEqual([56, 13, 15, 6]);
    const p = s.profile;
    expect([p.commuteH, p.livingTimeH, p.socialReserveH, p.slack]).toEqual([5, 21, 7, 0.1]);
    const capacity = (168 - sleepH - classH - shiftH - protectedH - p.commuteH - p.livingTimeH - p.socialReserveH) * (1 - p.slack);
    expect(capacity).toBeCloseTo(40.5, 10);
  });

  it('has 5 × 3-credit normal courses aiming for an A, with 30/40/15/15 weights', () => {
    expect(s.courses).toHaveLength(5);
    for (const c of s.courses) {
      expect([c.credits, c.difficulty, c.targetBand]).toEqual([3, 'normal', 'A']);
      expect(c.deliverables.map((d) => [d.type, d.weightPct])).toEqual(
        expect.arrayContaining([['midterm', 30], ['final', 40], ['case_report', 15], ['assignment', 15]]),
      );
    }
  });

  it('has the career goal "10 applications by Nov 30" and 10 applications', () => {
    expect(s.goals).toContainEqual(expect.objectContaining({ type: 'career', title: '10 applications by Nov 30', endDate: '2026-11-30' }));
    expect(s.applications).toHaveLength(10);
  });
});

describe('Priya', () => {
  const s = parse(priyaJson);
  const zone = s.profile.timezone;
  const W9 = '2026-10-26';
  const items = s.courses.flatMap((c) => c.deliverables);
  const dueInW9 = items.filter((d) => d.due && weekOf(d.due, zone) === W9);

  it('has 3 midterms, a case report and 3 application deadlines in week 9', () => {
    expect(dueInW9.filter((d) => d.type === 'midterm')).toHaveLength(3);
    expect(dueInW9.filter((d) => d.type === 'case_report')).toHaveLength(1);
    const apps = s.applications.filter((a) => weekOf(a.deadline, zone) === W9 && a.stage === 'researching');
    expect(apps).toHaveLength(3);
  });

  it('has 2 graded items due the same day (⚡ on 2026-10-30)', () => {
    const onDay = items.filter((d) => d.due && local(d.due, zone).toISODate() === '2026-10-30');
    expect(onDay.length).toBeGreaterThanOrEqual(2);
  });

  it('has a TBA final and a group project worth 50%', () => {
    expect(items.filter((d) => d.status === 'TBA' && d.type === 'final')).toHaveLength(1);
    expect(items).toContainEqual(expect.objectContaining({ type: 'project', weightPct: 50, userSharePct: expect.any(Number) }));
  });

  it('works about 15 h/week at the cafe, with confirmed rosters for weeks 1–8 only', () => {
    expect(s.shiftPatterns.reduce((a, p) => a + slotHours(p), 0)).toBe(15);
    const weeks = [...new Set(s.shifts.filter((x) => x.confirmed).map((x) => weekOf(x.start, zone)))].sort();
    expect(weeks).toEqual(Array.from({ length: 8 }, (_, i) => DateTime.fromISO('2026-08-31').plus({ weeks: i }).toISODate()));
  });

  it('protects Sunday family time and ranks applications above GPA', () => {
    expect(s.protectedBlocks).toContainEqual(expect.objectContaining({ day: 'SUN' }));
    const byPriority = [...s.goals].sort((a, b) => a.priority - b.priority).map((g) => g.type);
    expect(byPriority.slice(0, 2)).toEqual(['career', 'academic']);
  });

  it('has grades, applications at different stages, 3 check-ins and 1 weekly review', () => {
    expect(s.grades.length).toBeGreaterThanOrEqual(3);
    expect(new Set(s.applications.map((a) => a.stage)).size).toBeGreaterThanOrEqual(3);
    expect(s.checkins).toHaveLength(3);
    expect(s.weeklyReviews).toHaveLength(1);
  });
});

describe('Sam', () => {
  const s = parse(samJson);
  const zone = s.profile.timezone;
  const offCampusInWeek = (week: string) =>
    s.shifts.filter((x) => x.offCampus && weekOf(x.start, zone) === week).reduce((a, x) => a + hoursBetween(x.start, x.end), 0);

  it('has the international work cap turned on', () => {
    expect(s.profile.intlWorkCap).toBe(true);
  });

  it('usually works about 22 h/week off campus across two jobs', () => {
    const off = s.shiftPatterns.filter((p) => p.offCampus);
    expect(new Set(off.map((p) => p.jobLabel)).size).toBe(2);
    expect(off.reduce((a, p) => a + slotHours(p), 0)).toBe(22);
  });

  it('is confirmed at 26 h off campus in the week of Oct 19 (over the 24 h cap)', () => {
    expect(offCampusInWeek('2026-10-19')).toBe(26);
  });

  it('works 30 h in the reading break, which must not count against the cap', () => {
    expect(s.breakWeeks).toContain('2026-11-09');
    expect(offCampusInWeek('2026-11-09')).toBe(30);
  });

  it('has an on-call shift and a biweekly lab', () => {
    expect(s.shiftPatterns.some((p) => p.onCallPct !== undefined && p.onCallPct < 100)).toBe(true);
    expect(s.courses.flatMap((c) => c.classMeetings).some((m) => m.recurrence === 'biweekly')).toBe(true);
  });
});

describe('cohort.json', () => {
  it('has 12 made-up members in the shape cohortStats takes, with Monday crunch weeks', () => {
    const c = cohortSchema.parse(cohortJson);
    expect(c.members).toHaveLength(12);
    for (const m of c.members) for (const w of m.crunchWeeks) expect(isMonday(w), w).toBe(true);
  });
});
