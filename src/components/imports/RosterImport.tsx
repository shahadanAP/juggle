import { useEffect, useId, useRef, useState } from 'react';
import { useApp } from '../../lib/appState';
import { extractRoster } from '../../lib/api';
import { formatWeekLabel, formatWeekRange } from '../../lib/format';
import { track } from '../../lib/store';
import type { ChangeEvent, ISODate, RebalanceResult, UserState } from '../../types';
import { Banner, Button, ButtonLink, Card, Select, TextInput, Toggle } from '../ui';
import { RebalanceCard } from '../week/RebalanceCard';
import { changeFor, rememberChange } from '../week/rebalanceChanges';
import { jobLabels, jobOffCampus, tzOf, weekNumberOf } from '../week/weekModel';
import { describeChange, rebalanceErrorMessage } from '../week/weekText';
import { CropTool } from './CropTool';
import { formatBytes, type CroppedImage, type Rect } from './crop';
import { readFailure, type Failure } from './failure';
import { FailureBanner, FileField, FormError, ImportHeader, PendingChangeBanner, SuccessHeading } from './ImportParts';
import { RosterConfirm } from './RosterConfirm';
import {
  alreadyConfirmed,
  confirmedShifts,
  manualRows,
  otherShifts,
  rowsFromRoster,
  weekChoices,
  weekFromQuery,
  type OtherShift,
  type RosterRow,
} from './rosterModel';
import { useRead } from './useRead';

const NEW_JOB = '__new__';
const MAX_PHOTO_BYTES = 25 * 1024 * 1024;

interface Photo {
  url: string;
  name: string;
}

interface Confirming {
  source: 'ai' | 'manual';
  weekStart: ISODate;
  job: string;
  offCampus: boolean;
  rows: RosterRow[];
  others: OtherShift[];
  warnings: string[];
}

/** `/import/roster`: photo → crop to your row → read → confirm table → rebalance with diff, explanation and undo. */
export function RosterImport({ state, week }: { state: UserState; week: string | null }) {
  const { mode, canUndo, applyRebalance, acceptRebalance, undoRebalance, setRebalanceExplanation } = useApp();
  const { input } = state;
  const tz = tzOf(input);
  const ids = useId();
  const read = useRead();

  const jobs = jobLabels(input);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [crop, setCrop] = useState<CroppedImage | null>(null);
  const [rosterName, setRosterName] = useState('');
  const [weekStart, setWeekStart] = useState(() => weekFromQuery(week, input));
  const [jobChoice, setJobChoice] = useState(() => jobs[0] ?? NEW_JOB);
  const [newJob, setNewJob] = useState('');
  const [offCampus, setOffCampus] = useState(() => (jobs[0] ? jobOffCampus(input, jobs[0]) : true));
  const [errors, setErrors] = useState<{ photo?: string; name?: string; job?: string }>({});
  const [failure, setFailure] = useState<Failure | null>(null);
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [applied, setApplied] = useState<RebalanceResult | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const section = useRef<HTMLDivElement>(null);
  const photoUrl = useRef<string | null>(null);

  const job = jobChoice === NEW_JOB ? newJob.trim() : jobChoice;
  const pending = state.lastRebalance;
  const own = pending && pending.result === applied ? pending : null;
  const blocked = !!pending && !own;

  // The photo only ever lives in this tab: release it when the screen closes.
  useEffect(
    () => () => {
      if (photoUrl.current) URL.revokeObjectURL(photoUrl.current);
      photoUrl.current = null;
    },
    [],
  );

  // Move focus to the new stage so keyboard and screen-reader users follow along.
  const stage = accepted ? 'done' : own ? 'review' : confirming ? 'confirm' : 'photo';
  const lastStage = useRef(stage);
  useEffect(() => {
    if (lastStage.current === stage) return;
    lastStage.current = stage;
    if (stage !== 'review') section.current?.focus();
    if (typeof window.scrollTo === 'function') window.scrollTo({ top: 0 });
  }, [stage]);

  function dropPhoto() {
    if (photoUrl.current) URL.revokeObjectURL(photoUrl.current);
    photoUrl.current = null;
    setPhoto(null);
    setRect(null);
    setCrop(null);
  }

  function pickPhoto(file: File) {
    dropPhoto();
    setFailure(null);
    setErrors((e) => ({ ...e, photo: undefined }));
    if (file.type !== 'image/png' && file.type !== 'image/jpeg') {
      setPhotoError('Choose a PNG or JPEG photo. For other formats, take a screenshot of the roster first.');
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setPhotoError(`That photo is ${formatBytes(file.size)}. Choose one under 25 MB, or take a screenshot of it.`);
      return;
    }
    setPhotoError(null);
    const url = URL.createObjectURL(file);
    photoUrl.current = url;
    setPhoto({ url, name: file.name });
  }

  function unreadablePhoto() {
    dropPhoto();
    setPhotoError("This photo couldn't be opened. Try a screenshot of the roster, or type your shifts in.");
  }

  function jobError(): string | undefined {
    return job ? undefined : "Name the job, e.g. 'Cafe'.";
  }

  function openConfirm(source: 'ai' | 'manual', rows: RosterRow[], warnings: string[]) {
    setConfirming({ source, weekStart, job, offCampus, rows, others: otherShifts(input, weekStart, job), warnings });
    setApplyError(null);
    setNotice(null);
  }

  function typeIn() {
    const err = jobError();
    setErrors({ job: err });
    if (err) {
      document.getElementById(`${ids}-job`)?.focus();
      return;
    }
    read.cancel();
    openConfirm('manual', manualRows(input, weekStart, job), []);
  }

  async function readRoster() {
    const found = {
      photo: crop ? undefined : photo ? 'Crop the photo to your row, then choose Use this crop.' : 'Choose a roster photo first.',
      name: rosterName.trim() ? undefined : 'Enter your name the way the roster shows it.',
      job: jobError(),
    };
    setErrors(found);
    setFailure(null);
    if (!crop || found.name || found.job) {
      document.getElementById(`${ids}-${!crop ? 'photo' : found.name ? 'name' : 'job'}`)?.focus();
      return;
    }
    const result = await read.run((signal) =>
      extractRoster({ imageBase64: crop.base64, mimeType: crop.mimeType, rosterName: rosterName.trim(), weekStart }, { signal }),
    );
    if (!result) return;
    void track('roster_extracted', { ok: result.ok });
    if (result.ok && result.value && Array.isArray(result.value.shifts)) {
      openConfirm('ai', rowsFromRoster(result.value, weekStart), Array.isArray(result.value.warnings) ? result.value.warnings : []);
      return;
    }
    setFailure(
      readFailure(result.ok ? null : result.error, {
        title: "Juggle couldn't read that roster",
        offTitle: "Reading rosters isn't switched on yet",
        manual: 'You can type your shifts in instead. It takes about a minute.',
        signedIn: mode === 'signedIn',
      }),
    );
  }

  function confirm() {
    if (!confirming || pending) return;
    const c = confirming;
    const change: ChangeEvent = {
      type: 'confirm_week_shifts',
      weekStart: c.weekStart,
      shifts: confirmedShifts(c.rows, c.others, input, c.weekStart, c.job, c.offCampus),
    };
    try {
      const summary = describeChange(change, input);
      const result = applyRebalance(change);
      rememberChange(result, change, summary);
      setApplied(result);
      setApplyError(null);
      setNotice(null);
      // The photo has done its job.
      dropPhoto();
    } catch (err) {
      setApplyError(rebalanceErrorMessage(err));
    }
  }

  function undo(text: string) {
    undoRebalance();
    setApplied(null);
    setNotice(text);
  }

  function startOver() {
    dropPhoto();
    setConfirming(null);
    setApplied(null);
    setAccepted(false);
    setFailure(null);
    setNotice(null);
  }

  const header = <ImportHeader title="Roster photo" icon="camera" lead="Crop to your own row, check what Juggle read, then confirm your shifts for the week." />;

  if (stage === 'done' && confirming) {
    return (
      <div className="space-y-5">
        {header}
        <div ref={section} tabIndex={-1} className="focus:outline-none">
          <Card className="border-t-4 border-t-ok">
            <SuccessHeading title="Your roster is in the plan">{`${confirming.job}, ${formatWeekRange(confirming.weekStart)}`}</SuccessHeading>
            <div className="flex flex-wrap gap-2">
              <ButtonLink to="/week">See my week</ButtonLink>
              <Button variant="secondary" onClick={startOver}>
                Add another roster
              </Button>
            </div>
          </Card>
        </div>
      </div>
    );
  }

  if (stage === 'review' && own) {
    const remembered = changeFor(own.result);
    return (
      <div className="space-y-5">
        {header}
        <RebalanceCard
          input={input}
          goals={input.goals}
          result={own.result}
          change={remembered?.change ?? null}
          summary={remembered?.summary ?? null}
          explanation={own.explanation}
          canUndo={canUndo}
          onExplained={setRebalanceExplanation}
          onAccept={() => {
            acceptRebalance();
            setAccepted(true);
          }}
          onEdit={() => undo('Change your shifts, then confirm again. Your plan is back to how it was.')}
          onUndo={() => undo('Back to your previous plan. Your shifts are still here if you need them.')}
        />
      </div>
    );
  }

  if (stage === 'confirm' && confirming) {
    return (
      <div className="space-y-5">
        {header}
        <PendingChangeBanner />
        {notice ? <Banner tone="info">{notice}</Banner> : null}
        <div ref={section} tabIndex={-1} className="focus:outline-none">
          <RosterConfirm
            source={confirming.source}
            heading={`${confirming.job}, week of ${formatWeekRange(confirming.weekStart)}`}
            weekStart={confirming.weekStart}
            tz={tz}
            rows={confirming.rows}
            others={confirming.others}
            warnings={confirming.warnings}
            replaces={alreadyConfirmed(input, confirming.weekStart, confirming.job)}
            busy={blocked}
            error={applyError}
            onRows={(rows) => setConfirming({ ...confirming, rows })}
            onOthers={(others) => setConfirming({ ...confirming, others })}
            onConfirm={confirm}
            onDiscard={() => {
              setConfirming(null);
              setNotice(null);
              setApplyError(null);
            }}
          />
        </div>
      </div>
    );
  }

  const weeks = weekChoices(input, weekStart);
  return (
    <div className="space-y-5">
      {header}
      <PendingChangeBanner />
      <div ref={section} tabIndex={-1} className="space-y-5 focus:outline-none">
        <Card title="1. The photo" description="A photo or screenshot of the roster. It stays on this device until you choose to send your crop.">
          <div className="space-y-4">
            <FileField
              id={`${ids}-photo`}
              label="Roster photo"
              hint="PNG or JPEG"
              accept="image/png,image/jpeg,.png,.jpg,.jpeg"
              disabled={read.loading}
              error={photoError ?? errors.photo}
              onPick={pickPhoto}
            />
            {photo && !crop ? (
              <CropTool
                key={photo.url}
                src={photo.url}
                initialRect={rect}
                onCropped={(image, r) => {
                  setCrop(image);
                  setRect(r);
                  setErrors((e) => ({ ...e, photo: undefined }));
                }}
                onUnreadable={unreadablePhoto}
              />
            ) : null}
            {crop ? (
              <figure className="rounded-control border border-line bg-paper p-3">
                <img src={crop.dataUrl} alt="Your cropped roster row" className="max-h-64 w-full rounded object-contain" />
                <figcaption className="mt-2 text-sm text-ink-soft">
                  <span className="font-medium text-ink">This is exactly what Juggle sends</span> ({formatBytes(crop.bytes)}) when you tap Read my
                  shifts. Juggle doesn&apos;t store it.
                </figcaption>
                <Button size="sm" variant="secondary" className="mt-3" disabled={read.loading} onClick={() => setCrop(null)}>
                  Change the crop
                </Button>
              </figure>
            ) : null}
          </div>
        </Card>

        <Card title="2. Your details">
          <div className="space-y-4">
            <TextInput
              id={`${ids}-name`}
              label="Your name on the roster"
              hint="Juggle reads only this row."
              placeholder="e.g. Priya S."
              autoComplete="off"
              value={rosterName}
              disabled={read.loading}
              error={errors.name}
              onChange={(e) => setRosterName(e.target.value)}
            />
            <Select
              label="Week"
              value={weekStart}
              disabled={read.loading}
              options={weeks.map((w) => ({ value: w, label: formatWeekLabel(weekNumberOf(input, w), w) }))}
              onChange={(e) => setWeekStart(e.target.value)}
            />
            {jobs.length > 0 ? (
              <Select
                label="Job"
                value={jobChoice}
                disabled={read.loading}
                options={[...jobs.map((j) => ({ value: j, label: j })), { value: NEW_JOB, label: 'Another job' }]}
                onChange={(e) => {
                  const v = e.target.value;
                  setJobChoice(v);
                  if (v !== NEW_JOB) setOffCampus(jobOffCampus(input, v));
                }}
              />
            ) : null}
            {jobChoice === NEW_JOB ? (
              <TextInput
                id={`${ids}-job`}
                label="Job name"
                placeholder="e.g. Cafe"
                value={newJob}
                disabled={read.loading}
                error={errors.job}
                onChange={(e) => setNewJob(e.target.value)}
              />
            ) : null}
            <Toggle
              label="Off-campus job"
              description="Off-campus hours count toward the 24 h weekly limit for international students."
              checked={offCampus}
              disabled={read.loading}
              onChange={setOffCampus}
            />
          </div>
        </Card>

        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => void readRoster()} loading={read.loading} loadingText="Reading your shifts…">
            Read my shifts
          </Button>
          {read.loading ? (
            <Button variant="ghost" onClick={read.cancel}>
              Cancel
            </Button>
          ) : (
            <Button variant="secondary" onClick={typeIn}>
              Type it in instead
            </Button>
          )}
        </div>
        {read.loading ? (
          <p className="text-sm text-ink-soft" role="status">
            This can take up to a minute. You&apos;ll check every shift before anything is saved.
          </p>
        ) : errors.photo || errors.name || errors.job ? (
          <FormError>Fix the fields marked above, or type your shifts in instead.</FormError>
        ) : (
          <p className="text-sm text-ink-muted">Nothing changes in your plan until you confirm the table.</p>
        )}
        <FailureBanner failure={failure} actionLabel="Type it in" onManual={typeIn} />
      </div>
    </div>
  );
}
