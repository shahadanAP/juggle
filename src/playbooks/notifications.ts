// Task 5 (FR-08): which emails go out today. Code decides; api/integrations sends.
import { DateTime } from 'luxon';
import type { ISODate, PlannedNotification, PlannerInput, WeekLoad } from '../types/index.js';
import { fmtHours, tzOf } from './time.js';

const CRUNCH_LEAD_DAYS = 14;
const DEADLINE_LEAD_DAYS = 3;
const MISSED_CHECKINS_FOR_NUDGE = 2;

/** Order inside the daily digest: crunch first. */
const ORDER: PlannedNotification['kind'][] = ['crunch', 'deadline_soon', 'weekly_review', 'checkin_nudge'];

/**
 * Splits a sent key into its parts. A digest's key joins its parts with ',' (see below), and the
 * nightly job logs that one key, so we check every part against what was already sent.
 */
function sentParts(sentKeys: string[]): Set<string> {
  return new Set(sentKeys.flatMap((k) => k.split(',')).map((k) => k.trim()).filter(Boolean));
}

/**
 * The notification(s) to send today, at most one: when several are due they are merged into one
 * digest (crunch first). The digest's `key` is every part's key joined with ',', so logging it
 * marks all of them as sent. Returns [] when nothing is due or email is off.
 */
export function planNotifications(args: {
  input: PlannerInput;
  prevWeeks: WeekLoad[];
  weeks: WeekLoad[];
  today: ISODate;
  sentKeys: string[];
  lastCheckins: ISODate[];
}): PlannedNotification[] {
  const { input, prevWeeks, weeks, today, sentKeys, lastCheckins } = args;
  const prefs = input.profile.notifications;
  if (!prefs?.email) return [];
  const tz = tzOf(input);
  const day = DateTime.fromISO(today, { zone: tz }).startOf('day');
  if (!day.isValid) return [];
  const sent = sentParts(sentKeys);
  const due: PlannedNotification[] = [];
  const add = (n: PlannedNotification) => {
    if (!sent.has(n.key) && !due.some((d) => d.key === n.key)) due.push(n);
  };

  // Crunch: newly red, and at least 14 days away.
  if (prefs.crunch) {
    const wasRed = new Set(prevWeeks.filter((w) => w.status === 'red').map((w) => w.weekStart));
    const earliest = day.plus({ days: CRUNCH_LEAD_DAYS });
    for (const w of [...weeks].sort((a, b) => a.weekStart.localeCompare(b.weekStart))) {
      if (w.status !== 'red' || wasRed.has(w.weekStart)) continue;
      const start = DateTime.fromISO(w.weekStart, { zone: tz });
      if (!start.isValid || start < earliest) continue;
      const items = w.topItems.length ? ` The big items are ${w.topItems.slice(0, 3).join(', ')}.` : '';
      add({
        kind: 'crunch',
        key: `crunch:${w.weekStart}`,
        subject: `Heads-up: week ${w.weekNumber} looks overloaded (${fmtHours(w.demandH)} h needed, ${fmtHours(w.capacityH)} h free)`,
        body:
          `Week ${w.weekNumber} (${start.toFormat('LLL d', { locale: 'en-US' })}) needs about ${fmtHours(w.demandH)} h of work ` +
          `and has about ${fmtHours(w.capacityH)} h free.${items} Starting a little earlier gives you room. ` +
          `Open Crunch Radar to see suggested fixes.`,
      });
    }
  }

  // Deadline soon: a graded item due exactly 3 days from today.
  if (prefs.deadlines) {
    const target = day.plus({ days: DEADLINE_LEAD_DAYS }).toISODate();
    for (const c of input.courses) {
      for (const d of c.deliverables) {
        if (!d.due || d.status !== 'scheduled' || !(d.weightPct > 0)) continue;
        const dueAt = DateTime.fromISO(d.due).setZone(tz);
        if (!dueAt.isValid || dueAt.toISODate() !== target) continue;
        const when = dueAt.toFormat("ccc, LLL d 'at' h:mm a", { locale: 'en-US' });
        add({
          kind: 'deadline_soon',
          key: `deadline:${d.id}`,
          subject: `Coming up: ${c.code} ${d.title} is due ${dueAt.toFormat('ccc, LLL d', { locale: 'en-US' })}`,
          body: `${c.code} ${d.title} (${fmtHours(d.weightPct)}%) is due ${when}. Your plan for the next few days shows the prep time for it.`,
        });
      }
    }
    // The day the student chose to apply by (before the posting's deadline), on that morning.
    for (const a of input.applications ?? []) {
      if (a.stage !== 'researching' || a.submittedAt || a.applyBy !== today) continue;
      const dueAt = DateTime.fromISO(a.deadline).setZone(tz);
      if (!dueAt.isValid || dueAt.toISODate()! <= today) continue;
      const company = a.company.trim();
      if (!company || company.toUpperCase() === 'TBD') continue;
      const role = a.role.trim() ? ` (${a.role.trim()})` : '';
      const send = a.materials?.length ? ` You'll need: ${a.materials.join(', ')}.` : '';
      add({
        kind: 'deadline_soon',
        key: `apply:${a.id}:${today}`,
        subject: `Today: apply to ${company}`,
        body:
          `You planned to send your ${company}${role} application today, ahead of the ${dueAt.toFormat('LLL d', { locale: 'en-US' })} deadline.${send} ` +
          'Postings often fill early. Once it is sent, move it to Applied in Juggle.',
      });
    }
  }

  // Weekly review: Sundays only, for the week ending today.
  if (prefs.weeklyReview && day.weekday === 7) {
    const weekStart = day.minus({ days: 6 }).toISODate();
    add({
      kind: 'weekly_review',
      key: `review:${weekStart}`,
      subject: 'Your Sunday review is ready',
      body: 'Take two minutes to mark what got done this week. Juggle uses it to plan next week more accurately.',
    });
  }

  // Check-in nudge: after 2 missed check-ins in a row, once per streak.
  const nudge = nudgeDate(input, day, lastCheckins, tz);
  if (nudge) {
    add({
      kind: 'checkin_nudge',
      key: `nudge:${nudge}`,
      subject: 'A quick check-in when you have a minute',
      body:
        "You haven't checked in for a couple of days, and that's fine. A quick check-in lets Juggle carry " +
        'unfinished work forward so nothing gets lost.',
    });
  }

  return mergeDigest(due);
}

/** The first missed day of the current streak, when the last 2 days were both missed. */
function nudgeDate(input: PlannerInput, day: DateTime, lastCheckins: ISODate[], tz: string): ISODate | null {
  const termStart = DateTime.fromISO(input.semesterStart, { zone: tz }).startOf('day');
  const termEnd = DateTime.fromISO(input.semesterEnd, { zone: tz }).startOf('day');
  if (!termStart.isValid || day < termStart || (termEnd.isValid && day > termEnd.plus({ days: MISSED_CHECKINS_FOR_NUDGE }))) {
    return null;
  }
  const before = lastCheckins
    .map((d) => DateTime.fromISO(d, { zone: tz }).startOf('day'))
    .filter((d) => d.isValid && d < day)
    .sort((a, b) => b.toMillis() - a.toMillis());
  const firstMissed = before.length ? before[0].plus({ days: 1 }) : termStart;
  const streakStart = firstMissed < termStart ? termStart : firstMissed;
  // Missed days are the full days from streakStart up to yesterday.
  const missed = Math.round(day.diff(streakStart, 'days').days);
  return missed >= MISSED_CHECKINS_FOR_NUDGE ? streakStart.toISODate() : null;
}

function mergeDigest(items: PlannedNotification[]): PlannedNotification[] {
  if (items.length <= 1) return items;
  const sorted = [...items].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  const [first, ...rest] = sorted;
  return [
    {
      kind: first.kind,
      key: sorted.map((n) => n.key).join(','),
      subject: `${first.subject} (+${rest.length} more)`,
      body: sorted.map((n) => `${n.subject}\n${n.body}`).join('\n\n'),
    },
  ];
}
