import { useId, useState } from 'react';
import { createCohort, joinCohort, leaveCohort } from '../../lib/api';
import { writeLocal } from '../../lib/localData';
import { Button, ButtonLink, Icon, TextInput } from '../ui';
import { KEYS, readCreated, readJoined, type CreatedCohort, type JoinedCohort } from './device';
import { AccountCard, ActionError, CopyField } from './shared';
import { UnusableAnswer, useAction } from './useAction';

/** Career-centre groups (FR-16): students opt in with a code; advisors create a group. */
export function CohortCard() {
  return (
    <AccountCard
      title="Career centre"
      icon="users"
      tone="coral"
      description="Join your career centre's group, or create one if you're an advisor."
      demoText="Groups need an account, so this is off in the demo."
      signedOutText="Joining or creating a group needs an account."
    >
      {(uid) => (
        <div className="space-y-6">
          <JoinPanel uid={uid} />
          <CreatePanel uid={uid} />
        </div>
      )}
    </AccountCard>
  );
}

function JoinPanel({ uid }: { uid: string }) {
  const consentId = useId();
  const [joined, setJoined] = useState<JoinedCohort[]>(() => readJoined(uid));
  const [code, setCode] = useState('');
  const [consent, setConsent] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [consentError, setConsentError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const { busy, error, setError, run } = useAction();

  function join() {
    const joinCode = code.trim();
    setCodeError(joinCode ? null : 'Enter the code from your advisor.');
    setConsentError(consent ? null : 'Tick the box to agree before joining.');
    if (!joinCode || !consent) return;
    setNote('');
    void run(
      'join',
      async () => {
        const res = await joinCohort(joinCode);
        if (typeof res?.cohortId !== 'string' || res.cohortId === '') {
          throw new UnusableAnswer("The server didn't confirm the group. Try again in a minute.");
        }
        const entry: JoinedCohort = { id: res.cohortId, name: typeof res.name === 'string' ? res.name : null };
        const next = [...readJoined(uid).filter((c) => c.id !== entry.id), entry];
        writeLocal(uid, KEYS.joined, next);
        return next;
      },
      (next) => {
        setJoined(next);
        setCode('');
        setConsent(false);
        setNote("You've joined. You can leave any time.");
      },
      { not_found: "That code didn't match a group. Check it with your advisor." },
    );
  }

  function leave(id: string) {
    setNote('');
    void run(
      `leave:${id}`,
      async () => {
        await leaveCohort(id);
        const next = readJoined(uid).filter((c) => c.id !== id);
        writeLocal(uid, KEYS.joined, next);
        return next;
      },
      (next) => {
        setJoined(next);
        setNote("You've left the group. You're no longer counted in it.");
      },
      { not_found: "You couldn't be taken out of the group just now, so you may still be counted. Try again later." },
    );
  }

  return (
    <section aria-labelledby="cohort-join">
      <h3 id="cohort-join" className="font-medium text-ink">
        Join with a code
      </h3>
      {joined.length > 0 ? (
        <ul className="mt-2 divide-y divide-line rounded-control border border-line">
          {joined.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-1">
              <span className="min-w-0 break-words text-ink">{c.name ?? 'Career-centre group'}</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => leave(c.id)}
                disabled={busy !== null}
                loading={busy === `leave:${c.id}`}
                loadingText="Leaving…"
                aria-label={`Leave ${c.name ?? 'career-centre group'}`}
              >
                Leave
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <form
        className="mt-3 space-y-3"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          join();
        }}
      >
        <TextInput
          label="Group code"
          value={code}
          error={codeError}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={64}
          onChange={(e) => {
            setCode(e.target.value);
            setCodeError(null);
          }}
          containerClassName="max-w-sm"
        />
        <div>
          <label htmlFor={consentId} className="flex min-h-11 max-w-prose cursor-pointer items-start gap-3 py-1">
            <input
              id={consentId}
              type="checkbox"
              checked={consent}
              aria-invalid={consentError ? true : undefined}
              aria-describedby={consentError ? `${consentId}-error` : undefined}
              onChange={(e) => {
                setConsent(e.target.checked);
                setConsentError(null);
              }}
              className="mt-0.5 h-6 w-6 shrink-0 accent-brand-700"
            />
            <span className="text-sm text-ink">
              I agree to be counted in this group. Juggle works out from my plan whether I&apos;m on track and which weeks are
              overloaded. My advisor sees only group totals: how many students, the percent on track, and the group&apos;s
              crunch weeks, and only when 10 or more students have joined. My advisor never sees my name, courses, grades,
              shifts or plan.
            </span>
          </label>
          {consentError ? (
            <p id={`${consentId}-error`} className="mt-1 flex items-start gap-1.5 text-sm font-medium text-over">
              <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
              <span>{consentError}</span>
            </p>
          ) : null}
        </div>
        <Button type="submit" variant="secondary" disabled={busy !== null} loading={busy === 'join'} loadingText="Joining…">
          Join group
        </Button>
        {joined.length === 0 ? (
          <p className="max-w-prose text-sm text-ink-muted">
            Joined on another device? Leave from that device, or enter the same code here first.
          </p>
        ) : null}
      </form>
      <p role="status" className="mt-2 text-sm text-ink-soft">
        {note}
      </p>
      <ActionError message={error} onDismiss={() => setError(null)} />
    </section>
  );
}

function CreatePanel({ uid }: { uid: string }) {
  const [created, setCreated] = useState<CreatedCohort[]>(() => readCreated(uid));
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const { busy, error, setError, run } = useAction();

  function create() {
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError('Name the group, e.g. Haskayne Fall 2026.');
      return;
    }
    setNameError(null);
    void run(
      'create',
      async () => {
        const res = await createCohort(trimmed);
        if (typeof res?.id !== 'string' || res.id === '' || typeof res.joinCode !== 'string' || res.joinCode === '') {
          throw new UnusableAnswer("The server didn't return a join code. Try again in a minute.");
        }
        const next = [...readCreated(uid).filter((c) => c.id !== res.id), { id: res.id, name: trimmed, joinCode: res.joinCode }];
        writeLocal(uid, KEYS.created, next);
        return next;
      },
      (next) => {
        setCreated(next);
        setName('');
      },
    );
  }

  return (
    <section aria-labelledby="cohort-create" className="border-t border-line pt-5">
      <h3 id="cohort-create" className="font-medium text-ink">
        For advisors
      </h3>
      <p className="max-w-prose text-sm text-ink-soft">
        Create a group and give students the code. You see group totals only, once 10 students have joined.
      </p>
      {created.length > 0 ? (
        <ul className="mt-3 space-y-4">
          {created.map((c) => (
            <li key={c.id} className="space-y-3 rounded-control border border-line p-4">
              <p className="font-medium break-words text-ink">{c.name}</p>
              <CopyField label={`Join code for ${c.name}`} value={c.joinCode} />
              <ButtonLink to={`/cohort/${encodeURIComponent(c.id)}`} variant="secondary" size="sm">
                Open dashboard
              </ButtonLink>
            </li>
          ))}
        </ul>
      ) : null}
      <form
        className="mt-3 space-y-3"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          create();
        }}
      >
        <TextInput
          label="Group name"
          value={name}
          error={nameError}
          maxLength={80}
          autoComplete="off"
          onChange={(e) => {
            setName(e.target.value);
            setNameError(null);
          }}
          containerClassName="max-w-sm"
        />
        <Button type="submit" variant="secondary" loading={busy === 'create'} loadingText="Creating…">
          Create group
        </Button>
      </form>
      <ActionError message={error} onDismiss={() => setError(null)} />
    </section>
  );
}
