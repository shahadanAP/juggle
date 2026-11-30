// GET /api/integrations/nightly: the daily cron job (FR-08). GET only; Vercel cron only (CRON_SECRET).
// For each student with email on: week loads → planNotifications → one Resend batch per page → log keys.
// Idempotent: logged keys are never planned again, and each batch carries an idempotency key, so a
// retried tick doesn't send twice. A run that reaches its time budget stops cleanly and the next cron
// tick carries on from the last finished student. Only counts are logged, never emails or plan data.
//
// What it reads and writes (cost): with the "Cost pass" SQL applied, only students with email on are
// read, and only their planner input and last week loads. Week loads go to `nightly_state` (one
// request per page, only when they changed), never back into the student's whole saved plan.
// Before that SQL is applied it falls back to the old full read of every student, still skipping the
// write when nothing changed.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { DateTime } from 'luxon';
import { computeWeeklyLoad } from '../../../src/logic/index.js';
import { planNotifications } from '../../../src/playbooks/index.js';
import type { PlannedNotification, PlannerInput, UserState, WeekLoad } from '../../../src/types/index.js';
import { requireCron } from '../_lib/auth.js';
import {
  claimNightlyRun,
  getSentKeysFor,
  getUserEmail,
  listNightlyUsers,
  listUserStatePage,
  logNotifications,
  openNightlyRun,
  saveNightlyRun,
  saveNightlyWeeks,
  updateUserStateIfUnchanged,
} from '../_lib/db.js';
import { emailText, sendEmails, type OutgoingEmail } from '../_lib/email.js';
import { allowMethods, handleError, requireEnv, sendJson } from '../_lib/http.js';
import { unsubscribeUrl } from '../_lib/unsubscribe.js';

const DEFAULT_TZ = 'America/Edmonton';

/** Students read per page: memory stays flat however many students there are. */
export const NIGHTLY_PAGE = 100;

/** Stop starting new pages after this many seconds (Hobby functions stop at 300). Override with NIGHTLY_BUDGET_SECONDS. */
const DEFAULT_BUDGET_S = 240;

/** Address lookups in flight at once (only for students with something to send). */
const LOOKUPS_AT_ONCE = 4;

/** `UserState` plus the week loads the nightly job saved last time (before the migration, inside the state). */
export type NightlyState = UserState & { prevWeeks?: WeekLoad[] };

export interface NightlySummary {
  users: number; // students looked at this tick
  emailed: number; // emails sent this tick
  skipped: number; // email off, or no address
  failed: number; // students whose run hit an error (retried tomorrow)
  done: boolean; // every student has been looked at today
}

/** One student on a page. `state` (the whole saved plan) is there only in the fallback mode. */
interface Student {
  userId: string;
  input: PlannerInput;
  prevWeeks: WeekLoad[];
  updatedAt: string;
  state?: NightlyState;
}

interface Planned {
  student: Student;
  weeks: WeekLoad[];
  due: PlannedNotification[];
  to?: string | null;
  failed?: boolean;
  skipped?: boolean;
}

type Mode = 'slim' | 'full';

const emailOn = (input: PlannerInput | null | undefined): input is PlannerInput => Boolean(input?.profile?.notifications?.email);

function budgetMs(): number {
  const s = Number(process.env.NIGHTLY_BUDGET_SECONDS);
  return (Number.isFinite(s) && s > 0 ? s : DEFAULT_BUDGET_S) * 1000;
}

/** JSON with object keys in a fixed order, so values read back from jsonb compare equal to fresh ones. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const keys = Object.keys(o).filter((k) => o[k] !== undefined).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(v) ?? 'null';
}

async function eachLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await fn(items[next++]);
  }));
}

/** The next page of students. Tries the slim SQL function first; without it, the old full read. */
async function readPage(mode: Mode | null, after: string | null): Promise<{ mode: Mode; students: Student[]; rows: number; last: string | null; emailOff: number }> {
  if (mode !== 'full') {
    const rows = await listNightlyUsers(after, NIGHTLY_PAGE);
    if (rows) {
      const students = rows
        .filter((r) => emailOn(r.input))
        .map((r) => ({ userId: r.user_id, input: r.input as PlannerInput, prevWeeks: r.prev_weeks ?? [], updatedAt: r.updated_at }));
      return { mode: 'slim', students, rows: rows.length, last: rows.at(-1)?.user_id ?? null, emailOff: rows.length - students.length };
    }
  }
  const rows = await listUserStatePage(after, NIGHTLY_PAGE);
  const students: Student[] = [];
  for (const r of rows) {
    const state = r.state as NightlyState | null;
    if (emailOn(state?.input)) students.push({ userId: r.user_id, input: state!.input, prevWeeks: state!.prevWeeks ?? [], updatedAt: r.updated_at, state: state! });
  }
  return { mode: 'full', students, rows: rows.length, last: rows.at(-1)?.user_id ?? null, emailOff: rows.length - students.length };
}

/** Today's loads and the email (at most one digest) due for one student. "Today" is their local date at `refMs`. */
function plan(s: Student, sentKeys: string[], refMs: number): Planned {
  const tz = s.input.profile.timezone || DEFAULT_TZ;
  const today = DateTime.fromMillis(refMs).setZone(tz).toISODate() ?? DateTime.fromMillis(refMs).setZone(DEFAULT_TZ).toISODate()!;
  const weeks = computeWeeklyLoad(s.input);
  const due = planNotifications({
    input: s.input,
    prevWeeks: s.prevWeeks,
    weeks,
    today,
    sentKeys,
    lastCheckins: (s.input.checkins ?? []).map((c) => c.date),
  });
  return { student: s, weeks, due };
}

async function runPage(students: Student[], mode: Mode, appUrl: string, refMs: number, out: NightlySummary): Promise<void> {
  if (students.length === 0) return;
  let sentKeys: Map<string, string[]>;
  try {
    sentKeys = await getSentKeysFor(students.map((s) => s.userId)); // one query for the page
  } catch {
    out.failed += students.length; // their keys are unknown, so nobody on this page is emailed today
    return;
  }

  const planned: Planned[] = [];
  for (const s of students) {
    try {
      planned.push(plan(s, sentKeys.get(s.userId) ?? [], refMs));
    } catch {
      out.failed++; // details deliberately not logged (could contain student data)
    }
  }

  // Addresses only for students with something to send, a few lookups at a time.
  const sending = planned.filter((p) => p.due.length > 0);
  await eachLimit(sending, LOOKUPS_AT_ONCE, async (p) => {
    try {
      p.to = await getUserEmail(p.student.userId);
    } catch {
      p.failed = true;
    }
  });
  const emails: { p: Planned; key: string; email: OutgoingEmail }[] = [];
  for (const p of sending) {
    if (p.failed) continue;
    if (!p.to) {
      p.skipped = true;
      continue;
    }
    const unsub = unsubscribeUrl(p.student.userId);
    for (const n of p.due) {
      emails.push({
        p,
        key: n.key,
        email: { to: p.to, subject: n.subject, text: emailText(n, appUrl, unsub), unsubscribeUrl: unsub, idempotencyKey: `${p.student.userId}:${n.key}` },
      });
    }
  }

  const accepted = await sendEmails(emails.map((e) => e.email));
  const sent = emails.filter((_, i) => accepted[i]);
  emails.forEach((e, i) => {
    if (!accepted[i]) e.p.failed = true; // not logged, so it's planned again tomorrow
  });
  out.emailed += sent.length;
  try {
    await logNotifications(sent.map((e) => ({ user_id: e.p.student.userId, key: e.key })));
  } catch {
    // Sent but not logged: counted as failed. Their week loads are still stored below, so a crunch
    // email isn't sent a second time.
    for (const p of new Set(sent.map((e) => e.p))) if (!p.failed) out.failed++;
  }
  for (const p of planned) {
    if (p.failed) out.failed++;
    else if (p.skipped) out.skipped++;
  }

  // Remember today's loads so tomorrow can tell which weeks are newly red, only where they changed.
  const changed = planned.filter((p) => !p.failed && !p.skipped && stable(p.weeks) !== stable(p.student.prevWeeks));
  if (mode === 'slim') {
    try {
      await saveNightlyWeeks(changed.map((p) => ({ user_id: p.student.userId, prev_weeks: p.weeks })));
    } catch {
      out.failed += changed.length;
    }
    return;
  }
  for (const p of changed) {
    // Fallback mode: inside the saved state, as before. If the student saved in the meantime this
    // is skipped; their save wins and tomorrow's run stores it instead.
    try {
      await updateUserStateIfUnchanged(p.student.userId, { ...p.student.state, prevWeeks: p.weeks }, p.student.updatedAt);
    } catch {
      out.failed++;
    }
  }
}

type Start = { go: false; done: boolean } | { go: true; lease: string | null; after: string | null; refMs: number };

/** Takes today's run (or carries it on). Without the `nightly_runs` table: one pass from the start. */
async function startRun(day: string, nowMs: number, budget: number): Promise<Start> {
  const run = await openNightlyRun(day);
  if (!run) return { go: true, lease: null, after: null, refMs: nowMs };
  if (run.done) return { go: false, done: true };
  if (run.lease_until && Date.parse(run.lease_until) > nowMs) return { go: false, done: false }; // another tick is on it
  const lease = new Date(nowMs + budget + 60_000).toISOString();
  if (!(await claimNightlyRun(day, run.lease_until, lease))) return { go: false, done: false };
  const started = Date.parse(run.started_at);
  return { go: true, lease, after: run.after_id, refMs: Number.isFinite(started) ? started : nowMs };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['GET'])) return; // Vercel cron sends GET
  res.setHeader('Cache-Control', 'no-store');
  try {
    requireCron(req);
    const appUrl = requireEnv('APP_URL');
    const startedMs = Date.now();
    const budget = budgetMs();
    const day = DateTime.fromMillis(startedMs, { zone: 'utc' }).toISODate()!;
    const summary: NightlySummary = { users: 0, emailed: 0, skipped: 0, failed: 0, done: false };

    const start = await startRun(day, startedMs, budget);
    if (!start.go) {
      summary.done = start.done;
      sendJson(res, 200, summary);
      return;
    }

    // Page through students in id order. Each page reads every sent key it needs in one query and
    // sends its emails in one batch call.
    let mode: Mode | null = null;
    let after = start.after;
    for (;;) {
      const page = await readPage(mode, after);
      mode = page.mode;
      summary.users += page.rows;
      summary.skipped += page.emailOff;
      await runPage(page.students, page.mode, appUrl, start.refMs, summary);
      after = page.last ?? after;
      summary.done = page.rows < NIGHTLY_PAGE;
      if (start.lease) {
        const patch = summary.done ? { after_id: after, done: true, lease_until: null } : { after_id: after };
        if (!(await saveNightlyRun(day, start.lease, patch))) break; // another tick took the run over
      }
      // Every tick finishes at least one page; then it stops starting new ones once its time is up.
      if (summary.done || Date.now() - startedMs >= budget) break;
    }
    // Out of time: let the next tick start right away, from here.
    if (start.lease && !summary.done) await saveNightlyRun(day, start.lease, { lease_until: null }).catch(() => false);

    console.log(
      `[integrations] nightly: users=${summary.users} emailed=${summary.emailed} skipped=${summary.skipped} failed=${summary.failed} done=${summary.done} mode=${mode ?? 'none'}`,
    );
    sendJson(res, 200, summary);
  } catch (err) {
    handleError(res, err);
  }
}
