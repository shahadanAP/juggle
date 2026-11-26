import { useState } from 'react';
import { isApiError, revokeBuddy, shareWithBuddy } from '../../lib/api';
import { nowIso } from '../../lib/format';
import { removeLocal, writeLocal } from '../../lib/localData';
import { Button, Icon, TextInput } from '../ui';
import { KEYS, readBuddy, type BuddyLink } from './device';
import { AccountCard, ActionError, ConfirmPanel, CopyField } from './shared';
import { UnusableAnswer, useAction } from './useAction';

/** Accountability buddy (FR-19): shares a name, the week and one percentage. */
export function BuddyCard() {
  return (
    <AccountCard
      title="Share my weekly %"
      icon="heart"
      tone="rose"
      description="Give one person a link to how much of your week is done."
      demoText="Sharing needs an account, so it's off in the demo."
      signedOutText="Sharing needs an account, because the link follows your saved plan."
    >
      {(uid) => <BuddyPanel uid={uid} />}
    </AccountCard>
  );
}

const NAME_MAX = 40;

function BuddyPanel({ uid }: { uid: string }) {
  const [link, setLink] = useState<BuddyLink | null>(() => readBuddy(uid));
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const [note, setNote] = useState('');
  const { busy, error, setError, run } = useAction();

  function share() {
    const displayName = name.trim();
    if (!displayName) {
      setNameError('Enter the name your buddy will see.');
      return;
    }
    setNameError(null);
    setNote('');
    void run(
      'share',
      async () => {
        const res = await shareWithBuddy(displayName);
        if (typeof res?.token !== 'string' || res.token === '') {
          throw new UnusableAnswer("The server didn't return a link. Try again in a minute.");
        }
        const next: BuddyLink = { token: res.token, displayName, createdAt: nowIso() };
        writeLocal(uid, KEYS.buddy, next);
        return next;
      },
      (next) => {
        setLink(next);
        setName('');
        setNote('Your link is ready.');
      },
    );
  }

  function stop() {
    if (!link) return;
    setNote('');
    void run(
      'stop',
      async () => {
        try {
          await revokeBuddy(link.token);
        } catch (err) {
          // Already gone on the server: that's what we wanted.
          if (!(isApiError(err) && err.code === 'not_found')) throw err;
        }
        removeLocal(uid, KEYS.buddy);
      },
      () => {
        setLink(null);
        setStopping(false);
        setNote('Sharing is off. The link no longer works.');
      },
    );
  }

  return (
    <div>
      <p className="max-w-prose text-sm text-ink-soft">
        Anyone with the link sees only the name you choose, the week, and the percent of planned blocks done. Never your
        courses, grades, shifts or calendar.
      </p>

      {link ? (
        <div className="mt-3 space-y-3">
          <CopyField
            label="Buddy link"
            value={`${window.location.origin}/buddy/${encodeURIComponent(link.token)}`}
            hint={
              <>
                Shared as <span className="font-medium break-words text-ink">{link.displayName}</span>. Send it yourself; Juggle
                doesn&apos;t message anyone.
              </>
            }
          />
          {stopping ? (
            <ConfirmPanel
              title="Stop sharing?"
              text="The link stops working for anyone who has it. You can make a new one later."
              confirmLabel="Stop sharing"
              busyLabel="Stopping…"
              busy={busy !== null}
              onConfirm={stop}
              onCancel={() => setStopping(false)}
            />
          ) : (
            <Button variant="secondary" size="sm" onClick={() => setStopping(true)}>
              Stop sharing
            </Button>
          )}
        </div>
      ) : (
        <form
          className="mt-3 space-y-3"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            share();
          }}
        >
          <TextInput
            label="Name to show"
            hint="A first name or nickname is enough."
            value={name}
            maxLength={NAME_MAX}
            error={nameError}
            autoComplete="off"
            onChange={(e) => {
              setName(e.target.value);
              setNameError(null);
            }}
            containerClassName="max-w-sm"
          />
          <Button type="submit" variant="secondary" loading={busy === 'share'} loadingText="Making a link…" icon={<Icon name="link" size={18} />}>
            Create buddy link
          </Button>
          <p className="max-w-prose text-sm text-ink-muted">
            A link made on another device can be turned off on that device.
          </p>
        </form>
      )}
      <p role="status" className="mt-2 text-sm text-ink-soft">
        {note}
      </p>
      <ActionError message={error} onDismiss={() => setError(null)} />
    </div>
  );
}
