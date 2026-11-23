import { useEffect, useId, useRef, useState } from 'react';
import { extractSyllabus, isApiError } from '../../lib/api';
import { track } from '../../lib/store';
import type { ExtractedSyllabus } from '../../types';
import { Banner, Button, Icon } from '../ui';
import { controlClass } from './styles';
import { MAX_PDF_BYTES } from './model';

type Source = 'pdf' | 'text';

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result ?? '');
      resolve(url.slice(url.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.readAsDataURL(file);
  });
}

function megabytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function friendlyError(err: unknown): { title: string; message: string } {
  if (isApiError(err)) {
    if (err.code === 'not_found') {
      return {
        title: "Reading syllabi isn't switched on yet",
        message: 'Add the course by hand instead. It takes about 2 minutes with the syllabus open.',
      };
    }
    if (err.code === 'too_large') return { title: 'That file is too big', message: 'Try a PDF under 3 MB, paste the text, or add the course by hand.' };
    return { title: "Juggle couldn't read that syllabus", message: `${err.message} You can also add the course by hand.` };
  }
  return { title: "Juggle couldn't read that syllabus", message: 'Try again, paste the text instead, or add the course by hand.' };
}

/**
 * Upload a syllabus PDF (≤ 3 MB) or paste its text, then read it with `extractSyllabus`.
 * Nothing is saved here: the result opens in the confirm table.
 */
export function SyllabusImport({
  termHint,
  onExtracted,
  onManual,
}: {
  termHint: string;
  onExtracted: (x: ExtractedSyllabus) => void;
  onManual: () => void;
}) {
  const ids = useId();
  const [source, setSource] = useState<Source>('pdf');
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<{ title: string; message: string } | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  function pickFile(f: File | null) {
    setFailure(null);
    setInputError(null);
    setFile(null);
    if (!f) return;
    const isPdf = f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setInputError('Choose a PDF file. For a Word document or web page, paste the text instead.');
      return;
    }
    if (f.size > MAX_PDF_BYTES) {
      setInputError(`That PDF is ${megabytes(f.size)}. Juggle can read files up to 3 MB. Paste the text instead, or add the course by hand.`);
      return;
    }
    setFile(f);
  }

  async function read() {
    setFailure(null);
    setInputError(null);
    if (source === 'pdf' && !file) {
      setInputError('Choose a syllabus PDF first.');
      return;
    }
    if (source === 'text' && text.trim().length < 40) {
      setInputError('Paste the part of the syllabus with the assessments and dates.');
      return;
    }
    const ac = new AbortController();
    controller.current = ac;
    setLoading(true);
    try {
      const req = source === 'pdf' && file ? { fileBase64: await fileToBase64(file), termHint } : { text: text.trim(), termHint };
      const result = await extractSyllabus(req, { signal: ac.signal });
      if (ac.signal.aborted) return;
      void track('syllabus_extracted', { ok: true, source });
      onExtracted(result);
    } catch (err) {
      if (ac.signal.aborted || (isApiError(err) && err.code === 'aborted')) return;
      void track('syllabus_extracted', { ok: false, source });
      setFailure(friendlyError(err));
    } finally {
      if (controller.current === ac) controller.current = null;
      setLoading(false);
    }
  }

  function cancel() {
    controller.current?.abort();
    setLoading(false);
  }

  const tab = (value: Source, label: string) => (
    <button
      type="button"
      aria-pressed={source === value}
      onClick={() => {
        setSource(value);
        setInputError(null);
      }}
      disabled={loading}
      className={`min-h-11 flex-1 rounded-lg px-3 text-sm font-bold transition-colors ${
        source === value ? 'bg-paper-raised text-ink shadow-[0_1px_2px_rgb(29_36_34/0.12)]' : 'text-ink-soft hover:text-ink'
      }`}
    >
      {label}
    </button>
  );

  const errorId = inputError ? `${ids}-err` : undefined;

  return (
    <div className="space-y-4">
      <div className="flex gap-1 rounded-xl bg-paper-sunk p-1" role="group" aria-label="How to add the syllabus">
        {tab('pdf', 'Upload PDF')}
        {tab('text', 'Paste text')}
      </div>

      {source === 'pdf' ? (
        <div>
          <label htmlFor={`${ids}-file`} className="block text-sm font-bold text-ink">
            Syllabus PDF
          </label>
          <p id={`${ids}-file-hint`} className="text-sm text-ink-muted">
            Up to 3 MB.
          </p>
          <input
            id={`${ids}-file`}
            type="file"
            accept="application/pdf,.pdf"
            disabled={loading}
            aria-describedby={[`${ids}-file-hint`, errorId].filter(Boolean).join(' ')}
            aria-invalid={inputError ? true : undefined}
            onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
            className="mt-1.5 block w-full rounded-xl border border-dashed border-line-strong bg-paper-raised p-2 text-sm text-ink-soft file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-brand-50 file:px-4 file:font-bold file:text-brand-800"
          />
          {file ? (
            <p className="mt-1.5 text-sm text-ink-soft">
              <Icon name="check" size={16} className="mr-1 inline text-ok" />
              {file.name} · {megabytes(file.size)}
            </p>
          ) : null}
        </div>
      ) : (
        <div>
          <label htmlFor={`${ids}-text`} className="block text-sm font-bold text-ink">
            Syllabus text
          </label>
          <p id={`${ids}-text-hint`} className="text-sm text-ink-muted">
            Copy the assessment table and schedule from the course outline.
          </p>
          <textarea
            id={`${ids}-text`}
            rows={7}
            value={text}
            disabled={loading}
            aria-describedby={[`${ids}-text-hint`, errorId].filter(Boolean).join(' ')}
            aria-invalid={inputError ? true : undefined}
            onChange={(e) => setText(e.target.value)}
            className={`${controlClass(!!inputError)} mt-1.5 py-2.5`}
          />
        </div>
      )}

      {inputError ? (
        <p id={errorId} className="flex items-start gap-1.5 text-sm font-bold text-over">
          <span aria-hidden="true">!</span>
          <span>{inputError}</span>
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => void read()} loading={loading} loadingText="Reading syllabus…" icon={<Icon name="sparkle" size={18} />}>
          Read syllabus
        </Button>
        {loading ? (
          <Button variant="ghost" onClick={cancel}>
            Cancel
          </Button>
        ) : (
          <Button variant="secondary" onClick={onManual} icon={<Icon name="plus" size={18} />}>
            Add manually
          </Button>
        )}
      </div>
      {loading ? (
        <p className="text-sm text-ink-soft" role="status">
          This can take up to a minute. You'll check every row before anything is saved.
        </p>
      ) : (
        <p className="text-sm text-ink-muted">Nothing is added to your plan until you check the table and tap Confirm &amp; save.</p>
      )}

      {failure ? (
        <Banner
          tone="warning"
          title={failure.title}
          action={
            <Button size="sm" variant="secondary" onClick={onManual}>
              Add manually
            </Button>
          }
        >
          {failure.message}
        </Banner>
      ) : null}
    </div>
  );
}
