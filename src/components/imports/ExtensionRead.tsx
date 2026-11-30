import { useEffect, useRef } from 'react';
import type { D2lSnapshot } from '../../types';
import { ConnectHelp } from '../tutorials/ConnectHelp';
import { Button, Icon } from '../ui';
import { ago, snapshotCounts } from './d2lSnapshot';
import { plural } from './rows';
import { useD2lExtension } from './useD2lExtension';

/** Desktop Chrome or Edge, where the extension can be installed. */
function canInstall(): boolean {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  return /\b(Chrome|Edg)\//.test(ua) && !/Mobile|Android|CriOS|EdgiOS/.test(ua);
}

const ROUTE_NAMES: Record<string, string> = {
  dropbox: 'assignments',
  quizzes: 'quizzes',
  calendar: 'calendar events',
  content: 'course content',
  submissions: 'hand-ins',
};

/** Marks have their own card on Courses, so their routes aren't mentioned with the due dates. */
const isDue = (s: D2lSnapshot['skipped'][number]) => !s.route.startsWith('grade');

/** "quizzes and calendar events", from routes like "quizzes/1234". */
function skippedParts(snapshot: D2lSnapshot): string {
  const names = [...new Set(snapshot.skipped.filter(isDue).map((s) => ROUTE_NAMES[s.route.split('/')[0]] ?? 'other pages'))];
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * "Read from D2L" through the Juggle Chrome extension. Shown at the top of the D2L options when the
 * extension is installed; otherwise one quiet line on desktop Chrome saying it exists. Hands the
 * snapshot over; nothing is saved here.
 */
export function ExtensionRead({
  onSnapshot,
  disabled,
  onReady,
  autoUse = false,
}: {
  onSnapshot: (snapshot: D2lSnapshot) => void;
  disabled?: boolean;
  /** Hand over the last read as soon as it's there, without a press (setup, where D2L was just connected). */
  autoUse?: boolean;
  /** Told whether a read is ready to use, so the screen can make it the main button. */
  onReady?: (ready: boolean) => void;
}) {
  const { ext, waiting, timedOut, readNow, cancel } = useD2lExtension();
  const ready = ext.kind === 'there' && !!ext.status.snapshot;
  useEffect(() => {
    onReady?.(ready);
  }, [ready, onReady]);
  const used = useRef(false);
  const lastRead = ext.kind === 'there' ? ext.status.snapshot : null;
  useEffect(() => {
    if (!autoUse || used.current || !lastRead || waiting || disabled) return;
    used.current = true;
    onSnapshot(lastRead);
  }, [autoUse, lastRead, waiting, disabled, onSnapshot]);

  if (ext.kind === 'checking') return null;
  if (ext.kind === 'absent') {
    // Not added yet: the video and the download, right where D2L is read.
    return canInstall() ? (
      <ConnectHelp open note="Add Juggle for D2L once and it reads your courses and due dates in one tap, with no link to copy." />
    ) : (
      <ConnectHelp note="Juggle for D2L works in Chrome or Edge on a computer. Here, use the calendar link or file below." />
    );
  }

  const { snapshot, error } = ext.status;
  async function again() {
    const fresh = await readNow();
    if (fresh) onSnapshot(fresh);
  }

  const problem =
    error === 'signed-out'
      ? 'D2L asked you to sign in. Sign in to D2L in this browser, then read again.'
      : error === 'no-api'
        ? "This D2L doesn't let the extension read it. Use your calendar link below instead."
        : error === 'failed'
          ? "The last read from D2L didn't work. Try again, or use your calendar link below."
          : timedOut
            ? "D2L didn't finish in time. Check the D2L tab is signed in, then read again."
            : null;

  return (
    <section aria-label="Read from D2L" className="space-y-3 rounded-card border-2 border-brand-200 bg-brand-50/60 px-4 py-4">
      <div className="flex items-start gap-2">
        <Icon name="bolt" size={20} className="mt-0.5 shrink-0 text-brand-700" />
        <div className="min-w-0">
          <p className="font-semibold text-ink">Read straight from D2L</p>
          <p className="nums text-sm text-ink-soft" role="status">
            {waiting
              ? 'Reading D2L in another tab. Keep it open; this takes a few seconds.'
              : snapshot
                ? `Last read ${ago(snapshot.readAt)} · ${plural(snapshotCounts(snapshot).courses, 'course')}, ${plural(snapshotCounts(snapshot).due, 'due date')}.`
                : 'The Juggle extension is installed. Open D2L once, signed in, and it reads your courses.'}
          </p>
        </div>
      </div>
      {problem && !waiting ? <p className="text-sm font-medium text-ink">{problem}</p> : null}
      {snapshot && snapshot.skipped.some(isDue) && !waiting ? (
        <p className="text-sm text-ink-soft">D2L didn&apos;t let Juggle read some {skippedParts(snapshot)}, so check D2L for anything missing.</p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        {snapshot ? (
          <>
            <Button onClick={() => onSnapshot(snapshot)} disabled={disabled || waiting} icon={<Icon name="download" size={18} />}>
              Read from D2L
            </Button>
            <Button variant="ghost" onClick={() => void again()} loading={waiting} loadingText="Reading D2L…" disabled={disabled} icon={<Icon name="refresh" size={16} />}>
              Read again now
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={() => void again()} loading={waiting} loadingText="Reading D2L…" disabled={disabled} icon={<Icon name="arrow-up-right" size={16} />}>
            Open D2L and read
          </Button>
        )}
        {waiting ? (
          <Button variant="ghost" onClick={cancel}>
            Cancel
          </Button>
        ) : null}
      </div>
      <p className="text-xs text-ink-muted">Your D2L sign-in stays in your browser. You check every due date before it&apos;s saved.</p>
      <ConnectHelp />
    </section>
  );
}
