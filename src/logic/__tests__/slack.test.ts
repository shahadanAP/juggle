import { describe, expect, it } from 'vitest';
import { bySlack, chunksFor } from '../slack.js';
import type { SchedulerTask } from '../tasks.js';

const M = 60_000;
const cell = (minute: number) => ({ startMs: minute * M, endMs: (minute + 30) * M });
const free = [0, 30, 60, 300, 330, 360].map(cell); // 01:30 h free, a gap, then 01:30 h
const task = (id: string, priority = 4): SchedulerTask => ({
  id,
  kind: 'study',
  title: id,
  hours: 2,
  windowStartMs: 0,
  extendedStartMs: 0,
  dueMs: 390 * M,
  priority,
  chunkMin: 60,
  dueDate: '2026-10-28',
  isDeliverable: true,
});

describe('chunksFor', () => {
  it('gives each block the latest start that leaves enough free time for it and the blocks after it', () => {
    const chunks = chunksFor(free, task('a'), [60, 60], 390 * M);
    expect(chunks.map((c) => c.latestStartMs / M)).toEqual([60, 330]); // counts free time, not unbroken runs
  });

  it('goes back before the first free cell when there is not enough time', () => {
    const chunks = chunksFor(free, task('a'), [120, 120], 390 * M);
    expect(chunks.map((c) => c.latestStartMs / M)).toEqual([-60, 60]);
  });
});

describe('bySlack', () => {
  it('sorts by latest start, then priority, then id', () => {
    const [x] = chunksFor(free, task('b', 2), [60], 390 * M);
    const [y] = chunksFor(free, task('a', 3), [60], 390 * M);
    const [z] = chunksFor(free, task('c', 1), [60], 100 * M);
    expect([x, y, z].sort(bySlack).map((c) => c.task.id)).toEqual(['c', 'b', 'a']);
  });
});
