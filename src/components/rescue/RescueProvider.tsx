// The rescue plan's working state, shared by the Rescue page and the chat, so the chat can run on any
// planning screen (the calendar, Today, Deadlines…) and talk about the same plan. Planning takes about
// half a second, so nothing is worked out until the chat is opened or the Rescue page is shown.
import { Suspense, createContext, useContext, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../../lib/appState';
import { DEFAULT_TIMEZONE, localToUtcIso, nowIso, toLocalDate } from '../../lib/format';
import { buildPlanSchedule } from '../../lib/engine';
import { studyRules } from '../../lib/studyPrefs';
import { NO_CHOICES, applyRescue, itemsBetween, rescue, rescueTasks, resolveClashes, type Choices, type ClashChoice, type CommitmentDraft, type OverrideKind, type Rescue, type RescueTask } from '../../logic';
import { applicationLabel } from '../../logic/demand';
import { addDays, mondayOf } from '../../logic/time';
import { forgetMoves, moveSentences, replayMoves, scheduleMoves, showMoves, lastMoves } from '../week/moves';
import type { ISODate, ISODateTime, ScheduleResult, UserState } from '../../types';
import { ActivitySheet } from './ActivitySheet';
import { ApplySheet } from './ApplySheet';
import { appFacts } from './appFacts';
import { spotlight } from './spotlight';
import { spotKey } from './spotKeys';
import { VoiceWave } from './VoiceWave';
import { preloadable, whenIdle } from '../nav/preloadable';
import type { Change, Context, Effect, Impact, Move, StudyCheck, Upcoming } from './chatModel';
import { movesBetween, planImpact } from './impact';
import { ACTIVITY, at, clashText, moveLines, offerText, range, toActivity, withDrafts, type ActivityForm } from './rescueText';
import { TrialBar } from './TrialBar';
import { canWriteOn } from './writePages';

// The chat (and its AI and voice code) loads on its own, so the landing page doesn't carry it. It is
// fetched as soon as a plan may exist, well before the plan has loaded, so it shows up with the screen.
const RescueChat = preloadable(() => import('./RescueChat').then((m) => m.RescueChat));

/** Changes can be proposed on the calendar or Rescue plan, with confirmation before saving. */
const CHANGES: Effect['type'][] = ['relieve', 'add', 'remove', 'freeDays', 'unfreeDays', 'progress', 'toggleTime', 'study', 'choose', 'useSuggested'];

/** Changes that alter the student's time, handed to Juggle to replan once agreed. */
const HAND_OFF: Effect['type'][] = ['relieve', 'add', 'remove', 'freeDays', 'unfreeDays', 'study', 'choose', 'toggleTime', 'useSuggested'];

/** Screens where the chat is useful. Elsewhere (settings, pricing, recruiting) it stays out of the way. */
const CHAT_PAGES = ['/', '/today', '/rescue', '/week', '/radar', '/deadlines', '/what-if', '/study', '/review', '/courses', '/progress'];
const PAGE_NAMES: Record<string, string> = {
  '/': 'Home',
  '/today': 'Today',
  '/rescue': 'Rescue plan',
  '/week': 'the calendar (This week)',
  '/radar': 'Crunch Radar',
  '/deadlines': 'Deadlines',
  '/what-if': 'What-if',
  '/study': 'Study',
  '/review': 'Weekly review',
  '/courses': 'Courses',
  '/progress': 'Progress',
};

interface Saved {
  state: UserState;
  /** What didn't fit in the plan that was saved. */
  shortH: number;
  /** Work this change itself left without time (not counting what didn't fit before). */
  lostH: number;
  /** What changed, in short lines, for the student to look over before keeping it. */
  what: string[];
  /** Still waiting for the student to keep it or go back. */
  trial: boolean;
}

export interface RescueApi {
  state: UserState;
  input: UserState['input'];
  tz: string;
  now: ISODateTime;
  days: number;
  setDays: (d: number) => void;
  progress: Record<string, number>;
  setProgress: (id: string, value: number) => void;
  forms: ActivityForm[];
  choices: Choices;
  schedule: ScheduleResult;
  tasks: RescueTask[];
  result: Rescue;
  /** Put on the calendar a moment ago; Undo is still offered. */
  applied: boolean;
  /** Changes made but not on the calendar yet, and where they moved study from the plan before them. */
  changed: { moves: Move[]; lines: string[] } | null;
  discard: () => void;
  /** Puts the changes on the calendar, and opens it on them. */
  confirmChanges: () => void;
  moveStudy: (from: { taskId: string; start: ISODateTime }, to: { start: ISODateTime; end: ISODateTime }) => void;
  /** A change the chat is asking about: the plan as it would be, and where study moves. */
  draft: { plan: Rescue; moves: Move[] } | null;
  blank: (date?: ISODate, start?: string) => ActivityForm;
  edit: (form: ActivityForm | null) => void;
  open: (id: string) => void;
  confirm: () => void;
  choose: (id: string, choice: ClashChoice | null) => void;
  confirmAll: () => void;
  toggle: (id: string) => void;
  applySuggested: (only?: OverrideKind[]) => void;
  freeDays: (dates: ISODate[], free: boolean) => void;
  unstudy: (i: number) => void;
  useClass: (id: string) => void;
  undo: () => void;
  planAgain: () => void;
}

/** Something that happened outside the chat: shown in it, or with `speak` said aloud in a call. */
interface Notice {
  id: number;
  text: string;
  lines?: string[];
  speak?: boolean;
}

/**
 * Where the Planner publishes its API. The Planner sits next to the screens, not around them, so a
 * plan appearing (setup's "Build my plan") never moves the open screen in the tree and remounts it.
 */
interface RescueStore {
  get(): RescueApi | null;
  set(api: RescueApi | null): void;
  subscribe(listener: () => void): () => void;
}

function createRescueStore(): RescueStore {
  let api: RescueApi | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => api,
    set(next) {
      if (next === api) return;
      api = next;
      for (const l of [...listeners]) l();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const RescueContext = createContext<RescueStore | null>(null);
const noStore = { get: () => null, subscribe: () => () => {} };

/** The shared rescue plan. Only inside the Rescue page, or once the chat has been opened. */
export function useRescue(): RescueApi | null {
  const store = useContext(RescueContext) ?? noStore;
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

function Planner({ state, live, wake, publish }: { state: UserState; live: boolean; wake: () => void; publish: (api: RescueApi | null) => void }) {
  const { updateState } = useApp();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const { input } = state;
  const tz = input.profile.timezone || DEFAULT_TIMEZONE;
  const [now, setNow] = useState(() => nowIso());
  const [days, setDays] = useState(7);
  const [progress, setProgressMap] = useState<Record<string, number>>({});
  const [forms, setForms] = useState<ActivityForm[]>([]);
  const [editing, setEditing] = useState<ActivityForm | null>(null);
  const [choices, setChoices] = useState<Choices>(NO_CHOICES);
  const [confirming, setConfirming] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const tell = (text: string, more?: Pick<Notice, 'lines' | 'speak'>) => setNotice((n) => ({ id: (n?.id ?? 0) + 1, text, ...more }));

  const schedule = useMemo(() => (live ? (state.schedule ?? buildPlanSchedule(input, { from: now })) : null), [live, state.schedule, input, now]);
  const tasks = useMemo(() => (live ? rescueTasks(input, now, days, progress) : []), [live, input, now, days, progress]);
  // Every deadline left this term, for the chat to answer about (the plan itself only looks a few days ahead).
  const deadlines = useMemo((): Upcoming[] => {
    const nowMs = Date.parse(now);
    const after = (due: string | null) => !due || Date.parse(due) > nowMs;
    // The last four weeks too, so "what was the deadline for…" has an answer.
    const recent = (due: string | null) => !!due && Date.parse(due) <= nowMs && Date.parse(due) > nowMs - 28 * 86_400_000;
    const work = input.courses.flatMap((c) =>
      c.deliverables.filter((d) => (d.status !== 'done' && after(d.due)) || recent(d.due)).map((d) => ({ key: spotKey('deadline', d.id), code: c.code, title: d.title, kind: d.type, due: d.due, weightPct: d.weightPct, past: recent(d.due) || undefined })),
    );
    const apps = input.applications.filter((a) => !a.submittedAt && a.deadline && after(a.deadline)).map((a) => ({ key: spotKey('app', a.id), code: 'Application', title: applicationLabel(a), kind: 'application', due: a.deadline, weightPct: 0 }));
    return [...work, ...apps].sort((a, b) => (a.due ? Date.parse(a.due) : Infinity) - (b.due ? Date.parse(b.due) : Infinity));
  }, [input, now]);
  // The rest of what Juggle knows, for the chat's questions about any screen.
  // The same on every screen (the open one is named in the plan data), so not worked out again per page.
  const facts = useMemo(() => (live ? appFacts(state, now, tz) : ''), [live, state, now, tz]);
  const activities = useMemo(() => forms.map((f) => toActivity(f, tz)), [forms, tz]);
  // Every day shown is planned, so days after the last deadline still show what is on and what is free.
  const until = useMemo(() => localToUtcIso(addDays(toLocalDate(now, tz), days), '00:00', tz), [now, days, tz]);
  const planned = useMemo((): Choices => ({ ...choices, until }), [choices, until]);
  const result = useMemo(() => (schedule ? rescue(input, schedule, tasks, activities, now, planned) : null), [input, schedule, tasks, activities, now, planned]);

  const blank = (date: ISODate = toLocalDate(now, tz), start = '18:00'): ActivityForm => ({
    id: crypto.randomUUID(),
    title: ACTIVITY.social.title,
    category: 'social',
    date,
    start,
    end: `${String(Math.min(23, Number(start.slice(0, 2)) + 2)).padStart(2, '0')}:00`,
    level: 'optional',
    inPerson: true,
  });

  /** A changed or removed activity has to be confirmed again. */
  const forget = (id: string) =>
    setChoices((c) => ({
      ...c,
      clashes: Object.fromEntries(Object.entries(c.clashes).filter(([pair]) => !pair.split('|').includes(`added:${id}`))),
      overrides: c.overrides.filter((o) => o !== `added:${id}`),
    }));

  function save(form: ActivityForm) {
    setBefore((b) => b ?? result);
    setForms((list) => (list.some((f) => f.id === form.id) ? list.map((f) => (f.id === form.id ? form : f)) : [...list, form]));
    forget(form.id);
    setEditing(null);
  }

  function addSaid(drafts: CommitmentDraft[], agreed: Record<string, ClashChoice>) {
    const next = withDrafts(forms, drafts, now, days, tz);
    setForms(next.forms);
    next.replaced.forEach((f) => forget(f.id));
    setChoices((c) => ({ ...c, clashes: { ...c.clashes, ...agreed } }));
    // Show where it landed, once the calendar has drawn it.
    later(next.added.map((f) => spotKey('added', f.id)));
  }

  /** Lights things up after the screen has had a moment to draw them. */
  const later = (focus: string[]) => {
    if (focus.length) setTimeout(() => void spotlight(focus), 350);
  };

  /** The Monday of the week a key belongs to, so the calendar opens on it. */
  function weekOf(focus: string[]): ISODate | null {
    for (const key of focus) {
      const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
      let date: ISODate | null = null;
      if (kind === 'week' || kind === 'day') date = id;
      else if (kind === 'deadline') {
        const due = input.courses.flatMap((c) => c.deliverables).find((d) => d.id === id)?.due;
        date = due ? toLocalDate(due, tz) : null;
      } else if (kind === 'app') {
        const due = input.applications.find((a) => a.id === id)?.deadline;
        date = due ? toLocalDate(due, tz) : null;
      } else if (kind === 'added') date = forms.find((f) => f.id === id)?.date ?? null;
      if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) return mondayOf(date);
    }
    return null;
  }

  /** What adding these would clash with, before anything is added. */
  function preview(drafts: CommitmentDraft[]) {
    const next = withDrafts(forms, drafts, now, days, tz);
    const until = tasks.map((t) => t.due).sort().at(-1) ?? now;
    const { clashes } = resolveClashes(itemsBetween(input, Date.parse(now), Date.parse(until), next.forms.map((f) => toActivity(f, tz))), choices.clashes);
    const fresh = new Set(next.added.map((f) => `added:${f.id}`));
    return { added: next.added, replaced: next.replaced, clashes: clashes.filter((c) => !c.choice && (fresh.has(c.keep.id) || fresh.has(c.give.id))) };
  }

  // The chat asks about the same thing on every render, so each answer is worked out once.
  const freeCache = useMemo(() => new Map<string, number>(), [input, schedule, tasks, activities, now, choices]);
  const studyCache = useMemo(() => new Map<string, StudyCheck>(), [input, schedule, tasks, activities, now, choices]);
  function checkStudy(session: { taskId: string; start: string; end: string }): StudyCheck {
    const key = JSON.stringify(session);
    let found = studyCache.get(key);
    if (!found) {
      const trial = (force: boolean) => rescue(input, schedule, tasks, activities, now, { ...planned, study: [...(planned.study ?? []), { ...session, force }] }).study.at(-1)!;
      const plain = trial(false);
      // What using it anyway would cut, worked out by trying it.
      const forced = plain.problem && plain.canForce ? trial(true) : null;
      found = {
        problem: plain.problem,
        canForce: plain.canForce,
        sleep: plain.sleep,
        usually: plain.usually,
        cuts: forced?.cuts.map((c) => clashText(c, tz).title) ?? [],
        cutIds: forced?.cuts.map((c) => c.id) ?? [],
      };
      studyCache.set(key, found);
    }
    return found;
  }
  const zoneTimes = (date: ISODate, start: string, end: string) => ({ start: localToUtcIso(date, start, tz), end: localToUtcIso(end <= start ? addDays(date, 1) : date, end, tz) });

  function shortIfFree(dates: ISODate[], removeIds: string[]) {
    const key = JSON.stringify([dates, removeIds]);
    let short = freeCache.get(key);
    if (short === undefined) {
      const kept = activities.filter((a) => !removeIds.includes(a.id));
      freeCache.set(key, (short = rescue(input, schedule, tasks, kept, now, { ...planned, daysOff: [...(planned.daysOff ?? []), ...dates] }).plan.shortH));
    }
    return short;
  }

  /**
   * What a change would do, before the student agrees: the planner runs with it (and with the clashes
   * it raises settled the suggested way), then says what moves and how the rest still fits.
   */
  const impactCache = useMemo(() => new Map<string, Impact>(), [input, schedule, tasks, activities, now, choices]);
  function impact(change: Change): Impact {
    const key = JSON.stringify(change);
    let found = impactCache.get(key);
    if (!found) impactCache.set(key, (found = planImpact({ input, schedule, tasks, forms, choices: planned, now, days, tz, current: result }, change)));
    return found;
  }

  // The change the chat is asking about, drawn on the Rescue calendar before the student says yes.
  const [asking, setAsking] = useState<Change | null>(null);
  const draftImpact = asking && result && schedule ? impact(asking) : null;
  const draft = draftImpact?.plan ? { plan: draftImpact.plan, moves: draftImpact.moves } : null;
  function previewChange(change: Change | null) {
    setAsking(change);
    // Shown where the plan is drawn, so the student sees where things go before agreeing. On the
    // calendar they stay put: the review opens there once they say yes.
    if (change && !canWriteOn(pathname) && CHAT_PAGES.includes(pathname)) navigate('/rescue');
  }

  const choose = (id: string, choice: ClashChoice | null) =>
    setChoices((c) => {
      const clashes = { ...c.clashes };
      if (choice) clashes[id] = choice;
      else delete clashes[id];
      return { ...c, clashes };
    });
  const confirmAll = () => result && setChoices((c) => ({ ...c, clashes: { ...c.clashes, ...Object.fromEntries(result.clashes.filter((x) => !x.choice).map((x) => [x.id, 'accept' as const])) } }));
  const toggle = (id: string) => setChoices((c) => ({ ...c, overrides: c.overrides.includes(id) ? c.overrides.filter((o) => o !== id) : [...c.overrides, id] }));
  const applySuggested = (only?: OverrideKind[]) =>
    result && setChoices((c) => ({ ...c, overrides: [...c.overrides, ...result.offers.filter((o) => o.state === 'suggested' && (!only || only.includes(o.kind))).map((o) => o.id)] }));
  const freeDays = (dates: ISODate[], free: boolean, times?: { start: string; end: string }) =>
    setChoices((c) => {
      // Freeing hours keeps the day; allowing study again clears both whole days and hours.
      if (free && times) return { ...c, timeOff: [...(c.timeOff ?? []), ...dates.map((d) => zoneTimes(d, times.start, times.end))] };
      const daysOff = [...(c.daysOff ?? []).filter((d) => !dates.includes(d)), ...(free ? dates : [])];
      const timeOff = free ? c.timeOff : (c.timeOff ?? []).filter((p) => !dates.includes(toLocalDate(p.start, tz)));
      return { ...c, daysOff, timeOff };
    });
  const unstudy = (i: number) => setChoices((c) => ({ ...c, study: (c.study ?? []).filter((_, n) => n !== i) }));

  /** Clicking a class on the calendar asks before study is planned over it, and puts it back on a second click. */
  function useClass(id: string) {
    const offer = result?.offers.find((o) => o.id === id);
    if (!offer) return;
    if (offer.state === 'confirmed' || window.confirm(`${offerText(offer, tz).title} and study then?`)) toggle(id);
  }

  function remove(ids: string[]) {
    setForms((list) => list.filter((f) => !ids.includes(f.id)));
    ids.forEach(forget);
  }

  /**
   * Saves the plan to the calendar. What was added is now part of the plan itself, so the working
   * list starts fresh. It is a draft until the student keeps it; going back restores the calendar.
   */
  function apply() {
    if (!result || !schedule) return;
    const next = applyRescue(input, schedule, result, activities, nowIso(), choices.speedUp, studyRules());
    // Study that changed time on the calendar: listed, drawn there, and said in the chat.
    const moved = scheduleMoves(schedule.blocks, next.schedule.blocks, nowIso());
    const movedLines = moveSentences(moved, tz);
    showMoves(moved);
    if (movedLines.length) tell('Here’s what moved:', { lines: movedLines, speak: true });
    // What this change costs on its own, apart from work that didn't fit before it either.
    const baseline = rescue(input, schedule, tasks, [], now);
    // Counting too whatever the whole calendar now lists as not planned, so "nothing lost" is true.
    const unplaced = (s: ScheduleResult) => s.unplaced.reduce((sum, u) => sum + u.hours, 0);
    const lostH = Math.max(0, Math.round(Math.max(result.plan.shortH - baseline.plan.shortH, unplaced(next.schedule) - unplaced(schedule)) * 4) / 4);
    setSaved({ state, shortH: Math.max(next.shortH, lostH), lostH, what: [...changeLines(), ...movedLines], trial: true });
    setConfirming(false);
    setBefore(null);
    setUndoEdit(null);
    setForms([]);
    setChoices(NO_CHOICES);
    setNow(nowIso());
    updateState((s) => ({ ...s, input: next.input, schedule: next.schedule }));
  }

  /** What saving now changes, a line each, in the words the plan uses. */
  function changeLines(): string[] {
    if (!result) return [];
    const name = (id: string) => {
      const t = tasks.find((x) => x.id === id);
      return t ? (t.kind === 'study' ? `${t.code} ${t.title}` : t.title) : 'that work';
    };
    return [
      ...activities.map((a) => `Added ${a.title}: ${at(a.start, tz, 'ccc')} ${range(a.start, a.end, tz)}`),
      ...result.clashes.filter((c) => c.choice).map((c) => clashText(c, tz).title),
      ...result.daysOff.map((d) => `${at(`${d}T12:00:00`, tz, 'cccc')} kept free of study`),
      ...(result.timeOff ?? []).map((p) => `${at(p.start, tz, 'ccc')} ${range(p.start, p.end, tz)} kept free of study`),
      ...result.offers.filter((o) => o.state === 'confirmed').map((o) => offerText(o, tz).title),
      ...Object.keys(choices.speedUp ?? {}).map((id) => `${name(id)} planned a little shorter`),
    ];
  }

  /** Going back puts the calendar exactly as it was, and drops the change itself too. */
  function undo() {
    if (!saved) return;
    forgetMoves();
    updateState(() => saved.state);
    setForms([]);
    setChoices(NO_CHOICES);
    setSaved(null);
  }

  const planAgain = () => setSaved(null);

  function showRoom() {
    if (pathname !== '/rescue') navigate('/rescue');
    // Once the Rescue page has drawn.
    setTimeout(() => {
      const room = document.querySelector<HTMLDetailsElement>('details[aria-label="Make room"]');
      if (room) room.open = true;
      room?.scrollIntoView({ block: 'start' });
    }, 150);
  }

  /** What the chat asks for. */
  /**
   * Hands what the student agreed to over to Juggle: it is saved, everything else is planned again
   * around it, and the calendar opens on that week with the changes lit up. Undo is offered.
   */
  function handOff() {
    const focus = [
      // Every piece kept, as saved: work cut around a class is two pieces.
      ...activities.flatMap((a) =>
        (result?.items.find((i) => i.id === `added:${a.id}`)?.held ?? [a]).map((p, n) => (a.category === 'work' ? spotKey('work', p.start) : spotKey('event', `activity:${a.id}${n ? `:${n}` : ''}`))),
      ),
      ...(choices.daysOff ?? []).map((d) => spotKey('day', d)),
    ];
    const first = [...forms.map((f) => f.date), ...(choices.daysOff ?? [])].sort()[0];
    const week = first ? mondayOf(first) : null;
    apply();
    navigate(week ? `/week?week=${week}` : '/week');
    setTimeout(() => void spotlight(focus), 600);
  }

  // Changes stay on the Rescue plan, drawn against the plan from before them, until the student
  // presses Confirm: only then do they go on the calendar.
  const [before, setBefore] = useState<Rescue | null>(null);
  const pending = (choices.keep?.length ?? 0) > 0 || forms.length > 0 || (choices.daysOff?.length ?? 0) > 0 || (choices.timeOff?.length ?? 0) > 0 || (choices.study?.length ?? 0) > 0 || choices.overrides.length > 0 || Object.keys(choices.clashes).length > 0;
  const mark = () => setBefore((b) => b ?? result);
  useEffect(() => {
    if (!pending) setBefore(null);
  }, [pending]);
  /** Sessions the student dragged, from where to where: always shown as moves, whatever else changed. */
  const [dragged, setDragged] = useState<{ taskId: string; from: { start: ISODateTime; end: ISODateTime }; to: { start: ISODateTime; end: ISODateTime } }[]>([]);
  useEffect(() => {
    if (!pending) setDragged([]);
  }, [pending]);
  const changedMoves = pending && before && result ? withDragged(movesBetween(before, result), dragged) : null;
  function withDragged(moves: Move[], drags: typeof dragged): Move[] {
    const out = moves.map((m) => ({ ...m, from: [...m.from], to: [...m.to] }));
    for (const d of drags) {
      const task = tasks.find((t) => t.id === d.taskId);
      let m = out.find((x) => x.taskId === d.taskId);
      if (!m) out.push((m = { taskId: d.taskId, title: task ? (task.kind === 'study' ? `${task.code} ${task.title}` : task.title) : 'Study', from: [], to: [], lessH: 0 }));
      if (!m.from.some((p) => p.start === d.from.start)) m.from.unshift(d.from);
      if (!m.to.some((p) => p.start === d.to.start)) m.to.unshift(d.to);
    }
    return out;
  }
  function discard() {
    setUndoEdit(null);
    setDragged([]);
    setForms([]);
    setChoices(NO_CHOICES);
    setBefore(null);
  }

  /** A study block dragged to a new time or length: from now on it is a session the student chose. */
  function moveStudy(from: { taskId: string; start: ISODateTime }, to: { start: ISODateTime; end: ISODateTime }) {
    mark();
    const was = result?.plan.sessions.find((x) => x.taskId === from.taskId && x.start === from.start);
    // A move, not a resize in place: shown gliding from where it was.
    if (was && was.start !== to.start) setDragged((list) => [...list.filter((d) => !(d.taskId === from.taskId && d.to.start === from.start)), { taskId: from.taskId, from: list.find((d) => d.taskId === from.taskId && d.to.start === from.start)?.from ?? { start: was.start, end: was.end }, to }]);
    setChoices((c) => {
      const list = c.study ?? [];
      const i = list.findIndex((x) => x.taskId === from.taskId && x.start === from.start);
      const next = { taskId: from.taskId, start: to.start, end: to.end };
      // Everything else stays exactly where it is: only the moved session changes.
      const keep = (result?.plan.sessions ?? []).filter((x) => !x.chosen && !(x.taskId === from.taskId && x.start === from.start)).map(({ taskId, start, end }) => ({ taskId, start, end }));
      return { ...c, keep, study: i >= 0 ? list.map((x, n) => (n === i ? { ...next, force: x.force } : x)) : [...list, next] };
    });
  }

  // The calendar the assistant reads and changes. On the Rescue plan that is the plan as drawn: its
  // study sessions stand in for the saved study of the same work.
  const onPlan = pathname === '/rescue';
  const assistantSchedule = useMemo((): ScheduleResult | null => {
    if (!schedule || !result || !onPlan) return schedule;
    const mine = new Set(tasks.map((t) => t.id));
    const sessions = result.plan.sessions.map((s) => {
      const task = tasks.find((t) => t.id === s.taskId);
      return { id: `plan:${s.taskId}@${s.start}`, taskId: s.taskId, title: task ? (task.kind === 'study' ? `${task.code} ${task.title}` : task.title) : 'Study', kind: 'study' as const, start: s.start, end: s.end, pinned: true, done: false };
    });
    return { ...schedule, blocks: [...schedule.blocks.filter((b) => !mine.has(b.taskId) || Date.parse(b.start) < Date.parse(now)), ...sessions] };
  }, [schedule, result, onPlan, tasks, now]);

  // The last calendar change, so it can be taken back in one tap or one word.
  type Saved_ = Pick<UserState, 'input' | 'schedule'>;
  const [undoEdit, setUndoEdit] = useState<{ saved: Saved_ | null; after?: Saved_; choices: Choices; forms: ActivityForm[] } | null>(null);
  // Offered only while the calendar is still as that change left it, so it never takes back anything else.
  useEffect(() => {
    const same = (a: Saved_) => a.input === state.input && a.schedule === state.schedule;
    setUndoEdit((u) => (!u?.saved ? u : u.after ? (same(u.after) ? u : null) : same(u.saved) ? u : { ...u, after: { input: state.input, schedule: state.schedule } }));
  }, [state.input, state.schedule]);

  function editCalendarNow({ ops, apply: make }: Extract<Effect, { type: 'edit' }>) {
    if (!assistantSchedule || !make) return;
    const planOps = ops.filter((o) => 'ref' in o && o.ref.startsWith('block:plan:'));
    const savedOps = ops.filter((o) => !planOps.includes(o));
    setUndoEdit({ saved: savedOps.length ? { input: state.input, schedule: state.schedule } : null, choices, forms });
    if (planOps.length) {
      // Taken out or moved on the plan; every other session stays exactly where it is.
      mark();
      setChoices((c) => {
        const key = (s: { taskId: string; start: string }) => `block:plan:${s.taskId}@${s.start}`;
        const touched = new Set(planOps.map((o) => ('ref' in o ? o.ref : '')));
        const sessions = result?.plan.sessions ?? [];
        let study = (c.study ?? []).filter((s) => !touched.has(key(s)));
        const timeOff = [...(c.timeOff ?? [])];
        for (const op of planOps) {
          const s = 'ref' in op ? sessions.find((x) => key(x) === op.ref) : undefined;
          if (!s) continue;
          // Removed: that time is kept free, so the planner doesn't put the study straight back.
          if (op.op === 'remove') timeOff.push({ start: s.start, end: s.end });
          if (op.op === 'move') study = [...study, { taskId: s.taskId, start: op.start, end: op.end }];
        }
        const keep = sessions.filter((x) => !x.chosen && !touched.has(key(x))).map(({ taskId, start, end }) => ({ taskId, start, end }));
        return { ...c, keep, study, timeOff };
      });
    }
    if (savedOps.length) {
      // The saved calendar takes every change that isn't to the plan's own sessions.
      updateState((s) => {
        const next = make(s.input, s.schedule ?? assistantSchedule, nowIso());
        return next.applied.length ? { ...s, input: next.input, schedule: next.schedule } : s;
      });
      // Shown where it happened, with where study went.
      const { date, moves } = make(state.input, assistantSchedule, nowIso());
      showMoves(moves);
      const soon = date && date >= toLocalDate(nowIso(), tz) && date < addDays(toLocalDate(nowIso(), tz), 7);
      if (date && !onPlan && (pathname !== '/week' || !soon)) navigate(`/week?week=${mondayOf(date)}`);
    }
  }

  function takeBack() {
    if (!undoEdit) return;
    const { saved: was } = undoEdit;
    forgetMoves();
    if (was) updateState((s) => ({ ...s, input: was.input, schedule: was.schedule }));
    setChoices(undoEdit.choices);
    setForms(undoEdit.forms);
    setUndoEdit(null);
  }

  // On the calendar a yes in the chat is the confirmation: the change is saved without asking again.
  const [autoSave, setAutoSave] = useState(false);
  useEffect(() => {
    if (!autoSave || !result) return;
    setAutoSave(false);
    if (pending) handOff();
  }, [autoSave, result]); // eslint-disable-line react-hooks/exhaustive-deps

  function onChat(effect: Effect) {
    // Talking about something new after saving moves on from "it's on your calendar".
    if (saved && effect.type !== 'undo' && effect.type !== 'openCalendar') setSaved(null);
    // Keep the proposal on the screen where the student asked. Other pages use Rescue as the editor.
    if (CHANGES.includes(effect.type)) {
      if (!canWriteOn(pathname)) navigate('/rescue');
      else if (pathname === '/week') setAutoSave(true);
    }
    if (HAND_OFF.includes(effect.type)) mark();
    if (effect.type === 'edit') editCalendarNow(effect);
    else if (effect.type === 'undoEdit') takeBack();
    else if (effect.type === 'add') addSaid(effect.drafts, effect.choices);
    else if (effect.type === 'remove') remove(effect.ids);
    else if (effect.type === 'freeDays') {
      remove(effect.removeIds);
      freeDays(effect.dates, true, effect.times);
    } else if (effect.type === 'unfreeDays') freeDays(effect.dates, false);
    else if (effect.type === 'progress') setProgressMap((p) => ({ ...p, [effect.taskId]: effect.done }));
    else if (effect.type === 'toggleTime') toggle(effect.id);
    else if (effect.type === 'study') {
      setChoices((c) => ({ ...c, study: [...(c.study ?? []), { taskId: effect.taskId, start: effect.start, end: effect.end, force: effect.force }] }));
      const task = tasks.find((t) => t.id === effect.taskId);
      if (task) later([spotKey(task.kind === 'application' ? 'app' : 'deadline', task.refId)]);
    }
    else if (effect.type === 'choose') choose(effect.id, effect.choice);
    else if (effect.type === 'useSuggested') applySuggested(effect.only);
    else if (effect.type === 'relieve') setChoices((c) => ({ ...c, overrides: [...new Set([...c.overrides, ...effect.overrides])], speedUp: { ...(c.speedUp ?? {}), ...effect.speedUp } }));
    else if (effect.type === 'apply') handOff();
    else if (effect.type === 'undo') undo();
    else if (effect.type === 'openCalendar') navigate('/week');
    else if (effect.type === 'openRescue') navigate('/rescue');
    else if (effect.type === 'show' && effect.focus.includes('last:change')) {
      // Plays the last change again, on the week it happened in.
      const move = lastMoves()[0];
      if (move) {
        const date = toLocalDate((move.to[0] ?? move.from[0]).start, tz);
        navigate(date >= toLocalDate(nowIso(), tz) && date < addDays(toLocalDate(nowIso(), tz), 7) ? '/week' : `/week?week=${mondayOf(date)}`);
        replayMoves();
      } else if (pathname !== '/week') navigate('/week');
    }
    else if (effect.type === 'show') {
      let to = effect.to;
      if (to === '/courses') {
        const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
        const requested = effect.focus.map((f) => f.startsWith('course:') ? f.slice('course:'.length) : f);
        const course = input.courses.find((c) => requested.some((f) => normalize(c.code) === normalize(f) || normalize(c.name) === normalize(f)));
        if (course) to = `/courses?course=${encodeURIComponent(course.id)}`;
      }
      // The calendar opens on the week of what is being shown.
      // "All my classes" stays on the week already open.
      if (to === '/week' && pathname === '/week' && effect.focus.some((f) => f.startsWith('kind:'))) to = pathname + search;
      const week = to === '/week' ? weekOf(effect.focus) : null;
      if (week) to = `/week?week=${week}`;
      if (to !== pathname + search) navigate(to);
      void spotlight(effect.focus);
    }
    else if (effect.type === 'resume') setSaved(null);
    else showRoom();
  }

  const api: RescueApi | null =
    result && schedule
      ? {
          state,
          input,
          tz,
          now,
          days,
          setDays,
          progress,
          setProgress: (id, value) => setProgressMap((p) => ({ ...p, [id]: value })),
          forms,
          choices,
          schedule,
          tasks,
          result,
          applied: !!saved,
          draft,
          changed: changedMoves ? { moves: changedMoves, lines: [...changeLines(), ...moveLines(changedMoves, tz, 8)] } : null,
          discard,
          confirmChanges: handOff,
          moveStudy,
          blank,
          edit: setEditing,
          open: (id) => setEditing(forms.find((f) => f.id === id) ?? null),
          confirm: () => setConfirming(true),
          choose,
          confirmAll,
          toggle,
          applySuggested,
          freeDays,
          unstudy,
          useClass,
          undo,
          planAgain,
        }
      : null;

  const chat: Omit<Context, 'result'> = {
    today: toLocalDate(now, tz), tz, forms, applied: !!saved, savedShortH: saved?.shortH, savedWhat: saved?.what, page: PAGE_NAMES[pathname] ?? pathname, path: pathname, planDays: days, deadlines, facts, onRescuePage: pathname === '/rescue', preview, shortIfFree, checkStudy, zoneTimes, impact,
    now: nowIso(),
    board: assistantSchedule ? { input, schedule: assistantSchedule } : undefined,
    canUndoEdit: !!undoEdit,
    direct: true,
  };

  // Hand the API to the screens (before paint, so the Rescue page never shows a stale one).
  useLayoutEffect(() => publish(api));
  useLayoutEffect(() => () => publish(null), [publish]);

  return (
    <>
      {editing ? (
        <ActivitySheet
          key={editing.id}
          input={input}
          initial={editing}
          existing={forms.some((f) => f.id === editing.id)}
          tz={tz}
          now={now}
          onSave={save}
          onRemove={() => {
            remove([editing.id]);
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {saved?.trial ? (
        <TrialBar
          what={saved.what}
          shortH={saved.shortH}
          lostH={saved.lostH}
          onKeep={() => {
            setSaved((s) => (s ? { ...s, trial: false } : s));
            tell('Your changes are on your calendar.');
          }}
          onRevert={() => {
            tell(`Undone: the calendar is exactly as it was before${saved.what.length ? `, without “${saved.what[0]}”` : ''}. Nothing from that change is planned now.`);
            undo();
          }}
        />
      ) : null}
      {confirming && result ? <ApplySheet result={result} added={forms.length} tz={tz} onConfirm={apply} onClose={() => setConfirming(false)} /> : null}
      {/* The glow along the foot of the screen during a voice call. */}
      <VoiceWave />
      {/* Kept mounted on every screen so the conversation carries over; hidden where it isn't useful. */}
      <Suspense fallback={null}>
        <RescueChat
          context={result ? { ...chat, result } : null}
          hidden={!CHAT_PAGES.includes(pathname)}
          onWake={wake}
          onEffect={onChat}
          onByHand={() => setEditing(blank())}
          nudge={pathname === '/rescue'}
          lift={pathname === '/week'}
          notice={notice}
          onPreview={previewChange}
        />
      </Suspense>
    </>
  );
}

/**
 * Wraps the app's screens: holds the rescue plan for the Rescue page and puts the chat on every
 * planning screen. A different account (or the demo) starts fresh, like PlanGate.
 */
export function RescueProvider({ children }: { children: ReactNode }) {
  const { state, hasPlan, mode, user } = useApp();
  const { pathname } = useLocation();
  const [woken, setWoken] = useState(false);
  const live = woken || pathname === '/rescue';
  useEffect(() => {
    if (pathname === '/rescue') setWoken(true);
  }, [pathname]);
  const planKey = mode === 'signedIn' ? (user?.id ?? 'signedIn') : mode;
  useEffect(() => setWoken(false), [planKey]);
  // Signed in or in the demo: fetch the chat now. Otherwise when the browser is idle.
  const soon = hasPlan || mode !== 'anonymous';
  useEffect(() => {
    if (soon) void RescueChat.preload().catch(() => {});
    else return whenIdle(() => void RescueChat.preload().catch(() => {}), 4000);
  }, [soon]);

  const [store] = useState(createRescueStore);
  // The screens always sit at the same place in the tree: creating a plan must not remount them
  // (it used to throw setup away mid-finish, cancel the trip Home and open a blank setup again).
  return (
    <RescueContext.Provider value={store}>
      {children}
      {state && hasPlan ? <Planner key={planKey} state={state} live={live} wake={() => setWoken(true)} publish={store.set} /> : null}
    </RescueContext.Provider>
  );
}
