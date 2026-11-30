import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { D2lSnapshot } from '../../types';
import { useApp } from '../../lib/appState';
import { d2lConnected, markD2lConnected } from '../../lib/connectD2l';
import { extensionReachable } from '../../lib/d2l/extension';
import { plural } from '../imports/rows';
import { useD2lExtension } from '../imports/useD2lExtension';
import { TutorialVideo } from '../tutorials/TutorialVideo';
import { EXTENSION_ZIP } from '../tutorials/links';
import { CONNECT_D2L } from '../tutorials/tutorials';
import { Button, Icon, buttonClasses } from '../ui';


/** Desktop Chrome or Edge, where the extension can be added. */
function canInstall(): boolean {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  return /\b(Chrome|Edg)\//.test(ua) && !/Mobile|Android|CriOS|EdgiOS/.test(ua);
}

const DOWNLOADED = 'juggle:extensionDownloaded';

/**
 * After "Download", the student goes off to add the extension. When they come back, reload once if
 * this page can't see an extension yet: Chrome only connects a page to an extension added before the
 * page loaded. Nothing is lost; this screen holds no answers.
 */
function useReloadAfterInstall() {
  useEffect(() => {
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      let downloaded = false;
      try {
        downloaded = window.sessionStorage.getItem(DOWNLOADED) === '1';
      } catch {
        downloaded = false;
      }
      if (downloaded && hiddenAt && Date.now() - hiddenAt > 2000 && !extensionReachable() && canInstall()) window.location.reload();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);
}

function rememberDownload() {
  try {
    window.sessionStorage.setItem(DOWNLOADED, '1');
  } catch {
    // Private mode: "Check again" or a reload still finds it.
  }
}

/** Live "is D2L connected?" status: keeps checking until D2L has been read. Remounted by "Check again". */
function ConnectStatus({ onSnapshot }: { onSnapshot?: (snapshot: D2lSnapshot) => void }) {
  const { ext, waiting, readNow } = useD2lExtension({ watch: true });
  const { mode, user } = useApp();
  const scope = mode === 'signedIn' ? (user?.id ?? null) : null;
  const read = ext.kind === 'there' ? ext.status.snapshot : null;
  const handed = useRef<string | null>(null);
  // Connected for real: Juggle stops asking, and setup takes the courses.
  useEffect(() => {
    if (!read) return;
    markD2lConnected(scope);
    if (onSnapshot && handed.current !== read.readAt) {
      handed.current = read.readAt;
      onSnapshot(read);
    }
  }, [read, scope, onSnapshot]);
  if (ext.kind === 'checking') return <p className="text-sm text-ink-soft">Looking for the extension…</p>;
  if (ext.kind === 'absent') {
    return (
      <p className="text-sm text-ink-soft">
        {canInstall()
          ? 'Not added yet.'
          : 'This works in Chrome or Edge on a computer. Here, you can fill things in by hand.'}
      </p>
    );
  }
  const { snapshot } = ext.status;
  if (!snapshot) {
    return (
      <div className="space-y-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          <Icon name="check-circle" size={18} className="text-brand-700" /> Added. Now open D2L once.
        </p>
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
        {snapshot.files ? ` · ${plural(snapshot.files.length, 'lecture PDF')}` : ''}.
        {onSnapshot ? null : (
          <>
            {' '}New due dates, lectures and hand-ins show up on Home.
          </>
        )}
      </p>
    </div>
  );
}

function Numbered({ n, title, children }: { n: number; title: string; children?: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden="true" className="nums grid size-8 shrink-0 place-items-center rounded-full bg-highlight font-display text-sm font-extrabold text-ink">
        {n}
      </span>
      <div className="min-w-0 flex-1 pt-1">
        <p className="font-semibold text-ink">{title}</p>
        {children ? <div className="mt-2">{children}</div> : null}
      </div>
    </li>
  );
}

/**
 * Connecting D2L: the video, and three steps (download, add to Chrome, open D2L) with a live check
 * in the last one. `onSnapshot` gets the read as soon as there is one.
 */
export function ConnectD2lPanel({ onSnapshot, children }: { onSnapshot?: (snapshot: D2lSnapshot) => void; children?: ReactNode }) {
  const [check, setCheck] = useState(0);
  useReloadAfterInstall();
  return (
    <div className="space-y-5">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-start">
        <TutorialVideo tutorial={CONNECT_D2L} foldSteps />
        <ol className="space-y-5 rounded-card bg-paper-sunk/60 p-4 sm:p-5" aria-label="Connect D2L in three steps">
          <Numbered n={1} title="Download it">
            <a href={EXTENSION_ZIP} download onClick={rememberDownload} className={buttonClasses('primary', 'md', true)}>
              <Icon name="download" size={18} />
              Download Juggle for D2L
            </a>
          </Numbered>
          <Numbered n={2} title="Add it to Chrome">
            <p className="text-sm text-ink-soft">The video shows each click. About a minute.</p>
          </Numbered>
          <Numbered n={3} title="Open D2L and sign in">
            <section aria-label="D2L connection" className="rounded-control border border-line bg-paper-raised p-3">
              <ConnectStatus key={check} onSnapshot={onSnapshot} />
              <Button size="sm" variant="ghost" className="mt-1 -ml-2" onClick={() => setCheck((n) => n + 1)} icon={<Icon name="refresh" size={14} />}>
                Check again
              </Button>
            </section>
          </Numbered>
        </ol>
      </div>
      {children ? <div className="flex flex-wrap items-center gap-3">{children}</div> : null}
    </div>
  );
}

/** `/connect`, for a student who already has a plan: the connect panel, then back to Home. */
export function GetStarted({ onDone, doneLabel = 'Set up my semester' }: { onDone: (connected: boolean) => void; doneLabel?: string }) {
  const { mode, user } = useApp();
  const scope = mode === 'signedIn' ? (user?.id ?? null) : null;
  return (
    <div className="mt-6">
      <ConnectD2lPanel>
        <Button onClick={() => onDone(d2lConnected(scope))} icon={<Icon name="arrow-right" size={18} />}>
          {doneLabel}
        </Button>
        <Button variant="ghost" onClick={() => onDone(false)}>
          Skip for now
        </Button>
      </ConnectD2lPanel>
    </div>
  );
}
