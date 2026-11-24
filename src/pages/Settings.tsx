import { useState } from 'react';
import { Banner, Button, ButtonLink, Card, Icon, LoadingState, PageHeader } from '../components/ui';
import { SETTINGS_SECTIONS } from '../components/settings';
import { useApp } from '../lib/appState';

function SaveLine() {
  const { mode, saveStatus } = useApp();
  if (mode !== 'signedIn') return null;
  const text =
    saveStatus === 'saving' || saveStatus === 'pending'
      ? 'Saving your latest changes…'
      : saveStatus === 'error'
        ? 'Your latest change is not saved yet.'
        : 'All changes saved to your account.';
  return (
    <p className="mt-3 flex items-center gap-1.5 text-sm text-ink-muted" role="status">
      <Icon name={saveStatus === 'error' ? 'alert' : 'check'} size={16} />
      {text}
    </p>
  );
}

/** Account and "Your data" (export, delete with confirm, sign out). Later phases add more sections. */
export function Settings() {
  const { ready, mode, user, state, signOut, exitDemo, exportData, deleteData } = useApp();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleted, setDeleted] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  if (!ready) return <LoadingState label="Loading settings…" rows={2} />;

  async function onDelete() {
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteData();
      setDeleted(true);
      setConfirming(false);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Couldn't delete your data. Nothing was removed; try again.");
    } finally {
      setDeleting(false);
    }
  }

  async function onSignOut() {
    setSigningOut(true);
    await signOut();
    setSigningOut(false);
  }

  return (
    <div className="animate-rise space-y-5">
      <PageHeader title="Settings" />

      <Card title="Account">
        {mode === 'signedIn' ? (
          <>
            <p className="text-ink-soft">
              Signed in as <span className="font-bold break-all text-ink">{user?.email ?? 'your account'}</span>
            </p>
            <SaveLine />
            <div className="mt-4">
              <Button variant="secondary" onClick={onSignOut} loading={signingOut} loadingText="Signing out…">
                Sign out
              </Button>
            </div>
          </>
        ) : mode === 'demo' ? (
          <>
            <p className="text-ink-soft">You&apos;re looking at the demo. Nothing here is saved.</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button variant="secondary" onClick={exitDemo}>
                Exit demo
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="text-ink-soft">You&apos;re not signed in. Sign in to save your plan and use it on any device.</p>
            <div className="mt-4">
              <ButtonLink to="/" variant="secondary">
                Sign in
              </ButtonLink>
            </div>
          </>
        )}
      </Card>

      {SETTINGS_SECTIONS.map((Section, i) => (
        <Section key={i} />
      ))}

      <Card title="Your data" description="Your plan belongs to you. Take it with you or remove it any time.">
        <div className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 max-w-prose">
              <h3 className="font-bold text-ink">Export my data</h3>
              <p className="text-sm text-ink-soft">Download everything in your plan as a JSON file.</p>
            </div>
            <Button
              variant="secondary"
              onClick={exportData}
              disabled={!state}
              icon={<Icon name="download" size={18} />}
              aria-describedby={!state ? 'export-empty' : undefined}
            >
              Export
            </Button>
            {!state ? (
              <p id="export-empty" className="w-full text-sm text-ink-muted">
                Nothing to export yet. Build a plan or try the demo first.
              </p>
            ) : null}
          </div>

          {mode === 'signedIn' ? (
            <div className="border-t border-line pt-5">
              <h3 className="font-bold text-ink">Delete my data</h3>
              <p className="max-w-prose text-sm text-ink-soft">
                Removes your saved plan from Juggle. Usage records (which features you used) are removed separately
                for now: ask the team and we&apos;ll clear them.
              </p>

              {deleted ? (
                <Banner tone="success" className="mt-3">
                  Your saved plan was deleted.
                </Banner>
              ) : null}
              {deleteError ? (
                <Banner tone="error" className="mt-3">
                  {deleteError}
                </Banner>
              ) : null}

              {confirming ? (
                <div className="mt-3 rounded-xl border border-over-line bg-over-bg/60 p-4" role="group" aria-labelledby="confirm-delete-title">
                  <p id="confirm-delete-title" className="font-bold text-ink">
                    Delete your saved plan?
                  </p>
                  <p className="mt-1 text-sm text-ink-soft">
                    This can&apos;t be undone. You may want to export your data first.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-3">
                    <Button variant="danger" onClick={onDelete} loading={deleting} loadingText="Deleting…" icon={<Icon name="trash" size={18} />}>
                      Delete permanently
                    </Button>
                    <Button variant="ghost" onClick={() => setConfirming(false)} disabled={deleting}>
                      Keep my data
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="mt-3">
                  <Button
                    variant="secondary"
                    className="border-over-line text-over hover:bg-over-bg"
                    onClick={() => {
                      setDeleted(false);
                      setConfirming(true);
                    }}
                    disabled={!state}
                  >
                    Delete my data
                  </Button>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
