// PREVIEW ONLY: the toolbar that picks a student, a moment and a screen size for frame.html.
import { MOMENTS, STUDENTS } from './students';

const WIDTHS = ['Phone', 'Desktop'];
const query = new URLSearchParams(location.search);
const choice = { student: query.get('student') ?? 'priya', at: query.get('at') ?? '', width: query.get('width') ?? 'Desktop' };
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function buttons(id: string, items: { value: string; label: string }[], current: string, pick: (value: string) => void) {
  el(id).replaceChildren(
    ...items.map(({ value, label }) => {
      const button = document.createElement('button');
      button.textContent = label;
      button.setAttribute('aria-pressed', String(value === current));
      button.onclick = () => pick(value);
      return button;
    }),
  );
}

function show(reload = true) {
  const params = new URLSearchParams(choice);
  history.replaceState(null, '', `?${params}`);
  buttons('students', STUDENTS.map((s) => ({ value: s.id, label: s.name })), choice.student, (student) => { choice.student = student; show(); });
  // Changing the screen size keeps the page as it is.
  buttons('widths', WIDTHS.map((w) => ({ value: w, label: w })), choice.width, (width) => { choice.width = width; show(false); });
  el('about').textContent = STUDENTS.find((s) => s.id === choice.student)?.about ?? '';
  document.querySelector('main')!.className = choice.width.toLowerCase();
  if (reload) el<HTMLIFrameElement>('view').src = `./frame.html?${params}`;
}

const moment = el<HTMLSelectElement>('moment');
moment.replaceChildren(...MOMENTS.map((m) => new Option(m.label, m.at)));
moment.value = choice.at;
moment.onchange = () => { choice.at = moment.value; show(); };
show();
