// What a change the student asks for would do to the plan, worked out by the planner before they
// agree: how much planned study it takes, and Juggle's fixed way to still finish everything (free
// time, protected time, later nights, other plans, then working a little faster; see rescue.ts).
import { formatHours, localToUtcIso, toLocalDate } from '../../lib/format';
import { rescue, type Choices, type OverrideKind, type Rescue, type RescueTask } from '../../logic';
import { addDays } from '../../logic/time';
import type { ISODate, ISODateTime, PlannerInput, ScheduleResult } from '../../types';
import type { Change, Impact, Move } from './chatModel';
import { at, clock, toActivity, withDrafts, type ActivityForm } from './rescueText';

export interface PlanState {
  input: PlannerInput;
  schedule: ScheduleResult | null;
  tasks: RescueTask[];
  forms: ActivityForm[];
  choices: Choices;
  now: ISODateTime;
  days: number;
  tz: string;
  /** The plan as it stands, to see what the change takes from it. */
  current: Rescue | null;
}

const zoneTimes = (date: ISODate, start: string, end: string, tz: string) => ({ start: localToUtcIso(date, start, tz), end: localToUtcIso(end <= start ? addDays(date, 1) : date, end, tz) });

export function planImpact({ input, schedule, tasks, forms, choices, now, days, tz, current }: PlanState, change: Change): Impact {
  const fresh = change.drafts ? withDrafts(forms, change.drafts, now, days, tz) : null;
  const kept = (fresh?.forms ?? forms).filter((f) => !(change.removeIds ?? []).includes(f.id));
  const acts = kept.map((f) => toActivity(f, tz));
  const pieces = change.dates && change.times ? change.dates.map((d) => zoneTimes(d, change.times!.start, change.times!.end, tz)) : [];
  // Make up for this change only: the plan should be no worse than it is now.
  let trial: Choices = {
    ...choices,
    aimShortH: current?.plan.shortH ?? 0,
    daysOff: [...(choices.daysOff ?? []), ...(change.dates && !change.times ? change.dates : [])],
    timeOff: [...(choices.timeOff ?? []), ...pieces],
  };
  let r = rescue(input, schedule, tasks, acts, now, trial);
  const waiting = r.clashes.filter((c) => !c.choice);
  if (waiting.length) {
    trial = { ...trial, clashes: { ...trial.clashes, ...Object.fromEntries(waiting.map((c) => [c.id, 'accept' as const])) } };
    r = rescue(input, schedule, tasks, acts, now, trial);
  }
  // Study now planned in the time the change takes.
  const taken = [...(fresh?.added ?? []).map((f) => toActivity(f, tz)), ...pieces];
  const ms = (iso: string) => Date.parse(iso);
  const movedH = current
    ? current.plan.sessions
        .filter((x) => taken.some((p) => ms(x.start) < ms(p.end) && ms(p.start) < ms(x.end)) || (!change.times && (change.dates ?? []).includes(toLocalDate(x.start, tz))))
        .reduce((sum, x) => sum + (ms(x.end) - ms(x.start)) / 3_600_000, 0)
    : 0;
  const suggested = r.offers.filter((o) => o.state === 'suggested');
  const name = (id: string) => {
    const t = r.plan.outcomes.find((o) => o.task.id === id)?.task;
    return t ? `${t.code} ${t.title}` : 'that work';
  };
  const day = (iso: string) => at(iso, tz, 'ccc');
  const byKind = (kind: OverrideKind) => suggested.filter((o) => o.kind === kind);
  const steps = [
    ...(byKind('free').length ? [`Study in time you keep free: ${byKind('free').map((o) => `${o.label} on ${day(o.start)} (up to ${formatHours(o.addsH)})`).join(', ')}`] : []),
    ...(byKind('life').length ? [`Study in time set aside for chores or rest: ${byKind('life').map((o) => `${o.label} on ${day(o.start)} (up to ${formatHours(o.addsH)})`).join(', ')}`] : []),
    ...(byKind('sleep').length ? [`Stay up later: ${byKind('sleep').map((o) => `${day(o.start)} until ${clock(o.end, tz)} (up to ${formatHours(o.addsH)})`).join(', ')}. Still 6 h of sleep`] : []),
    ...byKind('optional').map((o) => `Skip ${o.label} on ${day(o.start)} (${formatHours(o.addsH)}); it would need a new time`),
    ...byKind('class').map((o) => `Skip ${o.label} on ${day(o.start)} (${formatHours(o.addsH)}); catch up on it later`),
    ...r.speedUp.map((u) => `Work a bit faster on ${name(u.taskId)}: ${formatHours(u.fromH)} → ${formatHours(u.fromH - u.cutH)}`),
  ];
  const after = r.plan.shortH;
  const shortLeft = after > 0 ? (r.speedUp.length ? r.shortIfSpedUpH : suggested.length ? r.shortIfSuggestedH : after) : 0;
  // Only the work this change leaves worse off than it is now.
  const was = new Map((current?.plan.outcomes ?? []).map((o) => [o.task.id, o.shortH]));
  const lost = r.plan.outcomes.filter((o) => o.shortH > (was.get(o.task.id) ?? 0) + 0.01).slice(0, 3).map((o) => name(o.task.id));
  // The plan as "Yes, do all that" would leave it: the time and speed-up above taken too.
  const agreed = suggested.length || r.speedUp.length
    ? rescue(input, schedule, tasks, acts, now, { ...trial, overrides: [...trial.overrides, ...suggested.map((o) => o.id)], speedUp: { ...(trial.speedUp ?? {}), ...Object.fromEntries(r.speedUp.map((u) => [u.taskId, (trial.speedUp?.[u.taskId] ?? 0) + u.cutH])) } })
    : r;
  const moves = current ? movesBetween(current, agreed) : [];
  const out: Impact = {
    moves,
    plan: agreed,
    movedH: Math.round(movedH * 4) / 4,
    shortBefore: current?.plan.shortH ?? 0,
    shortAfter: after,
    steps,
    overrides: suggested.map((o) => o.id),
    speedUp: Object.fromEntries(r.speedUp.map((u) => [u.taskId, (choices.speedUp?.[u.taskId] ?? 0) + u.cutH])),
    shortLeft: Math.round(shortLeft * 4) / 4,
    lost,
  };
  return out;
}

/**
 * Where study goes from one plan to the next, by time rather than by label (the planner may hand a
 * free hour from one piece of work to another, which isn't a move). For each piece of work: its
 * study in time that is no longer study at all (taken by the change), the time it gets that wasn't
 * study before, and how many hours less it has before its deadline.
 */
export function movesBetween(before: Rescue, after: Rescue): Move[] {
  const ms = (iso: string) => Date.parse(iso);
  const meets = (a: { start: string; end: string }, b: { start: string; end: string }) => ms(a.start) < ms(b.end) && ms(b.start) < ms(a.end);
  const hours = (r: Rescue, id: string) => r.plan.outcomes.find((o) => o.task.id === id)?.plannedH ?? 0;
  const name = (id: string) => {
    const t = [...after.plan.outcomes, ...before.plan.outcomes].find((o) => o.task.id === id)?.task;
    return t ? (t.kind === 'study' ? `${t.code} ${t.title}` : t.title) : 'that work';
  };
  const ids = [...new Set([...before.plan.sessions, ...after.plan.sessions].map((x) => x.taskId))];
  return ids.flatMap((taskId) => {
    const from = before.plan.sessions.filter((x) => x.taskId === taskId && !after.plan.sessions.some((y) => meets(x, y))).map(({ start, end }) => ({ start, end }));
    const to = after.plan.sessions.filter((x) => x.taskId === taskId && !before.plan.sessions.some((y) => meets(x, y))).map(({ start, end }) => ({ start, end }));
    const lessH = Math.max(0, Math.round((hours(before, taskId) - hours(after, taskId)) * 4) / 4);
    return from.length || to.length || lessH > 0 ? [{ taskId, title: name(taskId), from, to, lessH }] : [];
  });
}
