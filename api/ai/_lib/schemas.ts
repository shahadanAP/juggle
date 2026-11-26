// zod schemas for api/ai request bodies and for raw model output.
// Request schemas are typed against src/types so they can't drift from the shared contract.
import { z } from 'zod';
import type { DeliverableType, ExplainRequest, SyllabusRequest, Weekday } from '../../../src/types/index.js';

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

/** The same schema as plain JSON Schema for Gemini's `responseJsonSchema`. */
export const modelSyllabusJsonSchema = stripUnsupported(z.toJSONSchema(modelSyllabusSchema)) as Record<string, unknown>;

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
