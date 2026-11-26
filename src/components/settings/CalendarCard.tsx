import { useState } from 'react';
import { createCalendarToken } from '../../lib/api';
import { useApp } from '../../lib/appState';
import { toICS } from '../../lib/engine';
import { nowIso } from '../../lib/format';
import { writeLocal } from '../../lib/localData';
import { Button, Icon } from '../ui';
import { KEYS, readFeed, type FeedLink } from './device';
import { downloadText, shownUrl } from './links';
import { AccountCard, ActionError, ConfirmPanel, CopyField } from './shared';
import { UnusableAnswer, useAction } from './useAction';

/** Subscribe link (.ics feed) and "Download .ics". */
export function CalendarCard() {
  return (
    <AccountCard
      title="Calendar feed"
      icon="calendar"
      tone="lilac"
      description="See your Juggle study blocks in any calendar app."
      demoText="The subscribe link needs an account. In the demo you can still download the file above."
      signedOutText="The subscribe link needs an account, because it follows your saved plan. Downloading a file works without one."
      before={<DownloadIcs />}
    >
      {(uid) => <FeedLinkPanel uid={uid} />}
    </AccountCard>
  );
}

function DownloadIcs() {
  const { state } = useApp();
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const schedule = state?.schedule ?? null;

  function download() {
    if (!state || !schedule) return;
    setError(null);
    setNote('');
    try {
      downloadText('juggle-plan.ics', toICS(schedule, state.input), 'text/calendar;charset=utf-8');
      setNote('Downloaded juggle-plan.ics.');
    } catch {
      setError("The calendar file can't be made right now. Your plan is safe.");
    }
  }

  return (
    <div className="mb-5 border-b border-line pb-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-prose">
          <h3 className="font-medium text-ink">Download a calendar file</h3>
          <p className="text-sm text-ink-soft">A copy of your plan as it is now. It doesn&apos;t update by itself.</p>
        </div>
        <Button
          variant="secondary"
          onClick={download}
          disabled={!schedule}
          icon={<Icon name="download" size={18} />}
          aria-describedby={schedule ? undefined : 'ics-empty'}
        >
          Download .ics
        </Button>
      </div>
      {schedule ? null : (
        <p id="ics-empty" className="mt-2 text-sm text-ink-muted">
          There&apos;s no planned week to download yet.
        </p>
      )}
      <p role="status" className="text-sm text-ink-soft">
        {note}
      </p>
      <ActionError message={error} onDismiss={() => setError(null)} />
    </div>
  );
}

function FeedLinkPanel({ uid }: { uid: string }) {
  const [feed, setFeed] = useState<FeedLink | null>(() => readFeed(uid));
  const [confirming, setConfirming] = useState(false);
  const [note, setNote] = useState('');
  const { busy, error, setError, run } = useAction();

  function create(regenerating: boolean) {
    setNote('');
    void run(
      'create',
      async () => {
        const res = await createCalendarToken();
        if (typeof res?.token !== 'string' || res.token === '') {
          throw new UnusableAnswer("The server didn't return a link. Try again in a minute.");
        }
        const next: FeedLink = {
          url: shownUrl(res.url, `/api/integrations/calendar/${encodeURIComponent(res.token)}`),
          createdAt: nowIso(),
        };
        writeLocal(uid, KEYS.feed, next);
        return next;
      },
      (next) => {
        setFeed(next);
        setConfirming(false);
        setNote(regenerating ? 'New link ready. The old one no longer works.' : 'Your link is ready.');
      },
    );
  }

  return (
    <div>
      <h3 className="font-medium text-ink">Subscribe link</h3>
      <p className="max-w-prose text-sm text-ink-soft">
        Add this link to Google, Apple or Outlook Calendar and it follows your plan. Google Calendar can take hours to
        refresh, so this app is the real-time view.
      </p>

      {feed ? (
        <div className="mt-3 space-y-3">
          <CopyField
            label="Calendar link"
            value={feed.url}
            secret
            hint="Private: anyone with this link can see your planned blocks."
          />
          {confirming ? (
            <ConfirmPanel
              title="Make a new link?"
              text="The old link stops working right away. Calendars that use it won't update until you add the new one."
              confirmLabel="Make a new link"
              busyLabel="Making a link…"
              busy={busy !== null}
              onConfirm={() => create(true)}
              onCancel={() => setConfirming(false)}
            />
          ) : (
            <Button variant="secondary" size="sm" onClick={() => setConfirming(true)} icon={<Icon name="refresh" size={16} />}>
              Regenerate link
            </Button>
          )}
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          <Button
            variant="secondary"
            onClick={() => create(false)}
            loading={busy !== null}
            loadingText="Making a link…"
            icon={<Icon name="link" size={18} />}
          >
            Create link
          </Button>
          <p className="max-w-prose text-sm text-ink-muted">
            This device has no link saved. If you made one on another device, creating a new one stops the old one working.
          </p>
        </div>
      )}
      <p role="status" className="mt-2 text-sm text-ink-soft">
        {note}
      </p>
      <ActionError message={error} onDismiss={() => setError(null)} />
    </div>
  );
}
