import { useEffect, useState } from 'react';
import { useApp } from '../lib/appState';
import { Button, Icon } from './ui';

/** "Not saved yet", for someone scrolled past the notice at the top of the page. */
export function SaveToast() {
  const { saveStatus, retrySave } = useApp();
  const [down, setDown] = useState(false);
  const failed = saveStatus === 'error';
  useEffect(() => {
    if (!failed) return;
    const look = () => setDown(window.scrollY > 140);
    look();
    window.addEventListener('scroll', look, { passive: true });
    return () => window.removeEventListener('scroll', look);
  }, [failed]);
  if (!failed || !down) return null;
  return (
    <div className="fixed bottom-[calc(env(safe-area-inset-bottom)+84px)] left-3 z-[445] flex max-w-[calc(100vw-6rem)] items-center gap-2 rounded-full border border-line-strong bg-paper-raised py-1.5 pr-1.5 pl-4 shadow-float lg:bottom-6 lg:left-[18rem]">
      <Icon name="alert" size={16} className="shrink-0 text-ink" />
      <p className="text-sm font-semibold text-ink">Not saved yet</p>
      <Button size="sm" variant="secondary" onClick={retrySave}>
        Try again
      </Button>
    </div>
  );
}
