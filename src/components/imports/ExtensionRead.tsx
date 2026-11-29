import { useEffect } from 'react';
import { EXT_INSTALL_URL } from '../../lib/d2l/extension';
import type { D2lSnapshot } from '../../types';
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
  grades: 'marks',
  gradeItems: 'grade weights',
};

/** "quizzes and calendar events", from routes like "quizzes/1234". */
function skippedParts(snapshot: D2lSnapshot): string {
  const names = [...new Set(snapshot.skipped.map((s) => ROUTE_NAMES[s.route.split('/')[0]] ?? 'other pages'))];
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
}: {
  onSnapshot: (snapshot: D2lSnapshot) => void;
  disabled?: boolean;
  /** Told whether a read is ready to use, so the screen can make it the main button. */
  onReady?: (ready: boolean) => void;
}) {
  const { ext, waiting, timedOut, readNow, cancel } = useD2lExtension();
  const ready = ext.kind === 'there' && !!ext.status.snapshot;
  useEffect(() => {
    onReady?.(ready);
  }, [ready, onReady]);

  if (ext.kind === 'checking') return null;
  if (ext.kind === 'absent') {
    if (!canInstall()) return null;
    return (
      <p className="flex items-start gap-1.5 text-sm text-ink-soft">
        <Icon name="bolt" size={16} className="mt-0.5 shrink-0 text-brand-600" />
        <span>
          On Chrome or Edge, the Juggle extension reads your D2L due dates in one tap, with no link to copy.{' '}
          <a href={EXT_INSTALL_URL} target="_blank" rel="noreferrer" className="font-medium text-brand-700 underline underline-offset-2">
            How to install it
          </a>
        </span>
      </p>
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
      {snapshot && snapshot.skipped.length > 0 && !waiting ? (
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
    </section>
  );
}
