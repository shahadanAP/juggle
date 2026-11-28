// Reads a short typed (or spoken) sentence like "dentist tomorrow at 3pm for an hour" or "shift Saturday
// 10 to 4" into the same change the "Something came up" form makes. Plain rules, no AI, so it only
// understands a few ways of saying it and says so when it doesn't. The student still reviews the form.
import { DateTime } from 'luxon';
import type { ChangeEvent, ISODate } from '../types/index.js';
import { addDays, instantAt, toIso } from './time.js';

export interface PhraseContext {
  today: ISODate;
  zone: string;
  /** The student's jobs, so "work at Cafe" can name one. */
  jobs?: string[];
}

export type Phrase = { ok: true; change: ChangeEvent; summary: string } | { ok: false; reason: string };

const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

/** Minutes after midnight for a clock phrase like "3pm", "3:30 pm", "15:00", "noon"; `meridiem` fills a missing am/pm. */
function clock(h: string, m: string | undefined, ap: string | undefined, fallbackAp?: string): number | null {
  let hour = Number(h);
  const minute = m ? Number(m) : 0;
  if (hour > 24 || minute > 59) return null;
  const mer = (ap ?? fallbackAp)?.toLowerCase();
  if (mer === 'pm' && hour < 12) hour += 12;
  if (mer === 'am' && hour === 12) hour = 0;
  if (hour === 24) hour = 0;
  return hour * 60 + minute;
}

function dateFrom(text: string, ctx: PhraseContext): { date: ISODate; rest: string } | null {
  let rest = text;
  const take = (re: RegExp) => {
    const m = re.exec(rest);
    if (m) rest = rest.replace(m[0], ' ');
    return m;
  };
  if (take(/\bday after tomorrow\b/)) return { date: addDays(ctx.today, 2), rest };
  if (take(/\btomorrow\b/)) return { date: addDays(ctx.today, 1), rest };
  if (take(/\b(today|tonight|this evening)\b/)) return { date: ctx.today, rest };
  const wd = take(new RegExp(`\\b(?:(next|this|on)\\s+)?(${WEEKDAYS.join('|')}|${WEEKDAYS.map((d) => d.slice(0, 3)).join('|')})\\b`));
  if (wd) {
    const want = WEEKDAYS.findIndex((d) => d.startsWith(wd[2].slice(0, 3))) + 1;
    const now = DateTime.fromISO(ctx.today).weekday;
    let ahead = (want - now + 7) % 7;
    if (ahead === 0 && wd[1] !== 'this') ahead = 7;
    return { date: addDays(ctx.today, ahead), rest };
  }
  const md = take(new RegExp(`\\b(?:on\\s+)?(${MONTHS.join('|')})[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`)) ?? null;
  const dm = md ? null : take(new RegExp(`\\b(?:on\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTHS.join('|')})[a-z]*\\b`));
  const hit = md ? { month: md[1], day: md[2] } : dm ? { month: dm[2], day: dm[1] } : null;
  if (hit) {
    const month = MONTHS.indexOf(hit.month) + 1;
    const year = Number(ctx.today.slice(0, 4));
    let date = DateTime.fromObject({ year, month, day: Number(hit.day) });
    if (!date.isValid) return null;
    if (date.toISODate()! < ctx.today) date = date.plus({ years: 1 });
    return { date: date.toISODate()!, rest };
  }
  return { date: ctx.today, rest };
}

/** Turns a sentence into a change, or says why it can't. */
export function readPhrase(text: string, ctx: PhraseContext): Phrase {
  const raw = text.trim().replace(/\s+/g, ' ');
  if (raw.length < 3) return { ok: false, reason: 'Type or say what to add, like “Dentist tomorrow at 3pm”.' };
  const lower = raw.toLowerCase().replace(/[.,!]+$/g, '');
  if (/\b(move|reschedule|postpone|skip|cancel|delete|remove|swap)\b/.test(lower)) {
    return { ok: false, reason: 'I can add an event or a shift for now. To move or remove something, tap it in your week.' };
  }
  const isShift = /\b(shift|work|working|manager)\b/.test(lower);
  const when = dateFrom(lower, ctx);
  if (!when) return { ok: false, reason: 'I couldn’t read that date. Try “tomorrow”, “Friday” or “Oct 29”.' };
  let rest = when.rest;

  // Times: a range ("2 to 4pm", "10-4", "from 9am until noon") or one start ("at 3pm").
  let start: number | null = null;
  let end: number | null = null;
  const range = /\b(?:from\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:-|–|to|until|till)\s*(\d{1,2}|noon|midnight)(?::(\d{2}))?\s*(am|pm)?\b/.exec(rest);
  if (range) {
    const endWord = range[4];
    const endMin = endWord === 'noon' ? 720 : endWord === 'midnight' ? 1440 : clock(endWord, range[5], range[6]);
    // "10 to 4" with no am/pm: the end is later than the start, so take pm for it when needed
    let s = clock(range[1], range[2], range[3] ?? range[6]);
    let e = endMin;
    if (s !== null && e !== null && !range[6] && !range[3] && e <= s) e += 12 * 60;
    if (s !== null && e !== null && e <= s) s = null;
    start = s;
    end = e;
    if (start !== null) rest = rest.replace(range[0], ' ');
  }
  if (start === null) {
    const at = /\b(?:at|@|from|starting)?\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b|\b(?:at|@)\s*(\d{1,2})(?::(\d{2}))?\b|\b(\d{1,2}):(\d{2})\b|\b(noon|midnight)\b/.exec(rest);
    if (at) {
      start = at[8] === 'noon' ? 720 : at[8] === 'midnight' ? 0 : at[1] ? clock(at[1], at[2], at[3]) : at[4] ? clock(at[4], at[5], undefined, Number(at[4]) >= 1 && Number(at[4]) <= 7 ? 'pm' : undefined) : clock(at[6], at[7], undefined);
      rest = rest.replace(at[0], ' ');
    }
  }
  if (start === null) {
    start = /\bmorning\b/.test(rest) ? 9 * 60 : /\bafternoon\b/.test(rest) ? 14 * 60 : /\b(evening|tonight)\b/.test(lower) ? 18 * 60 : null;
  }
  if (start === null) return { ok: false, reason: 'What time? Try adding “at 3pm” or “from 2 to 4”.' };

  if (end === null) {
    const dur = /\bfor\s+(?:(an?|\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m))\b/.exec(rest);
    if (dur) {
      const n = dur[1].startsWith('a') ? 1 : Number(dur[1]);
      end = start + Math.round(/^h/.test(dur[2]) ? n * 60 : n);
      rest = rest.replace(dur[0], ' ');
    } else end = start + (isShift ? 240 : 60);
  }
  if (end > 1440) return { ok: false, reason: 'That runs past midnight. Split it into two, or shorten it.' };

  const clean = (s: string) =>
    s
      .replace(/\b(please|add|put|schedule|book|set up|create|i have|i've got|i got|i'm|i am|there is|there's|a|an|the|my|on|at|for|in|to|from|this|next|morning|afternoon|evening|tonight|am|pm)\b/g, ' ')
      .replace(/\d+(?::\d+)?/g, ' ')
      .replace(/[^\p{L}\p{N}' &-]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const titleText = clean(rest);
  const date = when.date;
  const stamp = (min: number) => toIso(instantAt(date, hhmm(min % 1440) as `${number}:${number}`, ctx.zone) + (min >= 1440 ? 86_400_000 : 0));
  let h = 0;
  for (const ch of `${lower}|${date}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const label = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  if (isShift) {
    const job = ctx.jobs?.find((j) => lower.includes(j.toLowerCase())) ?? ctx.jobs?.[0] ?? (titleText.replace(/\b(shift|work|working|manager)\b/g, '').trim() || 'Work');
    return {
      ok: true,
      summary: `Shift at ${job}, ${date}, ${label(start)} to ${label(end)}`,
      change: { type: 'add_shift', shift: { id: `shift-p${h.toString(36)}`, jobLabel: job, offCampus: true, start: stamp(start), end: stamp(end), confirmed: true } },
    };
  }
  const title = titleText ? titleText.charAt(0).toUpperCase() + titleText.slice(1) : 'Event';
  return {
    ok: true,
    summary: `${title}, ${date}, ${label(start)} to ${label(end)}`,
    change: { type: 'add_event', event: { id: `event-p${h.toString(36)}`, title, start: stamp(start), end: stamp(end) } },
  };
}
