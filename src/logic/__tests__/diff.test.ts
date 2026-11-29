import { describe, expect, it } from 'vitest';
import type { PlanBlock } from '../../types/index.js';
import { diffBlocks } from '../diff.js';

const block = (id: string, hour: number): PlanBlock => ({
  id,
  taskId: 't',
  title: 'Prep',
  kind: 'study',
  start: `2026-10-20T${hour}:00:00Z`,
  end: `2026-10-20T${hour + 1}:00:00Z`,
  pinned: false,
  done: false,
});

describe('diffBlocks', () => {
  it('sorts changes into moved, added and removed', () => {
    const diff = diffBlocks([block('a', 15), block('b', 16), block('c', 17)], [block('a', 15), block('b', 20), block('d', 17)]);
    expect(diff.moved).toEqual([
      {
        blockId: 'b',
        title: 'Prep',
        from: { start: '2026-10-20T16:00:00Z', end: '2026-10-20T17:00:00Z' },
        to: { start: '2026-10-20T20:00:00Z', end: '2026-10-20T21:00:00Z' },
      },
    ]);
    expect(diff.added.map((b) => b.id)).toEqual(['d']);
    expect(diff.removed.map((b) => b.id)).toEqual(['c']);
    expect(diff.protectedTouched).toBe(false);
  });

  it('reports nothing for the same plan', () => {
    const plan = [block('a', 15)];
    expect(diffBlocks(plan, structuredClone(plan))).toMatchObject({ moved: [], added: [], removed: [] });
  });
});
