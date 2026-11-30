import { useState } from 'react';
import { useUpdateReady } from '../lib/appUpdate';
import { Button, Icon } from './ui';

/** Changes are saved within a second; a refresh waits for that. */
const SAVE_WAIT_MS = 1200;

/** "A new version is ready", once one is, on any screen. */
export function UpdateToast() {
  const ready = useUpdateReady();
  const [later, setLater] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!ready || later) return null;
  return (
    <div
      role="status"
      className="fixed bottom-[calc(env(safe-area-inset-bottom)+84px)] left-1/2 z-[470] flex w-max max-w-[calc(100vw-1.5rem)] -translate-x-1/2 items-center gap-2 rounded-full border border-line bg-paper-raised py-1.5 pr-1.5 pl-4 shadow-float lg:bottom-6"
    >
      <Icon name="sparkle" size={16} className="shrink-0 text-brand-700" />
      <p className="text-sm font-semibold text-ink">A new version of Juggle is ready.</p>
      <Button
        size="sm"
        loading={busy}
        loadingText="Refreshing…"
        onClick={() => {
          setBusy(true);
          setTimeout(() => location.reload(), SAVE_WAIT_MS);
        }}
      >
        Refresh
      </Button>
      <button type="button" aria-label="Later" onClick={() => setLater(true)} className="grid size-10 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-paper-sunk">
        <Icon name="x" size={16} />
      </button>
    </div>
  );
}
