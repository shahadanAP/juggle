// Study methods: the same work, planned in the shape of a study technique. Each method only changes
// how sessions are cut, spaced, mixed and named; deadlines, shifts, classes and protected time are
// treated exactly as before, and no hours are ever dropped.
import type { PlanBlock, PlannerInput } from '../types/index.js';
import type { SchedulerTask } from './tasks.js';
import { instantMs } from './time.js';

export type StudyMethodId = 'balanced' | 'spaced' | 'retrieval' | 'interleaved' | 'pomodoro';

export interface StudyRules {
  chunkMin?: number; // preferred session length, instead of the task's own
  perTaskPerDay?: number; // sessions of one task in a day, while there is room (default 2)
  startEarly?: boolean; // open each task's window twice as early
  interleave?: boolean; // avoid back-to-back sessions of the same course while there is room
  names?: 'practice' | 'pomodoro'; // how sessions are named
  catchUp?: boolean; // reading and recruiting time may move later, while still useful
  realistic?: boolean; // keep out of travel, rest, meals and free time (see day.ts)
}

/** What every plan made in the app asks for: a day a student can really live. */
export const REAL_DAY: StudyRules = { catchUp: true, realistic: true };

export const STUDY_RULES: Record<StudyMethodId, StudyRules> = {
  balanced: REAL_DAY,
  spaced: { ...REAL_DAY, perTaskPerDay: 1, startEarly: true },
  retrieval: { ...REAL_DAY, startEarly: true, names: 'practice' },
  interleaved: { ...REAL_DAY, interleave: true, perTaskPerDay: 1 },
  pomodoro: { ...REAL_DAY, chunkMin: 60, names: 'pomodoro' },
};

/** What a task belongs to: its course, or the task itself for applications and the like. */
export function groupOf(input: PlannerInput, taskId: string): string {
  const id = taskId.replace(/^(carry:)+/, '');
  if (id.startsWith('upkeep:')) return id.split(':')[1] ?? id;
  if (id.startsWith('prep:')) {
    const deliverable = id.slice(5);
    return input.courses.find((c) => c.deliverables.some((d) => d.id === deliverable))?.id ?? id;
  }
  return id;
}

const GAP_MS = 30 * 60_000;

/** True when a session at `span` would sit right next to another session of the same group. */
export function crowdsGroup(input: PlannerInput, blocks: PlanBlock[], taskId: string, span: { startMs: number; endMs: number }): boolean {
  const group = groupOf(input, taskId);
  // The cheap time check first: most blocks are nowhere near, so their group is never looked up.
  return blocks.some(
    (b) => instantMs(b.start) < span.endMs + GAP_MS + 1 && instantMs(b.end) > span.startMs - GAP_MS - 1 && groupOf(input, b.taskId) === group,
  );
}

const minutesOf = (b: PlanBlock) => (instantMs(b.end) - instantMs(b.start)) / 60_000;

/**
 * Names the newly planned sessions the way the method works. Retrieval practice: exam preparation
 * starts with self-quizzing and its later half is practice tests. Pomodoro: how many 25-minute
 * rounds fit. Sessions that were already on the plan keep their names.
 */
export function nameSessions(blocks: PlanBlock[], fresh: ReadonlySet<string>, tasks: SchedulerTask[], rules: StudyRules): PlanBlock[] {
  if (!rules.names) return blocks;
  const exams = new Set(tasks.filter((t) => t.exam).map((t) => t.id));
  const order = new Map<string, PlanBlock[]>();
  for (const b of blocks) if (fresh.has(b.id)) order.set(b.taskId, [...(order.get(b.taskId) ?? []), b]);
  return blocks.map((b) => {
    if (!fresh.has(b.id) || b.kind !== 'study') return b;
    if (rules.names === 'pomodoro') {
      const rounds = Math.max(1, Math.round(minutesOf(b) / 30));
      return { ...b, title: `${b.title} · ${rounds} × 25 min` };
    }
    if (!exams.has(b.taskId)) return { ...b, title: `${b.title} · self-quiz` };
    const sittings = order.get(b.taskId) ?? [];
    const later = sittings.indexOf(b) >= Math.floor(sittings.length / 2);
    return { ...b, title: `${b.title} · ${later ? 'practice test' : 'self-quiz'}` };
  });
}
