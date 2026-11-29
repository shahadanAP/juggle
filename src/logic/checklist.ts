// A "before you submit" checklist for one assignment, built from the text of its description.
// Plain rules, no AI: it picks out the lines that ask for something (a length, a format, a file, a
// citation style) and adds the checks every submission needs. Saved with the plan input under
// `checklists`, by deliverable id. Kept in src/logic for now: a proposal for src/types once agreed.
import type { PlannerInput } from '../types/index.js';

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export type Checklists = Record<string, ChecklistItem[]>;
export type PlannerInputWithChecklists = PlannerInput & { checklists?: Checklists };

/** Words that turn a sentence into something the student has to do or meet. */
const ASKS =
  /\b(must|should|need(?:s)? to|required?|please|include|submit|upload|attach|hand in|label|cite|reference|format|double[- ]spaced|font|margin|title page|appendix|word|page|slide|minutes?|limit|maximum|minimum|at least|no more than|pdf|docx?|zip|file|name|apa|mla|chicago|ieee|rubric|group|individual|late)\b/i;

/** What every submission needs, whatever the description says. */
const ALWAYS = ['Read it through once more and fix typos', 'Check your name and student ID are on it', 'Check you have the right file attached'];

const clean = (line: string) =>
  line
    .replace(/^[\s>*•·\-–—\d.)(]+/, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Sentences and bullet lines of a description, trimmed. */
function pieces(text: string): string[] {
  return text
    .split(/\r?\n+/)
    .flatMap((line) => (line.length > 140 ? line.split(/(?<=[.!?;])\s+/) : [line]))
    .map(clean)
    .filter((s) => s.length >= 8 && s.length <= 200);
}

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/[.;:]+$/, '');

/** The items for a description: its own requirements first, then the standard checks. At most 14. */
export function checklistFromText(text: string): ChecklistItem[] {
  const seen = new Set<string>();
  const own = pieces(text)
    .filter((s) => ASKS.test(s))
    .map(sentence)
    .filter((s) => {
      const key = s.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 10);
  return [...own, ...ALWAYS.filter((a) => !seen.has(a.toLowerCase()))]
    .slice(0, 14)
    .map((t, i) => ({ id: `c${i + 1}`, text: t, done: false }));
}

export const checklistOf = (input: PlannerInput, deliverableId: string): ChecklistItem[] | undefined =>
  (input as PlannerInputWithChecklists).checklists?.[deliverableId];

/** A copy of the input with this assignment's checklist replaced (or removed, when `items` is empty). */
export function withChecklist(input: PlannerInput, deliverableId: string, items: ChecklistItem[]): PlannerInput {
  const { [deliverableId]: _old, ...rest } = (input as PlannerInputWithChecklists).checklists ?? {};
  const next: PlannerInputWithChecklists = { ...input, checklists: items.length > 0 ? { ...rest, [deliverableId]: items } : rest };
  return next;
}

export const checklistProgress = (items: ChecklistItem[]) => ({ done: items.filter((i) => i.done).length, total: items.length });
