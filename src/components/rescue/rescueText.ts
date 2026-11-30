import { DateTime } from 'luxon';
import { formatHours, formatTimeRange, localToUtcIso } from '../../lib/format';
import { draftsToActivities, type Activity, type ActivityCategory, type Clash, type CommitmentDraft, type Firmness, type Offer, type Rescue, type RescueTask, type Verdict } from '../../logic';
import type { Piece } from '../../logic/commitments';
import type { ISODate, ISODateTime } from '../../types';
import type { IconName } from '../ui';
import type { Move } from './chatModel';

/** Each kind of activity has its word and icon; on this page colour is kept for study and deadlines. */
export const ACTIVITY: Record<ActivityCategory, { label: string; icon: IconName; title: string }> = {
  work: { label: 'Work shift', icon: 'briefcase', title: 'Work shift' },
  social: { label: 'Friends', icon: 'users', title: 'Time with friends' },
  family: { label: 'Family', icon: 'home', title: 'Family time' },
  health: { label: 'Health', icon: 'heart', title: 'Appointment' },
  exercise: { label: 'Exercise', icon: 'bolt', title: 'Gym' },
  club: { label: 'Club or event', icon: 'star', title: 'Club meeting' },
  errand: { label: 'Errand', icon: 'check', title: 'Errand' },
  custom: { label: 'Custom', icon: 'sparkle', title: '' },
};

/** An activity as the student types it, in local time. */
export interface ActivityForm {
  id: string;
  title: string;
  category: ActivityCategory;
  date: ISODate;
  start: string;
  end: string;
  level: Firmness;
  inPerson: boolean;
}

export const LEVELS: { level: Firmness; label: string; hint: string }[] = [
  { level: 'must', label: 'Must do', hint: 'Never moved' },
  { level: 'need', label: 'Need to', hint: 'Gives way to a must' },
  { level: 'optional', label: 'Would like', hint: 'Can be skipped' },
];

const TRAVEL_MIN = 30;

export const toActivity = (f: ActivityForm, tz: string): Activity => ({
  id: f.id,
  title: f.title.trim() || ACTIVITY[f.category].label,
  category: f.category,
  start: localToUtcIso(f.date, f.start, tz),
  end: localToUtcIso(f.date, f.end, tz),
  level: f.level,
  // Work travel is already part of the plan's day; other things need time to get there.
  travelMin: f.inPerson && f.category !== 'work' ? TRAVEL_MIN : 0,
});

/** An activity back in the student's local time, ready to edit. */
export const toForm = (a: Activity, inPerson: boolean, tz: string, id: string): ActivityForm => ({
  id,
  title: a.title,
  category: a.category,
  date: at(a.start, tz, 'yyyy-MM-dd'),
  start: at(a.start, tz, 'HH:mm'),
  end: at(a.end, tz, 'HH:mm'),
  level: a.level,
  inPerson,
});

export const VERDICT: Record<Verdict, { word: string; chip: string }> = {
  safe: { word: 'Safe', chip: 'bg-paper-sunk text-ink-soft' },
  tight: { word: 'Tight', chip: 'border border-ink text-ink' },
  short: { word: 'Won’t fit', chip: 'bg-today text-ink' },
};

export const at = (iso: ISODateTime, tz: string, format = 'ccc LLL d, h:mm a') => DateTime.fromISO(iso, { zone: tz }).toFormat(format, { locale: 'en-US' });
export const clock = (iso: ISODateTime, tz: string) => at(iso, tz, 'h:mm a').replace(':00', '').toLowerCase();
export const range = (start: ISODateTime, end: ISODateTime, tz: string) => formatTimeRange(start, end, tz);
export const taskName = (t: RescueTask) => (t.kind === 'study' ? `${t.code} ${t.title}` : t.title);

/** The time between two deadlines, the way you would say it. */
export function gapText(from: ISODateTime, to: ISODateTime): { text: string; close: boolean } {
  const hours = Math.round((Date.parse(to) - Date.parse(from)) / 3_600_000);
  if (hours < 1) return { text: 'same time', close: true };
  if (hours < 48) return { text: `${hours} h later`, close: hours <= 24 };
  return { text: `${Math.round(hours / 24)} days later`, close: false };
}

/** The biggest pile-up: the most deadlines inside two days. */
export function pileUp(tasks: RescueTask[]): string | null {
  const open = tasks.filter((t) => t.needH > 0);
  let best: RescueTask[] = [];
  for (let i = 0; i < open.length; i++) {
    const run = open.slice(i).filter((t) => Date.parse(t.due) - Date.parse(open[i].due) <= 48 * 3_600_000);
    if (run.length > best.length) best = run;
  }
  if (best.length < 2) return null;
  const hours = Math.max(1, Math.round((Date.parse(best.at(-1)!.due) - Date.parse(best[0].due)) / 3_600_000));
  return `${best.length} deadlines land within ${hours} hours of each other`;
}

/** A calm, honest message to ask for more time, ready to paste. */
export const extensionDraft = (t: RescueTask, shortH: number, tz: string) =>
  `Hello Professor,\n\nI’m writing about the ${t.title} for ${t.code}, due ${at(t.due, tz, 'cccc, LLLL d')}. I have planned my available time and I am about ${formatHours(shortH)} short of finishing it properly. Would a short extension be possible? If not, I would be grateful for any advice on what to prioritise.\n\nThank you`;

/** What a clash asks the student to confirm, in one line and one reason. */
export function clashText(c: Clash, tz: string): { title: string; detail: string; swap: string } {
  const day = at(c.give.start, tz, 'cccc');
  const [first, last] = [c.left[0], c.left.at(-1)];
  const title =
    c.action === 'leave_early' ? `${day}: leave ${c.give.title} at ${clock(first.end, tz)}`
    : c.action === 'start_late' ? `${day}: start ${c.give.title} at ${clock(first.start, tz)}`
    : c.action === 'step_out' ? `${day}: step out of ${c.give.title} from ${clock(first.end, tz)} to ${clock(last!.start, tz)}`
    : `${day}: miss ${c.give.title}, ${range(c.give.start, c.give.end, tz)}`;
  const travel = c.keep.travelMin && c.action !== 'miss' ? `, with ${c.keep.travelMin} min to travel` : '';
  const lost = c.give.kind === 'work' ? ` ${formatHours(c.lostH)} of work missed.` : '';
  const why = c.keep.level === 'must' ? `${c.keep.title} is a must` : c.tie && c.left.length ? `You can make both this way: ${c.keep.title}` : c.tie ? `Both are just as firm. This keeps ${c.keep.title}` : `Keeps ${c.keep.title}`;
  return { title, detail: `${why} (${range(c.keep.start, c.keep.end, tz)}${travel}).${lost}`, swap: `Keep ${c.give.title} instead` };
}

/** What using an offered time means. */
export function offerText(o: Offer, tz: string): { title: string; detail: string } {
  const day = at(o.start, tz, 'cccc');
  if (o.kind === 'sleep') return { title: `${day} night: study until ${clock(o.end, tz)}`, detail: 'A short night, still 6 h of sleep' };
  if (o.kind === 'class') return { title: `${day}: skip ${o.label}`, detail: range(o.start, o.end, tz) };
  if (o.kind === 'life') return { title: `${day}: study in ${o.label.toLowerCase()} time`, detail: `${range(o.start, o.end, tz)}; it can be done another day` };
  if (o.kind === 'optional') return { title: `${day}: skip ${o.label}`, detail: range(o.start, o.end, tz) };
  return { title: `${day}: study ${range(o.start, o.end, tz)}`, detail: `Usually: ${o.label}` };
}

/** Everything putting the plan on the calendar changes, one line each. */
export function planLines(result: Rescue, added: number, tz: string): string[] {
  return [
    `${result.plan.sessions.length} study sessions`,
    ...(added ? [`${added} thing${added === 1 ? '' : 's'} you added`] : []),
    ...result.clashes.filter((c) => c.choice).map((c) => clashText(c, tz).title),
    ...result.offers.filter((o) => o.state === 'confirmed').map((o) => offerText(o, tz).title),
    ...result.daysOff.map((d) => `${at(`${d}T12:00:00`, tz, 'cccc')} free of study`),
  ];
}

const clockMs = (iso: ISODateTime) => Date.parse(iso);

/** What is left of something once every suggested way out of its clashes is taken. */
export function suggestedPieces(item: Piece, clashes: Clash[]): Piece[] {
  return clashes.reduce<Piece[]>(
    (pieces, c) =>
      pieces.flatMap((p) =>
        c.left.flatMap((l) => {
          const start = clockMs(l.start) > clockMs(p.start) ? l.start : p.start;
          const end = clockMs(l.end) < clockMs(p.end) ? l.end : p.end;
          return clockMs(end) > clockMs(start) ? [{ start, end }] : [];
        }),
      ),
    [{ start: item.start, end: item.end }],
  );
}

/** "ENTI 333 Final project: Thu 5 – 6:30 pm → Mon 9 – 10:30 am", for each piece of work that moves. */
export function moveLines(moves: Move[], tz: string, most = 5): string[] {
  const when = (pieces: Move['from']) => {
    const shown = pieces.slice(0, 2).map((p) => `${at(p.start, tz, 'ccc')} ${range(p.start, p.end, tz)}`).join(', ');
    return pieces.length > 2 ? `${shown} and ${pieces.length - 2} more` : shown;
  };
  const less = (m: Move) => (m.lessH >= 0.25 ? `${formatHours(m.lessH)} less before it’s due` : '');
  const lines = moves.flatMap((m) => {
    if (m.from.length) return [`${m.title}: ${when(m.from)} → ${m.to.length ? `${when(m.to)}${less(m) ? `; ${less(m)}` : ''}` : less(m) || 'fits in its other sessions'}`];
    if (m.to.length) return [`${m.title}: new time ${when(m.to)}`];
    return less(m) ? [`${m.title}: ${less(m)}`] : [];
  });
  return lines.length > most ? [...lines.slice(0, most), `and ${lines.length - most} more`] : lines;
}

/**
 * The added things with what was just said put in. A new time replaces the old one for the same thing
 * when they overlap. Ids come from the content, so a preview and the real thing match.
 */
export function withDrafts(forms: ActivityForm[], drafts: CommitmentDraft[], now: ISODateTime, days: number, tz: string): { forms: ActivityForm[]; added: ActivityForm[]; replaced: ActivityForm[] } {
  const added = drafts.flatMap((d) => draftsToActivities([d], now, days, tz).map((a) => {
    const form = toForm(a, d.inPerson, tz, '');
    return { ...form, id: `said:${form.category}:${form.date}:${form.start}-${form.end}:${form.title}` };
  }));
  const same = (a: ActivityForm, b: ActivityForm) => a.date === b.date && (a.title === b.title || (a.category === 'work' && b.category === 'work')) && a.start < b.end && b.start < a.end;
  const replaced = forms.filter((f) => added.some((n) => n.id !== f.id && same(f, n)));
  const kept = forms.filter((f) => !replaced.includes(f) && !added.some((n) => n.id === f.id));
  return { forms: [...kept, ...added].sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`)), added, replaced };
}
