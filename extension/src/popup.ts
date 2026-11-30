/** The toolbar popup: when D2L was last read, "Read D2L now", and a link to Juggle. */
import { getChrome } from './chrome';
import { JUGGLE_URL, STORED_KEYS, isReading, type Stored } from './shared';

const chrome = getChrome();
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = $('status');
const detail = $('detail');
const problem = $('problem');
const marksNote = $('marks-note');
const read = $<HTMLButtonElement>('read');
const marks = $<HTMLInputElement>('marks');
$<HTMLAnchorElement>('open').href = `${JUGGLE_URL}/import/d2l`;

const PROBLEMS = {
  'signed-out': 'D2L asked you to sign in. Sign in to D2L, then read again.',
  'no-api': "This D2L doesn't let the extension read it.",
  failed: "The last read didn't work. Try again in a minute.",
} as const;

function ago(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

function show(s: Stored) {
  const reading = isReading(s, Date.now());
  read.disabled = reading;
  read.textContent = reading ? 'Reading D2L…' : 'Read D2L now';
  if (reading) status.textContent = 'Reading D2L…';
  else if (s.snapshot) status.textContent = `Last read ${ago(s.snapshot.readAt)}`;
  else status.textContent = 'Not read yet';
  detail.textContent = s.snapshot
    ? `${plural(s.snapshot.courses.length, 'course')}, ${plural(s.snapshot.items.filter((i) => i.due).length, 'due date')}${s.snapshot.files ? `, ${plural(s.snapshot.files.length, 'lecture PDF')}` : ''}.`
    : 'Open D2L, signed in, and the extension reads your courses.';
  marks.checked = !!s.marks;
  const graded = s.snapshot?.grades?.filter((g) => !g.rollup && g.pointsNumerator !== null).length ?? 0;
  marksNote.textContent = s.marks
    ? s.snapshot?.grades
      ? `${plural(graded, 'mark')} read. They stay here until you save them in Juggle.`
      : 'Read with your next D2L read.'
    : 'Off. Turn on to bring your marks into Juggle.';
  const text = s.error ? PROBLEMS[s.error] : null;
  problem.hidden = !text || reading;
  problem.textContent = text ?? '';
}

async function refresh() {
  show(await chrome.storage.local.get(STORED_KEYS));
}

read.addEventListener('click', () => {
  read.disabled = true;
  read.textContent = 'Reading D2L…';
  void chrome.runtime.sendMessage({ type: 'popup:read' }).finally(() => void refresh());
});

marks.addEventListener('change', () => {
  void chrome.runtime.sendMessage({ type: 'popup:marks', on: marks.checked }).finally(() => void refresh());
});

void refresh();
setInterval(() => void refresh(), 1500);
