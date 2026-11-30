// Task 2 (FR-03) input checks and Task 3 (FR-05) international work-cap messages.
import { DateTime } from 'luxon';
import type { DeliverableType, PlannerInput, WeekLoad, WeeklySlot } from '../types/index.js';
import type { Issue } from './types.js';
import { dayName, fmtHours, slotHours, slotsOverlap, spanHours, tzOf } from './time.js';

const MAX_GOALS = 4;
const HEAVY_WEIGHT_PCT = 45;
const HEAVY_FINAL_PCT = 55;
const MIN_SLEEP_H = 6;
const INTL_CAP_H = 24;

const TYPE_LABEL: Record<DeliverableType, string> = {
  quiz: 'quiz',
  assignment: 'assignment',
  case_report: 'case report',
  project: 'project',
  midterm: 'midterm',
  final: 'final',
};

const slotText = (s: WeeklySlot) => `${dayName(s.day)} ${s.start}–${s.end}`;

export function validateInput(input: PlannerInput): Issue[] {
  const issues: Issue[] = [];
  const tz = tzOf(input);

  // Goals
  if (input.goals.length > MAX_GOALS) {
    issues.push({ field: 'goals', severity: 'error', message: 'Pick up to 4 goals. Fewer goals make better plans.' });
  }
  input.goals.forEach((g, i) => {
    if (!/\d/.test(g.target)) {
      issues.push({
        field: `goals[${i}].target`,
        severity: 'error',
        message: "Add a number so Juggle can track it, e.g. '10 applications'.",
      });
    }
  });

  // Courses and deliverables
  const termStart = DateTime.fromISO(input.semesterStart, { zone: tz }).startOf('day');
  const termEnd = DateTime.fromISO(input.semesterEnd, { zone: tz }).endOf('day');
  const fmtDay = (d: DateTime) => d.setZone(tz).toFormat('LLL d', { locale: 'en-US' });

  input.courses.forEach((c, ci) => {
    const sum = c.deliverables.reduce((s, d) => s + (Number.isFinite(d.weightPct) ? d.weightPct : 0), 0);
    if (c.deliverables.length > 0 && Math.abs(sum - 100) > 0.5) {
      issues.push({
        field: `courses[${ci}].deliverables`,
        severity: 'warning',
        message: `${c.code} weights add up to ${fmtHours(sum)}%. Check the syllabus.`,
      });
    }
    c.deliverables.forEach((d, di) => {
      const base = `courses[${ci}].deliverables[${di}]`;
      // Finals worth half the course are common; other items that heavy are worth a look.
      if (d.weightPct > (d.type === 'final' ? HEAVY_FINAL_PCT : HEAVY_WEIGHT_PCT)) {
        issues.push({
          field: `${base}.weightPct`,
          severity: 'warning',
          message: `A ${fmtHours(d.weightPct)}% ${TYPE_LABEL[d.type] ?? 'item'} is unusual. Check the weight.`,
        });
      }
      if (d.status === 'TBA' || (d.due === null && d.status !== 'done')) {
        issues.push({
          field: `${base}.due`,
          severity: 'info',
          message: `${d.title} date TBA. Update it when the exam schedule is out.`,
        });
      } else if (d.due && termStart.isValid && termEnd.isValid) {
        const due = DateTime.fromISO(d.due);
        if (due.isValid && (due < termStart || due > termEnd)) {
          issues.push({
            field: `${base}.due`,
            severity: 'warning',
            message: `${c.code} ${d.title} is due ${fmtDay(due)}, outside the semester (${fmtDay(termStart)} – ${fmtDay(termEnd)}).`,
          });
        }
      }
      if (d.type === 'project' && d.userSharePct === undefined) {
        issues.push({
          field: `${base}.userSharePct`,
          severity: 'info',
          message: 'Set your share of this group project (default 50%).',
        });
      }
    });
  });

  // Shifts against classes, protected time and each other
  input.shiftPatterns.forEach((p, pi) => {
    const field = `shiftPatterns[${pi}]`;
    for (const c of input.courses) {
      // A block-week class meets on a few dates only, so it doesn't clash with the usual week.
      if (c.classMeetings.some((m) => !m.from && !m.until && slotsOverlap(p, m))) {
        issues.push({
          field,
          severity: 'warning',
          message: `Your ${dayName(p.day)} ${p.jobLabel} shift overlaps ${c.code}. Which is right?`,
        });
      }
    }
    for (const b of input.protectedBlocks) {
      if (slotsOverlap(p, b)) {
        issues.push({
          field,
          severity: 'warning',
          message: `Your ${dayName(p.day)} ${p.jobLabel} shift overlaps ${b.label}. Which is right?`,
        });
      }
    }
    for (let qi = 0; qi < pi; qi++) {
      const q = input.shiftPatterns[qi];
      if (slotsOverlap(p, q)) {
        issues.push({
          field,
          severity: 'warning',
          message: `Your ${p.jobLabel} shift (${slotText(p)}) overlaps your ${q.jobLabel} shift (${slotText(q)}). Which is right?`,
        });
      }
    }
  });

  // Sleep
  if (spanHours(input.profile.sleepStart, input.profile.sleepEnd) < MIN_SLEEP_H) {
    issues.push({
      field: 'profile.sleepStart',
      severity: 'warning',
      message: "That's under 6 hours of sleep. Juggle plans around it, but it's tight.",
    });
  }

  // International 24 h off-campus cap (usual week, counting every pattern)
  const usualOffCampus = input.shiftPatterns.filter((p) => p.offCampus).reduce((s, p) => s + slotHours(p), 0);
  if (input.profile.intlWorkCap && usualOffCampus > INTL_CAP_H) {
    issues.push({
      field: 'shiftPatterns',
      severity: 'warning',
      message: `Your usual week is ${fmtHours(usualOffCampus)} h off-campus. The limit during classes is 24 h.`,
    });
  }

  return issues;
}

export const IRCC_WORK_URL =
  'https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/work/work-off-campus.html';

/** One message per week over the 24 h off-campus limit, each ending with IRCC's page. */
export function workCapMessages(weeks: WeekLoad[]): string[] {
  return weeks
    .filter((w) => w.overWorkCap)
    .map((w) => {
      const start = DateTime.fromISO(w.weekStart).toFormat('LLL d', { locale: 'en-US' });
      return (
        `Week ${w.weekNumber} (${start}): ${fmtHours(w.offCampusH)} h of off-campus work. ` +
        `That's over the 24 h weekly limit for international students during classes. ` +
        `Planning aid only, not legal advice. ${IRCC_WORK_URL}`
      );
    });
}
