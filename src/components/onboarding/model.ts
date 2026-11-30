/**
 * Onboarding draft: what the student has typed so far, how it is kept on this device, and how it
 * turns into a PlannerInput. Pure helpers (no React) so they are easy to test.
 */
import { DateTime } from 'luxon';
import type { D2lUnit, OutlineState } from './outlines';
import { noClassDaysOf, officialTerm, UCALGARY_TERMS } from '../../lib/academicCalendar';
import { defaultProfile, emptyPlannerInput, type Issue } from '../../lib/engine';
import { courseFromExtraction, slugify } from '../../lib/fromExtraction';
import { DEFAULT_CUTOFFS, withGoal } from '../../logic/gradePlan';
import { DEFAULT_TIMEZONE, localToUtcIso } from '../../lib/format';
import type {
  ApplicationTask,
  Course,
  DeliverableType,
  ExtractedSyllabus,
  Goal,
  HHMM,
  ISODate,
  PlannerInput,
  Profile,
  ProtectedBlock,
  ShiftPattern,
  Weekday,
} from '../../types';

export const STEP_NAMES = ['Goals', 'Courses', 'Work', 'Life', 'Recruiting'] as const;
export const STEP_COUNT = STEP_NAMES.length;
export const MAX_GOALS = 4;
export const MAX_PDF_BYTES = 3 * 1024 * 1024;
export const DRAFT_KEY = 'juggle:onboarding-draft:v1';

export const WEEKDAYS: { value: Weekday; label: string; short: string }[] = [
  { value: 'MON', label: 'Monday', short: 'Mon' },
  { value: 'TUE', label: 'Tuesday', short: 'Tue' },
  { value: 'WED', label: 'Wednesday', short: 'Wed' },
  { value: 'THU', label: 'Thursday', short: 'Thu' },
  { value: 'FRI', label: 'Friday', short: 'Fri' },
  { value: 'SAT', label: 'Saturday', short: 'Sat' },
  { value: 'SUN', label: 'Sunday', short: 'Sun' },
];

export const DELIVERABLE_TYPES: { value: DeliverableType; label: string }[] = [
  { value: 'quiz', label: 'Quiz' },
  { value: 'assignment', label: 'Assignment' },
  { value: 'case_report', label: 'Case report' },
  { value: 'project', label: 'Project' },
  { value: 'midterm', label: 'Midterm' },
  { value: 'final', label: 'Final exam' },
];

export interface TermDraft {
  start: ISODate;
  end: ISODate;
  breakWeeks: ISODate[];
}

export interface KnownTerm extends TermDraft {
  label: string;
}

/**
 * UCalgary terms Juggle can fill in, from the registrar's official dates (src/lib/academicCalendar.ts):
 * the plan runs from the Monday of the first week of classes to the last day of final exams.
 */
export const KNOWN_TERMS: KnownTerm[] = UCALGARY_TERMS.map((t) => ({ label: t.label, start: t.start, end: t.end, breakWeeks: [...t.breakWeeks] }));

/** A term with fewer days left than this isn't worth planning; suggest the next one. */
const MIN_DAYS_LEFT = 21;

/**
 * The term to fill in for someone setting up on `today` (local 'YYYY-MM-DD'): the first known term
 * with at least three weeks left, so a student signing up in late November plans Winter.
 */
export function suggestedTerm(today: ISODate = DateTime.now().toISODate() ?? ''): KnownTerm {
  const now = DateTime.fromISO(today);
  const fits = KNOWN_TERMS.find((t) => !now.isValid || DateTime.fromISO(t.end).diff(now, 'days').days >= MIN_DAYS_LEFT);
  return fits ?? KNOWN_TERMS[KNOWN_TERMS.length - 1];
}

/** The known term these dates match exactly, if any (for its "Winter 2027" badge). */
export function knownTermLabel(term: TermDraft): string | null {
  const hit = KNOWN_TERMS.find(
    (t) => t.start === term.start && t.end === term.end && t.breakWeeks.join() === term.breakWeeks.join(),
  );
  return hit?.label ?? null;
}

/** Plain dates of the suggested term (no label), as saved in a draft. */
export function defaultTerm(today?: ISODate): TermDraft {
  const { start, end, breakWeeks } = suggestedTerm(today);
  return { start, end, breakWeeks: [...breakWeeks] };
}

/** The first known term (Fall 2026), kept for code that needs any valid term. */
export const DEFAULT_TERM: TermDraft = { start: '2026-08-31', end: '2026-12-18', breakWeeks: ['2026-11-09'] };

export interface MeetingRow {
  key: string;
  day: Weekday;
  start: HHMM;
  end: HHMM;
  recurrence: 'weekly' | 'biweekly';
  /** Only between these dates (Block Week and other short courses). Kept through edits. */
  from?: ISODate;
  until?: ISODate;
}

export interface DeliverableRow {
  key: string;
  title: string;
  type: DeliverableType;
  dueDate: string; // local 'YYYY-MM-DD' or ''
  dueTime: string; // local 'HH:mm' or ''
  tba: boolean;
  weightPct: string; // kept as text while editing
  /** Group projects: the student's share of the work, '' = not set. */
  sharePct: string;
  /** AI confidence 0..1; null = typed by the student or marked "Looks right". */
  confidence: number | null;
}

/** The course being checked in the confirm table. Nothing reaches the plan until Confirm & save. */
export interface CourseDraft {
  key: string;
  /** Id of the confirmed course being edited, or null for a new course. */
  editingId: string | null;
  source: 'ai' | 'manual';
  code: string;
  name: string;
  credits: string;
  difficulty: Course['difficulty'];
  targetBand: Course['targetBand'];
  meetings: MeetingRow[];
  rows: DeliverableRow[];
  warnings: string[];
}

export interface ShiftRow extends ShiftPattern {
  key: string;
  onCall: boolean;
}

export interface ApplicationRow {
  id: string;
  company: string;
  role: string;
  deadline: string; // local 'YYYY-MM-DD'
  url: string;
  hours: string;
  /** Local due time when it isn't 11:59 pm (recruiting packs). */
  time?: HHMM;
  /** Where the row came from; typed rows leave it out. */
  source?: ApplicationTask['source'];
}

export interface Draft {
  version: 1;
  step: number;
  /** Furthest step reached (steps up to here can be opened directly). */
  visited: number;
  term: TermDraft;
  /** Picked goals, most important first (priority comes from the order). */
  goals: Goal[];
  courses: Course[];
  editing: CourseDraft | null;
  /**
   * Syllabi read while another course was open in the confirm table. They open there one at a
   * time; none is saved until the student confirms it. Older drafts don't have this field.
   */
  pending?: CourseDraft[];
  /** Set when the term and courses came straight from the extension's D2L read (Courses is skipped). */
  fromD2l?: {
    readAt: string;
    courses: number;
    due: number;
    term: string | null;
    /** Each course's D2L org unit and the sections D2L names, by course code (for its outline). */
    units?: Record<string, D2lUnit>;
  };
  /** What each D2L course's outline gave (class times, weights) and the student's section answers, by course code. */
  outlines?: Record<string, OutlineState>;
  noWork: boolean;
  shifts: ShiftRow[];
  profile: Profile;
  protectedBlocks: ProtectedBlock[];
  applications: ApplicationRow[];
}

// ---------- ids and time helpers ----------

let seq = 0;
/** A unique id for rows created in this browser. */
export function newKey(prefix: string): string {
  seq += 1;
  return `${prefix}-${Date.now().toString(36)}-${seq}-${Math.random().toString(36).slice(2, 6)}`;
}

export function isValidDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && DateTime.fromISO(value).isValid;
}

export function isMonday(value: string): boolean {
  return isValidDate(value) && DateTime.fromISO(value).weekday === 1;
}

export function isValidTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** Hours from start to end; an end at or before the start runs past midnight. */
export function durationHours(start: string, end: string): number {
  if (!isValidTime(start) || !isValidTime(end)) return 0;
  let diff = toMinutes(end) - toMinutes(start);
  if (diff <= 0) diff += 24 * 60;
  return diff / 60;
}

/** '14:30' → '2:30 pm', '09:00' → '9 am'. */
export function formatHHMM(hhmm: string): string {
  if (!isValidTime(hhmm)) return hhmm;
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${h12} ${suffix}` : `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function dayLabel(day: Weekday): string {
  return WEEKDAYS.find((d) => d.value === day)?.short ?? day;
}

/** "Fall 2026, starts 2026-08-31 (Monday), ends 2026-12-18…" for the syllabus reader. */
export function termHint(term: TermDraft, timezone: string): string {
  const start = DateTime.fromISO(term.start);
  const breaks = term.breakWeeks.filter(isValidDate);
  const official = officialTerm({ ...term, breakWeeks: breaks });
  // A term starting in the last days of August is Fall (UCalgary's Fall 2026 starts Mon Aug 31).
  const month = start.isValid ? (start.month === 8 && start.day >= 20 ? 9 : start.month) : 9;
  const season = month <= 4 ? 'Winter' : month <= 6 ? 'Spring' : month <= 8 ? 'Summer' : 'Fall';
  const year = start.isValid ? start.year : 2026;
  const name = official?.label ?? `${season} ${year}`;
  return (
    `${name}, starts ${term.start} (Monday), ends ${term.end}` +
    (breaks.length ? `, no classes the weeks of ${breaks.join(', ')}` : '') +
    `. Times are ${timezone}.`
  );
}

// ---------- defaults ----------

const FALLBACK_PROFILE: Profile = {
  timezone: DEFAULT_TIMEZONE,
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

/** `defaultProfile()`, or the documented defaults if the playbooks aren't available in this build. */
export function startingProfile(): Profile {
  try {
    return defaultProfile();
  } catch {
    return { ...FALLBACK_PROFILE, notifications: { ...FALLBACK_PROFILE.notifications } };
  }
}

export function createDraft(): Draft {
  return {
    version: 1,
    step: 0,
    visited: 0,
    term: defaultTerm(),
    goals: [],
    courses: [],
    editing: null,
    pending: [],
    noWork: false,
    shifts: [],
    profile: startingProfile(),
    protectedBlocks: [],
    applications: [],
  };
}

/** A goal needs at least this long to be worth starting. */
const MIN_GOAL_DAYS = 14;

const BY_DATE = /\bby ([A-Z][a-z]{2})[a-z]* (\d{1,2})\b/;

/**
 * A goal template's "by Nov 30" as a date in the term's year; otherwise the term end. A date that
 * lands after the term (Nov 30 for a Winter term) becomes the term end, so goals stay in the term. So
 * does one that is past or nearly here: joining on Nov 30 must not make ten applications due today.
 */
export function defaultGoalEndDate(title: string, term: TermDraft, today: ISODate = DateTime.now().toISODate() ?? ''): ISODate {
  const m = BY_DATE.exec(title);
  const start = DateTime.fromISO(term.start);
  if (m && start.isValid) {
    let dt = DateTime.fromFormat(`${m[1]} ${m[2]} ${start.year}`, 'LLL d yyyy', { locale: 'en-US' });
    if (dt.isValid && dt < start) dt = dt.plus({ years: 1 });
    const end = DateTime.fromISO(term.end);
    if (dt.isValid && end.isValid && dt > end) return term.end;
    const soon = DateTime.fromISO(today).plus({ days: MIN_GOAL_DAYS });
    if (dt.isValid && soon.isValid && dt < soon) return term.end;
    if (dt.isValid) return dt.toISODate() ?? term.end;
  }
  return term.end;
}

/**
 * A template's title or description with its "Nov 30" moved to the date the goal really gets in
 * this term ("10 internship applications by Apr 28" for Winter). Text without a date is unchanged.
 */
export function goalTextForTerm(text: string, title: string, term: TermDraft, today?: ISODate): string {
  const m = BY_DATE.exec(title);
  if (!m) return text;
  const due = DateTime.fromISO(defaultGoalEndDate(title, term, today));
  if (!due.isValid) return text;
  const named = `${m[1]} ${m[2]}`;
  const actual = due.toFormat('LLL d', { locale: 'en-US' });
  return named === actual ? text : text.split(named).join(actual);
}

export function blankCourse(): CourseDraft {
  return {
    key: newKey('course'),
    editingId: null,
    source: 'manual',
    code: '',
    name: '',
    credits: '3',
    difficulty: 'normal',
    targetBand: 'B',
    meetings: [],
    rows: [blankRow()],
    warnings: [],
  };
}

export function blankRow(): DeliverableRow {
  return { key: newKey('row'), title: '', type: 'assignment', dueDate: '', dueTime: '23:59', tba: false, weightPct: '', sharePct: '', confidence: null };
}

export function blankMeeting(): MeetingRow {
  return { key: newKey('meet'), day: 'MON', start: '10:00', end: '11:15', recurrence: 'weekly' };
}

export function blankShift(jobLabel = ''): ShiftRow {
  return { key: newKey('shift'), jobLabel, day: 'SAT', start: '10:00', end: '16:00', offCampus: true, onCall: false, onCallPct: 100 };
}

export function blankProtected(): ProtectedBlock {
  return { id: newKey('protected'), label: '', day: 'SUN', start: '14:00', end: '18:00' };
}

export function blankApplication(): ApplicationRow {
  return { id: newKey('app'), company: '', role: '', deadline: '', url: '', hours: '2.5' };
}

// ---------- syllabus ↔ confirm table ----------

/** Fills the confirm table from an AI extraction (dates shown in the student's time zone). */
export function draftFromExtraction(x: ExtractedSyllabus, timezone: string): CourseDraft {
  return {
    key: newKey('course'),
    editingId: null,
    source: 'ai',
    code: x.course_code ?? '',
    name: x.course_name ?? '',
    credits: String(x.credits > 0 ? x.credits : 3),
    difficulty: 'normal',
    targetBand: 'B',
    meetings: (x.class_meetings ?? []).map((m) => ({ key: newKey('meet'), day: m.day, start: m.start, end: m.end, recurrence: m.recurrence ?? 'weekly', ...(m.from ? { from: m.from } : {}), ...(m.until ? { until: m.until } : {}) })),
    rows: (x.deliverables ?? []).map((d) => {
      const due = d.due ? DateTime.fromISO(d.due, { setZone: true }).setZone(timezone) : null;
      const valid = !!due && due.isValid;
      return {
        key: newKey('row'),
        title: d.title ?? '',
        type: d.type,
        dueDate: valid ? (due.toISODate() ?? '') : '',
        dueTime: valid ? due.toFormat('HH:mm') : '23:59',
        tba: d.status === 'TBA',
        weightPct: String(d.weight_pct ?? ''),
        sharePct: '',
        confidence: typeof d.confidence === 'number' ? d.confidence : null,
      };
    }),
    warnings: x.warnings ?? [],
  };
}

/** Opens a confirmed course in the confirm table again. */
export function draftFromCourse(course: Course, timezone: string): CourseDraft {
  return {
    key: newKey('course'),
    editingId: course.id,
    source: 'manual',
    code: course.code,
    name: course.name,
    credits: String(course.credits),
    difficulty: course.difficulty,
    targetBand: course.targetBand,
    meetings: course.classMeetings.map((m) => ({ key: newKey('meet'), day: m.day, start: m.start, end: m.end, recurrence: m.recurrence ?? 'weekly', ...(m.from ? { from: m.from } : {}), ...(m.until ? { until: m.until } : {}) })),
    rows: course.deliverables.map((d) => {
      const due = d.due ? DateTime.fromISO(d.due, { setZone: true }).setZone(timezone) : null;
      const valid = !!due && due.isValid;
      return {
        key: newKey('row'),
        title: d.title,
        type: d.type,
        dueDate: valid ? (due.toISODate() ?? '') : '',
        dueTime: valid ? due.toFormat('HH:mm') : '23:59',
        tba: d.status === 'TBA',
        weightPct: String(d.weightPct),
        sharePct: d.userSharePct === undefined ? '' : String(d.userSharePct),
        confidence: null,
      };
    }),
    warnings: [],
  };
}

/** A freshly read syllabus: opens in the confirm table, or waits behind the course already open there. */
export function queueCourseDraft(draft: Draft, cd: CourseDraft): Draft {
  if (!draft.editing) return { ...draft, editing: cd };
  return { ...draft, pending: [...(draft.pending ?? []), cd] };
}

/** Closes the confirm table (after Confirm & save or Discard) and opens the next waiting syllabus. */
export function closeEditing(draft: Draft): Draft {
  const [next, ...rest] = draft.pending ?? [];
  return { ...draft, editing: next ?? null, pending: rest };
}

/** Rows the syllabus reader was less than 80% sure about: the student must check them. */
export const LOW_CONFIDENCE = 0.8;

export function isLowConfidence(row: DeliverableRow): boolean {
  return row.confidence !== null && row.confidence < LOW_CONFIDENCE;
}

export function weightsTotal(rows: DeliverableRow[]): number {
  const sum = rows.reduce((acc, r) => acc + (Number.isFinite(Number(r.weightPct)) ? Number(r.weightPct) : 0), 0);
  return Math.round(sum * 10) / 10;
}

/** Problems that stop Confirm & save, keyed by field ('code', 'rows[2].dueDate', 'meetings[0].end'…). */
export function courseDraftErrors(cd: CourseDraft): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!cd.code.trim()) errors.code = "Add the course code, e.g. 'FNCE 341'.";
  const credits = Number(cd.credits);
  if (cd.credits.trim() === '' || !Number.isFinite(credits) || credits <= 0 || credits > 12) {
    errors.credits = 'Enter the credits, usually 3.';
  }
  cd.meetings.forEach((m, i) => {
    if (!isValidTime(m.start)) errors[`meetings[${i}].start`] = 'Enter a start time.';
    if (!isValidTime(m.end)) errors[`meetings[${i}].end`] = 'Enter an end time.';
    else if (isValidTime(m.start) && toMinutes(m.end) <= toMinutes(m.start)) {
      errors[`meetings[${i}].end`] = 'End the class after it starts.';
    }
  });
  if (cd.rows.length === 0) errors.rows = 'Add at least one graded item so Juggle can plan prep time.';
  cd.rows.forEach((r, i) => {
    if (!r.title.trim()) errors[`rows[${i}].title`] = 'Name this item, e.g. Midterm.';
    if (!r.tba) {
      if (!isValidDate(r.dueDate)) errors[`rows[${i}].dueDate`] = 'Pick a due date, or mark it TBA.';
      else if (r.dueTime && !isValidTime(r.dueTime)) errors[`rows[${i}].dueTime`] = 'Enter a time, or leave it blank for 11:59 pm.';
    }
    const w = Number(r.weightPct);
    if (r.weightPct.trim() === '' || !Number.isFinite(w) || w < 0 || w > 100) {
      errors[`rows[${i}].weightPct`] = 'Enter a weight from 0 to 100.';
    }
    if (r.type === 'project' && r.sharePct.trim() !== '') {
      const share = Number(r.sharePct);
      if (!Number.isFinite(share) || share <= 0 || share > 100) errors[`rows[${i}].sharePct`] = 'Enter your share from 1 to 100.';
    }
  });
  return errors;
}

/** The confirm table as an ExtractedSyllabus (local dates → UTC). Call only when there are no errors. */
export function extractionFromDraft(cd: CourseDraft, timezone: string): ExtractedSyllabus {
  const deliverables = cd.rows.map((r) => ({
    title: r.title.trim(),
    type: r.type,
    due: r.tba ? null : localToUtcIso(r.dueDate, isValidTime(r.dueTime) ? r.dueTime : '23:59', timezone) || null,
    ...(r.tba ? { status: 'TBA' as const } : {}),
    weight_pct: Number(r.weightPct),
    confidence: r.confidence ?? 1,
  }));
  return {
    course_code: cd.code.trim(),
    course_name: cd.name.trim(),
    credits: Number(cd.credits),
    class_meetings: cd.meetings.map((m) => ({ day: m.day, start: m.start, end: m.end, recurrence: m.recurrence, ...(m.from ? { from: m.from } : {}), ...(m.until ? { until: m.until } : {}) })),
    deliverables,
    weights_sum_pct: weightsTotal(cd.rows),
    warnings: cd.warnings,
  };
}

/** Confirm & save: turns the table into a Course (keeping the id when editing, avoiding clashes otherwise). */
export function courseFromDraft(cd: CourseDraft, existing: Course[], timezone: string): Course {
  let id = cd.editingId ?? undefined;
  if (!id) {
    const base = `course:${slugify(cd.code.trim())}`;
    id = base;
    for (let n = 2; existing.some((c) => c.id === id); n++) id = `${base}-${n}`;
  }
  const course = courseFromExtraction(extractionFromDraft(cd, timezone), { id, difficulty: cd.difficulty, targetBand: cd.targetBand });
  return {
    ...course,
    deliverables: course.deliverables.map((d, i) => {
      const row = cd.rows[i];
      if (!row || row.type !== 'project' || row.sharePct.trim() === '') return d;
      return { ...d, userSharePct: Number(row.sharePct) };
    }),
  };
}

// ---------- the PlannerInput ----------

function toShiftPattern(row: ShiftRow): ShiftPattern {
  const { key: _key, onCall, onCallPct, ...rest } = row;
  void _key;
  const pattern: ShiftPattern = { ...rest, jobLabel: rest.jobLabel.trim() };
  if (onCall) pattern.onCallPct = Number.isFinite(Number(onCallPct)) ? Math.min(100, Math.max(0, Number(onCallPct))) : 100;
  return pattern;
}

function toApplication(row: ApplicationRow, timezone: string): ApplicationTask {
  const hours = Number(row.hours);
  const app: ApplicationTask = {
    id: row.id,
    company: row.company.trim(),
    role: row.role.trim(),
    deadline: isValidDate(row.deadline) ? localToUtcIso(row.deadline, row.time && isValidTime(row.time) ? row.time : '23:59', timezone) : '',
    hours: Number.isFinite(hours) && hours > 0 ? hours : 2.5,
    stage: 'researching',
    source: row.source ?? 'manual',
  };
  if (row.url.trim()) app.url = row.url.trim();
  return app;
}

/** An application (e.g. from a recruiting pack) as a row of the Recruiting step. */
export function rowFromApplication(app: ApplicationTask, timezone: string): ApplicationRow {
  const due = DateTime.fromISO(app.deadline, { zone: 'utc' }).setZone(timezone);
  return {
    id: app.id,
    company: app.company,
    role: app.role,
    deadline: due.isValid ? (due.toISODate() ?? '') : '',
    ...(due.isValid ? { time: due.toFormat('HH:mm') } : {}),
    url: app.url ?? '',
    hours: String(app.hours),
    source: app.source ?? 'pack',
  };
}

/** Adds applications the draft doesn't have yet (same id, or same company and role). */
export function addApplicationRows(rows: ApplicationRow[], apps: ApplicationTask[], timezone: string): ApplicationRow[] {
  const key = (a: { company: string; role: string }) => `${a.company.trim()}|${a.role.trim()}`.toLowerCase();
  const out = [...rows];
  for (const app of apps) {
    if (!out.some((r) => r.id === app.id || key(r) === key(app))) out.push(rowFromApplication(app, timezone));
  }
  return out;
}

/** The draft as a PlannerInput built on `emptyPlannerInput(term)`. Throws if the playbooks aren't available. */
export function draftToInput(draft: Draft): PlannerInput {
  const base = emptyPlannerInput({ start: draft.term.start, end: draft.term.end, breakWeeks: draft.term.breakWeeks.filter(isValidDate) });
  // Official term dates bring their closures and exam days, when no classes happen.
  const official = officialTerm({ ...draft.term, breakWeeks: draft.term.breakWeeks.filter(isValidDate) });
  const tz = draft.profile.timezone || DEFAULT_TIMEZONE;
  const input: PlannerInput = {
    ...base,
    profile: { ...base.profile, ...draft.profile },
    goals: draft.goals.map((g, i) => ({ ...g, title: g.title.trim(), target: g.target.trim(), priority: Math.min(i + 1, 4) as Goal['priority'] })),
    courses: draft.courses,
    shiftPatterns: draft.noWork ? [] : draft.shifts.map(toShiftPattern),
    protectedBlocks: draft.protectedBlocks.map((b) => ({ ...b, label: b.label.trim() })),
    applications: draft.applications.map((a) => toApplication(a, tz)),
    ...(official ? { noClassDays: noClassDaysOf(official) } : {}),
  };
  // Each course's confirm table asks "Grade you're aiming for", so Grades starts with that target
  // set (at the usual cut-offs) instead of "No target".
  return draft.courses.reduce((acc, c) => withGoal(acc, c.id, { ...DEFAULT_CUTOFFS }), input);
}

/** Checks the screens make themselves (same `field` paths as validateInput). */
export function localIssues(draft: Draft): Issue[] {
  const out: Issue[] = [];
  const err = (field: string, message: string) => out.push({ field, severity: 'error', message });
  const { term } = draft;
  if (!isValidDate(term.start)) err('semesterStart', 'Pick the first day of classes.');
  else if (!isMonday(term.start)) err('semesterStart', 'Pick a Monday. Juggle counts weeks from Monday.');
  if (!isValidDate(term.end)) err('semesterEnd', 'Pick the last day of the term.');
  else if (isValidDate(term.start) && term.end <= term.start) err('semesterEnd', 'End the term after it starts.');
  term.breakWeeks.forEach((w, i) => {
    if (!isMonday(w)) err(`breakWeeks[${i}]`, 'Pick the Monday of the break week.');
    else if (isValidDate(term.start) && isValidDate(term.end) && (w < term.start || w > term.end)) {
      err(`breakWeeks[${i}]`, 'This week is outside the term dates.');
    }
  });

  if (draft.goals.length === 0) err('goals', 'Pick at least one goal so Juggle knows what matters most.');
  draft.goals.forEach((g, i) => {
    if (!g.title.trim()) err(`goals[${i}].title`, 'Give this goal a short name.');
    if (!g.target.trim()) err(`goals[${i}].target`, "Add a target with a number, e.g. '10 applications'.");
    if (!isValidDate(g.endDate)) err(`goals[${i}].endDate`, 'Pick a date for this goal.');
  });

  const waiting = draft.pending?.length ?? 0;
  if (draft.editing || waiting > 0) {
    err(
      'courses.editing',
      waiting > 0
        ? `Check the ${waiting + (draft.editing ? 1 : 0)} courses Juggle read: tap Confirm & save or Discard for each one.`
        : 'Tap Confirm & save for the course you are checking, or discard it.',
    );
  }

  if (!draft.noWork) {
    draft.shifts.forEach((s, i) => {
      if (!s.jobLabel.trim()) err(`shiftPatterns[${i}].jobLabel`, "Name the job, e.g. 'Cafe'.");
      if (!isValidTime(s.start)) err(`shiftPatterns[${i}].start`, 'Enter a start time.');
      if (!isValidTime(s.end)) err(`shiftPatterns[${i}].end`, 'Enter an end time.');
      else if (s.start === s.end) err(`shiftPatterns[${i}].end`, 'End the shift after it starts.');
      if (s.onCall) {
        const pct = Number(s.onCallPct);
        if (!Number.isFinite(pct) || pct < 0 || pct > 100) err(`shiftPatterns[${i}].onCallPct`, 'Enter a percentage from 0 to 100.');
      }
    });
  }

  const p = draft.profile;
  if (!isValidTime(p.sleepStart)) err('profile.sleepStart', 'Enter when you usually go to sleep.');
  if (!isValidTime(p.sleepEnd)) err('profile.sleepEnd', 'Enter when you usually wake up.');
  if (!isValidTime(p.preferredStudyStart)) err('profile.preferredStudyStart', 'Enter the earliest time you like to study.');
  if (!isValidTime(p.preferredStudyEnd)) err('profile.preferredStudyEnd', 'Enter the latest time you like to study.');
  else if (isValidTime(p.preferredStudyStart) && toMinutes(p.preferredStudyEnd) <= toMinutes(p.preferredStudyStart)) {
    err('profile.preferredStudyEnd', 'End your study window after it starts.');
  }
  draft.protectedBlocks.forEach((b, i) => {
    if (!b.label.trim()) err(`protectedBlocks[${i}].label`, "Name this time, e.g. 'Sunday family time'.");
    if (!isValidTime(b.start)) err(`protectedBlocks[${i}].start`, 'Enter a start time.');
    if (!isValidTime(b.end)) err(`protectedBlocks[${i}].end`, 'Enter an end time.');
    else if (b.start === b.end) err(`protectedBlocks[${i}].end`, 'End this block after it starts.');
  });

  draft.applications.forEach((a, i) => {
    if (!a.company.trim()) err(`applications[${i}].company`, 'Add the company, or remove this application.');
    if (!a.role.trim()) err(`applications[${i}].role`, 'Add the role, e.g. Summer analyst.');
    if (!isValidDate(a.deadline)) err(`applications[${i}].deadline`, 'Pick the deadline.');
    const h = Number(a.hours);
    if (a.hours.trim() !== '' && (!Number.isFinite(h) || h <= 0 || h > 40)) err(`applications[${i}].hours`, 'Enter hours between 0.5 and 40.');
  });
  return out;
}

// ---------- saving the draft on this device ----------

function isDraft(value: unknown): value is Draft {
  if (typeof value !== 'object' || value === null) return false;
  const d = value as Partial<Draft>;
  return (
    d.version === 1 &&
    typeof d.step === 'number' &&
    typeof d.visited === 'number' &&
    typeof d.term === 'object' &&
    Array.isArray(d.goals) &&
    Array.isArray(d.courses) &&
    Array.isArray(d.shifts) &&
    Array.isArray(d.protectedBlocks) &&
    Array.isArray(d.applications) &&
    typeof d.profile === 'object'
  );
}

/** The saved draft, or null when there is none (or storage is blocked). Never throws. */
export function loadDraft(): Draft | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isDraft(parsed)) return null;
    const step = Math.min(Math.max(Math.trunc(parsed.step), 0), STEP_COUNT - 1);
    const pending = Array.isArray(parsed.pending) ? parsed.pending : [];
    const draft: Draft = { ...parsed, pending, step, visited: Math.min(Math.max(parsed.visited, step), STEP_COUNT - 1) };
    // A waiting syllabus is always behind an open one; never leave one stranded.
    return draft.editing || pending.length === 0 ? draft : closeEditing(draft);
  } catch {
    return null;
  }
}

/** Saves the draft on this device. Returns false if storage isn't available. Never throws. */
export function saveDraft(draft: Draft): boolean {
  try {
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* storage blocked: nothing to clear */
  }
}
