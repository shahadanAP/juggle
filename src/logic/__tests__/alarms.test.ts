import { describe, expect, it } from 'vitest';
import { alarmCalendar, alertsBetween, DEFAULT_LEADS, leadWords, remindables } from '../alarms';
import { instantAt } from '../time';
import { deliverable, student, ZONE } from './fixtures';

describe('remindables', () => {
  it('lists classes and deadlines in the window, soonest first, and skips breaks', () => {
    const input = student();
    input.courses[0].deliverables = [deliverable({ id: 'dd', title: 'Midterm', due: '2026-10-28T18:00:00Z' })];
    const items = remindables(input, null, '2026-10-26', 7);
    expect(items.some((i) => i.kind === 'due' && i.title.endsWith('Midterm due'))).toBe(true);
    expect(items.filter((i) => i.kind === 'class').length).toBeGreaterThan(0);
    expect([...items].sort((a, b) => a.startMs - b.startMs)).toEqual(items);
    // week 11 (Nov 9) is a break week in the fixture: no classes
    expect(remindables(input, null, '2026-11-09', 6).filter((i) => i.kind === 'class')).toEqual([]);
  });
});

describe('alertsBetween', () => {
  it('puts each alert its lead time before the thing, and a deadline gets several', () => {
    const input = student();
    input.courses[0].deliverables = [deliverable({ id: 'dd', due: '2026-10-28T18:00:00Z' })];
    const items = remindables(input, null, '2026-10-26', 7);
    const due = items.find((i) => i.kind === 'due')!;
    const alerts = alertsBetween([due], DEFAULT_LEADS, due.startMs - 2 * 86_400_000, due.startMs);
    expect(alerts.map((a) => a.leadMin)).toEqual([1440, 60]);
    expect(alerts[1].atMs).toBe(due.startMs - 60 * 60_000);
    expect(alertsBetween([due], DEFAULT_LEADS, due.startMs, due.startMs + 1)).toEqual([]);
  });
});

describe('alarmCalendar', () => {
  it('is a calendar whose events carry display alarms, with short folded lines', () => {
    const input = student();
    input.courses[0].deliverables = [deliverable({ id: 'dd', title: 'Midterm, with a long name; and more', due: '2026-10-28T18:00:00Z' })];
    const ics = alarmCalendar(input, null, '2026-10-26', DEFAULT_LEADS, 7);
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.trimEnd().endsWith('END:VCALENDAR')).toBe(true);
    expect(ics).toContain('TRIGGER:-PT1440M');
    expect(ics).toContain('TRIGGER:-PT30M');
    expect(ics).toContain('Midterm\\, with a long name\; and more');
    expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect((ics.match(/BEGIN:VEVENT/g) ?? []).length).toBe((ics.match(/END:VEVENT/g) ?? []).length);
    expect(instantAt('2026-10-26', '00:00', ZONE)).toBeGreaterThan(0);
  });
  it('says lead times in words', () => {
    expect([10, 60, 90, 120, 1440, 2880].map(leadWords)).toEqual(['10 minutes', '1 hour', '90 minutes', '2 hours', '1 day', '2 days']);
  });
});
