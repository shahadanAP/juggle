import { useEffect, useRef } from 'react';
import { formatDate } from '../../lib/format';
import type { ApplicationTask } from '../../types';
import { DraftEditor, DraftWriting } from '../message/DraftEditor';
import { useDraft } from '../message/draft';
import { Button, Icon } from '../ui';
import { Sheet } from '../week/Sheet';
import { appName, followUpTemplate } from './pipelineModel';

/** Draft a follow-up for one application: AI first, template when it's slow or unavailable. */
export function FollowUpSheet({
  app,
  tz,
  canMark,
  onMarkFollowedUp,
  onClose,
  returnFocusTo,
}: {
  app: ApplicationTask;
  tz: string;
  /** False while editing is paused. */
  canMark: boolean;
  onMarkFollowedUp: () => void;
  onClose: () => void;
  returnFocusTo?: () => HTMLElement | null;
}) {
  const { status, draft, version, write, skipToTemplate } = useDraft();

  const start = () => {
    const context: Record<string, string> = { company: app.company, role: app.role };
    if (app.submittedAt) context.appliedOn = formatDate(app.submittedAt, tz, { weekday: false, year: true });
    write({ kind: 'application_follow_up', context }, followUpTemplate(app, tz));
  };
  const startRef = useRef(start);
  useEffect(() => {
    startRef.current();
  }, []);

  return (
    <Sheet
      title="Draft follow-up"
      description={appName(app)}
      onClose={onClose}
      returnFocusTo={returnFocusTo}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button variant="secondary" disabled={!canMark} icon={<Icon name="check" size={18} />} onClick={onMarkFollowedUp}>
            Mark as followed up
          </Button>
        </div>
      }
    >
      <div className="space-y-4 pb-2">
        <p className="text-sm text-ink-soft">
          To write this, Juggle uses only the company, the role and the date you applied. Marking it as followed up adds a
          dated note to the card.
        </p>
        {status === 'writing' ? <DraftWriting onUseTemplate={skipToTemplate} /> : null}
        {draft ? (
          <DraftEditor
            draft={draft}
            version={version}
            label="Message"
            rows={11}
            copiedText="Copied. Paste it into your email."
            onRewrite={status === 'writing' ? undefined : start}
          />
        ) : null}
      </div>
    </Sheet>
  );
}
