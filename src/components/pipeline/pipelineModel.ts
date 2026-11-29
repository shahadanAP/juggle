/** Pure helpers for the pipeline board: stages, sorting, the add/edit form, and follow-up notes. */
import { DateTime } from 'luxon';
import { moveStage } from '../../lib/engine';
import { realCompany } from '../../lib/applications';
import { formatDate, localToUtcIso, toLocalDate } from '../../lib/format';
import type { ApplicationTask, ISODate, ISODateTime, PipelineStage } from '../../types';

export const STAGES: { value: PipelineStage; label: string; empty: string }[] = [
  { value: 'researching', label: 'Researching', empty: 'Postings you plan to apply to.' },
  { value: 'applied', label: 'Applied', empty: 'Applications you have sent.' },
  { value: 'interview', label: 'Interview', empty: 'Applications with an interview.' },
  { value: 'offer', label: 'Offer', empty: 'Offers you have received.' },
  { value: 'rejected', label: 'Rejected', empty: 'Applications that have closed.' },
];

export const STAGE_LABEL: Record<PipelineStage, string> = {
  researching: 'Researching',
  applied: 'Applied',
  interview: 'Interview',
  offer: 'Offer',
  rejected: 'Rejected',
};

const DEFAULT_HOURS = 2.5;

/** Only http(s) links are ever rendered as links. */
export function safeUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url.trim());
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

/** Short name for messages: "ATB Financial, Summer analyst" or just one of them. */
export function appName(app: Pick<ApplicationTask, 'company' | 'role'>): string {
  return [realCompany(app.company), app.role.trim()].filter(Boolean).join(', ') || 'this application';
}

export function appsByStage(apps: ApplicationTask[]): Record<PipelineStage, ApplicationTask[]> {
  const out: Record<PipelineStage, ApplicationTask[]> = { researching: [], applied: [], interview: [], offer: [], rejected: [] };
  for (const a of apps) (out[a.stage] ?? out.researching).push(a);
  for (const s of STAGES) {
    out[s.value].sort((a, b) => (a.deadline || '9').localeCompare(b.deadline || '9') || appName(a).localeCompare(appName(b)));
  }
  return out;
}

/**
 * Moves a card with the playbook's `moveStage`, plus two things around it:
 * - Back to Researching means it hasn't been sent, so the sent date is cleared, otherwise the planner
 *   would keep skipping it.
 * - The student's prep hours are kept (the planner already skips sent applications), so moving back
 *   plans the same time again.
 * - Straight to Interview means it was sent, so it passes through Applied first to free its hours.
 */
export function moveApplication(app: ApplicationTask, stage: PipelineStage, now: ISODateTime): ApplicationTask {
  const from = stage === 'interview' && app.stage === 'researching' && !app.submittedAt ? moveStage(app, 'applied', now) : app;
  const moved = { ...moveStage(from, stage, now), hours: app.hours };
  if (stage !== 'researching') return moved;
  return { ...moved, submittedAt: null, hours: moved.hours > 0 ? moved.hours : DEFAULT_HOURS };
}

// ---------- follow-ups ----------

/**
 * Adds the note that `followUpsDue` looks for. It says both "Followed up" and "follow-up", so either
 * spelling in the playbook's check matches.
 */
export function withFollowUpNote(app: ApplicationTask, today: ISODate, tz: string): ApplicationTask {
  const note = `Followed up ${formatDate(today, tz, { weekday: false, year: true })} (follow-up sent)`;
  return { ...app, notes: app.notes?.trim() ? `${app.notes.trim()}\n${note}` : note };
}

/** The message used when the AI draft is slow or unavailable. */
export function followUpTemplate(app: ApplicationTask, tz: string): { subject: string; body: string } {
  const role = app.role.trim() || 'the role';
  const company = realCompany(app.company) || 'your company';
  const when = app.submittedAt ? ` on ${formatDate(app.submittedAt, tz, { weekday: false })}` : '';
  return {
    subject: `Following up: ${role} application`,
    body: [
      'Hello,',
      '',
      `I applied for ${role} at ${company}${when} and wanted to follow up. I'm still very interested in the role. Please let me know if I can send anything else that would help, or if there is an update on the timeline.`,
      '',
      'Thank you for your time.',
      '',
      'Kind regards,',
      '[Your name]',
    ].join('\n'),
  };
}

// ---------- the add / edit form ----------

export interface AppForm {
  company: string;
  role: string;
  stage: PipelineStage;
  deadline: ISODate;
  hours: string;
  appliedOn: ISODate;
  /** The day the student wants to apply by ('' = any time before the deadline). */
  applyBy: ISODate;
  url: string;
  notes: string;
}

export type AppFormErrors = Partial<Record<keyof AppForm, string>>;

export function blankForm(today: ISODate): AppForm {
  return {
    company: '',
    role: '',
    stage: 'researching',
    // Rolling postings are planned three weeks out.
    deadline: DateTime.fromISO(today).plus({ days: 21 }).toISODate() ?? today,
    hours: String(DEFAULT_HOURS),
    appliedOn: '',
    applyBy: DateTime.fromISO(today).plus({ days: 2 }).toISODate() ?? today,
    url: '',
    notes: '',
  };
}

export function formFromApp(app: ApplicationTask, tz: string): AppForm {
  return {
    company: app.company,
    role: app.role,
    stage: app.stage,
    deadline: app.deadline ? toLocalDate(app.deadline, tz) : '',
    hours: String(app.hours),
    appliedOn: app.submittedAt ? toLocalDate(app.submittedAt, tz) : '',
    applyBy: app.applyBy ?? '',
    url: app.url ?? '',
    notes: app.notes ?? '',
  };
}

const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && DateTime.fromISO(v).isValid;

export function validateForm(form: AppForm, today: ISODate, existing: ApplicationTask | null = null): AppFormErrors {
  const e: AppFormErrors = {};
  if (!form.company.trim()) e.company = 'Add the company name.';
  if (!form.role.trim()) e.role = 'Add the role.';
  if (!isDate(form.deadline)) e.deadline = 'Choose a date. For a rolling posting, about three weeks out works.';
  if (form.stage === 'researching') {
    const h = Number(form.hours);
    if (form.hours.trim() === '' || !Number.isFinite(h) || h < 0.5 || h > 40) e.hours = 'Enter between 0.5 and 40 hours.';
    if (form.applyBy) {
      const unchanged = existing?.applyBy === form.applyBy;
      if (!isDate(form.applyBy)) e.applyBy = 'Choose a day, or clear it.';
      else if (!unchanged && form.applyBy < today) e.applyBy = 'Choose today or a later day.';
      else if (isDate(form.deadline) && form.applyBy > form.deadline) e.applyBy = 'Choose a day on or before the deadline.';
    }
  } else if (form.appliedOn) {
    if (!isDate(form.appliedOn)) e.appliedOn = 'Choose a date.';
    else if (form.appliedOn > today) e.appliedOn = "This date hasn't happened yet.";
  } else if (form.stage === 'interview' && existing?.submittedAt) {
    // Without a sent date the planner would plan prep time for it again.
    e.appliedOn = 'Keep a date here, so Juggle knows this was sent.';
  }
  if (form.url.trim() && !safeUrl(form.url)) e.url = 'Use a full link that starts with https://';
  return e;
}

/** The application described by a valid form. Unchanged dates keep their exact saved time. */
export function appFromForm(form: AppForm, existing: ApplicationTask | null, id: string, now: ISODateTime, tz: string): ApplicationTask {
  const base: ApplicationTask = existing ?? {
    id,
    company: '',
    role: '',
    deadline: '',
    hours: DEFAULT_HOURS,
    stage: 'researching',
    source: 'manual',
  };
  const sameDeadline = base.deadline && toLocalDate(base.deadline, tz) === form.deadline;
  let app: ApplicationTask = {
    ...base,
    company: form.company.trim(),
    role: form.role.trim(),
    deadline: sameDeadline ? base.deadline : localToUtcIso(form.deadline, '23:59', tz),
    hours: form.stage === 'researching' ? Number(form.hours) : base.hours,
  };
  if (form.url.trim()) app.url = form.url.trim();
  else delete app.url;
  if (form.notes.trim()) app.notes = form.notes.trim();
  else delete app.notes;
  if (form.stage === 'researching') {
    if (form.applyBy) app.applyBy = form.applyBy;
    else delete app.applyBy;
  }
  if (form.stage !== app.stage) app = moveApplication(app, form.stage, now);
  if (form.stage !== 'researching' && form.appliedOn) {
    const same = app.submittedAt && toLocalDate(app.submittedAt, tz) === form.appliedOn;
    if (!same) app = { ...app, submittedAt: localToUtcIso(form.appliedOn, '12:00', tz) };
  } else if (form.stage !== 'researching' && existing?.submittedAt && existing.stage === form.stage) {
    app = { ...app, submittedAt: null }; // the student cleared the date
  }
  return app;
}

let seq = 0;
export function newAppId(): string {
  seq += 1;
  return `application-${Date.now().toString(36)}-${seq}-${Math.random().toString(36).slice(2, 6)}`;
}
