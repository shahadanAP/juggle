import { useEffect, useState } from 'react';
import type { ISODateTime } from '../../types';
import { Icon } from '../ui';

/** Time left as "13d 4h", "2h 14m", "9 min" or "Under a minute". Never seconds: nothing depends on them. */
export function timeLeft(due: ISODateTime, at: number): { text: string; spoken: string; late: boolean; soon: boolean } {
  const total = Math.floor((Date.parse(due) - at) / 1000);
  if (total <= 0) return { text: 'Past due', spoken: 'past due', late: true, soon: false };
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (d > 0) return { text: `${d}d ${h}h`, spoken: `${d} days ${h} hours left`, late: false, soon: false };
  if (h > 0) return { text: `${h}h ${m}m`, spoken: `${h} hours ${m} minutes left`, late: false, soon: true };
  if (m > 0) return { text: `${m} min`, spoken: `${m} minutes left`, late: false, soon: true };
  return { text: 'Under a minute', spoken: 'under a minute left', late: false, soon: true };
}

/**
 * A calm clock to a deadline, with a clock icon. It updates once a minute. An exam is shown soft until
 * the last two hours, when it turns solid.
 */
export function Countdown({ due, tone = 'brand', size = 'md' }: { due: ISODateTime; tone?: 'brand' | 'exam' | 'quiet'; size?: 'sm' | 'md' | 'lg' }) {
  const [at, setAt] = useState(() => Date.now());
  const left = timeLeft(due, at);
  useEffect(() => {
    const timer = setInterval(() => setAt(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const urgent = left.soon && Date.parse(due) - at < 2 * 3_600_000;
  const exam = urgent ? 'bg-load-exam text-white' : 'bg-load-exam-soft text-load-exam-ink';
  const color = left.late ? 'bg-paper-sunk text-ink-soft' : tone === 'exam' ? exam : tone === 'quiet' ? 'bg-paper-sunk text-ink-soft' : 'bg-brand-700 text-white';
  const sizes = { sm: 'px-2 py-0.5 text-xs gap-1', md: 'px-2.5 py-1 text-sm gap-1.5', lg: 'px-3.5 py-1.5 text-xl gap-2' }[size];
  return (
    <span role="timer" aria-live="off" aria-label={left.spoken} className={`nums inline-flex items-center rounded-full font-extrabold whitespace-nowrap ${color} ${sizes}`}>
      <Icon name="clock" size={size === 'lg' ? 20 : 14} className="shrink-0" />
      <span aria-hidden="true">{left.text}</span>
    </span>
  );
}
