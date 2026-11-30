// Roster photo reading (FR-04): only the student's own row, never anyone else's. Code turns the
// model's weekdays into dates inside the requested week and decides every warning.
import { DateTime } from 'luxon';
import type { ExtractedRoster, RosterRequest, Weekday } from '../../../src/types/index.js';
import { generateStructured, pdfHasMorePages } from './gemini.js';
import { asData, GUARDRAILS } from './guardrails.js';
import { HttpError } from './http.js';
import { checkImage } from './images.js';
import { MESSAGES, ROSTER_WARNINGS } from './messages.js';
import { modelRosterJsonSchema, modelRosterSchema, type ModelRoster } from './schemas.js';
import { normaliseHHMM } from './time.js';

const DAY_OFFSET: Record<Weekday, number> = { MON: 0, TUE: 1, WED: 2, THU: 3, FRI: 4, SAT: 5, SUN: 6 };
/** Shifts below this confidence get a "Check" warning. */
export const LOW_CONFIDENCE = 0.8;
/** A roster PDF longer than this isn't one week's schedule (each page costs 560 input tokens). */
export const MAX_ROSTER_PDF_PAGES = 10;
/** About 9 times a real answer with its thinking (463 tokens); only stops a runaway answer. */
export const ROSTER_MAX_OUTPUT_TOKENS = 4_096;

export const ROSTER_INSTRUCTIONS = `TASK: Read one person's work shifts from the attached roster (a photo, screenshot, printout or PDF) and return them as JSON.

Rules:
- The person's name is inside the <data> tags. Read only the row or entries for that exact person. Ignore everyone else, including people with similar names (e.g. "Priya M." when the name is "Priya K.").
- If the name isn't on the roster, set name_found to false and return no shifts. Never guess from another person's row.
- A personal schedule that shows no names at all (one person's own shifts) belongs to that person: set name_found and name_exact to true and read every shift.
- A schedule covering several weeks: return each weekday's usual shift once, from the first full week shown.
- day is the weekday the shift starts on.
- Convert every time to 24-hour HH:mm: "5p" is 17:00, "9:30a" is 09:30, "12a" is 00:00.
- A shift past midnight (e.g. 22:00-02:00) is one entry on the day it starts.
- A split shift (two separate times on one day) is two entries.
- Days off, "OFF", blank cells and vacation are not shifts.
- confidence is how sure you are about each shift. Use below 0.8 when the image is blurry, cut off or ambiguous.`;

/** Turns the model's answer into ExtractedRoster: real dates in the week, clean times, warnings. */
export function toExtractedRoster(raw: ModelRoster, req: Pick<RosterRequest, 'weekStart' | 'rosterName'>): ExtractedRoster {
  if (!raw.name_found) return { shifts: [], warnings: [ROSTER_WARNINGS.nameNotFound(req.rosterName.trim())] };

  const monday = DateTime.fromISO(req.weekStart);
  const warnings: string[] = [];
  if (!raw.name_exact) warnings.push(ROSTER_WARNINGS.nameNotExact);

  const shifts: ExtractedRoster['shifts'] = [];
  for (const s of raw.shifts) {
    const day = monday.plus({ days: DAY_OFFSET[s.day] });
    const label = day.setLocale('en-US').toFormat('ccc');
    const start = normaliseHHMM(s.start);
    const end = normaliseHHMM(s.end);
    if (!start || !end || start === end) {
      warnings.push(ROSTER_WARNINGS.badShift(label));
      continue;
    }
    if (s.confidence < LOW_CONFIDENCE) warnings.push(ROSTER_WARNINGS.lowConfidence(label, start, end));
    shifts.push({ date: day.toISODate() ?? req.weekStart, start, end, confidence: s.confidence });
  }
  shifts.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  return { shifts, warnings };
}

/** Checks the image, then reads the student's row with Gemini. Used by the endpoint and the eval. */
export async function readRoster(req: RosterRequest, signal: AbortSignal): Promise<ExtractedRoster> {
  checkImage(req.imageBase64, req.mimeType);
  const file = { inlineData: { mimeType: req.mimeType, data: req.imageBase64 } };
  if (req.mimeType === 'application/pdf' && (await pdfHasMorePages(file, MAX_ROSTER_PDF_PAGES, signal))) {
    throw new HttpError(422, MESSAGES.rosterPdfTooLong);
  }
  const raw = await generateStructured({
    scope: 'roster',
    system: `${GUARDRAILS}\n\n${ROSTER_INSTRUCTIONS}`,
    parts: [
      { text: `The person whose shifts to read:\n${asData('data', req.rosterName.trim())}` },
      file,
    ],
    schema: modelRosterSchema,
    jsonSchema: modelRosterJsonSchema,
    signal,
    maxOutputTokens: ROSTER_MAX_OUTPUT_TOKENS,
  });
  if (!raw) throw new HttpError(422, MESSAGES.rosterUnreadable);
  return toExtractedRoster(raw, req);
}
