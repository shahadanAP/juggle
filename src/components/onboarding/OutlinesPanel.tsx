import { createContext, useContext, useId, useState, type ReactNode } from 'react';
import type { Course, WeeklySlot } from '../../types';
import { Button, Card, Icon } from '../ui';
import { dayLabel, formatHHMM, termHint, type Draft } from './model';
import { NO_SECTION, outlineNeed, questionsFor, withOutline, withOutlineDismissed, withSectionPick, type MeetingKind } from './outlines';
import { readOutlineFile } from './useOutlineReader';
import { classDatesLabel } from '../../lib/blockWeek';

/** The course whose outline is being read right now (set by the wizard). */
export const OutlineReadingContext = createContext<string | null>(null);

const KIND_WORD: Record<MeetingKind, string> = { lecture: 'lecture', tutorial: 'tutorial', lab: 'lab', other: 'section' };

export function slotText(slots: WeeklySlot[]): string {
  const dates = slots.map(classDatesLabel).find(Boolean);
  const text = slots.map((s) => `${dayLabel(s.day)} ${formatHHMM(s.start)}–${formatHHMM(s.end)}${s.recurrence === 'biweekly' ? ' (every 2 weeks)' : ''}`).join(', ');
  return dates ? `${text} (${dates} only)` : text;
}

function fileBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const url = String(r.result ?? '');
      resolve(url.slice(url.indexOf(',') + 1));
    };
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

function CourseRow({ draft, course, update, onEdit }: { draft: Draft; course: Course; update: (fn: (d: Draft) => Draft) => void; onEdit: (c: Course) => void }) {
  const ids = useId();
  const reading = useContext(OutlineReadingContext);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const state = draft.outlines?.[course.code];
  const need = outlineNeed(draft, course);
  const tz = draft.profile.timezone;

  async function upload(file: File) {
    setUploadError(null);
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      setUploadError('Choose the outline as a PDF.');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setUploadError("That PDF is over 3 MB. Type the class times with Edit instead.");
      return;
    }
    setUploading(true);
    const next = await readOutlineFile(await fileBase64(file), file.name, termHint(draft.term, tz));
    setUploading(false);
    if (next.status !== 'read') {
      setUploadError(next.reason ?? "Juggle couldn't read that outline.");
      return;
    }
    update((d) => withOutline(d, course.code, next, tz));
  }

  let body: ReactNode;
  if (need === 'reading') {
    body = (
      <p className="flex items-center gap-2 text-sm text-ink-soft" role="status">
        <Icon name="refresh" size={14} className={reading === course.code ? 'animate-spin' : ''} />
        {reading === course.code ? 'Reading the outline from D2L…' : 'Waiting to read the outline…'}
      </p>
    );
  } else if (need === 'ask') {
    body = (
      <div className="space-y-3">
        {questionsFor(draft, course.code).map((q) => (
          <fieldset key={q.kind}>
            <legend className="text-sm font-semibold text-ink">Which {KIND_WORD[q.kind]} are you in?</legend>
            <p className="text-xs text-ink-muted">The outline lists {q.options.length}. Pick yours, it&apos;s on your timetable.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {q.options.map((o) => (
                <Button key={o.section} size="sm" variant="secondary" onClick={() => update((d) => withSectionPick(d, course.code, q.kind, o.section))}>
                  <span className="font-semibold">{o.section}</span>
                  <span className="nums font-normal text-ink-soft"> · {slotText(o.slots)}</span>
                </Button>
              ))}
              <Button size="sm" variant="ghost" onClick={() => update((d) => withSectionPick(d, course.code, q.kind, NO_SECTION))}>
                {q.kind === 'lecture' ? "Mine isn't listed" : `I'm not in a ${KIND_WORD[q.kind]}`}
              </Button>
            </div>
          </fieldset>
        ))}
      </div>
    );
  } else if (need === 'missing') {
    const why =
      state?.status === 'failed'
        ? `Juggle couldn't read ${state.file ? `"${state.file}"` : 'the outline'}. ${state.reason ?? ''}`
        : state?.status === 'read'
          ? "The outline doesn't list class times."
          : 'No course outline found in D2L.';
    body = (
      <div className="space-y-2">
        <p className="text-sm text-ink-soft">{why} Upload the outline, or type the class times.</p>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={`${ids}-file`} className="pressable inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-control border border-line-strong bg-paper-raised px-3 text-sm font-semibold text-ink hover:bg-paper">
            <Icon name="upload" size={14} /> {uploading ? 'Reading…' : 'Upload outline'}
          </label>
          <input
            id={`${ids}-file`}
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            disabled={uploading}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f);
              e.target.value = '';
            }}
          />
          <Button size="sm" variant="secondary" onClick={() => onEdit(course)}>
            Type class times
          </Button>
          <Button size="sm" variant="ghost" onClick={() => update((d) => withOutlineDismissed(d, course.code))}>
            Skip
          </Button>
        </div>
        {uploadError ? <p className="text-sm text-over">{uploadError}</p> : null}
      </div>
    );
  } else {
    const extras = [state?.weighted ? `${state.weighted} weights filled in` : null, state?.added ? `${state.added} more graded ${state.added === 1 ? 'item' : 'items'} added` : null].filter(Boolean);
    body = (
      <div className="space-y-1">
        <p className="nums flex items-start gap-1.5 text-sm text-ink">
          <Icon name="check-circle" size={16} className="mt-0.5 shrink-0 text-brand-700" />
          <span>{course.classMeetings.length > 0 ? slotText(course.classMeetings) : 'No class times (tap Edit below to add them).'}</span>
        </p>
        {state?.file ? (
          <p className="text-xs text-ink-muted">
            From {state.file}
            {extras.length ? ` · ${extras.join(' · ')}` : ''}
          </p>
        ) : null}
        {state?.differences?.length ? (
          <ul className="mt-1 space-y-0.5 text-xs text-ink-soft">
            {state.differences.map((d) => (
              <li key={d} className="flex items-start gap-1">
                <Icon name="info" size={12} className="mt-0.5 shrink-0 text-info" />
                {d}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  }

  return (
    <li className="px-4 py-3">
      <p className="mb-1.5 flex flex-wrap items-center gap-x-2">
        <span className="rounded-md bg-brand-50 px-2 py-0.5 text-sm font-semibold text-brand-800">{course.code}</span>
        {course.name ? <span className="text-sm text-ink-soft">{course.name}</span> : null}
      </p>
      {body}
    </li>
  );
}

/**
 * Class times from each course's outline in D2L (read in the background), with the questions Juggle
 * can't answer itself: which lecture, tutorial or lab the student is in, or what to do when there's
 * no outline.
 */
export function OutlinesPanel({ draft, update, onEdit }: { draft: Draft; update: (fn: (d: Draft) => Draft) => void; onEdit: (c: Course) => void }) {
  const courses = draft.courses.filter((c) => draft.fromD2l?.units?.[c.code]);
  if (courses.length === 0) return null;
  const asking = courses.filter((c) => outlineNeed(draft, c) === 'ask' || outlineNeed(draft, c) === 'missing').length;
  return (
    <Card
      title="Your class times"
      headingLevel={3}
      description={
        asking > 0
          ? `Juggle read your course outlines from D2L. ${asking === 1 ? 'One course needs' : `${asking} courses need`} a quick answer.`
          : 'Read from each course outline in D2L. Grade weights came in too.'
      }
    >
      <ul className="divide-y divide-line rounded-control border border-line bg-paper">
        {courses.map((c) => (
          <CourseRow key={c.code} draft={draft} course={c} update={update} onEdit={onEdit} />
        ))}
      </ul>
    </Card>
  );
}
