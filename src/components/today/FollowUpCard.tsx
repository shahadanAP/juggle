import { useState } from 'react';
import type { ApplicationAnswer, FollowUpAsk } from '../../logic';
import { Banner, Button, Icon } from '../ui';

/**
 * A calm, batched ask about applications whose deadline passed while still "Researching" — the one
 * thing the plan can't know on its own. Shown at most once per application (the caller removes an id
 * from the list the moment it's answered or dismissed, so it never comes back). Several at once are
 * one card, not one popup each.
 */
export function FollowUpCard({ asks, onAnswer, onDismiss }: { asks: FollowUpAsk[]; onAnswer: (id: string, answer: ApplicationAnswer) => void; onDismiss: (id: string) => void }) {
  const [open, setOpen] = useState<string | null>(asks[0]?.id ?? null);
  if (asks.length === 0) return null;
  const current = asks.find((a) => a.id === open) ?? asks[0];

  return (
    <Banner tone="info" className="mb-3" onDismiss={() => asks.forEach((a) => onDismiss(a.id))}>
      <p className="font-bold">
        {asks.length === 1 ? 'Did you send this application?' : `${asks.length} applications to confirm`}
      </p>
      <p className="mt-0.5 text-ink-soft">
        {current.title}
        <span className="text-ink-muted"> — its deadline has passed.</span>
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            onAnswer(current.id, 'sent');
            setOpen(asks.find((a) => a.id !== current.id)?.id ?? null);
          }}
        >
          Yes, I sent it
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            onAnswer(current.id, 'notYet');
            setOpen(asks.find((a) => a.id !== current.id)?.id ?? null);
          }}
        >
          Not yet
        </Button>
      </div>
    </Banner>
  );
}

/**
 * Home keeps the ask to one quiet line until the student chooses to answer: a deadline that passed
 * is worth a question, not the top of the page.
 */
export function FollowUpRow({ asks, onAnswer, onDismiss }: { asks: FollowUpAsk[]; onAnswer: (id: string, answer: ApplicationAnswer) => void; onDismiss: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  if (asks.length === 0) return null;
  if (open) return <FollowUpCard asks={asks} onAnswer={onAnswer} onDismiss={onDismiss} />;
  return (
    <div className="flex min-h-12 items-center gap-3 rounded-card border border-line bg-paper-raised px-4 py-2 shadow-card">
      <Icon name="briefcase" size={18} className="shrink-0 text-ink-muted" />
      <p className="min-w-0 flex-1 text-sm text-ink">
        {asks.length === 1 ? 'An application deadline passed. Did you send it?' : `${asks.length} application deadlines passed. Did you send them?`}
      </p>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        Answer
      </Button>
    </div>
  );
}
