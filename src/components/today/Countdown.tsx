import { useEffect, useState } from 'react';
import type { ISODateTime } from '../../types';
import { Icon } from '../ui';

/** Time left as "13d 4h", "2h 14m 05s" or "9m 30s", counting seconds only inside the last day. */
export function timeLeft(due: ISODateTime, at: number): { text: string; spoken: string; late: boolean; soon: boolean } {
  const total = Math.floor((Date.parse(due) - at) / 1000);
  if (total <= 0) return { text: 'Past due', spoken: 'past due', late: true, soon: false };
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  if (d > 0) return { text: `${d}d ${h}h`, spoken: `${d} days ${h} hours left`, late: false, soon: false };
  if (h > 0) return { text: `${h}h ${two(m)}m ${two(s)}s`, spoken: `${h} hours ${m} minutes left`, late: false, soon: true };
  return { text: `${m}m ${two(s)}s`, spoken: `${m} minutes left`, late: false, soon: true };
}

/**
 * A live clock to a deadline, with a clock icon. It ticks each second inside the last day and each
 * minute beyond that. Screen readers hear the minutes only, once a minute (it never announces seconds).
 */
export function Countdown({ due, tone = 'brand', size = 'md' }: { due: ISODateTime; tone?: 'brand' | 'exam' | 'quiet'; size?: 'sm' | 'md' | 'lg' }) {
  const [at, setAt] = useState(() => Date.now());
  const left = timeLeft(due, at);
  const fast = left.soon || Date.parse(due) - at < 86_400_000;
  useEffect(() => {
    const timer = setInterval(() => setAt(Date.now()), fast ? 1000 : 60_000);
    return () => clearInterval(timer);
  }, [fast]);
  const color = left.late ? 'bg-paper-sunk text-ink-soft' : tone === 'exam' ? 'bg-load-exam text-white' : tone === 'quiet' ? 'bg-paper-sunk text-ink-soft' : 'bg-brand-700 text-white';
  const sizes = { sm: 'px-2 py-0.5 text-xs gap-1', md: 'px-2.5 py-1 text-sm gap-1.5', lg: 'px-3.5 py-1.5 text-xl gap-2' }[size];
  return (
    <span role="timer" aria-live="off" aria-label={left.spoken} className={`nums inline-flex items-center rounded-full font-extrabold whitespace-nowrap ${color} ${sizes}`}>
      <Icon name="clock" size={size === 'lg' ? 20 : 14} className="shrink-0" />
      <span aria-hidden="true">{left.text}</span>
    </span>
  );
}
