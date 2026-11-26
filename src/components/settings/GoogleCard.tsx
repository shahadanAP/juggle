import { useEffect, useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'react-router-dom';
import { googleDisconnect, googleStart } from '../../lib/api';
import { useApp } from '../../lib/appState';
import { formatDateTime } from '../../lib/format';
import { Banner, Button, Icon } from '../ui';
import {
  cancelGoogleSync,
  googleStatus,
  googleVersion,
  setGoogleConnected,
  subscribeGoogle,
  syncGoogle,
} from './googleSync';
import { allowedRedirect, leaveTo } from './links';
import { AccountCard, ActionError } from './shared';
import { UnusableAnswer, useAction } from './useAction';

/** Google Calendar write-sync (FR-14): connect, sync now, disconnect. */
export function GoogleCard() {
  return (
    <AccountCard
      title="Google Calendar"
      icon="refresh"
      tone="teal"
      description="Puts your study blocks in a separate calendar called Juggle."
      demoText="Google Calendar needs an account, so it's off in the demo."
      signedOutText="Google Calendar needs an account, because it follows your saved plan."
    >
      {(uid) => <GooglePanel uid={uid} />}
    </AccountCard>
  );
}

interface Notice {
  tone: 'success' | 'info';
  text: string;
}

function returnNotice(returned: string | null): Notice | null {
  if (!returned) return null;
  return returned === 'connected'
    ? { tone: 'success', text: 'Google Calendar is connected. Use Sync now to add your plan.' }
    : { tone: 'info', text: "Google Calendar wasn't connected. You can try again any time." };
}

const eventWord = (n: number) => `${n} ${n === 1 ? 'event' : 'events'}`;

function GooglePanel({ uid }: { uid: string }) {
  const { state, stateLoading, saveStatus } = useApp();
  useSyncExternalStore(subscribeGoogle, googleVersion);
  const status = googleStatus(uid);
  const [params, setParams] = useSearchParams();
  const returned = params.get('google');
  const [notice, setNotice] = useState<Notice | null>(() => returnNotice(returned));
  const { busy, error, setError, run } = useAction();
  const tz = state?.input.profile.timezone;

  // Back from Google's consent screen. TODO confirm the return link with Tristan: /settings?google=connected
  useEffect(() => {
    if (!returned) return;
    if (returned === 'connected') setGoogleConnected(uid, true);
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('google');
        return next;
      },
      { replace: true },
    );
  }, [returned, uid, setParams]);

  const unsaved = saveStatus === 'pending' || saveStatus === 'saving' || saveStatus === 'error';

  function connect() {
    setNotice(null);
    void run(
      'connect',
      async (signal) => {
        const res = await googleStart({ signal });
        const url = allowedRedirect(res?.url, 'accounts.google.com');
        if (!url) throw new UnusableAnswer("The Google sign-in link didn't look right, so Juggle didn't open it.");
        return url;
      },
      leaveTo,
    );
  }

  function sync() {
    setNotice(null);
    void run(
      'sync',
      () => syncGoogle(uid),
      (outcome) => {
        if (outcome.ok) {
          setNotice({ tone: 'success', text: `Synced. ${eventWord(outcome.upserted)} added or updated, ${outcome.deleted} removed.` });
        } else if (!outcome.cancelled) {
          setNotice(null);
        }
      },
    );
  }

  function disconnect() {
    setNotice(null);
    void run(
      'disconnect',
      async () => {
        cancelGoogleSync();
        await googleDisconnect();
        setGoogleConnected(uid, false);
      },
      () =>
        setNotice({
          tone: 'info',
          text: "Disconnected. Juggle won't change your Google Calendar again. You can delete the Juggle calendar in Google if you like.",
        }),
      { not_found: "Google Calendar couldn't be disconnected just now. You can also remove Juggle's access in your Google account settings." },
    );
  }

  const last = status.last;
  return (
    <div>
      <p className="flex items-center gap-2 text-sm font-medium text-ink">
        <Icon name={status.connected ? 'check-circle' : 'info'} size={18} className={status.connected ? 'text-ok' : 'text-ink-muted'} />
        {status.connected ? 'Connected on this device' : 'Not connected on this device'}
      </p>
      <p className="mt-1 max-w-prose text-sm text-ink-soft">
        {status.connected
          ? 'Juggle also syncs by itself after you accept a rebalance.'
          : "You'll choose your Google account on Google's own page. Juggle writes only to its own calendar."}
      </p>

      {notice ? (
        <Banner tone={notice.tone} className="mt-3" onDismiss={() => setNotice(null)}>
          {notice.text}
        </Banner>
      ) : null}
      {!notice && last ? (
        last.ok ? (
          <p role="status" className="mt-2 text-sm text-ink-muted">
            Last sync {formatDateTime(last.at, tz)}: {eventWord(last.upserted ?? 0)} added or updated, {last.deleted ?? 0} removed.
          </p>
        ) : (
          <Banner tone="info" className="mt-3">
            {last.message} ({formatDateTime(last.at, tz)})
          </Banner>
        )
      ) : null}

      <div className="mt-3 flex flex-wrap gap-3">
        {status.connected ? null : (
          <Button
            variant="secondary"
            onClick={connect}
            disabled={busy !== null}
            loading={busy === 'connect'}
            loadingText="Opening Google…"
            icon={<Icon name="calendar" size={18} />}
          >
            Connect Google Calendar
          </Button>
        )}
        <Button
          variant={status.connected ? 'secondary' : 'ghost'}
          onClick={sync}
          disabled={busy !== null || unsaved || !state}
          loading={busy === 'sync' || status.syncing}
          loadingText="Syncing…"
          icon={<Icon name="refresh" size={18} />}
          aria-describedby="google-sync-note"
        >
          Sync now
        </Button>
        {status.connected ? (
          <Button variant="ghost" onClick={disconnect} disabled={busy !== null} loading={busy === 'disconnect'} loadingText="Disconnecting…">
            Disconnect
          </Button>
        ) : null}
      </div>
      <p id="google-sync-note" className="mt-2 max-w-prose text-sm text-ink-muted">
        {!state
          ? stateLoading
            ? 'Loading your plan…'
            : 'Build a plan first, then there will be something to sync.'
          : unsaved
            ? 'Sync now is ready once your latest change is saved.'
            : status.connected
              ? 'Sync uses your saved plan.'
              : 'Connected on another device already? Sync now works here too.'}
      </p>
      <ActionError message={error} onDismiss={() => setError(null)} />
    </div>
  );
}
