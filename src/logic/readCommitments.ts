// Turns "I work Mon, Wed and Thu 9 to 8, and must attend a meeting Monday 6-8pm" into a list the
// student checks before anything is planned. Two readers feed it: these fixed rules, and the AI. Both
// go through the same check, so nothing is used unless the student's own words say it.
import { DateTime } from 'luxon';
import type { HHMM, ISODate, ISODateTime, Weekday } from '../types/index.js';
import type { Activity, ActivityCategory, Firmness } from './commitments.js';
import { addDays, instantAt, instantMs, plusDays, toIso } from './time.js';

export interface CommitmentDraft {
  /** The student's words this came from. */
  quote: string;
  title: string;
  category: ActivityCategory;
  /** Repeats on these weekdays… */
  days: Weekday[];
  /** …or happens on these dates. */
  dates: ISODate[];
  start: HHMM;
  end: HHMM;
  level: Firmness;
  inPerson: boolean;
}

/** Something that sounded like a commitment but can't be planned yet, and what to ask about it. */
export interface Unread {
  quote: string;
  question: string;
}

export interface ReadResult {
  items: CommitmentDraft[];
  unread: Unread[];
}

const MAX_ITEMS = 20;
const WEEK: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const DAY = '(?:mon|tue(?:s)?|wed(?:nes)?|thu(?:r|rs)?|fri|sat(?:ur)?|sun)(?:day)?s?';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = `(?:${MONTHS.join('|')})[a-z]*\\.?`;

const dayIndex = (word: string) => WEEK.findIndex((d) => d.toLowerCase() === word.slice(0, 3));
/** Words worth correcting when mistyped, because a plan depends on them. */
const KEY_WORDS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'tomorrow', 'meeting', 'attend', 'mandatory', 'appointment'];

/** Letters added, dropped, changed or swapped to get from one word to the other. */
function typos(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
    }
  }
  return rows[a.length][b.length];
}

/**
 * "mondary" → "monday", "attedn" → "attend". A correctly spelled word is never changed; the closest
 * one wins; only the longest words (and "tomorrow") may have two slips.
 */
function spelled(word: string): string {
  if (word.length < 5 || KEY_WORDS.includes(word)) return word;
  const close = KEY_WORDS.map((k) => ({ k, slips: typos(word, k) })).filter(({ k, slips }) => slips <= (k.length >= 9 || k === 'tomorrow' ? 2 : 1));
  return close.sort((a, b) => a.slips - b.slips)[0]?.k ?? word;
}

const tidy = (text: string) =>
  text
    .toLowerCase()
    .replace(/[a-z]+/g, spelled)
    .replace(/[’‘]/g, "'")
    .replace(/\b([ap])\.m\.?/g, '$1m')
    .replace(/\s+/g, ' ')
    .replace(/ ([,.;!?])/g, '$1')
    .trim();

/** The weekdays and dates a piece of text names. */
export function daysIn(text: string, today: ISODate): { days: Weekday[]; dates: ISODate[] } {
  let rest = tidy(text);
  const days = new Set<number>();
  const dates = new Set<ISODate>();
  const take = (re: RegExp, found: (m: RegExpExecArray) => void) => {
    for (let m = re.exec(rest); m; m = re.exec(rest)) {
      found(m);
      rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`;
    }
  };
  const run = (from: number, to: number) => {
    for (let i = from; ; i = (i + 1) % 7) {
      days.add(i);
      if (i === to) break;
    }
  };
  take(/\bday after tomorrow\b/, () => dates.add(addDays(today, 2)));
  take(/\btomorrow\b/, () => dates.add(addDays(today, 1)));
  take(/\b(?:today|tonight|this evening)\b/, () => dates.add(today));
  take(/\b(?:every ?day|daily|each day|all week)\b/, () => run(0, 6));
  take(/\bweek ?days?\b/, () => run(0, 4));
  take(/\bweekends?\b/, () => run(5, 6));
  take(new RegExp(`\\b(${DAY})\\s*(?:-|–|to|through|thru|until)\\s*(${DAY})\\b`), (m) => run(dayIndex(m[1]), dayIndex(m[2])));
  take(new RegExp(`\\b(${DAY})\\b`), (m) => days.add(dayIndex(m[1])));
  const dated = (month: string, day: string) => {
    const year = Number(today.slice(0, 4));
    let date = DateTime.fromObject({ year, month: MONTHS.indexOf(month.slice(0, 3)) + 1, day: Number(day) });
    if (!date.isValid) return;
    if (date.toISODate()! < today) date = date.plus({ years: 1 });
    dates.add(date.toISODate()!);
  };
  take(new RegExp(`\\b(${MONTH})\\s*(\\d{1,2})(?:st|nd|rd|th)?\\b`), (m) => dated(m[1], m[2]));
  take(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH})(?![a-z])`), (m) => dated(m[2], m[1]));
  return { days: [...days].sort((a, b) => a - b).map((i) => WEEK[i]), dates: [...dates].sort() };
}

const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (min: number) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;
const CLOCK = '(\\d{1,2}(?::\\d{2})?\\s*(?:am|pm)?|noon|midnight)';
const RANGE = new RegExp(`(?<![\\d:])(?:from\\s+|between\\s+)?${CLOCK}\\s*(?:-|–|to|until|till|and)\\s*${CLOCK}(?![\\d:])`, 'g');

function minutes(word: string, fallback?: string): { min: number; ap: string | undefined } | null {
  if (word === 'noon') return { min: 720, ap: 'pm' };
  if (word === 'midnight') return { min: 1440, ap: 'am' };
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/.exec(word);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2] ?? 0);
  const ap = m[3] ?? fallback;
  if (hour > 24 || minute > 59 || (m[3] && hour > 12)) return null;
  if (ap === 'pm' && hour < 12) hour += 12;
  if (ap === 'am' && hour === 12) hour = 0;
  return { min: hour * 60 + minute, ap: m[3] };
}

/** "9 to 8" is 9 am to 8 pm; "6-8pm" is the evening. */
function timeRange(a: string, b: string): { start: number; end: number } | null {
  const end = minutes(b);
  if (!end) return null;
  let start = minutes(a);
  if (!start) return null;
  if (!start.ap && end.ap === 'pm') {
    const late = minutes(a, 'pm')!;
    if (late.min < end.min) start = late;
  }
  let endMin = end.min;
  if (endMin <= start.min && !end.ap && endMin + 720 <= 1440) endMin += 720;
  // With no am or pm at all, nobody means the small hours: "1 to 5" is the afternoon.
  if (!start.ap && !end.ap && !a.includes(':') && start.min < 7 * 60 && endMin <= 12 * 60) return { start: start.min + 720, end: endMin + 720 };
  return endMin > start.min ? { start: start.min, end: endMin } : null;
}

const NUMBER_WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const LENGTH = /\b(half an? hour|\d+(?:\.\d+)?|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s*(hours?|hrs?|h|minutes?|mins?)?\b(?:\s+and\s+a\s+half)?/g;
/** A start: a time with am/pm, or a bare one after "from", "at" or "starting". */
const STARTS = new RegExp(`(?:\\b(?:from|at|after|starting(?:\\s+(?:at|from))?|beginning(?:\\s+at)?|start(?:s|ing)?\\s+at)\\s+${CLOCK})|(?<![\\d:])(\\d{1,2}(?::\\d{2})?\\s*(?:am|pm)|noon)(?![\\d:])`);

/** How long something lasts, in minutes, when the words give a length ("10 hours", "an hour and a half"). */
function lengthIn(clause: string): number | null {
  for (const m of clause.matchAll(LENGTH)) {
    if (m[1].startsWith('half')) return 30;
    if (!m[2]) continue;
    const n = NUMBER_WORDS[m[1]] ?? Number(m[1]);
    if (!Number.isFinite(n) || n <= 0) continue;
    const mins = /^h/.test(m[2]) ? n * 60 : n;
    return Math.round(mins + (/and a half/.test(m[0]) ? 30 : 0));
  }
  return null;
}

/** "10 hours from 8 am", "8am for 2 hours": a start and a length make a range. */
function lengthRange(clause: string): { start: number; end: number } | null {
  const long = lengthIn(clause);
  if (!long || long > 24 * 60) return null;
  const m = STARTS.exec(clause);
  const word = (m?.[1] ?? m?.[2])?.replace(/\s+/g, '');
  const at = word ? minutes(word) : null;
  if (!at) return null;
  // A bare small hour is the afternoon ("from 6 for 2 hours"), as with ranges.
  const start = !at.ap && at.min < 7 * 60 ? at.min + 720 : at.min;
  return { start, end: start + long };
}

const rangesIn = (clause: string) => {
  const said = [...clause.matchAll(RANGE)].flatMap((m) => timeRange(m[1].replace(/\s+/g, ''), m[2].replace(/\s+/g, '')) ?? []);
  if (said.length) return said;
  const long = lengthRange(clause);
  return long ? [long] : [];
};

const KINDS: [RegExp, ActivityCategory, string][] = [
  [/\b(work(?:ing|s)?|shifts?|job)\b/, 'work', 'Work'],
  [/\bmeet(?:ing)?s?\b/, 'custom', 'Meeting'],
  [/\binterview/, 'custom', 'Interview'],
  [/\b(doctor|dentist|clinic|appointment|therapy)\b/, 'health', 'Appointment'],
  [/\b(gym|workout|run|swim|practice|training)\b/, 'exercise', 'Gym'],
  [/\b(family|parents|mom|dad)\b/, 'family', 'Family'],
  [/\b(friends?|party|dinner|movie|date)\b/, 'social', 'Friends'],
  [/\b(club|society|volunteer(?:ing)?)\b/, 'club', 'Club'],
  [/\b(errands?|grocer(?:y|ies)|shopping|bank|laundry)\b/, 'errand', 'Errand'],
];
/** "Work on the report" and "homework" are study, not a shift; "work on Monday" is a shift. */
const STUDY_WORK = /\b(?:homework|coursework|work on (?!(?:mon|tue|wed|thu|fri|sat|sun|week|today|tomorrow)))/g;
const kindOf = (clause: string) => {
  const text = clause.replace(/\bwork(?:ing)? ?out\b/g, 'workout').replace(STUDY_WORK, ' ');
  return KINDS.find(([re]) => re.test(text));
};

const MUST = /\b(mandatory|compulsory|must|required|can(?:'?t| ?not) miss|have to (?:attend|be)|need to attend|non[- ]negotiable|can(?:'?t| ?not) (?:be )?(?:adjust(?:ed)?|mov(?:e|ed)|chang(?:e|ed)|skip(?:ped)?|shift(?:ed)?)|not (?:flexible|adjustable|movable)|fixed)\b/;
const OPTIONAL = /\b(would like|i'?d like|want to|wanna|maybe|might|optional|if possible|if i can|hoping to)\b/;
const NEED = /\b(need to|have to|has to|got to|gotta|supposed to|scheduled)\b/;

/** What the student's own words say about how firm it is, or null when they don't say. */
export function statedLevel(clause: string): Firmness | null {
  const text = tidy(clause);
  return MUST.test(text) ? 'must' : OPTIONAL.test(text) ? 'optional' : NEED.test(text) ? 'need' : null;
}

const ONLINE = /\b(online|zoom|virtual(?:ly)?|teams|remote(?:ly)?|google meet|phone call|from home)\b/;

/** How firm something of this kind is when the student doesn't say. */
export const defaultLevel = (category: ActivityCategory): Firmness => (category === 'social' || category === 'exercise' || category === 'errand' ? 'optional' : 'need');

const levelFor = (clause: string, category: ActivityCategory): Firmness => statedLevel(clause) ?? defaultLevel(category);

/** Whatever one message says about a commitment, complete or not. */
export interface Slots {
  days: Weekday[];
  dates: ISODate[];
  start?: HHMM;
  end?: HHMM;
  category?: ActivityCategory;
  title?: string;
  level?: Firmness;
  online: boolean;
}

const ONE_TIME = /(?<![\d:])(\d{1,2}(?::\d{2})?\s*(?:am|pm)|noon|midnight)(?![\d:])/;
const END_CUE = /\b(?:ends?|ending|finish(?:es|ing)?|until|till|done)\b[^\d]*$/;

/** The end a lone time means after a start: "8" after 6 pm is 8 pm. Null when it can't be one. */
export function endFrom(start: HHMM, said: string): HHMM | null {
  const word = /(\d{1,2}(?::\d{2})?\s*(?:am|pm)?|noon|midnight)/.exec(tidy(said))?.[1];
  const range = word ? timeRange(start, word.replace(/\s+/g, '')) : null;
  return range ? hhmm(range.end) : null;
}

export function slotsIn(text: string, today: ISODate): Slots {
  const said = tidy(text);
  const kind = kindOf(said);
  const slots: Slots = { ...daysIn(said, today), category: kind?.[1], title: kind?.[2], level: statedLevel(said) ?? undefined, online: ONLINE.test(said) };
  const range = rangesIn(said)[0];
  if (range) return { ...slots, start: hhmm(range.start), end: hhmm(range.end) };
  const one = ONE_TIME.exec(said);
  if (!one) return slots;
  const at = minutes(one[1].replace(/\s+/g, ''));
  if (!at) return slots;
  return END_CUE.test(said.slice(0, one.index)) ? { ...slots, end: hhmm(at.min) } : { ...slots, start: hhmm(at.min) };
}

/** One clause for each thing: split at sentence ends and "but"/"also", and between two time ranges. */
function clausesOf(text: string): string[] {
  const joined = text.replace(/([^.!?;\n])\s*\n+\s*/g, '$1 ');
  return tidy(joined)
    .split(/[.;!?]+(?:\s|$)|\n|\bbut\b|\balso\b|\bhowever\b|\bplus\b|\band (?=(?:i|it|then|there)\b)/)
    .flatMap((clause) => {
      const ranges = [...clause.matchAll(RANGE)];
      const parts: string[] = [];
      let from = 0;
      for (const range of ranges.slice(0, -1)) {
        const after = range.index + range[0].length;
        const next = /,| and /.exec(clause.slice(after));
        if (!next) continue;
        parts.push(clause.slice(from, after + next.index));
        from = after + next.index + next[0].length;
      }
      return [...parts, clause.slice(from)];
    })
    .map((c) => c.replace(/^[\s,]+|[\s,]+$/g, ''))
    .filter(Boolean);
}

/** The rules reader. */
export function readCommitments(text: string, today: ISODate): ReadResult {
  const items: CommitmentDraft[] = [];
  const unread: Unread[] = [];
  for (const quote of clausesOf(text)) {
    const when = daysIn(quote, today);
    const hasDay = when.days.length + when.dates.length > 0;
    const ranges = rangesIn(quote);
    const kind = kindOf(quote);
    if (!kind && !(hasDay && ranges.length)) continue;
    const name = kind?.[2].toLowerCase() ?? 'this';
    if (ranges.length === 0) {
      if (hasDay) unread.push({ quote, question: `What time does ${name === 'this' ? 'this' : `the ${name}`} start and end?` });
      continue;
    }
    if (!hasDay) {
      unread.push({ quote, question: `Which day is ${name === 'this' ? 'this' : `the ${name}`}?` });
      continue;
    }
    const category = kind?.[1] ?? 'custom';
    for (const r of ranges) {
      items.push({ quote, title: kind?.[2] ?? 'Commitment', category, ...when, start: hhmm(r.start), end: hhmm(r.end), level: levelFor(quote, category), inPerson: !ONLINE.test(quote) });
    }
  }
  return { items: items.slice(0, MAX_ITEMS), unread };
}

const minutesOfHhmm = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/** True when the words really give this time: as a range, or with both clock numbers in them. */
function saysTime(quote: string, start: HHMM, end: HHMM): boolean {
  if (rangesIn(quote).some((r) => hhmm(r.start) === start && hhmm(r.end) === end)) return true;
  const says = (t: HHMM) => {
    const [h, m] = [Number(t.slice(0, 2)), Number(t.slice(3))];
    if (m === 0 && ((h === 12 && /\bnoon\b/.test(quote)) || (h === 0 && /\bmidnight\b/.test(quote)))) return true;
    const hours = [...new Set([h, h % 12 || 12])].join('|');
    return new RegExp(`(?<![\\d:])0?(?:${hours})${m ? `:${pad(m)}` : '(?::00)?'}(?![\\d:])`).test(quote);
  };
  if (says(start) && says(end)) return true;
  // "at 2 for an hour", "6pm for 90 minutes"
  const span = /\bfor (an?|\d+(?:\.\d+)?) ?(hours?|hrs?|h|minutes?|mins?)\b/.exec(quote);
  if (!span || !says(start)) return false;
  const amount = span[1].startsWith('a') ? 1 : Number(span[1]);
  const minutesLong = /^h/.test(span[2]) ? amount * 60 : amount;
  return minutesOfHhmm(end) - minutesOfHhmm(start) === Math.round(minutesLong);
}

const firstOf = (a: CommitmentDraft, b: CommitmentDraft) => a.days.some((d) => b.days.includes(d)) || a.dates.some((d) => b.dates.includes(d));
const sameTime = (a: CommitmentDraft, b: CommitmentDraft) => a.start < b.end && b.start < a.end;

/**
 * Checks the AI's list against what the student typed. A line is used only when its quote is in their
 * words and those words give its days and times; how firm it is follows their wording when they said.
 * Anything the rules found that the AI left out is added back.
 */
export function groundDrafts(text: string, drafts: CommitmentDraft[], today: ISODate): ReadResult {
  const whole = tidy(text);
  const items: CommitmentDraft[] = [];
  const unread: Unread[] = [];
  for (const raw of drafts.slice(0, MAX_ITEMS)) {
    const quote = tidy(raw.quote);
    const said = daysIn(quote, today);
    // A date is fine when it is the next time a weekday the student named comes round; it is then
    // the same as the weekday, so only the weekday is kept.
    const nextOf = (date: ISODate) => {
      const ahead = DateTime.fromISO(date).diff(DateTime.fromISO(today), 'days').days;
      return ahead >= 0 && ahead < 7 && said.days.includes(WEEK[DateTime.fromISO(date).weekday - 1]);
    };
    // "today" or "tomorrow" written by the model as a weekday is the same day.
    const named = new Set(said.dates.map((date) => WEEK[DateTime.fromISO(date).weekday - 1]));
    const dayAsDate = raw.days.filter((day) => named.has(day) && !said.days.includes(day));
    const d = {
      ...raw,
      days: raw.days.filter((day) => !dayAsDate.includes(day)),
      dates: [...new Set([...raw.dates.filter((date) => said.dates.includes(date) || !nextOf(date)), ...said.dates.filter((date) => dayAsDate.includes(WEEK[DateTime.fromISO(date).weekday - 1]))])].sort(),
    };
    const grounded =
      quote.length > 0 &&
      whole.includes(quote) &&
      d.days.length + d.dates.length > 0 &&
      d.days.every((day) => said.days.includes(day)) &&
      d.dates.every((date) => said.dates.includes(date)) &&
      /^([01]\d|2[0-3]):[0-5]\d$/.test(d.start) &&
      /^([01]\d|2[0-3]):[0-5]\d$/.test(d.end) &&
      (d.end === '00:00' || minutesOfHhmm(d.end) > minutesOfHhmm(d.start)) &&
      saysTime(quote, d.start, d.end);
    if (grounded) {
      // Firmness and place come from the part of the words about this thing, not the whole sentence.
      const own = clausesOf(quote).find((c) => rangesIn(c).some((r) => hhmm(r.start) === d.start && hhmm(r.end) === d.end)) ?? quote;
      // A short quote ("meeting monday 6 to 8") loses "I must attend"; the sentence it came from keeps it.
      const around = clausesOf(text).find((c) => c.includes(own));
      const level = statedLevel(own) ?? (around ? statedLevel(around) : null) ?? defaultLevel(d.category);
      items.push({ ...d, quote, title: d.title.trim().slice(0, 60) || 'Commitment', level, inPerson: !ONLINE.test(around ?? own) });
    }
    else unread.push({ quote: quote || d.title, question: 'I couldn’t match this to your words. Add it by hand if it is right.' });
  }
  const rules = readCommitments(text, today);
  // The AI has it when it lists the same days at the same time, or the same kind of thing then.
  const covers = (i: CommitmentDraft, r: CommitmentDraft) => firstOf(i, r) && ((i.start === r.start && i.end === r.end) || (i.category === r.category && sameTime(i, r)));
  const missed = rules.items.filter((r) => !items.some((i) => covers(i, r)));
  const asked = rules.unread.filter((u) => !items.some((i) => u.quote.includes(i.quote) || i.quote.includes(u.quote)));
  return { items: [...items, ...missed], unread: [...unread, ...asked] };
}

/** Each thing on each of its days from now until `days` ahead. */
export function draftsToActivities(drafts: CommitmentDraft[], now: ISODateTime, days: number, zone: string, travelMin = 30): Activity[] {
  const nowMs = instantMs(now);
  const until = plusDays(nowMs, days, zone);
  const today = DateTime.fromMillis(nowMs, { zone }).toISODate()!;
  return drafts.flatMap((d, i) => {
    const repeating = Array.from({ length: days + 1 }, (_, n) => addDays(today, n)).filter((date) => d.days.includes(WEEK[DateTime.fromISO(date).weekday - 1]));
    const dates = [...new Set([...repeating, ...d.dates])].sort();
    return dates.flatMap((date): Activity[] => {
      const start = instantAt(date, d.start, zone);
      const end = instantAt(d.end <= d.start ? addDays(date, 1) : date, d.end, zone);
      if (end <= nowMs || start > until) return [];
      // Work travel is already part of the plan's day; other things need time to get there.
      const travel = d.inPerson && d.category !== 'work' ? travelMin : 0;
      return [{ id: `said:${i}:${date}:${d.start}`, title: d.title, category: d.category, start: toIso(start), end: toIso(end), level: d.level, travelMin: travel }];
    });
  });
}
