// Daily check-in carry-over (FR-24): a block answered "not done" or "partly" becomes a
// `carry:<blockId>` task, due when the original work is due. It is rebuilt from the check-ins each
// time, so carried hours are never lost; if they can't fit they are reported as unplaced.
import type { PlanBlock, PlannerInput } from '../types/index.js';
import { gridMinutes } from './chunks.js';
import { schedulerTasks, type SchedulerTask } from './tasks.js';
import { elapsedHours, instantMs, localDateOf, toIso, zoneOf } from './time.js';

const CARRIED = ' (carried over)';

/** The student's last word on each block, from check-ins up to today. A later "done" wins. */
function finalAnswers(input: PlannerInput, blocks: Map<string, PlanBlock>, today: string, zone: string) {
  const answers = new Map<string, 'partly' | 'not_done' | 'done'>();
  const checkins = [...input.checkins].filter((c) => c.date <= today).sort((a, b) => (a.date < b.date ? -1 : 1));
  for (const c of checkins) {
    for (const [id, answer] of Object.entries(c.results)) {
      const block = blocks.get(id);
      if (!block || localDateOf(block.start, zone) > c.date || answers.get(id) === 'done') continue;
      answers.set(id, answer);
    }
  }
  return answers;
}

/** Carry-over tasks for the locked blocks the student didn't finish, and the ids of those blocks. */
export function carryTasks(input: PlannerInput, locked: PlanBlock[], fromMs: number) {
  const zone = zoneOf(input);
  const blocks = new Map(locked.map((b) => [b.id, b]));
  const answers = finalAnswers(input, blocks, localDateOf(toIso(fromMs), zone), zone);
  const known = new Map(schedulerTasks(input).map((t) => [t.id, t]));
  const tasks: SchedulerTask[] = [];
  const carried = new Set<string>();
  // Oldest blocks first, so a carried block that is itself carried again finds its parent task.
  for (const block of [...blocks.values()].sort((a, b) => instantMs(a.start) - instantMs(b.start) || (a.id < b.id ? -1 : 1))) {
    const answer = answers.get(block.id);
    const parent = known.get(block.taskId);
    if (!parent || (answer !== 'partly' && answer !== 'not_done')) continue;
    const full = elapsedHours(instantMs(block.start), instantMs(block.end));
    const hours = answer === 'partly' ? gridMinutes(full / 2) / 60 : full;
    const title = `${block.title.replace(CARRIED, '')}${CARRIED}`;
    const task = { ...parent, id: `carry:${block.id}`, title, hours, windowStartMs: fromMs, extendedStartMs: fromMs, isDeliverable: false };
    known.set(task.id, task);
    tasks.push(task);
    carried.add(block.id);
  }
  return { tasks, carried };
}
