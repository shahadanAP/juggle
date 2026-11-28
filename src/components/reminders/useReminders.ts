import { useEffect } from 'react';
import { alertsBetween, leadWords, remindables } from '../../logic/alarms';
import { todayIso } from '../../lib/format';
import type { UserState } from '../../types';
import { tzOf } from '../week/weekModel';
import { readPrefs } from './prefs';

const HORIZON = 6 * 60 * 60_000;

/**
 * While Juggle is open, shows a browser alert for what is coming up in the next few hours (when the
 * student turned alerts on and allowed them). Closed apps can't alert: the calendar file with alarms does that.
 */
export function useReminders(state: UserState | null): void {
  useEffect(() => {
    if (!state || typeof Notification === 'undefined') return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const fired = new Set<string>();
    const plan = () => {
      timers.splice(0).forEach(clearTimeout);
      const prefs = readPrefs();
      if (!prefs.browser || Notification.permission !== 'granted') return;
      const now = Date.now();
      const { input, schedule } = state;
      const items = remindables(input, schedule, todayIso(tzOf(input)), 2);
      for (const a of alertsBetween(items, prefs.leads, now, now + HORIZON)) {
        const id = `${a.item.key}:${a.leadMin}`;
        timers.push(
          setTimeout(() => {
            if (fired.has(id)) return;
            fired.add(id);
            try {
              new Notification(a.item.title, { body: `In ${leadWords(a.leadMin)}`, tag: id });
            } catch {
              /* some phones only allow alerts from an installed app */
            }
          }, Math.max(0, a.atMs - now)),
        );
      }
    };
    plan();
    const again = setInterval(plan, 30 * 60_000);
    window.addEventListener('juggle:reminders', plan);
    return () => {
      timers.forEach(clearTimeout);
      clearInterval(again);
      window.removeEventListener('juggle:reminders', plan);
    };
  }, [state]);
}
