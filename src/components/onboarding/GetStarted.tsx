import { useEffect, useState } from 'react';
import { useApp } from '../../lib/appState';
import { d2lConnected, markD2lConnected } from '../../lib/connectD2l';
import { plural } from '../imports/rows';
import { useD2lExtension } from '../imports/useD2lExtension';
import { TutorialVideo } from '../tutorials/TutorialVideo';
import { CONNECT_D2L } from '../tutorials/tutorials';
import { Button, Card, Icon, buttonClasses } from '../ui';

export const EXTENSION_ZIP = '/downloads/juggle-for-d2l.zip';

/** Desktop Chrome or Edge, where the extension can be added. */
function canInstall(): boolean {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  return /\b(Chrome|Edg)\//.test(ua) && !/Mobile|Android|CriOS|EdgiOS/.test(ua);
}

/** Live "is D2L connected?" status. Remounted by "Check again". */
function ConnectStatus() {
  const { ext, waiting, readNow } = useD2lExtension();
  const { mode, user } = useApp();
  const scope = mode === 'signedIn' ? (user?.id ?? null) : null;
  const connected = ext.kind === 'there' && !!ext.status.snapshot;
  // Connected for real: Juggle stops asking.
  useEffect(() => {
    if (connected) markD2lConnected(scope);
  }, [connected, scope]);
  if (ext.kind === 'checking') return <p className="text-sm text-ink-soft">Looking for the extension…</p>;
  if (ext.kind === 'absent') {
    return (
      <p className="text-sm text-ink-soft">
        {canInstall()
          ? 'Not added yet. When it shows in chrome://extensions, press Check again.'
          : "Juggle for D2L works in Chrome or Edge on a computer. On this device, you can set up by hand: it's the same plan."}
      </p>
    );
  }
  const { snapshot } = ext.status;
  if (!snapshot) {
    return (
      <div className="space-y-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          <Icon name="check-circle" size={18} className="text-brand-700" /> Extension added
        </p>
        <p className="text-sm text-ink-soft">Now open D2L once, signed in, so it can read your courses.</p>
        <Button size="sm" onClick={() => void readNow()} loading={waiting} loadingText="Reading D2L…" icon={<Icon name="arrow-up-right" size={16} />}>
          Open D2L and read
        </Button>
      </div>
    );
  }
  const due = snapshot.items.filter((i) => i.due).length;
  return (
    <div className="space-y-1">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
        <Icon name="check-circle" size={18} className="text-brand-700" /> D2L connected
      </p>
      <p className="nums text-sm text-ink-soft">
        {plural(snapshot.courses.length, 'course')} · {plural(due, 'due date')}
        {snapshot.files ? ` · ${plural(snapshot.files.length, 'lecture PDF')}` : ''}. In the next steps, choose{' '}
        <span className="font-semibold text-ink">Set up from D2L</span> to bring them in.
      </p>
    </div>
  );
}

/**
 * Before setup, once per account: a one-minute video on adding Juggle for D2L, the download, and a
 * live check that D2L is connected. Everything after works without it, so it can be skipped.
 */
export function GetStarted({ onDone, doneLabel = 'Set up my semester' }: { onDone: (connected: boolean) => void; doneLabel?: string }) {
  const [check, setCheck] = useState(0);
  const { mode, user } = useApp();
  const scope = mode === 'signedIn' ? (user?.id ?? null) : null;
  return (
    <Card title="First, connect D2L" description="Juggle reads your courses, due dates and lecture PDFs from D2L, so setting up your semester takes minutes, not an evening.">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <TutorialVideo tutorial={CONNECT_D2L} />
        <div className="space-y-4">
          <a href={EXTENSION_ZIP} download className={buttonClasses('primary', 'md', true)}>
            <Icon name="download" size={18} />
            Download Juggle for D2L
          </a>
          <p className="text-xs text-ink-muted">
            A small Chrome extension. It only reads your own D2L pages, and your D2L sign-in never leaves your browser.
          </p>
          <section aria-label="D2L connection" className="rounded-card border-2 border-brand-200 bg-brand-50/60 p-4">
            <ConnectStatus key={check} />
            <Button size="sm" variant="ghost" className="mt-2" onClick={() => setCheck((n) => n + 1)} icon={<Icon name="refresh" size={14} />}>
              Check again
            </Button>
          </section>
          <div className="flex flex-wrap gap-3 border-t border-line pt-4">
            <Button onClick={() => onDone(d2lConnected(scope))} icon={<Icon name="arrow-right" size={18} />}>
              {doneLabel}
            </Button>
            <Button variant="ghost" onClick={() => onDone(false)}>
              Skip for now
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
