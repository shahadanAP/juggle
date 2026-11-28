// Rebalance explanation (FR-07): the prompt (built from the change + diff only) and the code that
// checks the model's text before the student sees it.
import { DateTime } from 'luxon';
import type { ExplainRequest } from '../../../src/types/index.js';
import { asData } from './guardrails.js';
import { describeChange, PROTECTED_UNTOUCHED } from './template.js';

/** ExplainRequest has no profile, so times are shown in Juggle's default zone. */
export const EXPLAIN_ZONE = 'America/Edmonton';
export const MAX_SENTENCES = 3;
/** Keep the prompt small: list at most this many blocks per section. */
const MAX_LISTED = 10;

function when(iso: string): string {
  const dt = DateTime.fromISO(iso, { zone: 'utc' });
  return dt.isValid ? dt.setZone(EXPLAIN_ZONE).setLocale('en-US').toFormat('ccc LLL d, h:mm a') : 'another time';
}

function listed<T>(items: T[], line: (item: T) => string, noun: string): string[] {
  const out = items.slice(0, MAX_LISTED).map(line);
  if (items.length > MAX_LISTED) out.push(`- ...and ${items.length - MAX_LISTED} more ${noun}`);
  return out;
}

/** True when the rebalance didn't move, add or remove any block. */
export function nothingMoved(req: ExplainRequest): boolean {
  const { diff } = req;
  return diff.moved.length === 0 && diff.added.length === 0 && diff.removed.length === 0;
}

export function buildExplainPrompt(req: ExplainRequest): string {
  const { diff } = req;
  const facts = [
    `What the student did: ${describeChange(req.change)}`,
    ...(nothingMoved(req) ? ['- No study blocks were moved, added or removed.'] : []),
    ...listed(diff.moved, (m) => `- Moved "${m.title}" from ${when(m.from.start)} to ${when(m.to.start)}`, 'moved blocks'),
    ...listed(diff.added, (b) => `- Added "${b.title}" at ${when(b.start)}`, 'added blocks'),
    ...listed(diff.removed, (b) => `- Removed "${b.title}" (was ${when(b.start)})`, 'removed blocks'),
    `Protected time touched: ${diff.protectedTouched ? 'yes' : 'no'}`,
    ...[...req.goals]
      .sort((a, b) => a.priority - b.priority)
      .slice(0, 5)
      .map((g) => `- Goal (priority ${g.priority}): ${g.title}`),
  ];
  const lastSentence = diff.protectedTouched
    ? 'say some protected time was affected and ask them to check the changes'
    : 'say their protected time was untouched';
  return `Explain this change to the student's study plan in at most ${MAX_SENTENCES} short sentences of plain text.
- Say what changed, which blocks Juggle moved, added or removed, and why (to make room or keep deadlines realistic). Mention a goal only if it clearly fits.
- If no blocks were moved, added or removed, say plainly that nothing else in their plan had to move. Never say blocks were moved or adjusted when they weren't.
- In the last sentence, ${lastSentence}.
- Use only the facts in <data>. Times there are already the student's local time.
- No lists, markdown, greetings or questions. Don't mention grades or job chances.

${asData('data', facts.join('\n'))}`;
}

const CLAIMS_UNTOUCHED = /\b(untouched|unaffected|not (been )?(affected|touched|changed|moved))\b/i;
/** Wording that says the plan was rearranged; wrong when the diff is empty. */
const CLAIMS_CHANGES = /\b(rearrang\w*|adjust\w*|reschedul\w*|reshuffl\w*|shifted (your|the|some)|moved (your|the|some|a|an|\d))\b/i;

/**
 * Cleans the model's text and enforces the rules. Returns null when it can't be used (the caller
 * then uses the template): empty text, claiming protected time is fine when it was touched, or
 * claiming blocks moved when none did.
 * Longer answers are cut to 3 sentences; if protected time isn't mentioned, code adds that sentence.
 */
export function finalizeExplanation(raw: string, req: ExplainRequest): string | null {
  const text = raw.replace(/[*#`]/g, '').replace(/\s+/g, ' ').trim();
  if (text === '') return null;
  // Seen on Nov 28, 2026: "Juggle adjusted your study blocks" next to a diff that moved nothing.
  if (nothingMoved(req) && CLAIMS_CHANGES.test(text)) return null;
  const sentences = text.split(/(?<=[.!?])\s+/).filter((s) => s !== '');
  const kept = sentences.slice(0, MAX_SENTENCES);
  const mentionsProtected = /protected/i.test(kept.join(' '));

  if (req.diff.protectedTouched) {
    if (!mentionsProtected || CLAIMS_UNTOUCHED.test(kept.join(' '))) return null;
    return kept.join(' ');
  }
  if (mentionsProtected) return kept.join(' ');
  return [...sentences.slice(0, MAX_SENTENCES - 1), PROTECTED_UNTOUCHED].join(' ');
}
