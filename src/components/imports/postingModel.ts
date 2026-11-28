/** Job posting import: the editable confirm form and how it becomes an ApplicationTask. Pure. */
import { DateTime } from 'luxon';
import type { ExtractedPosting } from '../../lib/api';
import { localToUtcIso, toLocalDate, todayIso } from '../../lib/format';
import type { ApplicationTask, ISODate, PlannerInput } from '../../types';
import { isValidDate, isValidTime, newKey } from '../onboarding/model';
import { normaliseWebUrl } from './links';

export type PostingSource = 'paste' | 'url' | 'manual';

/** Rolling postings (no deadline) are planned this many days out. */
export const ROLLING_DAYS = 21;
export const DEFAULT_HOURS = 2.5;

export interface PostingDraft {
  id: string;
  source: PostingSource;
  company: string;
  role: string;
  deadlineDate: string; // local 'YYYY-MM-DD'
  deadlineTime: string; // local 'HH:mm'
  hours: string;
  url: string;
  /** True when the posting had no deadline and the date is Juggle's suggestion. */
  rolling: boolean;
  warnings: string[];
}

/** Today + 21 days, the date used when a posting has no deadline. */
export function rollingDate(tz: string, today: ISODate = todayIso(tz)): ISODate {
  return DateTime.fromISO(today).plus({ days: ROLLING_DAYS }).toISODate() ?? today;
}

export function blankPosting(url = ''): PostingDraft {
  return {
    id: newKey('posting'),
    source: 'manual',
    company: '',
    role: '',
    deadlineDate: '',
    deadlineTime: '23:59',
    hours: String(DEFAULT_HOURS),
    url,
    rolling: false,
    warnings: [],
  };
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** Fills the confirm form from what was read (the deadline is shown in the student's time zone). */
export function draftFromPosting(x: ExtractedPosting, source: PostingSource, url: string, tz: string, today?: ISODate): PostingDraft {
  const due = x.deadline ? DateTime.fromISO(x.deadline, { zone: 'utc' }).setZone(tz) : null;
  const valid = !!due && due.isValid;
  const hours = Number(x.hours);
  return {
    ...blankPosting(url),
    source,
    company: text(x.company),
    role: text(x.role),
    deadlineDate: valid ? (due.toISODate() ?? '') : rollingDate(tz, today),
    deadlineTime: valid ? due.toFormat('HH:mm') : '23:59',
    hours: String(Number.isFinite(hours) && hours > 0 ? hours : DEFAULT_HOURS),
    rolling: !valid,
    warnings: Array.isArray(x.warnings) ? x.warnings.filter((w) => typeof w === 'string') : [],
  };
}

/** Problems that stop Confirm, by field. */
export function postingErrors(d: PostingDraft): Partial<Record<'company' | 'role' | 'deadlineDate' | 'deadlineTime' | 'hours' | 'url', string>> {
  const errors: ReturnType<typeof postingErrors> = {};
  if (!d.company.trim()) errors.company = 'Add the company.';
  if (!d.role.trim()) errors.role = 'Add the role, e.g. Summer analyst.';
  if (!isValidDate(d.deadlineDate)) errors.deadlineDate = 'Pick the deadline.';
  if (d.deadlineTime && !isValidTime(d.deadlineTime)) errors.deadlineTime = 'Enter a time, or leave it blank for 11:59 pm.';
  const hours = Number(d.hours);
  if (d.hours.trim() === '' || !Number.isFinite(hours) || hours < 0.5 || hours > 40) errors.hours = 'Enter hours between 0.5 and 40.';
  if (d.url.trim() && !normaliseWebUrl(d.url)) errors.url = 'Enter a web link, or leave it blank.';
  return errors;
}

/** The application to add. Call only without errors. */
export function applicationFromDraft(d: PostingDraft, tz: string): ApplicationTask {
  const app: ApplicationTask = {
    id: d.id,
    company: d.company.trim(),
    role: d.role.trim(),
    deadline: localToUtcIso(d.deadlineDate, d.deadlineTime || '23:59', tz),
    hours: Number(d.hours),
    stage: 'researching',
    submittedAt: null,
    source: d.source,
  };
  const url = normaliseWebUrl(d.url);
  if (url) app.url = url;
  if (d.rolling) app.notes = `Rolling deadline: planned ${ROLLING_DAYS} days out.`;
  return app;
}

/**
 * An application already in the plan for the same company that looks like the same job: the same
 * role, one role inside the other ("Business Analyst Intern" and "Summer 2027 Business Analyst
 * Intern"), or the same deadline day.
 */
export function sameApplication(
  input: PlannerInput,
  company: string,
  role: string,
  deadlineDate?: string,
  tz?: string,
): ApplicationTask | null {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  const c = norm(company);
  const r = norm(role);
  if (!c || !r) return null;
  return (
    input.applications.find((a) => {
      if (norm(a.company) !== c) return false;
      const ar = norm(a.role);
      if (ar && (ar === r || ar.includes(r) || r.includes(ar))) return true;
      return !!deadlineDate && !!a.deadline && toLocalDate(a.deadline, tz) === deadlineDate;
    }) ?? null
  );
}
