// Task 6 (docs/tasks/william.md): validateInput rows, toICS and planNotifications (docs/tasks/prajnya.md).
// Each suite is skipped while src/playbooks still has the placeholder; it switches on by itself.
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { planNotifications, toICS, validateInput } from '../src/playbooks';
import type { LoadStatus, PlanBlock, PlannerInput, ScheduleResult, WeekLoad } from '../src/types';

const isImplemented = (call: () => unknown) => {
  try {
    call();
    return true;
  } catch (e) {
    return !String(e).includes('not implemented');
  }
};

/** A small, clean student: no issues expected. */
function baseInput(): PlannerInput {
  return {
    semesterStart: '2026-08-31',
    semesterEnd: '2026-12-18',
    breakWeeks: ['2026-11-09'],
    profile: {
      timezone: 'America/Edmonton', sleepStart: '23:00', sleepEnd: '07:00', livingTimeH: 21, socialReserveH: 7,
      commuteH: 5, slack: 0.1, maxFlexHoursPerDay: 6, intlWorkCap: false, preferredStudyStart: '08:00',
      preferredStudyEnd: '22:00', notifications: { email: true, crunch: true, deadlines: true, weeklyReview: true },
    },
    goals: [{ id: 'g1', type: 'career', title: '10 applications by Nov 30', target: '10 applications', priority: 1, endDate: '2026-11-30' }],
    courses: [{
      id: 'acct217', code: 'ACCT 217', name: 'Intro Accounting', credits: 3, difficulty: 'normal', targetBand: 'B',
      classMeetings: [{ day: 'TUE', start: '09:30', end: '10:45' }, { day: 'THU', start: '09:30', end: '10:45' }],
      deliverables: [
        { id: 'a1', courseId: 'acct217', title: 'Assignment', type: 'assignment', due: '2026-10-02T05:59:00Z', weightPct: 30, status: 'scheduled' },
        { id: 'm1', courseId: 'acct217', title: 'Midterm', type: 'midterm', due: '2026-10-28T00:00:00Z', weightPct: 30, status: 'scheduled' },
        { id: 'f1', courseId: 'acct217', title: 'Final', type: 'final', due: '2026-12-12T16:00:00Z', weightPct: 40, status: 'scheduled' },
      ],
    }],
    shiftPatterns: [{ day: 'WED', start: '17:00', end: '21:00', jobLabel: 'Cafe', offCampus: true }],
    shifts: [],
    protectedBlocks: [{ id: 'p1', label: 'Sunday family time', day: 'SUN', start: '13:00', end: '19:00' }],
    applications: [],
    oneOffEvents: [],
    checkins: [],
    weeklyReviews: [],
    pace: {},
    grades: [],
  };
}

// ---------------------------------------------------------------- validateInput

describe.skipIf(!isImplemented(() => validateInput(baseInput())))('validateInput: every row of the checks table', () => {
  const issues = (mutate: (i: PlannerInput) => void) => {
    const input = baseInput();
    mutate(input);
    return validateInput(input);
  };
  const expectIssue = (list: ReturnType<typeof validateInput>, severity: 'error' | 'warning' | 'info', text?: RegExp) => {
    const match = list.find((i) => i.severity === severity && (!text || text.test(i.message)));
    expect(match, `expected a ${severity}${text ? ` matching ${text}` : ''}, got ${JSON.stringify(list)}`).toBeDefined();
    expect(match!.field.length).toBeGreaterThan(0);
  };

  it('a clean student has no errors or warnings', () => {
    expect(validateInput(baseInput()).filter((i) => i.severity !== 'info')).toEqual([]);
  });

  it('goal target with no number → error', () => {
    expectIssue(issues((i) => { i.goals[0].target = 'lots of applications'; }), 'error', /number/i);
  });

  it('more than 4 goals → error', () => {
    expectIssue(issues((i) => {
      i.goals = [1, 2, 3, 4, 5].map((n) => ({ ...i.goals[0], id: `g${n}`, priority: 2 as const }));
    }), 'error', /4 goals/i);
  });

  it("weights that don't total 100% → warning naming the course and the total", () => {
    expectIssue(issues((i) => { i.courses[0].deliverables[2].weightPct = 25; }), 'warning', /ACCT 217.*85%|85%.*ACCT 217/);
  });

  it('an item worth more than 45% → warning naming the weight', () => {
    expectIssue(issues((i) => {
      i.courses[0].deliverables[0].weightPct = 10;
      i.courses[0].deliverables[2].weightPct = 60;
    }), 'warning', /60%/);
  });

  it('a shift overlapping a class → warning', () => {
    expectIssue(issues((i) => { i.shiftPatterns.push({ day: 'TUE', start: '09:00', end: '12:00', jobLabel: 'Library', offCampus: false }); }), 'warning', /overlap/i);
  });

  it('a shift overlapping protected time → warning', () => {
    expectIssue(issues((i) => { i.shiftPatterns.push({ day: 'SUN', start: '12:00', end: '15:00', jobLabel: 'Cafe', offCampus: true }); }), 'warning', /overlap/i);
  });

  it('two shifts overlapping each other → warning naming both jobs', () => {
    expectIssue(issues((i) => { i.shiftPatterns.push({ day: 'WED', start: '19:00', end: '22:00', jobLabel: 'Warehouse', offCampus: true }); }),
      'warning', /Cafe.*Warehouse|Warehouse.*Cafe/);
  });

  it('sleep under 6 hours → warning', () => {
    expectIssue(issues((i) => { i.profile.sleepStart = '01:00'; i.profile.sleepEnd = '06:00'; }), 'warning', /6 hours/i);
  });

  it('an item due outside the semester → warning naming the item', () => {
    expectIssue(issues((i) => { i.courses[0].deliverables[2].due = '2027-01-15T16:00:00Z'; }), 'warning', /Final/);
  });

  it('a TBA item → info', () => {
    expectIssue(issues((i) => {
      const f = i.courses[0].deliverables[2];
      f.due = null;
      f.status = 'TBA';
    }), 'info', /TBA/);
  });

  it('international cap on with a usual week over 24 h off campus → warning with the hours', () => {
    expectIssue(issues((i) => {
      i.profile.intlWorkCap = true;
      i.shiftPatterns = [
        { day: 'MON', start: '13:00', end: '21:00', jobLabel: 'Cafe', offCampus: true },
        { day: 'FRI', start: '13:00', end: '21:00', jobLabel: 'Cafe', offCampus: true },
        { day: 'SAT', start: '08:00', end: '18:00', jobLabel: 'Warehouse', offCampus: true },
      ]; // 26 h
    }), 'warning', /26/);
  });

  it('a group project with no share % → info', () => {
    expectIssue(issues((i) => {
      i.courses[0].deliverables[0] = { ...i.courses[0].deliverables[0], type: 'project', title: 'Group project' };
    }), 'info', /share/i);
  });
});

// ---------------------------------------------------------------- toICS

const block = (id: string, title: string, start: string, end: string): PlanBlock =>
  ({ id, taskId: id.split('#')[0], title, kind: 'study', start, end, pinned: false, done: false });
const schedule: ScheduleResult = {
  blocks: [
    block('prep:m1#1', 'ACCT 217 midterm prep', '2026-10-20T15:00:00Z', '2026-10-20T16:30:00Z'),
    block('prep:m1#2', 'Prep: ACCT 217, midterm; review \\ notes\nsecond line', '2026-10-21T15:00:00Z', '2026-10-21T16:00:00Z'),
    block('upkeep:acct217:2026-10-19#1', `Upkeep ${'é très long titre '.repeat(12)}`, '2026-10-22T15:00:00Z', '2026-10-22T16:00:00Z'),
  ],
  unplaced: [],
  options: [],
};
const icsDate = (isoUtc: string) => isoUtc.replace(/[-:]/g, '').replace(/\.\d+/, '');
const unfold = (ics: string) => ics.replace(/\r\n[ \t]/g, '');
const field = (lines: string[], name: string) => lines.filter((l) => l.startsWith(`${name}:`)).map((l) => l.slice(name.length + 1));
const escapeText = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

describe.skipIf(!isImplemented(() => toICS(schedule, baseInput())))('toICS (RFC 5545)', () => {
  const ics = () => toICS(schedule, baseInput());

  it('uses CRLF line endings only', () => {
    const text = ics();
    expect(text).toMatch(/\r\n/);
    expect(text.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
  });

  it('has the calendar header and one VEVENT per block', () => {
    const lines = unfold(ics()).split('\r\n');
    expect(lines[0]).toBe('BEGIN:VCALENDAR');
    expect(lines).toContain('VERSION:2.0');
    expect(lines).toContain('PRODID:-//Juggle//Group 11//EN');
    expect(lines.filter((l) => l === 'END:VCALENDAR')).toHaveLength(1);
    expect(lines.filter((l) => l === 'BEGIN:VEVENT')).toHaveLength(schedule.blocks.length);
    expect(lines.filter((l) => l === 'END:VEVENT')).toHaveLength(schedule.blocks.length);
  });

  it('gives every event a unique UID of <block id>@juggle, a DTSTAMP, and UTC start/end times', () => {
    const lines = unfold(ics()).split('\r\n');
    const uids = field(lines, 'UID');
    expect(new Set(uids).size).toBe(uids.length);
    expect(uids.sort()).toEqual(schedule.blocks.map((b) => `${b.id}@juggle`).sort());
    expect(field(lines, 'DTSTAMP')).toHaveLength(schedule.blocks.length);
    expect(field(lines, 'DTSTART').sort()).toEqual(schedule.blocks.map((b) => icsDate(b.start)).sort());
    expect(field(lines, 'DTEND').sort()).toEqual(schedule.blocks.map((b) => icsDate(b.end)).sort());
    for (const v of [...field(lines, 'DTSTART'), ...field(lines, 'DTEND')]) expect(v).toMatch(/^\d{8}T\d{6}Z$/);
  });

  it('escapes commas, semicolons, backslashes and newlines in SUMMARY', () => {
    const lines = unfold(ics()).split('\r\n');
    expect(field(lines, 'SUMMARY')).toContain(escapeText(schedule.blocks[1].title));
  });

  it('folds lines at 75 bytes, and unfolding gives back the full text', () => {
    const physical = ics().split('\r\n');
    for (const l of physical) expect(Buffer.byteLength(l, 'utf8'), l).toBeLessThanOrEqual(75);
    const lines = unfold(ics()).split('\r\n');
    expect(field(lines, 'SUMMARY')).toContain(escapeText(schedule.blocks[2].title));
  });
});

// ---------------------------------------------------------------- planNotifications

const WEEKS = ['2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16'];
const week = (weekStart: string, status: LoadStatus): WeekLoad => {
  const load = status === 'red' ? 1.15 : status === 'amber' ? 0.95 : 0.5;
  return {
    weekStart, weekNumber: WEEKS.indexOf(weekStart) + 6, capacityH: 40, demandH: load * 40, load, status,
    confidence: 'estimated', sameDayFlags: [], offCampusH: 15, overWorkCap: false, topItems: ['ACCT 217 Midterm'],
  };
};
const weeksWith = (red: string[], amber: string[] = []) =>
  WEEKS.map((w) => week(w, red.includes(w) ? 'red' : amber.includes(w) ? 'amber' : 'green'));
const daysBetween = (a: string, b: string) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000;
const isCrunchFor = (n: { kind: string; key: string }, weekStart?: string) =>
  n.kind === 'crunch' && (!weekStart || n.key.includes(weekStart));

const TODAY = '2026-10-07'; // a Wednesday, so no weekly-review email
const plan = (over: Partial<Parameters<typeof planNotifications>[0]> = {}) => planNotifications({
  input: baseInput(),
  prevWeeks: weeksWith([]),
  weeks: weeksWith([]),
  today: TODAY,
  sentKeys: [],
  lastCheckins: [TODAY],
  ...over,
});

describe.skipIf(!isImplemented(() => plan()))('planNotifications (FR-08 alert-fatigue rules)', () => {
  it('sends a crunch email when a week ≥ 14 days out turns red', () => {
    const out = plan({ prevWeeks: weeksWith([], ['2026-10-26']), weeks: weeksWith(['2026-10-26']) });
    expect(out.some((n) => isCrunchFor(n, '2026-10-26'))).toBe(true);
  });

  it('no crunch email when the week was already red before', () => {
    const out = plan({ prevWeeks: weeksWith(['2026-10-26']), weeks: weeksWith(['2026-10-26']) });
    expect(out.some((n) => isCrunchFor(n))).toBe(false);
  });

  it('no crunch email when the newly red week is less than 14 days away', () => {
    const out = plan({ prevWeeks: weeksWith([]), weeks: weeksWith(['2026-10-12']) });
    expect(out.some((n) => isCrunchFor(n))).toBe(false);
  });

  it('at most one crunch email even when two weeks turn red at once', () => {
    const out = plan({ prevWeeks: weeksWith([]), weeks: weeksWith(['2026-10-26', '2026-11-02']) });
    expect(out.filter((n) => isCrunchFor(n)).length).toBeLessThanOrEqual(1);
  });

  it('is idempotent: anything already in sentKeys is not sent again', () => {
    const args = { prevWeeks: weeksWith([]), weeks: weeksWith(['2026-10-26']) };
    const first = plan(args);
    expect(first.length).toBeGreaterThan(0);
    const second = plan({ ...args, sentKeys: first.map((n) => n.key) });
    expect(second.map((n) => n.key).filter((k) => first.some((f) => f.key === k))).toEqual([]);
  });

  it('respects preferences: email off sends nothing, crunch off sends no crunch', () => {
    const args = { prevWeeks: weeksWith([]), weeks: weeksWith(['2026-10-26']) };
    const noEmail = baseInput();
    noEmail.profile.notifications.email = false;
    expect(plan({ ...args, input: noEmail })).toEqual([]);
    const noCrunch = baseInput();
    noCrunch.profile.notifications.crunch = false;
    expect(plan({ ...args, input: noCrunch }).some((n) => isCrunchFor(n))).toBe(false);
  });

  it('random states: never more than 1 email a day, crunch only for newly red weeks ≥ 14 days out, sentKeys respected', () => {
    const status = fc.constantFrom<LoadStatus>('green', 'amber', 'red');
    fc.assert(
      fc.property(
        fc.array(status, { minLength: WEEKS.length, maxLength: WEEKS.length }),
        fc.array(status, { minLength: WEEKS.length, maxLength: WEEKS.length }),
        fc.integer({ min: 0, max: 20 }),
        fc.record({ email: fc.boolean(), crunch: fc.boolean(), deadlines: fc.boolean(), weeklyReview: fc.boolean() }),
        fc.array(fc.constantFrom(...WEEKS.map((w) => `crunch:${w}`), 'deadline:m1', 'review:2026-10-05'), { maxLength: 3 }),
        (prevS, nowS, offset, prefs, sentKeys) => {
          const today = new Date(Date.parse('2026-10-01T00:00:00Z') + offset * 86_400_000).toISOString().slice(0, 10);
          const input = baseInput();
          input.profile.notifications = prefs;
          const prevWeeks = WEEKS.map((w, i) => week(w, prevS[i]));
          const weeks = WEEKS.map((w, i) => week(w, nowS[i]));
          const out = planNotifications({ input, prevWeeks, weeks, today, sentKeys, lastCheckins: [today] });

          expect(out.length).toBeLessThanOrEqual(1);
          if (!prefs.email) expect(out).toEqual([]);
          for (const n of out) expect(sentKeys).not.toContain(n.key);
          const eligible = WEEKS.filter((w, i) => nowS[i] === 'red' && prevS[i] !== 'red' && daysBetween(today, w) >= 14);
          if (out.some((n) => isCrunchFor(n))) {
            expect(prefs.crunch).toBe(true);
            expect(eligible.length).toBeGreaterThan(0);
          }
        },
      ),
      { numRuns: 150 },
    );
  });
});

it('the playbook tests are wired up (they switch on once src/playbooks is implemented)', () => {
  expect([typeof validateInput, typeof toICS, typeof planNotifications]).toEqual(['function', 'function', 'function']);
});
