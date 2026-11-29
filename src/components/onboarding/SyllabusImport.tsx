import { useId, useState, type DragEvent } from 'react';
import { Banner, Button, Icon } from '../ui';
import { IconButton } from './cells';
import { newKey } from './model';
import { megabytes, pickFile, type OutlinePick, type OutlineQueue } from './outlineQueue';
import { FILE_INPUT, SEGMENTED, controlClass, segmentClass } from './styles';

type Source = 'pdf' | 'text';

interface Picked {
  key: string;
  file: File;
  pick: OutlinePick;
}

const sameFile = (a: File, b: File) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

function readLabel(count: number): string {
  return count > 1 ? `Read ${count} syllabi` : 'Read syllabus';
}

/**
 * Pick or drop one or several syllabus PDFs (≤ 3 MB each), or paste one syllabus's text. Reading
 * happens in the onboarding queue, one file at a time. Nothing is saved here: each result opens
 * in the confirm table.
 */
export function SyllabusImport({ termHint, queue, onManual }: { termHint: string; queue: OutlineQueue; onManual: () => void }) {
  const ids = useId();
  const [source, setSource] = useState<Source>('pdf');
  const [picked, setPicked] = useState<Picked[]>([]);
  const [text, setText] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const loading = queue.busy;
  // A single read shows its result here; a batch shows each file's result in the list above.
  const single = queue.jobs.length === 1 ? queue.jobs[0] : null;
  const failure = single?.status === 'failed' ? single.failure : null;
  const readable = picked.filter((p) => !p.pick.problem).length;

  function addFiles(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (files.length === 0) return;
    setInputError(null);
    queue.clear();
    setPicked((cur) => [
      ...cur,
      ...files.filter((f) => !cur.some((p) => sameFile(p.file, f))).map((file) => ({ key: newKey('pick'), file, pick: pickFile(file) })),
    ]);
  }

  function read() {
    setInputError(null);
    if (source === 'pdf') {
      if (readable === 0) {
        setInputError('Choose a syllabus PDF first.');
        return;
      }
      queue.add(
        picked.map((p) => p.pick),
        termHint,
      );
      setPicked([]);
      return;
    }
    if (text.trim().length < 40) {
      setInputError('Paste the part of the syllabus with the assessments and dates.');
      return;
    }
    queue.add([{ name: 'Pasted text', source: { kind: 'text', text: text.trim() } }], termHint);
  }

  function onDragOver(e: DragEvent<HTMLDivElement>) {
    if (loading || !Array.from(e.dataTransfer.types).includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setDragging(true);
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    if (!loading) addFiles(e.dataTransfer.files);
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
      className={segmentClass(source === value)}
    >
      {label}
    </button>
  );

  const errorId = inputError ? `${ids}-err` : undefined;
  const batch = source === 'pdf' && (readable > 1 || queue.jobs.length > 1);

  return (
    <div className="space-y-4">
      <div className={SEGMENTED} role="group" aria-label="How to add the syllabus">
        {tab('pdf', 'Upload PDFs')}
        {tab('text', 'Paste text')}
      </div>

      {source === 'pdf' ? (
        <div
          onDragOver={onDragOver}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
          }}
          onDrop={onDrop}
          className={`rounded-control transition-[background-color,box-shadow] ${dragging ? 'bg-brand-50 ring-2 ring-brand-700 ring-offset-4 ring-offset-paper-raised' : ''}`}
        >
          <label htmlFor={`${ids}-file`} className="block text-sm font-medium text-ink">
            Syllabus PDFs
          </label>
          <p id={`${ids}-file-hint`} className="text-sm text-ink-muted">
            {dragging ? 'Drop to add them.' : 'Pick one or several, up to 3 MB each.'}
            <span className="hidden sm:inline">{dragging ? '' : ' You can also drop them here.'}</span>
          </p>
          <input
            id={`${ids}-file`}
            type="file"
            multiple
            accept="application/pdf,.pdf"
            disabled={loading}
            aria-describedby={[`${ids}-file-hint`, errorId].filter(Boolean).join(' ')}
            aria-invalid={inputError ? true : undefined}
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = '';
            }}
            className={FILE_INPUT}
          />
          {picked.length > 0 ? (
            <ul aria-label="Chosen files" className="mt-2 divide-y divide-line rounded-control border border-line bg-paper">
              {picked.map((p) => (
                <li key={p.key} className="flex items-start gap-2.5 py-1 pr-1 pl-3">
                  <Icon name={p.pick.problem ? 'alert' : 'check'} size={16} className={`mt-3.5 shrink-0 ${p.pick.problem ? 'text-over' : 'text-ok'}`} />
                  <div className="min-w-0 flex-1 py-2.5">
                    <p className="text-sm font-medium break-words text-ink">
                      {p.file.name} <span className="nums font-normal text-ink-muted">· {megabytes(p.file.size)}</span>
                    </p>
                    {p.pick.problem ? (
                      <p className="mt-0.5 text-sm text-ink-soft">
                        <span className="font-semibold text-over">Can&apos;t read: </span>
                        {p.pick.problem.message}
                      </p>
                    ) : null}
                  </div>
                  <IconButton label={`Remove ${p.file.name}`} onClick={() => setPicked((cur) => cur.filter((x) => x.key !== p.key))}>
                    <Icon name="x" size={18} />
                  </IconButton>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : (
        <div>
          <label htmlFor={`${ids}-text`} className="block text-sm font-medium text-ink">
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
        <p id={errorId} className="flex items-start gap-1.5 text-sm font-medium text-over">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          <span>{inputError}</span>
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={read} loading={loading} loadingText={batch ? 'Reading syllabi…' : 'Reading syllabus…'}>
          {source === 'pdf' ? readLabel(readable) : 'Read syllabus'}
        </Button>
        {loading ? (
          <Button variant="ghost" onClick={queue.stop}>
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
          {batch
            ? "Juggle reads them one at a time, and each can take up to a minute. You'll check every course before it's saved."
            : "This can take up to a minute. You'll check every row before anything is saved."}
        </p>
      ) : (
        <p className="text-sm text-ink-muted">Nothing is added to your plan until you check the table and tap Confirm &amp; save.</p>
      )}

      {failure && single ? (
        <Banner
          tone="warning"
          title={failure.title}
          action={
            <span className="flex flex-wrap gap-2">
              {single.canRetry ? (
                <Button size="sm" variant="secondary" onClick={() => queue.retry(single.id)}>
                  Try again
                </Button>
              ) : null}
              <Button size="sm" variant="secondary" onClick={onManual}>
                Add manually
              </Button>
            </span>
          }
        >
          {failure.message}
        </Banner>
      ) : null}
    </div>
  );
}
