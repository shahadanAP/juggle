// Internship pipeline board (FR-12): moving cards between stages and spotting follow-ups.
import { DateTime } from 'luxon';
import type { ApplicationTask, ISODate, ISODateTime, PipelineStage } from '../types/index.js';

/** Days after sending an application before a follow-up is suggested. */
export const FOLLOW_UP_AFTER_DAYS = 7;

/** A note counts as a follow-up when it mentions one ("Followed up", "follow-up sent", "follow up"). */
const FOLLOW_UP_NOTE = /follow(ed)?[\s-]?up/i;

/**
 * Moves an application to `stage`. Moving to `applied` records when it was sent (kept if already
 * set) and clears its remaining plan hours, since the scheduler stops planning sent applications.
 */
export function moveStage(app: ApplicationTask, stage: PipelineStage, now: ISODateTime): ApplicationTask {
  if (stage !== 'applied') return { ...app, stage };
  return { ...app, stage, submittedAt: app.submittedAt ?? now, hours: 0 };
}

/**
 * Applications still at `applied`, sent at least 7 days before `today` (by calendar day, in UTC),
 * with no follow-up noted yet. Oldest first.
 */
export function followUpsDue(apps: ApplicationTask[], today: ISODate): ApplicationTask[] {
  const cutoff = DateTime.fromISO(today, { zone: 'utc' }).minus({ days: FOLLOW_UP_AFTER_DAYS - 1 }).startOf('day');
  if (!cutoff.isValid) return [];
  return apps
    .filter((a) => {
      if (a.stage !== 'applied' || !a.submittedAt) return false;
      if (FOLLOW_UP_NOTE.test(a.notes ?? '')) return false;
      const sent = DateTime.fromISO(a.submittedAt, { zone: 'utc' });
      return sent.isValid && sent < cutoff;
    })
    .sort((a, b) => (a.submittedAt ?? '').localeCompare(b.submittedAt ?? ''));
}
