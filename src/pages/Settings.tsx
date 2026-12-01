import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Fragment, type ReactNode } from 'react';
import { Banner, Button, ButtonLink, Card, Icon, LoadingState, OnThisPage, PageHeader } from '../components/ui';
import { SETTINGS_GROUPS, SETTINGS_SECTIONS } from '../components/settings';
import { NeedsAccount, SectionTitle } from '../components/settings/shared';
import { activeConnections } from '../components/settings/device';
import { startTour } from '../components/tour/tourStore';
import { CreditMeter } from '../components/plan/CreditMeter';
import { useApp } from '../lib/appState';
import { useEntitlement } from '../lib/entitlement';
import { readTheme, setTheme, type Theme } from '../lib/theme';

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

/** A group heading on the settings page, with a short line on what's in it. */
function GroupHeading({ title, lead }: { title: string; lead: string }) {
  return (
    <div className="pt-6 first:pt-0">
      <h2 className="font-display text-[26px] leading-tight font-black tracking-[-0.03em] text-ink sm:text-[30px]">{title}</h2>
      <p className="mt-1 text-ink-soft">{lead}</p>
    </div>
  );
}

/** Who's here, in the header band: the account, the demo, or nobody yet. */
function AccountStatus({ children }: { children: ReactNode }) {
  return <div className="inline-flex flex-wrap items-center gap-3 rounded-[20px] bg-brand-50 py-2 pr-2 pl-4 text-sm text-ink ring-1 ring-brand-100 sm:rounded-full sm:py-1.5 sm:pr-1.5">{children}</div>;
}

const NAV = [
  { id: 'account', label: 'Account' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'study-style', label: 'Study style' },
  ...SETTINGS_SECTIONS.map((s) => ({ id: s.id, label: s.label })),
  { id: 'your-data', label: 'Your data' },
];

/** Settings: account, reminders and calendars, sharing, and your data (export, delete with confirm). */
export function Settings() {
  const { ready, mode, user, state, signOut, exitDemo, exportData, deleteData } = useApp();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleted, setDeleted] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [wipes, setWipes] = useState(0);
  const navigate = useNavigate();
  const { plan, dev, ai } = useEntitlement();

  if (!ready) return <LoadingState label="Loading settings…" rows={2} />;

  // What deleting doesn't turn off, as far as this device knows.
  const stillOn = confirming && mode === 'signedIn' && user ? activeConnections(user.id) : [];

  async function onDelete() {
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteData();
      setDeleted(true);
      setConfirming(false);
      setWipes((n) => n + 1);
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
    <div>
      <PageHeader kicker="Settings" title="Settings" lead="Your account, reminders, calendar links, sharing and your data, in one place." actions={
        <AccountStatus>
          {mode === 'signedIn' ? (
            <>
              <span className="min-w-0 break-all">
                Signed in as <span className="font-semibold">{user?.email ?? 'your account'}</span>
              </span>
              <span className="rounded-full bg-highlight px-3 py-1 font-semibold text-ink">Saved to your account</span>
            </>
          ) : mode === 'demo' ? (
            <>
              <span>Demo: Priya&apos;s semester, nothing is saved</span>
              <button type="button" onClick={exitDemo} className="rounded-full bg-highlight px-3 py-1 font-semibold text-ink hover:bg-highlight-soft">
                Exit demo
              </button>
            </>
          ) : (
            // The Account card below has the one Sign in button.
            <span className="pr-2">Not signed in</span>
          )}
        </AccountStatus>
      } />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-14">
        <OnThisPage sections={NAV} />

        <div className="min-w-0 space-y-4">
          <Card
            id="account"
            className="scroll-mt-24"
            title={
              <SectionTitle icon="lock" tone="brand">
                Account
              </SectionTitle>
            }
          >
            {mode === 'signedIn' ? (
              <>
                <p className="text-ink-soft">
                  Signed in as <span className="font-medium break-all text-ink">{user?.email ?? 'your account'}</span>
                </p>
                <SaveLine />
                <div className="mt-4">
                  <Button variant="secondary" onClick={onSignOut} loading={signingOut} loadingText="Signing out…" icon={<Icon name="logout" size={18} />}>
                    Sign out
                  </Button>
                </div>
              </>
            ) : mode === 'demo' ? (
              <NeedsAccount
                text="You're looking at the demo. Nothing here is saved."
                action={
                  <Button variant="secondary" size="sm" onClick={exitDemo}>
                    Exit demo
                  </Button>
                }
              />
            ) : (
              <NeedsAccount
                text="You're not signed in. Sign in to save your plan and use it on any device."
                action={
                  <ButtonLink to="/" size="sm">
                    Sign in
                  </ButtonLink>
                }
              />
            )}
          </Card>

          {mode === 'signedIn' ? (
            <Card id="plan" className="scroll-mt-24" title={<SectionTitle icon="bolt" tone="brand">Plan and AI credits</SectionTitle>}>
              <CreditMeter />
              {plan === 'free' ? <p className="text-ink-soft">{ai ? 'Every feature is open to everyone right now.' : "You're on Free. Jot and everything else that uses AI come with a paid plan."}</p> : null}
              <div className="mt-4 flex flex-wrap gap-2">
                <ButtonLink to="/pricing" variant="secondary" size="sm">
                  Plans and prices
                </ButtonLink>
                {dev ? (
                  <ButtonLink to="/dev" variant="secondary" size="sm">
                    Developer section
                  </ButtonLink>
                ) : null}
              </div>
            </Card>
          ) : null}

          <Card
            id="appearance"
            className="scroll-mt-24"
            title={<SectionTitle icon="sparkle" tone="brand">Appearance</SectionTitle>}
            description="Choose the color theme for this device."
          >
            <ThemePicker />
          </Card>

          {state ? (
            <Card id="tour" className="scroll-mt-24" title={<SectionTitle icon="sparkle" tone="brand">Tour</SectionTitle>} description="Jot shows you every section again.">
              <Button
                variant="secondary"
                onClick={() => {
                  startTour(mode === 'signedIn' ? (user?.id ?? null) : null);
                  navigate('/');
                }}
              >
                Take the tour
              </Button>
            </Card>
          ) : null}

          <Card
            id="study-style"
            className="scroll-mt-24"
            title={
              <SectionTitle icon="sparkle" tone="brand">
                Study style
              </SectionTitle>
            }
            description="How your study blocks are shaped: one long sitting, short sprints, or spaced out over days."
          >
            <ButtonLink to="/study" variant="secondary" size="sm">
              Choose a study style
            </ButtonLink>
          </Card>

          {/* Remount per account (and after "Delete my data"), so nothing held in memory outlives it. */}
          {SETTINGS_GROUPS.map((g) => (
            <Fragment key={g.id}>
              <GroupHeading title={g.title} lead={g.lead} />
              {SETTINGS_SECTIONS.filter((s) => s.group === g.id).map(({ id, Component }) => (
                <div key={`${mode}:${user?.id ?? ''}:${wipes}:${id}`} id={id} className="scroll-mt-24">
                  <Component />
                </div>
              ))}
            </Fragment>
          ))}

          <Card
            id="your-data"
            className="scroll-mt-24"
            title={
              <SectionTitle icon="download" tone="brand">
                Your data
              </SectionTitle>
            }
            description="Your plan belongs to you. Take it with you or remove it any time."
          >
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 max-w-prose">
                  <h3 className="font-medium text-ink">Export my data</h3>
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
                  <h3 className="font-medium text-ink">Delete my data</h3>
                  <p className="max-w-prose text-sm text-ink-soft">
                    Removes your saved plan from Juggle, and what Juggle keeps for you on this device. It doesn&apos;t remove
                    your sign-in, usage records (which features you used), email history, subscription record or groups you
                    created, and it doesn&apos;t turn off links, Google Calendar, group membership or assistant tokens. Turn off
                    what you can above first, and ask the team to clear the rest.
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
                    <div className="mt-3 rounded-control border border-over-line bg-over-bg/60 p-4" role="group" aria-labelledby="confirm-delete-title">
                      <p id="confirm-delete-title" className="font-medium text-ink">
                        Delete your saved plan?
                      </p>
                      <p className="mt-1 text-sm text-ink-soft">
                        This can&apos;t be undone. You may want to export your data first.
                      </p>
                      {stillOn.length > 0 ? (
                        <p className="mt-2 text-sm text-ink">
                          <span className="font-medium">Still on:</span> {stillOn.join(', ')}. Turn off what you can above
                          first: after deleting, this device no longer knows about them.
                        </p>
                      ) : null}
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
      </div>
    </div>
  );
}

function ThemePicker() {
  const [theme, chooseTheme] = useState<Theme>(() => readTheme());
  const options: { value: Theme; label: string; description: string }[] = [
    { value: 'light', label: 'Light', description: 'Bright paper and soft borders' },
    { value: 'dark', label: 'Dark', description: 'Low-glare charcoal surfaces' },
  ];

  return (
    <div role="group" aria-label="Color theme" className="grid max-w-xl grid-cols-1 gap-3 sm:grid-cols-2">
      {options.map((option) => {
        const selected = theme === option.value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => {
              setTheme(option.value);
              chooseTheme(option.value);
            }}
            className={`min-h-16 rounded-card border px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${selected ? 'border-brand-600 bg-brand-50 text-ink' : 'border-line bg-paper-raised text-ink-soft hover:bg-paper-sunk'}`}
          >
            <span className="block font-semibold text-ink">{option.label}</span>
            <span className="mt-0.5 block text-sm text-ink-muted">{option.description}</span>
          </button>
        );
      })}
      <p className="text-sm text-ink-muted sm:col-span-2">Your choice is saved on this device.</p>
    </div>
  );
}
