// Where study went when the calendar changed: from which time to which. Said in words by the chat and
// the voice, and drawn on the calendar (MoveMarks.tsx), which reads the latest change from here.
import { useSyncExternalStore } from 'react';
import { DateTime } from 'luxon';
import type { ISODateTime, PlanBlock } from '../../types';

export interface Span {
  start: ISODateTime;
  end: ISODateTime;
}

export interface SessionMove {
  title: string;
  /** The time it had. */
  from: Span[];
  /** The time it has now; empty when there was no free time for it. */
  to: Span[];
}

type Range = [number, number];

function merge(ranges: Range[]): Range[] {
  const out: Range[] = [];
  for (const [a, b] of [...ranges].sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

const span = ([a, b]: Range): Span => ({ start: new Date(a).toISOString(), end: new Date(b).toISOString() });

/**
 * The sessions each piece of work lost from one calendar to the next, and the ones it has instead.
 * Back-to-back blocks count as one session, so only sittings that really changed are listed.
 */
export function scheduleMoves(before: PlanBlock[], after: PlanBlock[], now: ISODateTime): SessionMove[] {
  const nowMs = Date.parse(now);
  const of = (blocks: PlanBlock[], taskId: string) => merge(blocks.filter((b) => b.taskId === taskId && !b.done && Date.parse(b.end) > nowMs).map((b) => [Date.parse(b.start), Date.parse(b.end)]));
  const missing = (from: Range[], other: Range[]) => from.filter(([a, b]) => !other.some(([x, y]) => x === a && y === b));
  const ids = [...new Set(before.map((b) => b.taskId))];
  return ids
    .flatMap((taskId) => {
      const [was, is] = [of(before, taskId), of(after, taskId)];
      const from = missing(was, is);
      if (!from.length) return [];
      return [{ title: before.find((b) => b.taskId === taskId)!.title, from: from.map(span), to: missing(is, was).map(span) }];
    })
    .sort((a, b) => a.from[0].start.localeCompare(b.from[0].start));
}

/** "Thu Dec 3, 8 to 9 am" */
export function spanText({ start, end }: Span, tz: string): string {
  const day = DateTime.fromISO(start, { zone: tz }).toFormat('ccc LLL d', { locale: 'en-US' });
  const clock = (iso: string) => DateTime.fromISO(iso, { zone: tz }).toFormat('h:mm a', { locale: 'en-US' }).replace(':00', '').toLowerCase();
  const [a, b] = [clock(start), clock(end)];
  return `${day}, ${a.slice(-2) === b.slice(-2) ? a.slice(0, -3) : a} to ${b}`;
}

/** Two times in full; more than that, the first and how many others (the calendar marks them all). */
const joined = (spans: Span[], tz: string) => (spans.length > 2 ? `${spanText(spans[0], tz)} (and ${spans.length - 1} other times)` : spans.map((s) => spanText(s, tz)).join(' and '));

/** One sentence per move, old time then new. */
export function moveSentence(move: SessionMove, tz: string): string {
  if (!move.to.length) return `${move.title} (${joined(move.from, tz)}) is off the calendar now, with no new time.`;
  return `Moved ${move.title} from ${joined(move.from, tz)} to ${joined(move.to, tz)}.`;
}

export function moveSentences(moves: SessionMove[], tz: string, most = 6): string[] {
  const lines = moves.slice(0, most).map((m) => moveSentence(m, tz));
  return moves.length > most ? [...lines, `${moves.length - most} more moved, marked on the calendar.`] : lines;
}

export interface ShownMoves {
  /** New each time they are shown, so the calendar plays them again. */
  id: number;
  moves: SessionMove[];
  /** The marks on the grid are up; the list above it stays until closed. */
  marked: boolean;
}

/** How long the marks stay on the grid. */
export const MARKS_MS = 16_000;

let shown: ShownMoves | null = null;
let last: SessionMove[] = [];
let count = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
function set(next: ShownMoves | null) {
  shown = next;
  listeners.forEach((l) => l());
}

/** Draws these moves on the calendar and lists them. Nothing to move clears what was shown. */
export function showMoves(moves: SessionMove[]) {
  clearTimeout(timer);
  if (!moves.length) return set(null);
  last = moves;
  set({ id: ++count, moves, marked: true });
  timer = setTimeout(() => shown && set({ ...shown, marked: false }), MARKS_MS);
}

/** Plays the last change again; false when there is none. */
export function replayMoves(): boolean {
  if (!last.length) return false;
  showMoves(last);
  return true;
}

export function hideMoves() {
  clearTimeout(timer);
  set(null);
}

/** The change was taken back: it can't be shown again either. */
export function forgetMoves() {
  last = [];
  hideMoves();
}

export const lastMoves = () => last;

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const useShownMoves = () => useSyncExternalStore(subscribe, () => shown, () => shown);
