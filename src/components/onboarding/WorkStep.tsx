import { useId } from 'react';
import type { Weekday } from '../../types';
import { useState } from 'react';
import { ChoiceCard } from '../flow/ChoiceCard';
import { Banner, Button, Icon } from '../ui';
import { ScheduleUpload } from './ScheduleUpload';
import { CellInput, CellSelect, CheckRow, IconButton, IssueNotes } from './cells';
import { issuesAt, issuesWithin, sortBySeverity, splitIssues } from './issues';
import { WEEKDAYS, blankShift, durationHours, type ShiftRow } from './model';
import type { StepProps } from './types';

const GRID = 'lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_2.75rem]';
const SHOWN = ['jobLabel', 'day', 'start', 'end', 'onCallPct'];

function nextDay(day: Weekday): Weekday {
  const i = WEEKDAYS.findIndex((d) => d.value === day);
  return WEEKDAYS[(i + 1) % WEEKDAYS.length].value;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Step 3: the student's usual week of shifts (several jobs): uploaded from a schedule, typed, or skipped. */
export function WorkStep({ draft, update, issues }: StepProps) {
  const listId = useId();
  // Not answered until the student taps a card (or already has shifts from an earlier visit).
  const [how, setHow] = useState<'upload' | 'manual' | 'none' | null>(draft.noWork ? 'none' : draft.shifts.length > 0 ? 'manual' : null);
  const [readNote, setReadNote] = useState<{ count: number; warnings: string[] } | null>(null);
  const works = how === 'manual';
  const rows = draft.shifts;
  const setRows = (fn: (rows: ShiftRow[]) => ShiftRow[]) => update((d) => ({ ...d, shifts: fn(d.shifts) }));
  const setRow = (i: number, patch: Partial<ShiftRow>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const jobs = [...new Set(rows.map((r) => r.jobLabel.trim()).filter(Boolean))];
  const total = round1(rows.reduce((acc, r) => acc + durationHours(r.start, r.end), 0));
  const offCampus = round1(rows.filter((r) => r.offCampus).reduce((acc, r) => acc + durationHours(r.start, r.end), 0));

  function addShift() {
    const last = rows[rows.length - 1];
    setRows((rs) => [...rs, blankShift(last?.jobLabel ?? '')]);
  }

  function repeat(i: number) {
    const r = rows[i];
    setRows((rs) => {
      const next = [...rs];
      next.splice(i + 1, 0, { ...blankShift(r.jobLabel), day: nextDay(r.day), start: r.start, end: r.end, offCampus: r.offCampus, onCall: r.onCall, onCallPct: r.onCallPct });
      return next;
    });
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="work-q" className="space-y-3">
        <h3 id="work-q" className="text-lg leading-snug font-semibold text-ink">
          Do you work this term?
        </h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <ChoiceCard
            icon="upload"
            title="Upload my schedule"
            badge="Fastest"
            description="A PDF or photo of your shifts. Juggle fills in your week for you to check."
            selected={how === 'upload'}
            onClick={() => {
              setHow('upload');
              update((d) => ({ ...d, noWork: false }));
            }}
          />
          <ChoiceCard
            icon="briefcase"
            title="Add shifts by hand"
            description="Type your usual week. Real rosters can be confirmed week by week later."
            selected={how === 'manual'}
            onClick={() => {
              setHow('manual');
              update((d) => ({ ...d, noWork: false }));
            }}
          />
          <ChoiceCard
            icon="arrow-right"
            title="Skip for now"
            description="No job this term, or add shifts later from Something came up."
            selected={how === 'none'}
            onClick={() => {
              setHow('none');
              update((d) => ({ ...d, noWork: true, shifts: [] }));
            }}
          />
        </div>
      </section>

      {how === 'upload' ? (
        <ScheduleUpload
          weekStart={draft.term.start}
          onManual={() => setHow('manual')}
          onRead={(read, warnings) => {
            update((d) => ({ ...d, noWork: false, shifts: read }));
            setReadNote({ count: read.length, warnings });
            setHow('manual');
          }}
        />
      ) : null}

      {how === 'manual' && readNote ? (
        <Banner tone="success" title={`Read ${readNote.count} ${readNote.count === 1 ? 'shift' : 'shifts'} from your schedule`} onDismiss={() => setReadNote(null)}>
          Check the days and times below. Fix anything that looks off before you go on.
          {readNote.warnings.length > 0 ? (
            <ul className="mt-1 list-disc pl-5">
              {readNote.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          ) : null}
        </Banner>
      ) : null}

      {!works ? null : (
        <section aria-labelledby="shifts-title">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h3 id="shifts-title" className="text-lg leading-snug font-semibold text-ink">
                Your usual week of shifts
              </h3>
              <p className="mt-1 text-sm text-ink-soft">
                Add each regular shift. Juggle treats them as estimates (&ldquo;est.&rdquo;) until you confirm a real roster.
              </p>
            </div>
            {rows.length > 0 ? (
              <p className="nums text-sm text-ink" role="status">
                <span className="font-semibold">{total} h a week</span>
                <span className="text-ink-soft"> · {offCampus} h off-campus</span>
              </p>
            ) : null}
          </div>
          <IssueNotes issues={sortBySeverity(issuesAt(issues, 'shiftPatterns'))} className="mb-3" />

          {rows.length === 0 ? (
            <p className="rounded-card border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-soft">
              No shifts yet. Add your first one, or choose Skip for now above.
            </p>
          ) : (
            <>
              <div aria-hidden="true" className={`hidden gap-3 px-3 text-xs font-medium text-ink-muted lg:grid ${GRID}`}>
                <span>Job</span>
                <span>Day</span>
                <span>Starts</span>
                <span>Ends</span>
                <span />
              </div>
              <datalist id={`${listId}-jobs`}>
                {jobs.map((j) => (
                  <option key={j} value={j} />
                ))}
              </datalist>
              <ul className="mt-2 space-y-2">
                {rows.map((r, i) => {
                  const p = `shiftPatterns[${i}]`;
                  const job = splitIssues(issuesAt(issues, `${p}.jobLabel`));
                  const start = splitIssues(issuesAt(issues, `${p}.start`));
                  const end = splitIssues(issuesAt(issues, `${p}.end`));
                  const pct = splitIssues(issuesAt(issues, `${p}.onCallPct`));
                  const rest = sortBySeverity(issuesWithin(issues, p, SHOWN.map((f) => `${p}.${f}`)));
                  const name = `${r.jobLabel.trim() || 'shift'} on ${WEEKDAYS.find((d) => d.value === r.day)?.label ?? r.day}`;
                  return (
                    <li key={r.key} className="rounded-control border border-line bg-paper-raised p-3">
                      <div className={`grid grid-cols-2 gap-3 lg:items-start ${GRID}`}>
                        <CellInput
                          compact
                          className="col-span-2 lg:col-span-1"
                          label="Job"
                          list={`${listId}-jobs`}
                          placeholder="e.g. Cafe"
                          value={r.jobLabel}
                          onChange={(e) => setRow(i, { jobLabel: e.target.value })}
                          error={job.error}
                          notes={job.notes}
                        />
                        <CellSelect
                          compact
                          className="col-span-2 lg:col-span-1"
                          label="Day"
                          value={r.day}
                          options={WEEKDAYS.map((d) => ({ value: d.value, label: d.label }))}
                          onChange={(v) => setRow(i, { day: v as Weekday })}
                        />
                        <CellInput compact label="Starts" type="time" value={r.start} onChange={(e) => setRow(i, { start: e.target.value })} error={start.error} notes={start.notes} />
                        <CellInput compact label="Ends" type="time" value={r.end} onChange={(e) => setRow(i, { end: e.target.value })} error={end.error} notes={end.notes} />
                        <div className="col-span-2 flex justify-end lg:col-span-1">
                          <IconButton label={`Remove ${name}`} tone="danger" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>
                            <Icon name="trash" size={18} />
                          </IconButton>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap items-start gap-x-6 gap-y-1">
                        <CheckRow
                          label="Off-campus job"
                          hint="Counts toward the 24 h limit for international students."
                          checked={r.offCampus}
                          onChange={(offCampus) => setRow(i, { offCampus })}
                        />
                        <CheckRow label="On call" checked={r.onCall} onChange={(onCall) => setRow(i, { onCall })} />
                        {r.onCall ? (
                          <CellInput
                            className="w-44"
                            label="Time it usually blocks %"
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={100}
                            value={String(r.onCallPct ?? 100)}
                            onChange={(e) => setRow(i, { onCallPct: e.target.value === '' ? undefined : Number(e.target.value) })}
                            error={pct.error}
                            notes={pct.notes}
                          />
                        ) : null}
                        <Button variant="ghost" size="sm" className="ml-auto" onClick={() => repeat(i)} aria-label={`Repeat ${name} on the next day`}>
                          Same shift, next day
                        </Button>
                      </div>
                      <IssueNotes issues={rest} className="mt-2" />
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          <Button variant="secondary" size="sm" className="mt-3" icon={<Icon name="plus" size={16} />} onClick={addShift}>
            {rows.length ? 'Add another shift' : 'Add a shift'}
          </Button>
          <p className="mt-2 text-sm text-ink-muted">Several jobs? Give each shift its job name, like Cafe or Library.</p>
        </section>
      )}
    </div>
  );
}
