import { useRef, useState } from 'react';
import { formatDate, formatHours, formatTimeRange } from '../../lib/format';
import type { ISODate } from '../../types';
import { CellInput, CellSelect, CheckRow, IconButton } from '../onboarding/cells';
import { Banner, Button, Card, Icon } from '../ui';
import { daysOfWeek } from '../week/weekModel';
import { CheckStrip, FormError, ReaderNotes } from './ImportParts';
import { blankRosterRow, isLowConfidence, isOvernight, rosterErrors, rowHours, type OtherShift, type RosterRow } from './rosterModel';
import { focusFirstInvalid, plural, rowSurface } from './rows';

const GRID = 'sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_2.75rem]';

/** The editable roster table. Nothing reaches the plan until Confirm. */
export function RosterConfirm({
  source,
  heading,
  weekStart,
  tz,
  rows,
  others,
  warnings,
  replaces,
  busy,
  error,
  onRows,
  onOthers,
  onConfirm,
  onDiscard,
}: {
  source: 'ai' | 'manual';
  heading: string;
  weekStart: ISODate;
  tz: string;
  rows: RosterRow[];
  others: OtherShift[];
  warnings: string[];
  /** Confirmed shifts already in the plan for this job and week. */
  replaces: number;
  /** A pending change elsewhere blocks confirming. */
  busy: boolean;
  error: string | null;
  onRows: (rows: RosterRow[]) => void;
  onOthers: (others: OtherShift[]) => void;
  onConfirm: () => void;
  onDiscard: () => void;
}) {
  const [attempted, setAttempted] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const errors = attempted ? rosterErrors(rows, others, weekStart) : {};
  const errorCount = Object.keys(errors).length;
  const checkCount = rows.filter(isLowConfidence).length;
  const dayOptions = [{ value: '', label: 'Pick a day' }, ...daysOfWeek(weekStart).map((d) => ({ value: d, label: formatDate(d, tz) }))];
  const setRow = (key: string, patch: Partial<RosterRow>) => onRows(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  function confirm() {
    setAttempted(true);
    if (Object.keys(rosterErrors(rows, others, weekStart)).length > 0) {
      focusFirstInvalid(root.current);
      return;
    }
    onConfirm();
  }

  return (
    <div ref={root}>
      <Card
        title={source === 'ai' ? 'Check what Juggle read' : 'Type in your shifts'}
        description={`${heading}. Nothing is saved until you confirm.`}
      >
        <div className="space-y-4">
          <ReaderNotes warnings={warnings} />
          {source === 'ai' && rows.length === 0 ? (
            <Banner tone="info" title="No shifts found on that row">
              If you work this week, add your shifts below, or go back and adjust the crop.
            </Banner>
          ) : null}
          {replaces > 0 ? (
            <Banner tone="info">
              This week already has {plural(replaces, 'confirmed shift')} for this job. Confirming replaces {replaces === 1 ? 'it' : 'them'}.
            </Banner>
          ) : null}
          {checkCount > 0 ? (
            <p className="text-sm text-ink-soft">
              {checkCount === 1 ? '1 row is' : `${checkCount} rows are`} marked <span className="font-semibold text-tight">Check</span>. Juggle
              wasn&apos;t sure about {checkCount === 1 ? 'it' : 'them'}.
            </p>
          ) : null}

          <section aria-label="Your shifts">
            {rows.length > 0 ? (
              <div aria-hidden="true" className={`hidden gap-3 px-3 text-xs font-medium text-ink-muted lg:grid ${GRID}`}>
                <span>Day</span>
                <span>Starts</span>
                <span>Ends</span>
                <span />
              </div>
            ) : null}
            <ul className="mt-2 space-y-2">
              {rows.map((r, i) => {
                const low = isLowConfidence(r);
                return (
                  <li key={r.key} data-check={low || undefined} className={rowSurface(low)}>
                    {low ? (
                      <CheckStrip
                        action={
                          <Button size="sm" variant="secondary" onClick={() => setRow(r.key, { confidence: null })} aria-label={`Shift ${i + 1} looks right`}>
                            Looks right
                          </Button>
                        }
                      >
                        Juggle wasn&apos;t sure it read this shift right ({Math.round((r.confidence ?? 0) * 100)}% sure). Compare it with your roster.
                      </CheckStrip>
                    ) : null}
                    <div role="group" aria-label={`Shift ${i + 1}`} className={`grid grid-cols-2 gap-3 lg:items-start ${GRID}`}>
                      <CellSelect compact className="col-span-2 sm:col-span-1" label="Day" value={r.date} options={dayOptions} onChange={(date) => setRow(r.key, { date })} error={errors[`${r.key}.date`]} />
                      <CellInput compact label="Starts" type="time" value={r.start} onChange={(e) => setRow(r.key, { start: e.target.value })} error={errors[`${r.key}.start`]} />
                      <CellInput compact label="Ends" type="time" value={r.end} onChange={(e) => setRow(r.key, { end: e.target.value })} error={errors[`${r.key}.end`]} />
                      <div className="col-span-2 flex items-end justify-end sm:col-span-1">
                        <IconButton label={`Remove shift ${i + 1}`} tone="danger" onClick={() => onRows(rows.filter((x) => x.key !== r.key))}>
                          <Icon name="trash" size={18} />
                        </IconButton>
                      </div>
                    </div>
                    {rowHours(r) > 0 ? (
                      <p className="nums mt-2 text-sm text-ink-muted">
                        {formatHours(rowHours(r))}
                        {isOvernight(r) ? ' · Overnight: ends the next day' : ''}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <Button variant="ghost" size="sm" className="mt-2" icon={<Icon name="plus" size={16} />} onClick={() => onRows([...rows, blankRosterRow(weekStart)])}>
              Add a shift
            </Button>
          </section>

          {others.length > 0 ? (
            <section aria-labelledby="other-shifts-title" className="rounded-control bg-paper-sunk/70 p-4">
              <h3 id="other-shifts-title" className="text-sm font-semibold text-ink">
                Your other shifts that week
              </h3>
              <p className="mt-1 text-sm text-ink-soft">
                Confirming marks the whole week as your real roster. Keep the ones you&apos;re working.
              </p>
              <ul className="mt-1">
                {others.map((o) => (
                  <li key={o.key}>
                    <CheckRow
                      label={
                        <span className="font-normal">
                          <span className="font-medium">{o.shift.jobLabel}</span>, {formatDate(o.shift.start, tz)}, {formatTimeRange(o.shift.start, o.shift.end, tz)}
                          {o.estimated ? <span className="text-ink-muted"> (est., from your usual week)</span> : null}
                        </span>
                      }
                      checked={o.keep}
                      onChange={(keep) => onOthers(others.map((x) => (x.key === o.key ? { ...x, keep } : x)))}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <FormError>{errors.rows}</FormError>
          {error ? (
            <Banner tone="error" title="Your plan hasn't changed">
              {error}
            </Banner>
          ) : null}
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <Button onClick={confirm} disabled={busy} icon={<Icon name="check" size={18} />}>
              Confirm shifts
            </Button>
            <Button variant="ghost" onClick={onDiscard}>
              Back
            </Button>
            {errorCount > 0 && !errors.rows ? (
              <FormError>{errorCount === 1 ? '1 field needs' : `${errorCount} fields need`} a fix before saving.</FormError>
            ) : null}
          </div>
          <p className="text-sm text-ink-muted">Juggle then replans the next 3 weeks and shows you exactly what moved.</p>
        </div>
      </Card>
    </div>
  );
}
