import { useId, useState } from 'react';
import { useApp } from '../../lib/appState';
import { extractRoster } from '../../lib/api';
import { track } from '../../lib/store';
import type { RosterRequest } from '../../types';
import { exportCrop } from '../imports/crop';
import { readFailure, type Failure } from '../imports/failure';
import { FailureBanner, FileField } from '../imports/ImportParts';
import { Button, Card, Icon, TextInput } from '../ui';
import { isValidDate, type ShiftRow } from './model';
import { usualWeekFromRoster } from './scheduleWeek';

/** The server takes 3 MB; a PDF is sent as it is, a photo is shrunk to fit. */
const MAX_PDF_BYTES = 3 * 1024 * 1024;

/** The Monday on or before a date (the term's first day is one already). */
function mondayOf(date: string): string {
  const today = new Date().toISOString().slice(0, 10);
  const d = new Date(`${isValidDate(date) ? date : today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

type Picked = Pick<RosterRequest, 'imageBase64' | 'mimeType'>;

function base64Of(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result ?? '');
      resolve(url.slice(url.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/** A photo, whole (a personal schedule is small), re-encoded as a JPEG under the limit. */
function photoBase64(file: File): Promise<Picked> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const out = exportCrop(img, { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight });
        resolve({ imageBase64: out.base64, mimeType: out.mimeType });
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('unreadable image'));
    };
    img.src = url;
  });
}

/**
 * Setup's "Upload my schedule": a PDF or photo of the student's work schedule. Juggle reads their
 * shifts (only theirs, if the schedule lists several people) and hands them over as a usual week,
 * which the student checks in the table before anything is saved.
 */
export function ScheduleUpload({
  weekStart,
  onRead,
  onManual,
}: {
  /** A Monday: the read weekdays are placed in this week, then turned back into weekdays. */
  weekStart: string;
  onRead: (rows: ShiftRow[], warnings: string[]) => void;
  onManual: () => void;
}) {
  const ids = useId();
  const { mode, user } = useApp();
  const signedIn = mode === 'signedIn';
  const meta = (user?.user_metadata ?? {}) as { full_name?: string; name?: string };
  const [name, setName] = useState(meta.full_name ?? meta.name ?? '');
  const [job, setJob] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [loading, setLoading] = useState(false);
  const manual = 'You can add your shifts by hand instead. It takes about a minute.';

  function pick(f: File) {
    setFailure(null);
    const pdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
    const image = /^image\/(png|jpeg)$/.test(f.type);
    if (!pdf && !image) {
      setFile(null);
      setFileError('Choose a PDF, or a PNG or JPEG photo or screenshot.');
      return;
    }
    if (pdf && f.size > MAX_PDF_BYTES) {
      setFile(null);
      setFileError('That PDF is over 3 MB. Take a screenshot of the schedule and upload that instead.');
      return;
    }
    setFileError(null);
    setFile(f);
  }

  async function read() {
    const noFile = file ? null : 'Choose your schedule first.';
    const noName = name.trim() ? null : 'Enter your name the way the schedule shows it.';
    setFileError(noFile);
    setNameError(noName);
    if (noFile || noName || !file) {
      document.getElementById(`${ids}-${noFile ? 'file' : 'name'}`)?.focus();
      return;
    }
    setFailure(null);
    setLoading(true);
    try {
      const picked: Picked =
        file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
          ? { imageBase64: await base64Of(file), mimeType: 'application/pdf' }
          : await photoBase64(file);
      const result = await extractRoster({ ...picked, rosterName: name.trim(), weekStart: mondayOf(weekStart) });
      const rows = usualWeekFromRoster(result, mondayOf(weekStart), job.trim() || 'Work');
      void track('schedule_read', { shifts: rows.length, pdf: picked.mimeType === 'application/pdf' });
      if (rows.length === 0) {
        setFailure({
          title: 'No shifts found on that schedule',
          message: `${result.warnings[0] ?? 'Juggle found no shifts for that name.'} ${manual}`,
        });
        return;
      }
      onRead(rows, result.warnings);
    } catch (err) {
      setFailure(
        readFailure(err, {
          title: "Juggle couldn't read that schedule",
          offTitle: "Reading schedules isn't switched on yet",
          manual,
          signedIn,
        }),
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card title="Upload your work schedule" headingLevel={3} description="A PDF, a photo or a screenshot. Juggle reads your shifts into a usual week, and you check them before anything is saved.">
      <div className="space-y-4">
        {!signedIn ? (
          <p className="rounded-control bg-paper-sunk/70 px-4 py-3 text-sm text-ink-soft">Sign in to have Juggle read a schedule for you. {manual}</p>
        ) : null}
        <FileField
          id={`${ids}-file`}
          label="Your schedule"
          hint={file ? `Chosen: ${file.name}` : 'PDF, PNG or JPEG. Read once, never stored.'}
          accept="application/pdf,.pdf,image/png,image/jpeg"
          disabled={!signedIn || loading}
          error={fileError}
          onPick={pick}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <TextInput
            id={`${ids}-name`}
            label="Your name on the schedule"
            hint="So Juggle reads only your shifts."
            value={name}
            disabled={!signedIn || loading}
            error={nameError ?? undefined}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
          />
          <TextInput id={`${ids}-job`} label="Job name" hint="Optional, e.g. Cafe." placeholder="Work" value={job} disabled={!signedIn || loading} onChange={(e) => setJob(e.target.value)} />
        </div>
        <FailureBanner failure={failure} actionLabel="Add by hand" onManual={onManual} />
        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
          <Button onClick={() => void read()} disabled={!signedIn} loading={loading} loadingText="Reading your schedule…" icon={<Icon name="sparkle" size={18} />}>
            Read my shifts
          </Button>
          <Button variant="ghost" onClick={onManual} icon={<Icon name="plus" size={16} />}>
            Add shifts by hand instead
          </Button>
        </div>
      </div>
    </Card>
  );
}
