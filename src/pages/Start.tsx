import { useState } from 'react';
import { LogoMark } from '../components/brand/Logo';
import { GetStarted } from '../components/onboarding/GetStarted';
import { loadDraft } from '../components/onboarding/model';
import { OnboardingWizard } from '../components/onboarding/OnboardingWizard';
import { ErrorState, LoadingState } from '../components/ui';
import { useApp } from '../lib/appState';
import { readLocal, writeLocal } from '../lib/localData';
import { track } from '../lib/store';

/** A slim welcome, so the question being asked is on screen. */
function WelcomeHeader() {
  return (
    <header className="animate-rise mb-4 flex items-center justify-between gap-4 rounded-card bg-brand-700 px-4 py-3 text-white sm:px-6">
      <div className="min-w-0">
        <h1 className="font-display text-xl leading-tight font-extrabold tracking-[-0.02em] text-white sm:text-2xl">Build your plan</h1>
        <p className="text-sm text-brand-100">About 10 minutes. Your answers are kept as you go.</p>
      </div>
      <LogoMark size={32} tone="onBrand" animated className="shrink-0" />
    </header>
  );
}

const INTRO_KEY = 'start:getStartedDone';

/**
 * Onboarding `/start`: for a signed-in student's first visit, "First, connect D2L" (video, download,
 * live status); then goals → courses → work → life → recruiting → Build my plan.
 */
export function Start() {
  const { ready, stateLoading, loadError, reloadState, mode, user } = useApp();
  const scope = mode === 'signedIn' ? (user?.id ?? null) : null;
  // Read each render: the account can arrive after the first one.
  const [dismissed, setDismissed] = useState(false);
  // Only for a fresh setup: a student coming back to a setup in progress goes straight on.
  const draft = loadDraft();
  const started = !!draft && (draft.step > 0 || draft.courses.length > 0);
  const showIntro = mode === 'signedIn' && !!scope && !dismissed && !started && !readLocal<boolean>(scope, INTRO_KEY, false);

  return (
    <div>
      <WelcomeHeader />
      {!ready || stateLoading ? (
        <LoadingState label="Getting setup ready…" rows={3} />
      ) : loadError ? (
        <ErrorState title="Your saved plan didn't load" message={loadError} onRetry={() => void reloadState()} />
      ) : showIntro ? (
        <GetStarted
          onDone={(connected) => {
            writeLocal(scope, INTRO_KEY, true);
            setDismissed(true);
            void track('get_started_done', { connected });
          }}
        />
      ) : (
        <OnboardingWizard />
      )}
    </div>
  );
}
