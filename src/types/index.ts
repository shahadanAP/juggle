// Juggle shared types. Owned by Shahadan; everyone codes against these.
// Change only after the group agrees (post in the group chat first).

export type ISODate = string;      // 'YYYY-MM-DD'
export type ISODateTime = string;  // UTC ISO string, e.g. '2026-10-21T18:00:00Z'
export type HHMM = string;         // local wall-clock time, e.g. '09:30'
export type Weekday = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';

/** A slot that repeats every week, in the user's local time zone. */
export interface WeeklySlot {
  day: Weekday;
  start: HHMM;
  end: HHMM;
  recurrence?: 'weekly' | 'biweekly'; // default weekly; biweekly = weeks 1, 3, 5... (e.g. labs)
  /** Only meets on dates from here (inclusive). Set for block-week and other short courses. */
  from?: ISODate;
  /** Only meets on dates up to here (inclusive). */
  until?: ISODate;
}

// ---------- Profile and goals ----------

export interface Profile {
  timezone: string;            // IANA zone, default 'America/Edmonton'
  sleepStart: HHMM;            // e.g. '23:00'
  sleepEnd: HHMM;              // e.g. '07:00'
  livingTimeH: number;         // weekly hours for meals, chores (default 21)
  socialReserveH: number;      // weekly free time we never fill (default 7)
  commuteH: number;            // weekly commute hours (default 5)
  slack: number;               // safety margin 0..1 (default 0.10)
  maxFlexHoursPerDay: number;  // cap on study blocks per day (default 6)
  intlWorkCap: boolean;        // true = warn when off-campus work > 24 h in a week
  preferredStudyStart: HHMM;   // default '08:00'
  preferredStudyEnd: HHMM;     // default '22:00'
  notifications: NotificationPrefs;
}

export interface NotificationPrefs {
  email: boolean;              // master switch
  crunch: boolean;             // a week newly turns red (max 1 per week)
  deadlines: boolean;          // deliverable due in 3 days
  weeklyReview: boolean;       // Sunday review reminder
}

export type GoalType = 'academic' | 'career' | 'work' | 'personal';

export interface Goal {
  id: string;
  type: GoalType;
  title: string;               // e.g. '10 internship applications by Nov 30'
  target: string;              // measurable target, e.g. '10 applications'
  priority: 1 | 2 | 3 | 4;     // 1 = most important
  endDate: ISODate;
}

// ---------- Courses ----------

export type DeliverableType = 'quiz' | 'assignment' | 'case_report' | 'project' | 'midterm' | 'final';

export interface Deliverable {
  id: string;
  courseId: string;
  title: string;
  type: DeliverableType;
  due: ISODateTime | null;     // null when status is 'TBA'
  weightPct: number;           // 0..100
  status: 'scheduled' | 'TBA' | 'done';
  userSharePct?: number;       // group projects: the student's share of the work (default 100)
  softDeadline?: boolean;      // rolling / "open until filled" postings (PRD Appendix F)
}

export interface Course {
  id: string;
  code: string;                // e.g. 'FNCE 341'
  name: string;
  credits: number;             // usually 3
  difficulty: 'easy' | 'normal' | 'hard';
  targetBand: 'A' | 'B' | 'C';
  classMeetings: WeeklySlot[];
  deliverables: Deliverable[];
}

// ---------- Work and personal time ----------

export interface ShiftPattern extends WeeklySlot {
  jobLabel: string;            // e.g. 'Cafe'
  offCampus: boolean;          // only off-campus hours count toward the 24 h cap
  onCallPct?: number;          // on-call shifts block this % of their time (default 100)
}

export interface Shift {
  id: string;
  jobLabel: string;
  offCampus: boolean;
  start: ISODateTime;
  end: ISODateTime;
  confirmed: boolean;          // true = from the real roster; false = projected
}

export interface ProtectedBlock extends WeeklySlot {
  id: string;
  label: string;               // e.g. 'Sunday family time'. Never moved by the scheduler.
}

export interface ApplicationTask {
  id: string;
  company: string;
  role: string;
  deadline: ISODateTime;
  hours: number;               // default 2.5 per tailored application
  stage: PipelineStage;        // internship pipeline board (FR-12)
  url?: string;
  notes?: string;
  submittedAt?: ISODateTime | null;
  source?: 'manual' | 'paste' | 'url' | 'playbook' | 'pack';
  /** Local day the student wants to apply by. The plan aims for it; the deadline stays the limit. */
  applyBy?: ISODate;
  /** One or two sentences on what the job is, from the posting. */
  summary?: string;
  /** What to send, e.g. ["Resume", "Cover letter"]. */
  materials?: string[];
}

export type PipelineStage = 'researching' | 'applied' | 'interview' | 'offer' | 'rejected';

// ---------- Planner input and output ----------

export interface PlannerInput {
  semesterStart: ISODate;      // a Monday
  semesterEnd: ISODate;
  breakWeeks: ISODate[];       // Mondays of no-class weeks (e.g. reading week)
  profile: Profile;
  goals: Goal[];
  courses: Course[];
  shiftPatterns: ShiftPattern[];
  shifts: Shift[];             // confirmed shifts override the pattern for their week
  protectedBlocks: ProtectedBlock[];
  applications: ApplicationTask[];
  oneOffEvents: OneOffEvent[]; // e.g. an interview the student added
  checkins: CheckIn[];         // daily check-ins (FR-24)
  weeklyReviews: WeeklyReview[]; // Sunday reviews (FR-10)
  pace: Partial<Record<PaceKey, number>>; // learned pace multipliers, 0.6..1.8 (FR-10)
  grades: GradeEntry[];        // marks entered so far (FR-13)
  /** Lecture notes and readings the student added, each with its own study plan. Optional: older plans have none. */
  lessons?: Lesson[];
  /**
   * Days with no classes inside the term: university closures (Thanksgiving…), the days before the
   * first class and after the last one (exams). Filled from the official calendar. Optional.
   */
  noClassDays?: NoClassDay[];
}

export interface NoClassDay {
  date: ISODate;
  label: string;               // e.g. 'Thanksgiving Day'
}

/** How a class went, from the daily check-in. Not answering counts as 'went'. */
export type ClassAnswer = 'went' | 'missed' | 'cancelled';

/** One step of studying a lesson, e.g. "Work through the slides and write notes", 40 min. */
export interface LessonSession {
  label: string;
  minutes: number;
}

/**
 * A lecture deck or reading (usually a PDF from D2L). Code measures it and sets the hours and level;
 * the AI only names its topics and suggests an approach. Its hours go into that week's study time.
 */
export interface Lesson {
  id: string;                  // 'd2l:<orgUnitId>:<topicId>' for D2L files
  courseId: string;
  title: string;
  module: string;              // D2L module, e.g. 'Week 7: Options'; '' when none
  week: ISODate;               // Monday of the week the plan studies it
  kind: 'slides' | 'reading' | 'scanned';
  pages: number;
  words: number;
  level: 1 | 2 | 3 | 4 | 5;    // 1 easy … 5 very hard
  hours: number;               // study time the plan gives it
  reasons: string[];           // why that level, from the measurements
  topics: string[];            // from the AI; [] when it didn't answer
  approach: string | null;     // one sentence from the AI on how to study it
  sessions: LessonSession[];   // the study plan for this lesson
  status: 'planned' | 'done';
}

export type PaceKey = DeliverableType | 'upkeep' | 'application';

export interface CheckIn {
  date: ISODate;
  results: Record<string, 'done' | 'partly' | 'not_done'>; // key = PlanBlock id
  /**
   * Classes that day, key = '<courseId>@<HH:MM start>'. A missed class gets catch-up time before the
   * course meets again; a cancelled one frees its time. Optional: older check-ins have none.
   */
  classes?: Record<string, ClassAnswer>;
}

export interface WeeklyReview {
  weekStart: ISODate;
  results: Record<string, 'done' | 'partial' | 'skipped'>; // key = PlanBlock id
  actualHours: Record<string, number>;                      // key = task id
}

export interface GradeEntry {
  deliverableId: string;
  scorePct: number;            // 0..100
}

export interface OneOffEvent {
  id: string;
  title: string;
  start: ISODateTime;
  end: ISODateTime;
}

export type LoadStatus = 'green' | 'amber' | 'red';

export interface WeekLoad {
  weekStart: ISODate;          // Monday
  weekNumber: number;          // 1 = first week of term
  capacityH: number;           // free hours for flexible work
  demandH: number;             // hours of work needed
  load: number;                // demandH / capacityH
  status: LoadStatus;          // green <= 0.85 < amber <= 1.0 < red
  confidence: 'confirmed' | 'estimated';
  sameDayFlags: ISODate[];     // days with 2+ graded items due
  offCampusH: number;          // off-campus work hours that week
  overWorkCap: boolean;        // offCampusH > 24 and profile.intlWorkCap is on
  topItems: string[];          // short labels, e.g. ['FNCE 341 Midterm', '3 applications']
}

export interface PlanBlock {
  id: string;                  // stable: same input gives the same id
  taskId: string;
  title: string;               // e.g. 'FNCE 341 midterm prep'
  kind: 'study' | 'application' | 'buffer';
  start: ISODateTime;
  end: ISODateTime;
  pinned: boolean;             // pinned blocks are never moved
  done: boolean;
}

export interface UnplacedItem {
  taskId: string;
  title: string;
  hours: number;
  reason: string;              // plain English, e.g. 'No free time before Oct 21 6 pm'
}

export interface UnplacedOption {
  kind: 'reduce_goal' | 'shift_message' | 'lower_target' | 'use_social_reserve';
  text: string;                // e.g. 'Drop 2 placeholder applications this week (frees 5 h)'
  hoursFreed: number;
}

export interface ScheduleResult {
  blocks: PlanBlock[];
  unplaced: UnplacedItem[];
  options: UnplacedOption[];   // ranked fixes when something is unplaced (PRD B step 6)
}

export interface WhatIfResult {  // FR-11: nothing is saved
  before: WeekLoad[];
  after: WeekLoad[];
  diff: RebalanceDiff;
}

// ---------- Rebalance ----------

export type ChangeEvent =
  | { type: 'add_event'; event: OneOffEvent }
  | { type: 'add_shift'; shift: Shift }
  | { type: 'confirm_week_shifts'; weekStart: ISODate; shifts: Shift[] }
  | { type: 'checkin'; checkin: CheckIn }               // carry-over of unfinished work (FR-24)
  | { type: 'remove_event'; eventId: string }
  | { type: 'edit_deliverable'; deliverable: Deliverable };

export interface MovedBlock {
  blockId: string;
  title: string;
  from: { start: ISODateTime; end: ISODateTime };
  to: { start: ISODateTime; end: ISODateTime };
}

export interface RebalanceDiff {
  moved: MovedBlock[];
  added: PlanBlock[];
  removed: PlanBlock[];
  protectedTouched: boolean;   // must always be false
}

export interface RebalanceResult {
  schedule: ScheduleResult;
  diff: RebalanceDiff;
}

/** A "See fixes" suggestion for a red week (Crunch Radar). */
export interface FixSuggestion {
  weekStart: ISODate;          // the red week this helps
  taskId: string;
  text: string;                // e.g. 'Start FNCE 341 midterm prep in week 7 (moves 4 h)'
  hoursMoved: number;
  toWeekStart: ISODate;        // the green week the hours move into
}

/** Everything we save per user in Supabase (one row per user). */
export type PlanTier = 'free' | 'pro' | 'licensed';

export interface UserState {
  tier: PlanTier;
  upgradeIntentAt: ISODateTime | null; // 'Upgrade' tapped during the free pilot
  input: PlannerInput;
  schedule: ScheduleResult | null;
  /** `beforeInput` (the input before the change) is saved too, so Undo still works after a reload. */
  lastRebalance: { before: ScheduleResult; beforeInput?: PlannerInput; result: RebalanceResult; explanation: ExplainResponse | null } | null;
  prevWeeks?: WeekLoad[];       // written by the nightly email job (Tristan) to spot newly red weeks; the app keeps it as is
}

// ---------- AI endpoints (api/) ----------

/** Body of POST /api/ai/syllabus. Send either a PDF (base64) or pasted text. */
export interface SyllabusRequest {
  fileBase64?: string;         // PDF only, under 4 MB
  text?: string;               // pasted syllabus text
  termHint?: string;           // e.g. 'Fall 2026, starts 2026-09-01' (helps resolve dates without a year)
}

/** Body of POST /api/ai/posting (stretch). Response is an ApplicationTask without id. */
export interface PostingRequest {
  text: string;                // pasted job posting
}

/**
 * Body of POST /api/ai/email: one email the student pasted or opened (Juggle never reads an inbox).
 * The response is ExtractedEmail (plus `wellbeing: true` when flagged); the student confirms every row.
 */
export interface EmailExtractRequest {
  text: string;                // subject + body, at most 20,000 characters
  sentAt?: ISODateTime | null; // the Date header; "next Tuesday" counts from here (default: now)
  timezone: string;            // IANA zone the email's times are read in, e.g. 'America/Edmonton'
  courses: { code: string; name: string }[]; // so a deadline can be matched to a course
}

/** One dated item read from an email. Code converts the model's local times to UTC. */
export interface ExtractedEmailItem {
  kind: 'deadline' | 'event' | 'shift';
  title: string;
  courseCode: string | null;   // one of the request's course codes, or null
  deliverableType: DeliverableType | null; // deadlines only
  start: ISODateTime;          // the due time for a deadline (11:59 pm local when only a date is given)
  end: ISODateTime | null;     // null for deadlines, and when the email gives no end
  allDay: boolean;             // the email gave a date but no time
  confidence: number;          // 0..1; under 0.8 gets flagged for the student
  quote: string;               // the words of the email it came from (at most 160 characters)
}

/** Response of POST /api/ai/email. */
export interface ExtractedEmail {
  items: ExtractedEmailItem[]; // in date order; empty when the email has no dates that change the plan
  warnings: string[];
}

/** Output of POST /api/ai/syllabus. Same shape as PRD Appendix G.2. */
export interface ExtractedSyllabus {
  course_code: string;
  course_name: string;
  credits: number;
  class_meetings: {
    day: Weekday;
    start: HHMM;
    end: HHMM;
    recurrence: 'weekly' | 'biweekly';
    /** Lecture, tutorial or lab, when the outline says (older reads have none). */
    kind?: 'lecture' | 'tutorial' | 'lab' | 'other';
    /** The section it belongs to, e.g. 'L01' or 'T03', when the outline lists sections. */
    section?: string;
    /** First and last day it meets, when the outline limits it (e.g. Block Week, Aug 24–28). */
    from?: ISODate;
    until?: ISODate;
  }[];
  deliverables: {
    title: string;
    type: DeliverableType;
    due: ISODateTime | null;
    status?: 'TBA';
    weight_pct: number;
    confidence: number;        // 0..1; under 0.8 gets highlighted for the student
  }[];
  weights_sum_pct: number;
  warnings: string[];
}

/** Body of POST /api/ai/explain. */
export interface ExplainRequest {
  change: ChangeEvent;
  diff: RebalanceDiff;
  goals: Goal[];
}

/** Response of POST /api/ai/explain. */
export interface ExplainResponse {
  text: string;                // 3 sentences or fewer
  source: 'llm' | 'template';  // 'template' = AI was slow or failed
}

/** POST /api/ai/roster — read the student's own row from a roster photo/screenshot. */
export interface RosterRequest {
  imageBase64: string;         // PNG or JPEG, under 3 MB, already cropped to the student's row if possible
  mimeType: 'image/png' | 'image/jpeg' | 'application/pdf'; // a schedule PDF works too
  rosterName: string;          // the name as it appears on the roster
  weekStart: ISODate;
}
export interface ExtractedRoster {
  shifts: { date: ISODate; start: HHMM; end: HHMM; confidence: number }[];
  warnings: string[];
}

/** POST /api/ai/draft — application follow-up email (FR-12). */
export interface DraftRequest {
  kind: 'application_follow_up' | 'shift_reply';
  // application_follow_up: { company, role, appliedOn }
  // shift_reply: { answer: 'yes' | 'no' | 'other_time', shift, job, otherTimes? } (a text to a manager, no subject)
  context: Record<string, string>;
}
export interface DraftResponse {
  subject?: string;
  body: string;
  source: 'llm' | 'template';
}

/** Grade tracker (FR-13). */
export interface GradeStatus {
  courseId: string;
  currentPct: number | null;     // weighted average of marks so far
  weightDonePct: number;         // how much of the course is graded
  neededOnRemainingPct: number | null; // average needed on the rest to reach the target band; null if done
  onTrack: boolean;
}

/** Notification planning (FR-08). Decided by code, sent by api/integrations. */
export interface PlannedNotification {
  kind: 'crunch' | 'deadline_soon' | 'weekly_review' | 'checkin_nudge';
  key: string;                   // dedupe key, e.g. 'crunch:2026-10-26'
  subject: string;
  body: string;
}

/** Semester retrospective (FR-18). */
export interface Retrospective {
  plannedH: number;
  doneH: number;
  completionPct: number;
  goals: { goalId: string; title: string; hit: boolean; note: string }[];
  estimateAccuracy: { key: PaceKey; plannedH: number; actualH: number }[];
}

/** Career-centre dashboard (FR-16): numbers only when 10+ opted-in students. */
export interface CohortStats {
  cohortId: string;
  members: number;
  onTrackPct: number | null;     // null when members < 10
  crunchWeeks: ISODate[];        // empty when members < 10
}

/** Accountability buddy (FR-19): only weekly completion % is shared. */
export interface BuddyView {
  displayName: string;
  weekStart: ISODate;
  completionPct: number;
}

/** Recruiting calendar pack (FR-17). Every date must have a real source. */
export interface RecruitingPack {
  id: string;
  title: string;                 // e.g. 'Calgary accounting recruiting, Fall 2026'
  items: { company: string; role: string; deadline: ISODateTime; sourceUrl: string }[];
}

/**
 * What the Juggle Chrome extension reads from D2L in the student's own signed-in tab
 * (docs/D2L-EXTENSION.md). Read-only, the student's own data; never saved until they confirm.
 */
export interface D2lSnapshot {
  version: 1;
  host: string;                       // 'd2l.ucalgary.ca'
  readAt: ISODateTime;
  api: { lp: string; le: string };
  courses: { orgUnitId: number; code: string; name: string; start: ISODateTime | null; end: ISODateTime | null }[];
  items: {
    orgUnitId: number;
    source: 'dropbox' | 'quiz' | 'calendar';
    id: string;                       // `${source}:${d2lId}`; stable, used for dedupe and "already in your plan"
    title: string;
    due: ISODateTime | null;
    /**
     * Assignments only: when the student last handed it in on D2L, or null when D2L shows no
     * submission. Left out when it wasn't checked (on-paper folders, or due too long ago or ahead).
     */
    submittedAt?: ISODateTime | null;
    /** The grade item this assignment or quiz is marked under, when D2L says. Ties a mark to it exactly. */
    gradeObjectId?: number;
  }[];
  /** Only when the student turned marks on. */
  grades?: {
    orgUnitId: number;
    gradeObjectId: number;
    name: string;
    pointsNumerator: number | null;
    pointsDenominator: number | null;
    weight: number | null;            // % of the whole course, when readable
    /** A total of other marks (a category such as "Quizzes", or a calculated item). */
    rollup?: boolean;
  }[];
  /** PDFs in each course's Content (lecture notes, readings). Optional: older snapshots have none. */
  files?: {
    orgUnitId: number;
    topicId: number;
    title: string;
    module: string;
    /** When D2L opens it to students, if set. */
    available: ISODateTime | null;
    modified: ISODateTime | null;
  }[];
  /** Routes that failed (403/404/429), so the UI can say "quizzes couldn't be read". */
  skipped: { route: string; status: number }[];
}

/** POST /api/ai/lessons: the AI names each lesson's topics. Only a short excerpt of each is sent. */
export interface LessonNotesRequest {
  courseCode: string;
  lessons: { key: string; title: string; excerpt: string }[];   // up to 6, excerpt up to 2,500 chars
}
export interface LessonNotesResponse {
  lessons: { key: string; topics: string[]; approach: string | null }[];
}
