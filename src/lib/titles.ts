/**
 * Are two graded items the same thing? Instructors write "Assignment Four", "A4: Budget" and
 * "Assignment #4" for one item, and "Quiz 1" and "Quiz 10" for two. Shared by the outline reader,
 * D2L's due dates and D2L's marks. Pure, no imports (the API uses it too).
 */
const ALIAS: Record<string, string> = { hw: 'homework', asg: 'assignment', asgn: 'assignment', assn: 'assignment', assgn: 'assignment', pset: 'problem set' };
const NUMBER: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, i: 1, ii: 2, iii: 3, iv: 4 };
/** Words that don't tell two items apart. */
const FILLER = new Set(['exam', 'examination', 'grade', 'mark', 'score', 'result', 'the', 'of', 'a', 'an', 'and', 'for', 'in', 'on', 'no', 'number', 'total', 'due', 'is', 'available', 'ends']);

function singular(w: string): string {
  if (w.endsWith('zzes')) return w.slice(0, -3);
  return w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('sis') ? w.slice(0, -1) : w;
}

export interface Title {
  words: Set<string>;
  /** The first number in it ("Quiz 3" and "Quiz Three" → 3), or null. */
  number: number | null;
  plural: boolean;
}

/** `code` is the course code, left out of the title when it's in there. */
export function readTitle(title: string, code = ''): Title {
  const words = new Set<string>();
  let number: number | null = null;
  let plural = false;
  const codeParts = code.trim().split(/[\s-]+/).filter(Boolean).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const bare = codeParts.length > 0 ? title.replace(new RegExp(codeParts.join('[\\s-]*'), 'i'), ' ') : title;
  const text = bare
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\bmid term\b/g, 'midterm')
    .replace(/([a-z])(\d)/g, '$1 $2');
  for (const raw of text.split(' ')) {
    if (!raw) continue;
    const n = /^\d+$/.test(raw) ? Number(raw) : Object.hasOwn(NUMBER, raw) ? NUMBER[raw] : null;
    if (n !== null) {
      number ??= n;
      continue;
    }
    for (const w of (Object.hasOwn(ALIAS, raw) ? ALIAS[raw] : raw).split(' ')) {
      const one = singular(w);
      if (FILLER.has(one)) continue;
      if (one !== w) plural = true;
      words.add(one);
    }
  }
  return { words, number, plural };
}

const likeness = (x: Title, y: Title): number => {
  if (x.number !== y.number || x.words.size === 0 || y.words.size === 0) return 0;
  const shared = [...x.words].filter((w) => y.words.has(w)).length;
  return shared / (x.words.size + y.words.size - shared);
};

/** How alike two titles are, 0 to 1. Different numbers ("Quiz 1", "Quiz 2") are never alike. */
export function titleLikeness(a: string, b: string, code = ''): number {
  // "Quiz 1: Chapters 1-3" is "Quiz 1". Only when the part before is numbered: "Project - Report" and
  // "Project - Presentation" are not the same thing.
  const head = (t: string) => {
    const h = t.split(/:|\s[-–—]\s|\(/)[0];
    return readTitle(h, code).number !== null ? h : t;
  };
  return Math.max(likeness(readTitle(a, code), readTitle(b, code)), likeness(readTitle(head(a), code), readTitle(head(b), code)) * 0.95);
}

/** Alike enough to be the same item. */
export const ALIKE = 0.6;

/** `one` ("Quiz 3") is a numbered member of `group` ("Quizzes", "Group Work Reports"). */
export function inGroup(one: Title, group: Title): boolean {
  return one.number !== null && group.number === null && one.words.size > 0 && one.words.size === group.words.size && [...one.words].every((w) => group.words.has(w));
}
