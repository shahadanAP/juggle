import { useState } from 'react';
import { createMcpToken, revokeMcpToken } from '../../lib/api';
import { removeLocal, writeLocal } from '../../lib/localData';
import { Button, Icon } from '../ui';
import { hasAssistantToken, KEYS } from './device';
import { shownUrl } from './links';
import { AccountCard, ActionError, ConfirmPanel, CopyField } from './shared';
import { UnusableAnswer, useAction } from './useAction';

/** AI-assistant connector (FR-21): MCP URL + personal token, read-only. */
export function AssistantCard() {
  return (
    <AccountCard
      title="Connect your AI assistant"
      icon="bolt"
      tone="highlight"
      description="Let an assistant that supports MCP read your plan. It can't change anything."
      demoText="The connector needs an account, so it's off in the demo."
      signedOutText="The connector needs an account, because it reads your saved plan."
    >
      {(uid) => <AssistantPanel uid={uid} />}
    </AccountCard>
  );
}

type Confirming = 'replace' | 'revoke' | null;

function AssistantPanel({ uid }: { uid: string }) {
  // The token lives in memory only: it is gone when this card closes or you sign out.
  const [connection, setConnection] = useState<{ token: string; url: string } | null>(null);
  const [exists, setExists] = useState(() => hasAssistantToken(uid));
  const [confirming, setConfirming] = useState<Confirming>(null);
  const [note, setNote] = useState('');
  const { busy, error, setError, run } = useAction();

  function create() {
    setNote('');
    void run(
      'create',
      async () => {
        const res = await createMcpToken();
        if (typeof res?.token !== 'string' || res.token === '') {
          throw new UnusableAnswer("The server didn't return a token. Try again in a minute.");
        }
        writeLocal(uid, KEYS.assistant, true);
        return { token: res.token, url: shownUrl(res.url, '/api/integrations/mcp') };
      },
      (next) => {
        setConnection(next);
        setExists(true);
        setConfirming(null);
        setNote('Your token is ready. Copy it now: Juggle shows it only until you leave this page.');
      },
    );
  }

  function revoke() {
    setNote('');
    void run(
      'revoke',
      async () => {
        await revokeMcpToken();
        removeLocal(uid, KEYS.assistant);
      },
      () => {
        setConnection(null);
        setExists(false);
        setConfirming(null);
        setNote("The token is off. Assistants using it can't read your plan any more.");
      },
      { not_found: "The token couldn't be turned off just now, so it may still work. Try again later." },
    );
  }

  return (
    <div>
      <p className="max-w-prose text-sm text-ink-soft">
        Read-only: an assistant can look at your Crunch Radar, this week&apos;s blocks and the next 14 days of deadlines. It
        can&apos;t add, move or delete anything. What it reads goes to the assistant you connect, under that company&apos;s
        terms.
      </p>

      {connection ? (
        <div className="mt-3 space-y-4">
          <CopyField label="Connector address (MCP URL)" value={connection.url} />
          <CopyField
            label="Personal token"
            value={connection.token}
            secret
            hint="Treat it like a password. Anyone with it can read your plan."
          />
        </div>
      ) : null}

      {confirming === 'replace' ? (
        <ConfirmPanel
          title="Make a new token?"
          text="Assistants using the old token may stop working until you give them the new one."
          confirmLabel="Make a new token"
          busyLabel="Making a token…"
          busy={busy !== null}
          onConfirm={create}
          onCancel={() => setConfirming(null)}
        />
      ) : confirming === 'revoke' ? (
        <ConfirmPanel
          title="Turn off the token?"
          text="Assistants using it can't read your plan any more. You can make a new one later."
          confirmLabel="Turn off token"
          busyLabel="Turning off…"
          busy={busy !== null}
          onConfirm={revoke}
          onCancel={() => setConfirming(null)}
        />
      ) : (
        <div className="mt-3 flex flex-wrap gap-3">
          <Button
            variant="secondary"
            onClick={() => (exists ? setConfirming('replace') : create())}
            loading={busy === 'create'}
            loadingText="Making a token…"
            icon={<Icon name="link" size={18} />}
          >
            {exists ? 'Make a new token' : 'Create token'}
          </Button>
          <Button variant="ghost" onClick={() => setConfirming('revoke')} disabled={busy !== null}>
            Revoke token
          </Button>
        </div>
      )}
      {exists && !connection ? (
        <p className="mt-2 max-w-prose text-sm text-ink-muted">
          You have a token. Juggle doesn&apos;t keep a copy, so make a new one if you&apos;ve lost it.
        </p>
      ) : null}
      <p role="status" className="mt-2 text-sm text-ink-soft">
        {note}
      </p>
      <ActionError message={error} onDismiss={() => setError(null)} />
    </div>
  );
}
