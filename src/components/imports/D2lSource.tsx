import { useId, useState, type ReactNode } from 'react';
import { importIcs } from '../../lib/api';
import { todayIso } from '../../lib/format';
import { track } from '../../lib/store';
import type { Course, D2lSnapshot } from '../../types';
import type { LocalScope } from '../../lib/localData';
import { Banner, Button, Icon, TextInput, Toggle } from '../ui';
import { MAX_ICS_BYTES, eventsFromIcsText, eventsFromResponse, readCalendar, type CalendarEvent, type D2lRead, type ReadCalendarOptions } from './d2lModel';
import { eventsFromSnapshot } from './d2lSnapshot';
import { ExtensionRead } from './ExtensionRead';
import { readFailure, type Failure } from './failure';
import { FailureBanner, FileField } from './ImportParts';
import { normaliseFeedUrl } from './links';
import { forgetFeedUrl, readSavedFeedUrl, saveFeedUrl } from './savedFeedUrl';
import { useRead } from './useRead';

export type D2lSourceKind = 'feed' | 'file' | 'extension';

export interface D2lSourceProps {
  courses: Course[];
  tz: string;
  /** Offer the calendar link. Juggle's server reads it, and that needs an account. */
  linkAvailable: boolean;
  signedIn: boolean;
  /** Where to find the link or the file in D2L. */
  howTo: ReactNode;
  /** Shown in place of the link field when it isn't offered. */
  linkOffNote?: ReactNode;
  /** The sentence in a failure that points to the way that always works. */
  manual: string;
  /** A "type the items in" path, when the screen has one: a button by Read calendar and on failures. */
  typeIn?: { label: string; failureLabel: string; onClick: () => void };
  fileLabel: string;
  fileHint: string;
  readOptions?: ReadCalendarOptions;
  /** Extra analytics props, e.g. where the import ran. */
  trackProps?: Record<string, unknown>;
  /** 'secondary' when the screen already has its main button. Default 'primary'. */
  readVariant?: 'primary' | 'secondary';
  /**
   * The signed-in account, to offer "remember this link on this device". Left out where there may
   * be no account yet (setup): then nothing is ever kept.
   */
  rememberScope?: LocalScope;
  /**
   * Hands over the calendar's events as they are, for a screen that makes courses from them. When
   * given, they aren't matched to existing courses here.
   */
  onEvents?: (source: D2lSourceKind, events: CalendarEvent[]) => void;
  /** Use the extension's last read straight away, without a press. */
  autoRead?: boolean;
  onRead: (source: D2lSourceKind, read: D2lRead) => void;
}

/**
 * Where D2L due dates come from: the Juggle Chrome extension (read in the student's D2L tab), the
 * calendar link (read by the server, signed in only) or a downloaded `.ics` file (read on this device). Calls `onRead` with the matched rows; nothing is saved.
 */
export function D2lSource({
  courses,
  tz,
  linkAvailable,
  signedIn,
  howTo,
  linkOffNote,
  manual,
  typeIn,
  fileLabel,
  fileHint,
  readOptions,
  trackProps,
  readVariant = 'primary',
  rememberScope = null,
  onEvents,
  autoRead = false,
  onRead,
}: D2lSourceProps) {
  const ids = useId();
  const read = useRead();
  const [url, setUrl] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [remember, setRemember] = useState(false);
  // With the extension's read ready, its button is the main one and the link's steps back.
  const [extReady, setExtReady] = useState(false);
  const linkVariant = extReady ? 'secondary' : readVariant;
  // Read from this device each time, so another account on it has its own link (or none).
  const [, refresh] = useState(0);
  const saved = readSavedFeedUrl(rememberScope);

  /**
   * Hands over what was read, or explains why not. `handedIn` (from the extension) holds the ids of
   * assignments already handed in on D2L: they start unticked.
   */
  function showEvents(source: D2lSourceKind, body: unknown, handedIn?: ReadonlySet<string>) {
    const events = eventsFromResponse(body);
    if (!events) {
      setFailure({ title: "Juggle couldn't read that calendar", message: `The calendar came back in a form Juggle doesn't know. ${manual}` });
      return;
    }
    if (events.length === 0) {
      setFailure({ title: 'That calendar is empty', message: `Juggle found no events in it. Check that you copied the feed for all your courses. ${manual}` });
      return;
    }
    if (onEvents) {
      void track('d2l_imported', { source, events: events.length, ...trackProps });
      onEvents(source, events);
      return;
    }
    try {
      const read = readCalendar(events, { courses }, tz, todayIso(tz), readOptions);
      const next = handedIn?.size
        ? { ...read, rows: read.rows.map((r) => (handedIn.has(r.id) && !r.note ? { ...r, include: false, note: 'Already handed in on D2L.' } : r)) }
        : read;
      void track('d2l_imported', { source, events: events.length, matched: next.rows.length, ...trackProps });
      onRead(source, next);
    } catch {
      setFailure({
        title: "Matching events to courses isn't available yet",
        message: typeIn ? 'You can type the items in instead.' : 'You can add the dates to each course by hand instead.',
      });
    }
  }

  function readSnapshot(snapshot: D2lSnapshot) {
    setFailure(null);
    setInputError(null);
    setFileError(null);
    const { events } = eventsFromSnapshot(snapshot);
    if (events.length === 0) {
      setFailure({
        title: 'D2L had no due dates for your courses',
        message: `The extension read ${snapshot.courses.length === 1 ? '1 course' : `${snapshot.courses.length} courses`} but found nothing with a due date. ${manual}`,
      });
      return;
    }
    const handedIn = new Set(snapshot.items.filter((i) => i.submittedAt).map((i) => `d2l:${i.id}`));
    showEvents('extension', events, handedIn);
  }

  async function readFeed(saved?: string) {
    setFailure(null);
    setFileError(null);
    const link = saved ?? normaliseFeedUrl(url);
    setInputError(link ? null : 'Paste the calendar link from D2L. It starts with https:// or webcal://');
    if (!link) {
      document.getElementById(`${ids}-url`)?.focus();
      return;
    }
    const result = await read.run((signal) => importIcs(link, { signal }));
    if (!result) return;
    if (result.ok) {
      // Remembered only once it has worked, and only if asked.
      if (!saved && remember && rememberScope) {
        saveFeedUrl(rememberScope, link);
        refresh((n) => n + 1);
      }
      showEvents('feed', result.value);
      return;
    }
    setFailure(
      readFailure(result.error, {
        title: "Juggle couldn't open that calendar",
        offTitle: "Reading D2L links isn't switched on yet",
        manual,
        signedIn,
      }),
    );
  }

  async function readFile(file: File) {
    setFailure(null);
    setInputError(null);
    if (file.size > MAX_ICS_BYTES) {
      setFileError('That file is over 2 MB. Export only your course calendar and try again.');
      return;
    }
    setFileError(null);
    const result = await read.run(async () => eventsFromIcsText(await file.text()));
    if (!result) return;
    if (result.ok) showEvents('file', result.value);
    else setFileError(`This doesn't open as a calendar file (.ics). Try downloading it from D2L again${typeIn ? ', or type the items in' : ''}.`);
  }

  const failureBanner = typeIn ? (
    <FailureBanner failure={failure} actionLabel={typeIn.failureLabel} onManual={typeIn.onClick} />
  ) : failure ? (
    <Banner tone="warning" title={failure.title}>
      {failure.message}
    </Banner>
  ) : null;
  const status = read.loading ? (
    <p className="text-sm text-ink-soft" role="status">
      {linkAvailable ? 'This usually takes a few seconds. Nothing is saved yet.' : 'Reading the calendar file… Nothing is saved yet.'}
    </p>
  ) : null;
  const fileField = (
    <FileField
      id={`${ids}-file`}
      label={fileLabel}
      hint={fileHint}
      accept=".ics,text/calendar"
      disabled={read.loading}
      error={fileError}
      onPick={(f) => void readFile(f)}
    />
  );

  return (
    <div className="space-y-4">
      <ExtensionRead onSnapshot={readSnapshot} disabled={read.loading} onReady={setExtReady} autoUse={autoRead} />
      <div className="rounded-control bg-paper-sunk/70 px-4 py-3 text-sm text-ink-soft">{howTo}</div>
      {linkAvailable && saved ? (
        // A remembered link: one tap to fetch the latest, and no field to paste into.
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant={linkVariant} onClick={() => void readFeed(saved)} loading={read.loading} loadingText="Syncing D2L…" icon={<Icon name="refresh" size={18} />}>
              Sync D2L
            </Button>
            {read.loading ? (
              <Button variant="ghost" onClick={read.cancel}>
                Cancel
              </Button>
            ) : (
              <Button
                variant="ghost"
                onClick={() => {
                  forgetFeedUrl(rememberScope);
                  refresh((n) => n + 1);
                }}
              >
                Forget my link
              </Button>
            )}
          </div>
          <p className="text-sm text-ink-soft">Your D2L link is remembered on this device only. You still check every change before it&apos;s saved.</p>
          {status}
          {failureBanner}
          {fileField}
        </>
      ) : linkAvailable ? (
        <>
          <TextInput
            id={`${ids}-url`}
            label="D2L calendar link"
            hint={
              rememberScope
                ? "It's private to you. Juggle can remember it on this device so next time is one tap."
                : "It's private to you. Juggle reads it once and doesn't keep it in your plan."
            }
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder="https://"
            value={url}
            disabled={read.loading}
            error={inputError ?? undefined}
            onChange={(e) => setUrl(e.target.value)}
          />
          {rememberScope ? (
            <Toggle
              label="Remember this link on this device"
              description="Kept only in this browser, never in your plan or the export file. You can forget it any time."
              checked={remember}
              onChange={setRemember}
              disabled={read.loading}
            />
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <Button variant={linkVariant} onClick={() => void readFeed()} loading={read.loading} loadingText="Reading calendar…" icon={<Icon name="download" size={18} />}>
              Read calendar
            </Button>
            {read.loading ? (
              <Button variant="ghost" onClick={read.cancel}>
                Cancel
              </Button>
            ) : typeIn ? (
              <Button variant="secondary" onClick={typeIn.onClick}>
                {typeIn.label}
              </Button>
            ) : null}
          </div>
          {status}
          {failureBanner}
          {fileField}
        </>
      ) : (
        <>
          {linkOffNote ? (
            <p className="flex items-start gap-1.5 text-sm text-ink-soft">
              <Icon name="lock" size={16} className="mt-0.5 shrink-0 text-ink-muted" />
              <span>{linkOffNote}</span>
            </p>
          ) : null}
          {fileField}
          {status}
          {failureBanner}
        </>
      )}
    </div>
  );
}
