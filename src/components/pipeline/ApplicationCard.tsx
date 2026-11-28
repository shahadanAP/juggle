import type { PointerEvent } from 'react';
import { realCompany } from '../../lib/applications';
import { formatDate, formatHours, toLocalDate } from '../../lib/format';
import type { ApplicationTask, ISODate, PipelineStage } from '../../types';
import { Button, Icon, Select } from '../ui';
import { STAGES, appName, safeUrl } from './pipelineModel';
import { companyChip, companyInitial } from './stageLook';

export interface ApplicationCardProps {
  app: ApplicationTask;
  tz: string;
  today: ISODate;
  followUpDue: boolean;
  /** Editing is paused (a plan change is waiting). */
  paused: boolean;
  dragging: boolean;
  onMove: (stage: PipelineStage) => void;
  onEdit: () => void;
  onFollowUp: () => void;
  onDragStart: (e: PointerEvent<HTMLElement>, viaHandle: boolean) => void;
}

function dateLine(app: ApplicationTask, tz: string, today: ISODate): string {
  if (app.stage !== 'researching') return app.submittedAt ? `Applied ${formatDate(app.submittedAt, tz)}` : '';
  if (!app.deadline) return 'No deadline set';
  const passed = toLocalDate(app.deadline, tz) < today;
  return `${passed ? 'Deadline was' : 'Due'} ${formatDate(app.deadline, tz)}`;
}

/** "Apply by today" / "Apply by Wed, Oct 14" / "You planned to apply by Oct 12", or null. */
function applyByLine(app: ApplicationTask, tz: string, today: ISODate): { text: string; late: boolean } | null {
  if (app.stage !== 'researching' || app.submittedAt || !app.applyBy) return null;
  if (app.deadline && app.applyBy >= toLocalDate(app.deadline, tz)) return null;
  if (app.applyBy === today) return { text: 'Apply by today', late: false };
  if (app.applyBy < today) return { text: `You planned to apply by ${formatDate(app.applyBy, tz, { weekday: false })}`, late: true };
  return { text: `Apply by ${formatDate(app.applyBy, tz)}`, late: false };
}

/** One application. Drag it by the handle (or anywhere with a mouse), or use "Move to". */
export function ApplicationCard({
  app,
  tz,
  today,
  followUpDue,
  paused,
  dragging,
  onMove,
  onEdit,
  onFollowUp,
  onDragStart,
}: ApplicationCardProps) {
  const name = appName(app);
  const url = safeUrl(app.url);
  const line = dateLine(app, tz, today);
  const applyBy = applyByLine(app, tz, today);

  return (
    <li
      data-app-card={app.id}
      onPointerDown={paused ? undefined : (e) => onDragStart(e, false)}
      // A sticky note on the board: a coloured initial for the company, and a gentle lift under the mouse.
      className={`lift min-w-0 rounded-[14px] border bg-paper-raised p-3 shadow-card lg:cursor-grab ${
        dragging ? 'border-dashed border-brand-700 opacity-50' : followUpDue ? 'border-tight-line' : 'border-line'
      }`}
    >
      {/* Phones: initial, name, handle in one row. Narrow desktop columns: initial and handle on top, the name full width below. */}
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2.5 lg:grid-cols-[auto_minmax(0,1fr)]">
        <span
          aria-hidden="true"
          className={`mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display text-base font-bold ${companyChip(realCompany(app.company))}`}
        >
          {companyInitial(realCompany(app.company))}
        </span>
        <div className="min-w-0 lg:order-3 lg:col-span-2 lg:mt-2">
          <h3 className="leading-snug font-semibold break-words text-ink">{realCompany(app.company) || 'Company to be decided'}</h3>
          {app.role.trim() ? <p className="text-sm break-words text-ink-soft">{app.role}</p> : null}
        </div>
        {/* Pointer-only shortcut: keyboard and screen-reader users have "Move to" (phones) or Edit's Stage. */}
        <span
          aria-hidden="true"
          data-drag-handle
          title="Drag to another stage"
          onPointerDown={
            paused
              ? undefined
              : (e) => {
                  e.stopPropagation();
                  onDragStart(e, true);
                }
          }
          className={`-mt-2 -mr-2 inline-flex h-11 w-11 shrink-0 lg:order-2 lg:justify-self-end touch-none items-center justify-center rounded-control text-ink-muted transition-colors duration-150 select-none ${
            paused ? 'opacity-40' : 'cursor-grab hover:bg-paper-sunk hover:text-ink-soft active:cursor-grabbing'
          }`}
        >
          <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor">
            {[5, 9, 13].map((y) => (
              <g key={y}>
                <circle cx="6.5" cy={y} r="1.4" />
                <circle cx="11.5" cy={y} r="1.4" />
              </g>
            ))}
          </svg>
        </span>
      </div>

      {line ? <p className="nums mt-1 text-sm text-ink-soft">{line}</p> : null}
      {app.stage === 'researching' && app.hours > 0 ? <p className="nums text-sm text-ink-soft">{formatHours(app.hours)} to prepare</p> : null}

      {applyBy ? (
        <p
          className={`mt-2 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${
            applyBy.late ? 'border-tight-line bg-tight-bg text-tight' : 'border-brand-200 bg-brand-50 text-brand-800'
          }`}
        >
          <Icon name="bell" size={14} />
          {applyBy.text}
        </p>
      ) : null}

      {app.summary?.trim() ? <p className="mt-2 line-clamp-3 text-sm break-words text-ink">{app.summary}</p> : null}

      {app.materials?.length ? (
        <p className="mt-1.5 text-sm break-words text-ink-soft">
          <span className="font-semibold text-ink">Send:</span> {app.materials.join(', ')}
        </p>
      ) : null}

      {followUpDue ? (
        <p className="mt-2 inline-flex items-center gap-1 rounded-full border border-tight-line bg-tight-bg px-2 py-0.5 text-xs font-medium text-tight">
          <Icon name="bell" size={14} />
          Follow-up due
        </p>
      ) : null}

      {app.notes?.trim() ? <p className="mt-2 line-clamp-4 text-sm break-words whitespace-pre-line text-ink-soft">{app.notes}</p> : null}

      {url ? (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="-ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-control px-1 text-sm font-medium text-brand-800 underline underline-offset-2 transition-colors duration-150 hover:text-brand-900"
        >
          <Icon name="link" size={16} />
          <span>
            Posting <span className="sr-only">for {name} (opens in a new tab)</span>
          </span>
        </a>
      ) : null}

      {/* One compact row: the stage (phones; on a desktop, drag the card or change it in Edit), then the actions. */}
      <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-line pt-2.5">
        <Select
          label={<>Move to <span className="sr-only">(stage for {name})</span></>}
          hideLabel
          containerClassName="min-w-0 flex-1 basis-32 lg:hidden"
          // Columns are narrow on desktop: a smaller face and tighter padding keep "Researching" whole.
          className="min-h-10! pr-8! pl-3! text-sm font-semibold"
          value={app.stage}
          disabled={paused}
          options={STAGES.map((s) => ({ value: s.value, label: s.label }))}
          onChange={(e) => {
            const stage = e.target.value as PipelineStage;
            if (stage !== app.stage) onMove(stage);
          }}
        />
        {app.stage === 'applied' ? (
          <Button size="sm" variant={followUpDue ? 'secondary' : 'ghost'} className="px-3!" aria-label={`Draft follow-up for ${name}`} onClick={onFollowUp}>
            Follow up
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" className="px-3!" disabled={paused} aria-label={`Edit ${name}`} onClick={onEdit}>
          Edit
        </Button>
      </div>
    </li>
  );
}
