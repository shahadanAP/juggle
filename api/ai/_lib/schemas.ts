// zod schemas for api/ai request bodies and for raw model output.
// Request schemas are typed against src/types so they can't drift from the shared contract.
import { DateTime } from 'luxon';
import { z } from 'zod';
import type {
  DeliverableType,
  DraftRequest,
  ExplainRequest,
  InterviewQuestionsRequest,
  InterviewScoreRequest,
  PostingRequest,
  RosterRequest,
  SyllabusRequest,
  Weekday,
} from '../../../src/types/index.js';

const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const satisfies readonly Weekday[];
const DELIVERABLE_TYPES = [
  'quiz',
  'assignment',
  'case_report',
  'project',
  'midterm',
  'final',
] as const satisfies readonly DeliverableType[];

const id = z.string().max(200);
const title = z.string().max(300);
const isoDateTime = z.string().max(40);
const isoDate = z.string().max(10);

// ---------- POST /api/ai/syllabus ----------

/** Exactly one of `fileBase64` or (non-blank) `text`. Size limits are checked by the handler (413). */
export const syllabusRequestSchema: z.ZodType<SyllabusRequest> = z
  .object({
    fileBase64: z.string().min(1).optional(),
    text: z.string().optional(),
    termHint: z.string().max(200).optional(),
  })
  .refine((b) => Number(b.fileBase64 !== undefined) + Number((b.text ?? '').trim() !== '') === 1);

/**
 * What we ask Gemini to return. Dates come back as local wall-clock strings and code converts them
 * to UTC (DST-safe). `weights_sum_pct` and warnings are computed by code, never by the model.
 */
export const modelSyllabusSchema = z.object({
  course_code: z.string().describe('Course code as written, e.g. "FNCE 341". Empty string if not found.'),
  course_name: z.string().describe('Course title as written. Empty string if not found.'),
  credits: z.number().min(0).max(12).describe('Course units/credits if stated, otherwise 3.'),
  class_meetings: z
    .array(
      z.object({
        day: z.enum(WEEKDAYS),
        start: z.string().describe('24-hour local start time, HH:mm'),
        end: z.string().describe('24-hour local end time, HH:mm'),
        recurrence: z.enum(['weekly', 'biweekly']).describe('biweekly only if it meets every other week'),
      }),
    )
    .describe('Regular lectures, labs and tutorials that repeat every week.'),
  deliverables: z
    .array(
      z.object({
        title: z.string().min(1).describe('Short name as written, e.g. "Assignment 2" or "Midterm".'),
        type: z.enum(DELIVERABLE_TYPES).describe('Closest type of graded item.'),
        due_local: z
          .string()
          .nullable()
          .describe(
            'Local Calgary due date as written: "YYYY-MM-DDTHH:mm" (24-hour) when a time is given, "YYYY-MM-DD" when only a date is given, null when there is no single fixed date.',
          ),
        tba: z.boolean().describe('true when the date is TBA/TBD or set by the Registrar; then due_local is null.'),
        weight_pct: z.number().min(0).max(100).describe('Percent of the final grade.'),
        confidence: z.number().min(0).max(1).describe('0..1: how sure you are the title, date and weight are right.'),
      }),
    )
    .describe('Every graded item, one row each. Numbered items (Assignment 1, 2, 3) get one row each.'),
});
export type ModelSyllabus = z.infer<typeof modelSyllabusSchema>;

/** JSON Schema keywords zod emits that Gemini's `responseJsonSchema` doesn't support (zod still checks them). */
const UNSUPPORTED_KEYWORDS = new Set(['$schema', 'minLength', 'maxLength', 'pattern']);

function stripUnsupported(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(stripUnsupported);
  if (typeof node !== 'object' || node === null) return node;
  return Object.fromEntries(
    Object.entries(node)
      .filter(([key]) => !UNSUPPORTED_KEYWORDS.has(key))
      .map(([key, value]) => [key, stripUnsupported(value)]),
  );
}

/** A zod schema as the plain JSON Schema Gemini's `responseJsonSchema` accepts. */
export function geminiJsonSchema(schema: z.ZodType): Record<string, unknown> {
  return stripUnsupported(z.toJSONSchema(schema)) as Record<string, unknown>;
}

export const modelSyllabusJsonSchema = geminiJsonSchema(modelSyllabusSchema);

// ---------- POST /api/ai/explain ----------

const span = z.object({ start: isoDateTime, end: isoDateTime });

const planBlock = z.object({
  id,
  taskId: id,
  title,
  kind: z.enum(['study', 'application', 'buffer']),
  start: isoDateTime,
  end: isoDateTime,
  pinned: z.boolean(),
  done: z.boolean(),
});

const oneOffEvent = z.object({ id, title, start: isoDateTime, end: isoDateTime });

const shift = z.object({
  id,
  jobLabel: title,
  offCampus: z.boolean(),
  start: isoDateTime,
  end: isoDateTime,
  confirmed: z.boolean(),
});

const changeEvent = z.discriminatedUnion('type', [
  z.object({ type: z.literal('add_event'), event: oneOffEvent }),
  z.object({ type: z.literal('add_shift'), shift }),
  z.object({ type: z.literal('confirm_week_shifts'), weekStart: isoDate, shifts: z.array(shift).max(100) }),
  z.object({
    type: z.literal('checkin'),
    checkin: z.object({ date: isoDate, results: z.record(z.string(), z.enum(['done', 'partly', 'not_done'])) }),
  }),
  z.object({ type: z.literal('remove_event'), eventId: id }),
  z.object({
    type: z.literal('edit_deliverable'),
    deliverable: z.object({
      id,
      courseId: id,
      title,
      type: z.enum(DELIVERABLE_TYPES),
      due: isoDateTime.nullable(),
      weightPct: z.number(),
      status: z.enum(['scheduled', 'TBA', 'done']),
      userSharePct: z.number().optional(),
      softDeadline: z.boolean().optional(),
    }),
  }),
]);

export const explainRequestSchema: z.ZodType<ExplainRequest> = z.object({
  change: changeEvent,
  diff: z.object({
    moved: z.array(z.object({ blockId: id, title, from: span, to: span })).max(500),
    added: z.array(planBlock).max(500),
    removed: z.array(planBlock).max(500),
    protectedTouched: z.boolean(),
  }),
  goals: z
    .array(
      z.object({
        id,
        type: z.enum(['academic', 'career', 'work', 'personal']),
        title,
        target: title,
        priority: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
        endDate: isoDate,
      }),
    )
    .max(50),
});

// ---------- POST /api/ai/roster ----------

export const rosterRequestSchema: z.ZodType<RosterRequest> = z.object({
  imageBase64: z.string().min(1),
  mimeType: z.enum(['image/png', 'image/jpeg']),
  rosterName: z.string().trim().min(1).max(80),
  weekStart: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((d) => DateTime.fromISO(d).weekday === 1, 'weekStart must be a Monday'),
});

/** What we ask Gemini to return. Code turns `day` into a date inside the requested week. */
export const modelRosterSchema = z.object({
  name_found: z.boolean().describe('true only if a row or entry for the given name appears on the roster.'),
  name_exact: z
    .boolean()
    .describe('true only if the name on the roster matches the given name exactly, ignoring case and spacing.'),
  shifts: z
    .array(
      z.object({
        day: z.enum(WEEKDAYS),
        start: z.string().describe('24-hour local start time, HH:mm'),
        end: z.string().describe('24-hour local end time, HH:mm (may be earlier than start for an overnight shift)'),
        confidence: z.number().min(0).max(1).describe('0..1: how sure you are about this shift'),
      }),
    )
    .describe("Only the given person's shifts. Each part of a split shift is its own entry."),
});
export type ModelRoster = z.infer<typeof modelRosterSchema>;
export const modelRosterJsonSchema = geminiJsonSchema(modelRosterSchema);

// ---------- POST /api/ai/posting ----------

/** Pasted text or a link (exactly one). Text length is checked by the handler (413). */
export const postingRequestSchema: z.ZodType<PostingRequest | { url: string }> = z.union([
  z.object({ text: z.string().refine((t) => t.trim() !== '') }).strict(),
  z.object({ url: z.string().min(1).max(2_000) }).strict(),
]);

/** What we ask Gemini to return. Code converts the deadline and decides the warnings. */
export const modelPostingSchema = z.object({
  company: z.string().describe('Hiring company as written. Empty string if not stated.'),
  role: z.string().describe('Job title as written. Empty string if not stated.'),
  deadline_local: z
    .string()
    .nullable()
    .describe(
      'Application deadline as written: "YYYY-MM-DDTHH:mm" (24-hour) when a time is given, "YYYY-MM-DD" when only a date is given, null when there is no deadline.',
    ),
  deadline_zone: z
    .string()
    .nullable()
    .describe('IANA time zone of the deadline if the posting states one (e.g. "America/Toronto"), otherwise null.'),
});
export type ModelPosting = z.infer<typeof modelPostingSchema>;
export const modelPostingJsonSchema = geminiJsonSchema(modelPostingSchema);

// ---------- POST /api/ai/draft ----------

export const draftRequestSchema: z.ZodType<DraftRequest> = z.object({
  kind: z.enum(['manager_shift_change', 'application_follow_up']),
  context: z
    .record(z.string().max(40), z.string().max(300))
    .refine((c) => Object.keys(c).length <= 10),
});

const modelDraftShape = z.object({
  subject: z.string().describe('Email subject line. Empty string when the message has no subject.'),
  body: z.string().describe('The message body as plain text with line breaks. No markdown.'),
  wellbeing: z.boolean().describe('true only if the data suggests the student is in severe distress or danger.'),
});
/** Empty or overlong drafts don't count (they're retried once, then the template is used). */
export const modelDraftSchema = modelDraftShape.refine((d) => d.body.trim() !== '' && d.body.length <= 1_500);
export type ModelDraft = z.infer<typeof modelDraftSchema>;
export const modelDraftJsonSchema = geminiJsonSchema(modelDraftShape);

// ---------- POST /api/ai/interview/questions + /score ----------

export const interviewQuestionsRequestSchema: z.ZodType<InterviewQuestionsRequest> = z.object({
  role: z.string().trim().min(1).max(100),
  company: z.string().trim().max(100).optional(),
  count: z.number().int().min(1).max(10),
});

const modelQuestionsShape = z.object({
  questions: z.array(z.string()).describe('Interview questions, one per item, in the order to ask them.'),
});
export const modelQuestionsSchema = modelQuestionsShape.refine((q) => q.questions.some((x) => x.trim() !== ''));
export const modelQuestionsJsonSchema = geminiJsonSchema(modelQuestionsShape);

export const interviewScoreRequestSchema: z.ZodType<InterviewScoreRequest> = z.object({
  role: z.string().trim().min(1).max(100),
  question: z.string().trim().min(1).max(500),
  answer: z.string().trim().min(1).max(5_000),
});

/** Feedback must never comment on the student's chances of getting the job (checked in code). */
export const CHANCES_COMMENT =
  /\b(chances?|likel(y|ihood) (to|of) (be|get|land)|hire you|get hired|be hired|(get|land|secure|win) (the|an|this) (job|offer|role|position))\b/i;

const rubric = (what: string) => z.number().int().min(1).max(5).describe(`${what}, 1 (weak) to 5 (strong)`);
const modelScoreShape = z.object({
  structure: rubric('STAR structure: situation, task, action, result'),
  specificity: rubric('Specific details, numbers and the student’s own actions'),
  relevance: rubric('How well the answer addresses the question for this role'),
  clarity: rubric('Clear, concise, easy to follow'),
  rewrite: z.string().describe('One concrete suggestion to improve the answer, ideally a rewritten sentence.'),
  wellbeing: z.boolean().describe('true only if the answer suggests the student is in severe distress or danger.'),
});
export const modelScoreSchema = modelScoreShape.refine(
  (s) => s.rewrite.trim() !== '' && s.rewrite.length <= 600 && !CHANCES_COMMENT.test(s.rewrite),
);
export type ModelScore = z.infer<typeof modelScoreSchema>;
export const modelScoreJsonSchema = geminiJsonSchema(modelScoreShape);
