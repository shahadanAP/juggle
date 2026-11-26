// Syllabus extraction: the prompt, and the code that turns raw model output into an
// ExtractedSyllabus. Dates, the weight sum and every warning are decided here, not by the model.
import { DateTime } from 'luxon';
import type { ExtractedSyllabus } from '../../../src/types/index.js';
import { SYLLABUS_WARNINGS } from './messages.js';
import type { ModelSyllabus } from './schemas.js';

/** Syllabus dates and times are Calgary local time. */
export const SYLLABUS_ZONE = 'America/Edmonton';
/** A date with no time means end of day (same convention as seed/syllabi labels). */
export const DEFAULT_DUE_TIME = '23:59';
export const MAX_PDF_BYTES = 3 * 1024 * 1024;
export const MAX_TEXT_CHARS = 100_000;
/** Rows below this confidence are highlighted for the student to check. */
export const LOW_CONFIDENCE = 0.8;

export function syllabusInstructions(termHint: string | undefined): string {
  const year = termHint
    ? `If the document leaves out the year, use the term: ${termHint}.`
    : "If the document leaves out the year and you can't tell it from the document, give your best guess and a confidence below 0.8.";
  return `TASK: Read the course syllabus and return the course details and every graded item as JSON.

Rules:
- Only include items that appear in the syllabus. Never invent items, dates or weights.
- One row per graded item. Numbered items (Assignment 1, 2, 3) each get their own row and date.
- due_local is Calgary local time exactly as written: "YYYY-MM-DDTHH:mm" (24-hour) when a time is given, "YYYY-MM-DD" when only a date is given. ${year}
- If the date is "TBA", "TBD", or set by the Registrar (e.g. the final exam), set tba to true and due_local to null.
- If an item has no single fixed date (ongoing, weekly, participation), set due_local to null and tba to false.
- weight_pct is the percent of the final grade. Copy it; don't adjust weights to make them add up.
- confidence is how sure you are about the row. Use below 0.8 when the text is ambiguous or hard to read.
- class_meetings are the regular weekly lectures, labs and tutorials, with 24-hour HH:mm times.`;
}

/**
 * 'YYYY-MM-DD' or 'YYYY-MM-DDTHH:mm' local time → UTC ISO; null when it can't be read.
 * Offsets come from the runtime's tz database (Alberta stays on UTC-6 from Nov 2026).
 */
export function localDueToUtc(dueLocal: string, zone: string = SYLLABUS_ZONE): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{1,2}:\d{2}))?$/.exec(dueLocal.trim());
  if (!m) return null;
  const time = normaliseHHMM(m[2] ?? DEFAULT_DUE_TIME);
  if (!time) return null;
  const dt = DateTime.fromISO(`${m[1]}T${time}`, { zone });
  if (!dt.isValid) return null;
  return dt.toUTC().toISO({ suppressMilliseconds: true });
}

/** '9:30' → '09:30'; null for anything that isn't a valid 24-hour time. */
export function normaliseHHMM(value: string): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}

export function toExtractedSyllabus(raw: ModelSyllabus): ExtractedSyllabus {
  const warnings: string[] = [];

  const class_meetings: ExtractedSyllabus['class_meetings'] = [];
  for (const m of raw.class_meetings) {
    const start = normaliseHHMM(m.start);
    const end = normaliseHHMM(m.end);
    if (start && end) class_meetings.push({ day: m.day, start, end, recurrence: m.recurrence });
    else warnings.push(SYLLABUS_WARNINGS.badMeeting(m.day));
  }

  const deliverables: ExtractedSyllabus['deliverables'] = raw.deliverables.map((d) => {
    const title = d.title.trim();
    let confidence = d.confidence;
    if (d.tba) {
      warnings.push(SYLLABUS_WARNINGS.tba(title));
      return { title, type: d.type, due: null, status: 'TBA', weight_pct: d.weight_pct, confidence };
    }
    const due = d.due_local === null ? null : localDueToUtc(d.due_local);
    if (d.due_local !== null && due === null) {
      warnings.push(SYLLABUS_WARNINGS.unreadableDate(title));
      confidence = Math.min(confidence, 0.5); // make sure the confirm table highlights it
    } else if (confidence < LOW_CONFIDENCE) {
      warnings.push(SYLLABUS_WARNINGS.lowConfidence(title));
    }
    return { title, type: d.type, due, weight_pct: d.weight_pct, confidence };
  });

  if (deliverables.length === 0) warnings.push(SYLLABUS_WARNINGS.noDeliverables);

  const weights_sum_pct = Math.round(deliverables.reduce((s, d) => s + d.weight_pct, 0) * 10) / 10;
  if (deliverables.length > 0 && Math.abs(weights_sum_pct - 100) > 0.5) {
    warnings.push(SYLLABUS_WARNINGS.weightsSum(weights_sum_pct));
  }

  return {
    course_code: raw.course_code.trim(),
    course_name: raw.course_name.trim(),
    credits: raw.credits,
    class_meetings,
    deliverables,
    weights_sum_pct,
    warnings,
  };
}
