import { useId, useState } from 'react';
import { formatDate } from '../../lib/format';
import type { InterviewScore } from '../../types';
import { Button } from '../ui';
import { RUBRIC, average, score1, type HistoryEntry } from './interviewModel';

/**
 * The lowest part of the rubric, the one to work on next. None when every part scores the same
 * (nothing stands out) or when the lowest is already a 5.
 */
function focusKey(score: InterviewScore): (typeof RUBRIC)[number]['key'] | null {
  const values = RUBRIC.map((r) => score[r.key]);
  const low = Math.min(...values);
  if (low >= 5 || values.every((v) => v === low)) return null;
  return RUBRIC.find((r) => score[r.key] === low)?.key ?? null;
}

/**
 * The rubric: each row has its name, "4 of 5" and five steps; then one suggested rewrite.
 * Steps are neutral ink; only the part to work on next takes the pen blue, and says so in words.
 */
export function ScoreView({ score }: { score: InterviewScore }) {
  const focus = focusKey(score);
  return (
    <div className="space-y-6">
      <ul className="space-y-4" aria-label="Feedback scores">
        {RUBRIC.map((r) => {
          const isFocus = r.key === focus;
          return (
            <li key={r.key}>
              <div className="flex items-baseline gap-3">
                <span className="font-medium text-ink">{r.label}</span>
                {isFocus ? <span className="text-xs font-medium text-brand-800">Work on this next</span> : null}
                <span className="nums ml-auto font-medium text-ink">
                  {score[r.key]} <span className="font-normal text-ink-muted">of 5</span>
                </span>
              </div>
              <div aria-hidden="true" className="mt-2 grid grid-cols-5 gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <span
                    key={n}
                    className={`h-2 rounded-[2px] ${n <= score[r.key] ? (isFocus ? 'bg-brand-700' : 'bg-ink-muted') : 'bg-paper-sunk'}`}
                  />
                ))}
              </div>
              <p className="mt-1 text-sm text-ink-muted">{r.hint}</p>
            </li>
          );
        })}
      </ul>
      {score.rewrite ? (
        <div className="rounded-control bg-paper-sunk/70 px-4 py-3">
          <h3 className="text-sm font-medium text-ink">One way to say it</h3>
          <p className="mt-1 break-words whitespace-pre-line text-ink">{score.rewrite}</p>
        </div>
      ) : null}
    </div>
  );
}

const W = 320;
const H = 132;
const PAD = { l: 22, r: 34, t: 12, b: 20 };
const SHOWN = 12;

/** Average score per answer over time: a single line plus the same numbers as a table. */
export function ScoreTrend({ entries, tz }: { entries: HistoryEntry[]; tz: string }) {
  const tableId = useId();
  const [showTable, setShowTable] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const recent = entries.slice(-SHOWN);
  const points = recent.map((e, i) => ({
    e,
    avg: average(e),
    x: recent.length === 1 ? PAD.l + (W - PAD.l - PAD.r) / 2 : PAD.l + (i * (W - PAD.l - PAD.r)) / (recent.length - 1),
    y: PAD.t + ((5 - average(e)) * (H - PAD.t - PAD.b)) / 4,
  }));
  const last = points[points.length - 1];
  const shown = points.find((p) => p.e.id === active) ?? last;
  const step = points.length > 1 ? points[1].x - points[0].x : W;
  const summary =
    points.length === 1
      ? `One scored answer, averaging ${score1(last.avg)} of 5.`
      : `Average score for your last ${points.length} answers, oldest to newest: ${points.map((p) => score1(p.avg)).join(', ')} of 5.`;

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} className="block w-full max-w-xl" onPointerLeave={() => setActive(null)}>
        {[1, 3, 5].map((n) => {
          const y = PAD.t + ((5 - n) * (H - PAD.t - PAD.b)) / 4;
          return (
            <g key={n}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y} y2={y} stroke="var(--color-line)" strokeWidth="1" />
              <text x={PAD.l - 8} y={y + 3.5} textAnchor="end" fontSize="10" fill="var(--color-ink-muted)" className="nums">
                {n}
              </text>
            </g>
          );
        })}
        {shown && active ? (
          <line x1={shown.x} x2={shown.x} y1={PAD.t} y2={H - PAD.b} stroke="var(--color-line-strong)" strokeWidth="1" />
        ) : null}
        <polyline points={points.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="var(--color-brand-700)" strokeWidth="2" strokeLinejoin="round" />
        {points.map((p) => (
          <circle key={p.e.id} cx={p.x} cy={p.y} r={p.e.id === shown?.e.id ? 5 : 4} fill="var(--color-brand-700)" stroke="var(--color-paper-raised)" strokeWidth="2" />
        ))}
        {last ? (
          <text x={last.x + 9} y={last.y + 4} fontSize="12" fontWeight="600" fill="var(--color-ink)" className="nums">
            {score1(last.avg)}
          </text>
        ) : null}
        {points.map((p) => (
          <rect
            key={p.e.id}
            x={p.x - step / 2}
            y={0}
            width={step}
            height={H}
            fill="transparent"
            onPointerEnter={() => setActive(p.e.id)}
            onPointerDown={() => setActive(p.e.id)}
          />
        ))}
      </svg>
      {shown ? (
        <p className="nums mt-2 text-sm text-ink-soft" aria-hidden="true">
          {formatDate(shown.e.date, tz)} · {shown.e.role} · average {score1(shown.avg)} of 5
        </p>
      ) : null}
      {entries.length > SHOWN ? <p className="text-sm text-ink-muted">The chart shows your last {SHOWN} answers.</p> : null}
      <Button
        variant="ghost"
        size="sm"
        className="-ml-3.5"
        aria-expanded={showTable}
        aria-controls={tableId}
        onClick={() => setShowTable((v) => !v)}
      >
        {showTable ? 'Hide the table' : 'Show as a table'}
      </Button>
      <div id={tableId} hidden={!showTable} className="overflow-x-auto">
        <table className="nums w-full min-w-[26rem] text-left text-sm">
          <caption className="sr-only">Scores for each answer, newest first</caption>
          <thead>
            <tr className="border-b border-line text-ink-soft">
              <th scope="col" className="py-2 pr-3 font-medium">
                Date
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Role
              </th>
              {RUBRIC.map((r) => (
                <th key={r.key} scope="col" className="py-2 pr-3 text-right font-medium">
                  {r.label}
                </th>
              ))}
              <th scope="col" className="py-2 text-right font-medium">
                Average
              </th>
            </tr>
          </thead>
          <tbody>
            {[...entries].reverse().map((e) => (
              <tr key={e.id} className="border-b border-line">
                <td className="py-2 pr-3 whitespace-nowrap">{formatDate(e.date, tz, { weekday: false })}</td>
                <td className="py-2 pr-3 break-words">{e.role}</td>
                {RUBRIC.map((r) => (
                  <td key={r.key} className="py-2 pr-3 text-right">
                    {e[r.key]}
                  </td>
                ))}
                <td className="py-2 text-right font-medium text-ink">{score1(average(e))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
