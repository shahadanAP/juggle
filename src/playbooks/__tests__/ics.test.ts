import { describe, expect, it } from 'vitest';
import { toICS } from '..';
import { foldLine } from '../ics.js';
import type { PlanBlock, ScheduleResult } from '../../types/index.js';
import { baseInput } from './fixture.js';

const block = (over: Partial<PlanBlock> & { id: string }): PlanBlock => ({
  taskId: 'prep:d1',
  title: 'FNCE 341 midterm prep',
  kind: 'study',
  start: '2026-10-20T15:00:00Z',
  end: '2026-10-20T16:00:00Z',
  pinned: false,
  done: false,
  ...over,
});

describe('toICS', () => {
  const schedule: ScheduleResult = {
    blocks: [block({ id: 'prep:d1#1' }), block({ id: 'app:a1#1', title: 'Apply: ATB, Analyst; Calgary\\Edmonton', start: '2026-10-21T15:00:00Z', end: '2026-10-21T17:30:00Z' })],
    unplaced: [],
    options: [],
  };
  const ics = toICS(schedule, baseInput());

  it('writes a valid calendar with CRLF line endings', () => {
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Juggle//Group 11//EN\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
  });

  it('writes one VEVENT per block with UID, DTSTAMP and UTC times', () => {
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain('UID:prep:d1#1@juggle\r\n');
    expect(ics).toContain('DTSTAMP:20261020T150000Z\r\n');
    expect(ics).toContain('DTSTART:20261021T150000Z\r\nDTEND:20261021T173000Z\r\n');
  });

  it('escapes commas, semicolons, backslashes and newlines', () => {
    expect(ics).toContain('SUMMARY:Apply: ATB\\, Analyst\\; Calgary\\\\Edmonton\r\n');
    const multi = toICS({ blocks: [block({ id: 'n', title: 'Line 1\nLine 2' })], unplaced: [], options: [] }, baseInput());
    expect(multi).toContain('SUMMARY:Line 1\\nLine 2\r\n');
  });

  it('folds long lines at 75 bytes without splitting characters', () => {
    const long = 'SUMMARY:' + 'é'.repeat(80);
    const folded = foldLine(long);
    const enc = new TextEncoder();
    for (const l of folded.split('\r\n')) expect(enc.encode(l).length).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, '')).toBe(long);
    const out = toICS({ blocks: [block({ id: 'x', title: 'A'.repeat(200) })], unplaced: [], options: [] }, baseInput());
    for (const l of out.split('\r\n')) expect(enc.encode(l).length).toBeLessThanOrEqual(75);
  });

  it('is the same for the same plan (no clock)', () => {
    expect(toICS(schedule, baseInput())).toBe(ics);
  });

  it('writes an empty calendar for an empty plan', () => {
    expect(toICS({ blocks: [], unplaced: [], options: [] }, baseInput())).not.toContain('BEGIN:VEVENT');
  });
});
