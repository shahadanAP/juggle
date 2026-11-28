/**
 * Where each validateInput() issue is shown. Issue.field paths look like
 * `courses[1].deliverables[2].weightPct`, `goals[0].target`, `profile.sleepStart`, `shiftPatterns[0]`.
 */
import type { Issue } from '../../lib/engine';
import type { Draft } from './model';

export type { Issue } from '../../lib/engine';

const ROOT = /^([A-Za-z]+)(?:\[(\d+)\])?/;

/** The step (0–4) whose screen shows this field, or null if no field on screen matches it. */
export function issueStep(field: string, draft: Draft): number | null {
  const m = ROOT.exec(field);
  if (!m) return null;
  const root = m[1];
  const index = m[2] === undefined ? null : Number(m[2]);
  const inRange = (length: number) => index === null || index < length;
  switch (root) {
    case 'semesterStart':
    case 'semesterEnd':
      return 0;
    case 'breakWeeks':
      return inRange(draft.term.breakWeeks.length) ? 0 : null;
    case 'goals':
      return inRange(draft.goals.length) ? 0 : null;
    case 'courses':
      return inRange(draft.courses.length) ? 1 : null;
    case 'shiftPatterns':
      return inRange(draft.noWork ? 0 : draft.shifts.length) ? 2 : null;
    case 'profile':
      return 3;
    case 'protectedBlocks':
      return inRange(draft.protectedBlocks.length) ? 3 : null;
    case 'applications':
      // Placeholders added by applyPlaybooks come after the student's own rows: not on screen.
      return index !== null && index < draft.applications.length ? 4 : null;
    default:
      return null;
  }
}

export function sortBySeverity(issues: Issue[]): Issue[] {
  const rank = { error: 0, warning: 1, info: 2 } as const;
  return [...issues].sort((a, b) => rank[a.severity] - rank[b.severity]);
}

/** Issues for exactly this field. */
export function issuesAt(issues: Issue[], field: string): Issue[] {
  return issues.filter((i) => i.field === field);
}

/**
 * Issues inside `prefix` (the prefix itself, `prefix.x`, `prefix[n]…`) that are NOT one of the
 * exact `shown` fields, so a card can list everything its own fields don't already show.
 */
export function issuesWithin(issues: Issue[], prefix: string, shown: string[] = []): Issue[] {
  return issues.filter(
    (i) =>
      (i.field === prefix || i.field.startsWith(`${prefix}.`) || i.field.startsWith(`${prefix}[`)) && !shown.includes(i.field),
  );
}

/** Splits issues into the error text for an input's `error` prop and the calmer notes shown under it. */
export function splitIssues(issues: Issue[]): { error: string | undefined; notes: Issue[] } {
  const errors = issues.filter((i) => i.severity === 'error').map((i) => i.message);
  return { error: errors.length ? errors.join(' ') : undefined, notes: issues.filter((i) => i.severity !== 'error') };
}

const DELIVERABLE_FIELD: Record<string, string> = { due: 'dueDate', userSharePct: 'sharePct', weightPct: 'weightPct', title: 'title', type: 'type' };

/**
 * A confirmed course's issues renamed to the confirm table's fields:
 * `courses[2].deliverables[1].weightPct` → `rows[1].weightPct`, `courses[2].classMeetings[0].end` → `meetings[0].end`,
 * `courses[2].deliverables` → `rows`, `courses[2]` → `course`.
 */
export function courseIssuesForEditor(issues: Issue[], courseIndex: number): Issue[] {
  const prefix = `courses[${courseIndex}]`;
  return issuesWithin(issues, prefix).map((issue) => {
    const rest = issue.field.slice(prefix.length).replace(/^\./, '');
    if (rest === '') return { ...issue, field: 'course' };
    let m = /^deliverables\[(\d+)\](?:\.(\w+))?/.exec(rest);
    if (m) {
      const sub = m[2] ? DELIVERABLE_FIELD[m[2]] : undefined;
      return { ...issue, field: sub ? `rows[${m[1]}].${sub}` : `rows[${m[1]}]` };
    }
    if (rest === 'deliverables') return { ...issue, field: 'rows' };
    m = /^classMeetings\[(\d+)\](?:\.(\w+))?/.exec(rest);
    if (m) return { ...issue, field: m[2] === 'start' || m[2] === 'end' ? `meetings[${m[1]}].${m[2]}` : `meetings[${m[1]}]` };
    if (rest === 'code' || rest === 'name' || rest === 'credits') return { ...issue, field: rest };
    return { ...issue, field: 'course' };
  });
}

export interface PlacedIssues {
  /** Issues per step, in step order. */
  byStep: Issue[][];
  /** Issues with no matching field on screen (shown in the summary at the top). */
  unplaced: Issue[];
}

export function placeIssues(issues: Issue[], draft: Draft, steps: number): PlacedIssues {
  const byStep: Issue[][] = Array.from({ length: steps }, () => []);
  const unplaced: Issue[] = [];
  for (const issue of issues) {
    const step = issueStep(issue.field, draft);
    if (step === null || step >= steps) unplaced.push(issue);
    else byStep[step].push(issue);
  }
  return { byStep, unplaced };
}

/** How many screens each step is split into, one thing at a time. */
export const STEP_PARTS = [3, 1, 1, 4, 1];

/** Which of its step's screens shows this field. */
export function issuePart(field: string): number {
  if (field === 'goals') return 1;
  if (field.startsWith('goals[') || field.startsWith('protectedBlocks')) return 2;
  if (field.startsWith('profile.preferredStudy')) return 1;
  if (field.startsWith('profile.intlWorkCap')) return 3;
  return 0;
}
