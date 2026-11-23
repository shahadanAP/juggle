// Checks the preview mocks give screen agents the cases they need to design for.
import { describe, expect, it } from 'vitest';
import { priyaPreviewInput, priyaPreviewInputWithWorkCap } from '../__preview__/fixture';
import * as m from '../__preview__/mocks';

const FROM = '2026-11-23T15:00:00Z';

describe('preview mocks', () => {
  it('computeWeeklyLoad gives a mix of OK / Tight / Overloaded, with ⚡ flags and top items on red weeks', () => {
    const weeks = m.computeWeeklyLoad(priyaPreviewInput());
    const statuses = new Set(weeks.map((w) => w.status));
    expect(statuses).toEqual(new Set(['green', 'amber', 'red']));
    const redWithFlag = weeks.find((w) => w.status === 'red' && w.sameDayFlags.length > 0);
    expect(redWithFlag).toBeDefined();
    expect(redWithFlag!.topItems.length).toBeGreaterThan(0);
    expect(weeks.some((w) => w.confidence === 'estimated')).toBe(true);
    expect(weeks.some((w) => w.confidence === 'confirmed')).toBe(true);
    expect(weeks.every((w) => !w.overWorkCap)).toBe(true);
    expect(m.computeWeeklyLoad(priyaPreviewInput())).toEqual(weeks);
  });

  it('the work-cap variant has an over-cap week and a message', () => {
    const weeks = m.computeWeeklyLoad(priyaPreviewInputWithWorkCap());
    const over = weeks.filter((w) => w.overWorkCap);
    expect(over).toHaveLength(1);
    const msgs = m.workCapMessages(weeks);
    expect(msgs[0]).toContain('26 h');
    expect(msgs[0]).toContain('not legal advice');
  });

  it('buildSchedule places blocks around busy time and reports unplaced items with ranked options', () => {
    const input = priyaPreviewInput();
    const s = m.buildSchedule(input, { from: FROM });
    expect(s.blocks.length).toBeGreaterThan(20);
    expect(s.unplaced.length).toBeGreaterThan(0);
    expect(s.options.map((o) => o.kind)).toEqual(['reduce_goal', 'shift_message', 'lower_target', 'use_social_reserve']);
    expect(s.blocks.every((b) => b.start >= FROM)).toBe(true);
    expect(m.buildSchedule(input, { from: FROM })).toEqual(s);
  });

  it('rebalance moves conflicting blocks only and never touches protected time', () => {
    const input = priyaPreviewInput();
    const current = m.buildSchedule(input, { from: FROM });
    const target = current.blocks[2];
    const { input: next, result } = m.rebalance(
      input,
      current,
      { type: 'add_event', event: { id: 'ev-1', title: 'RBC interview', start: target.start, end: target.end } },
      FROM,
    );
    expect(next.oneOffEvents.some((e) => e.id === 'ev-1')).toBe(true);
    expect(input.oneOffEvents.some((e) => e.id === 'ev-1')).toBe(false);
    expect(result.diff.protectedTouched).toBe(false);
    expect(result.diff.moved.length + result.diff.removed.length).toBeGreaterThan(0);
    expect(result.diff.moved.length).toBeLessThan(10);
    expect(result.schedule.blocks.some((b) => b.start === target.start && b.id === target.id)).toBe(false);
  });

  it('suggestFixes proposes moves for red weeks', () => {
    const input = priyaPreviewInput();
    const fixes = m.suggestFixes(input, m.computeWeeklyLoad(input));
    expect(fixes.length).toBeGreaterThan(0);
    expect(fixes[0].text).toMatch(/^Start .* in week \d+ \(moves \d+ h\)$/);
  });

  it('validateInput returns issues with real field paths', () => {
    const issues = m.validateInput(priyaPreviewInput());
    expect(issues.map((i) => i.field)).toEqual(
      expect.arrayContaining(['courses[1].deliverables', 'courses[0].deliverables[4].due', 'courses[2].deliverables[2].userSharePct']),
    );
  });

  it('playbook helpers', () => {
    expect(m.goalTemplates()).toHaveLength(4);
    const empty = m.emptyPlannerInput({ start: '2026-09-07', end: '2026-12-18', breakWeeks: [] });
    expect(empty.profile).toEqual(m.defaultProfile());
    const withApps = m.applyPlaybooks(priyaPreviewInput(), '2026-11-01');
    expect(withApps.applications).toHaveLength(10);
    expect(withApps.applications.filter((a) => a.source === 'playbook')[0].id).toBe('playbook:pv-goal-apps:6');
  });
});
