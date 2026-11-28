// Catching up, calmly: when a study block or an application's deadline has passed with no answer
// yet, ask once — never every time the app opens, never for the same item twice. The caller (UI)
// tracks which ids have already been shown; this module only decides which ids currently qualify.
import type { ApplicationTask, PlanBlock, PlannerInput, ScheduleResult } from '../types/index.js';
import { countedShare } from './progress.js';
import { instantMs, localDateOf, toIso, zoneOf } from './time.js';

export type FollowUpKind = 'block' | 'application';

export interface FollowUpAsk {
  kind: FollowUpKind;
  /** Stable id: the block id, or `application:<id>`. Once shown, never ask about it again. */
  id: string;
  title: string;
  /** When its window closed (block end, or application deadline). */
  closedAt: string; // ISODateTime
}

const DAY_MS = 86_400_000;

/**
 * Study/application blocks whose time passed with no check-in or review answer, and that are not
 * already marked done. A block from today doesn't qualify until the day itself has fully passed
 * (plus a few hours' grace), so a task someone might still finish tonight is never asked about early.
 */
function unansweredBlocks(input: PlannerInput, schedule: ScheduleResult | null, nowMs: number): FollowUpAsk[] {
  if (!schedule) return [];
  const zone = zoneOf(input);
  const today = localDateOf(toIso(nowMs), zone);
  return schedule.blocks
    .filter((b) => b.kind !== 'buffer' && !b.done)
    .filter((b) => {
      const day = localDateOf(b.start, zone);
      if (day >= today) return false; // still today or in the future: too soon to ask
      return countedShare(input, b, nowMs) === 0 && !hasAnyAnswer(input, b);
    })
    .map((b) => ({ kind: 'block' as const, id: b.id, title: b.title, closedAt: b.end }));
}

function hasAnyAnswer(input: PlannerInput, block: PlanBlock): boolean {
  return (
    input.checkins.some((c) => block.id in c.results) || input.weeklyReviews.some((r) => block.id in r.results)
  );
}

/**
 * Applications whose deadline passed while still "researching" (never marked applied, offered or
 * rejected) — the one case that genuinely needs a person's answer, since the scheduler can't know
 * whether it was sent. At least a day's grace after the deadline, so a same-day late submission
 * isn't flagged while it may still happen.
 */
function unansweredApplications(input: PlannerInput, nowMs: number): FollowUpAsk[] {
  return input.applications
    .filter((a) => a.stage === 'researching' && !a.submittedAt)
    .filter((a) => nowMs - instantMs(a.deadline) >= DAY_MS)
    .map((a) => ({ kind: 'application' as const, id: `application:${a.id}`, title: `${a.company} — ${a.role}`, closedAt: a.deadline }));
}

/**
 * Everything that currently qualifies to be asked about, oldest first, with ones the caller has
 * already shown (`dismissed`, by id) removed. The UI shows at most a few at a time, batched into one
 * calm prompt, never a pop-up per item and never repeated once answered or dismissed.
 */
export function pendingFollowUps(
  input: PlannerInput,
  schedule: ScheduleResult | null,
  nowIso: string,
  dismissed: ReadonlySet<string>,
): FollowUpAsk[] {
  const nowMs = instantMs(nowIso);
  const all = [...unansweredBlocks(input, schedule, nowMs), ...unansweredApplications(input, nowMs)];
  return all.filter((ask) => !dismissed.has(ask.id)).sort((a, b) => a.closedAt.localeCompare(b.closedAt));
}

/** A study/application block: how much of it actually happened. An application only ever answers
 * 'sent' or 'notYet' — there is no partial version of submitting an application. */
export type FollowUpAnswer = 'done' | 'partly' | 'not_done';
export type ApplicationAnswer = 'sent' | 'notYet';

/** 'sent' marks it applied now (not backdated to the deadline — we don't know the real time it went
 * out). 'notYet' changes nothing: it stays in Researching, to send or drop from the Pipeline board. */
export function applicationStageFor(answer: ApplicationAnswer): ApplicationTask['stage'] | null {
  return answer === 'sent' ? 'applied' : null;
}
