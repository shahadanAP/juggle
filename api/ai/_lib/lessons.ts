// POST /api/ai/lessons: names the topics of each lecture PDF and suggests one way to study it.
// Only the title and a short excerpt are sent; code has already set the level and hours.
import { z } from 'zod';
import type { LessonNotesRequest, LessonNotesResponse } from '../../../src/types/index.js';
import { geminiJsonSchema } from './schemas.js';

export const MAX_LESSONS = 6;
export const MAX_EXCERPT = 2_600;
const MAX_TOPICS = 5;
const MAX_TOPIC_CHARS = 60;
const MAX_APPROACH_CHARS = 220;

export const lessonNotesRequestSchema: z.ZodType<LessonNotesRequest> = z
  .object({
    courseCode: z.string().max(40),
    lessons: z
      .array(z.object({ key: z.string().min(1).max(80), title: z.string().min(1).max(200), excerpt: z.string().max(MAX_EXCERPT) }).strict())
      .min(1)
      .max(MAX_LESSONS),
  })
  .strict();

const modelShape = z.object({
  lessons: z.array(
    z.object({
      key: z.string().describe('The key of the lesson, copied exactly.'),
      topics: z.array(z.string()).describe('2 to 5 main topics, each a short noun phrase under 6 words, in the order they appear.'),
      approach: z.string().describe('One sentence under 30 words on how to study this lesson well, specific to its content.'),
    }),
  ),
});
export const modelLessonsSchema = modelShape;
export type ModelLessons = z.infer<typeof modelShape>;
export const modelLessonsJsonSchema = geminiJsonSchema(modelShape);

export const LESSONS_INSTRUCTIONS = `Task: for each lecture or reading below, name its main topics and suggest one way to study it.
- Topics: 2 to 5 short noun phrases from the text, like "Put-call parity" or "Supply shocks". No numbering.
- Approach: one plain sentence, specific to the content, e.g. "Work each pricing example by hand before checking the slide."
- Don't rate difficulty or estimate time; Juggle's code does that.
- If the excerpt is empty or unreadable, use topics from the title only and a general approach.
- Copy each lesson's key exactly. Answer as JSON only.`;

export function lessonLines(req: LessonNotesRequest): string {
  return [`Course: ${req.courseCode || 'unknown'}`, ...req.lessons.map((l) => `\n### key: ${l.key}\nTitle: ${l.title}\nExcerpt:\n${l.excerpt || '(no text)'}`)].join('\n');
}

const clean = (s: string, max: number) => s.replace(/\s+/g, ' ').trim().slice(0, max);

/** Keeps only lessons that were asked about, with short, tidy topics. */
export function toLessonNotes(raw: ModelLessons | null, req: LessonNotesRequest): LessonNotesResponse {
  const byKey = new Map((raw?.lessons ?? []).map((l) => [l.key, l]));
  return {
    lessons: req.lessons.map(({ key }) => {
      const got = byKey.get(key);
      const topics = [...new Set((got?.topics ?? []).map((t) => clean(t, MAX_TOPIC_CHARS).replace(/^[-•\d.)\s]+/, '')).filter(Boolean))].slice(0, MAX_TOPICS);
      const approach = got ? clean(got.approach, MAX_APPROACH_CHARS) : '';
      return { key, topics, approach: approach || null };
    }),
  };
}
