import { useId, useRef, useState, type ReactNode } from 'react';
import type { DraftResponse } from '../../types';
import { LogoMark } from '../brand/Logo';
import { Button, Icon, TextInput } from '../ui';

// A sheet of ruled note paper: 32 px lines that scroll with the text.
const AREA =
  'block w-full rounded-[16px] border border-line-strong bg-paper-raised bg-local px-4 pt-1 pb-2 text-base leading-8 text-ink shadow-card transition-colors hover:border-ink-muted focus:outline-none focus-visible:border-brand-700';
const RULED = {
  backgroundImage: 'repeating-linear-gradient(to bottom, transparent 0 31px, var(--color-line) 31px 32px)',
  backgroundPositionY: '0px',
};

/** Shown while a draft is being written; the template is one tap away. */
export function DraftWriting({ onUseTemplate }: { onUseTemplate: () => void }) {
  return (
    <div className="flex items-start gap-3 rounded-[16px] bg-brand-50 px-4 py-3">
      <LogoMark size={32} animated className="mt-0.5 shrink-0" />
      <div className="min-w-0">
        <p role="status" aria-busy="true" className="font-medium text-ink">
          Writing a draft…
        </p>
        <Button variant="ghost" size="sm" className="-ml-3.5" onClick={onUseTemplate}>
          Use the standard template now
        </Button>
      </div>
    </div>
  );
}

/**
 * An editable draft with Copy. Juggle never sends it. When a new draft arrives (a new `version`),
 * the text it replaces can be brought back.
 */
export function DraftEditor({
  draft,
  version,
  label,
  rows = 9,
  copiedText,
  onRewrite,
  actions,
}: {
  draft: DraftResponse;
  version: number;
  label: string;
  rows?: number;
  /** What to do after copying, e.g. "Copied. Paste it into your email." */
  copiedText: string;
  onRewrite?: () => void;
  actions?: ReactNode;
}) {
  const id = useId();
  const subjectId = `${id}-subject`;
  const [text, setText] = useState({ body: draft.body, subject: draft.subject ?? '' });
  const [previous, setPrevious] = useState<{ body: string; subject: string } | null>(null);
  const [copy, setCopy] = useState<{ what: 'body' | 'subject'; ok: boolean } | null>(null);
  const [seen, setSeen] = useState(version);
  const area = useRef<HTMLTextAreaElement>(null);

  // A new draft arrived: show it and keep what was there before.
  if (seen !== version) {
    setSeen(version);
    setPrevious(text);
    setText({ body: draft.body, subject: draft.subject ?? '' });
    setCopy(null);
  }

  async function onCopy(what: 'body' | 'subject') {
    try {
      await navigator.clipboard.writeText(text[what]);
      setCopy({ what, ok: true });
    } catch {
      if (what === 'body') area.current?.select();
      else (document.getElementById(subjectId) as HTMLInputElement | null)?.select();
      setCopy({ what, ok: false });
    }
  }

  const bodyCopied = copy?.what === 'body' && copy.ok;

  return (
    <div className="space-y-3">
      <p role="status" className="text-sm text-ink-soft">
        {draft.source === 'llm'
          ? 'Written by AI. Check the details before you use it.'
          : draft.body.includes('[')
            ? "Juggle's standard template. Fill in anything in [brackets]."
            : "Juggle's standard template."}
      </p>
      {text.subject || draft.subject !== undefined ? (
        <div className="flex items-end gap-2">
          <TextInput
            id={subjectId}
            label="Subject"
            containerClassName="min-w-0 flex-1"
            value={text.subject}
            onChange={(e) => {
              setText({ ...text, subject: e.target.value });
              setCopy(null);
            }}
          />
          <Button variant="secondary" size="sm" aria-label="Copy subject" onClick={() => void onCopy('subject')}>
            <Icon name={copy?.what === 'subject' && copy.ok ? 'check' : 'copy'} size={18} />
          </Button>
        </div>
      ) : null}
      <div className="space-y-1.5">
        <label htmlFor={id} className="block text-sm font-medium text-ink">
          {label}
        </label>
        <textarea
          ref={area}
          id={id}
          rows={rows}
          value={text.body}
          aria-describedby={`${id}-hint`}
          onChange={(e) => {
            setText({ ...text, body: e.target.value });
            setCopy(null);
          }}
          className={AREA}
          style={RULED}
        />
        <p id={`${id}-hint`} className="text-sm text-ink-muted">
          Edit it however you like. Juggle never sends it for you.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          onClick={() => void onCopy('body')}
          disabled={!text.body.trim()}
          icon={<Icon name={bodyCopied ? 'check' : 'copy'} size={16} />}
        >
          {bodyCopied ? 'Copied' : 'Copy message'}
        </Button>
        {onRewrite ? (
          <Button size="sm" variant="ghost" icon={<Icon name="refresh" size={16} />} onClick={onRewrite}>
            Write it again
          </Button>
        ) : null}
        {previous ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setText(previous);
              setPrevious(text);
              setCopy(null);
            }}
          >
            Switch to the other version
          </Button>
        ) : null}
        {actions}
      </div>
      <p role="status" className="text-sm text-ink-soft">
        {copy?.ok ? (copy.what === 'body' ? copiedText : 'Subject copied.') : null}
        {copy && !copy.ok ? "Couldn't copy automatically. The text is selected, so copy it yourself." : null}
      </p>
    </div>
  );
}
