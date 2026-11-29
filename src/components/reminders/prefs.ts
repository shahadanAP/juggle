import { DEFAULT_LEADS, type ReminderLeads } from '../../logic/alarms';

/** What this device was told about reminders. Local to the device: a browser alert can only fire where it was allowed. */
export interface ReminderPrefs {
  browser: boolean;
  leads: ReminderLeads;
}

const KEY = 'juggle.reminders';
export const DEFAULT_PREFS: ReminderPrefs = { browser: false, leads: DEFAULT_LEADS };

const minutes = (n: unknown, fallback: number) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 14 * 1440 ? Math.round(n) : fallback);

export function readPrefs(): ReminderPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<ReminderPrefs> | null;
    if (!raw) return DEFAULT_PREFS;
    const due = Array.isArray(raw.leads?.dueMin) ? raw.leads.dueMin.map((n) => minutes(n, -1)).filter((n) => n >= 0).slice(0, 4) : DEFAULT_LEADS.dueMin;
    return {
      browser: raw.browser === true,
      leads: { classMin: minutes(raw.leads?.classMin, DEFAULT_LEADS.classMin), studyMin: minutes(raw.leads?.studyMin, DEFAULT_LEADS.studyMin), dueMin: due },
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function writePrefs(prefs: ReminderPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
    window.dispatchEvent(new Event('juggle:reminders'));
  } catch {
    /* private mode: the choice lasts until the page closes */
  }
}
