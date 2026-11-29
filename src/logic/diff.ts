// What changed between two plans, matched by stable block id.
import type { MovedBlock, PlanBlock, RebalanceDiff } from '../types/index.js';
import { instantMs } from './time.js';

const sameTime = (a: PlanBlock, b: PlanBlock) =>
  instantMs(a.start) === instantMs(b.start) && instantMs(a.end) === instantMs(b.end);

export function diffBlocks(before: PlanBlock[], after: PlanBlock[]): RebalanceDiff {
  const old = new Map(before.map((b) => [b.id, b]));
  const present = new Set(after.map((b) => b.id));
  const moved: MovedBlock[] = after.flatMap((b) => {
    const was = old.get(b.id);
    if (!was || sameTime(was, b)) return [];
    const from = { start: was.start, end: was.end };
    return [{ blockId: b.id, title: b.title, from, to: { start: b.start, end: b.end } }];
  });
  return {
    moved,
    added: after.filter((b) => !old.has(b.id)),
    removed: before.filter((b) => !present.has(b.id)),
    protectedTouched: false, // the scheduler never places anything in protected time
  };
}
